// External identity directory synchronization service & pending external link confirmation (SF-8 T002, D-2, R-identity-007).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  DirectorySyncInputSchema,
  type ExternalAccountLink,
  type Member,
  type MemberOffboardingResult,
} from '@fasrun/plugin-identity-common';
import type { DirectorySyncService, MemberOffboardingService } from '@fasrun/plugin-identity-node';
import type { IdentityDirectoryRepository } from '../infrastructure/directory-repository.js';
import type { ServiceAccountRepository } from '../infrastructure/service-account-repository.js';

export interface CreateDirectorySyncServiceOptions {
  readonly directoryRepository: IdentityDirectoryRepository;
  readonly serviceAccountRepository: ServiceAccountRepository;
  readonly offboardingService: MemberOffboardingService;
  linkIdentity?: (member: Member, provider: string, externalId: string) => Promise<string | undefined>;
  assignDefault?: (orgId: string, memberId: string, actorId: string, requestId: string) => Promise<void>;
  readonly audit: AuditService;
}

export function createDirectorySyncService(options: CreateDirectorySyncServiceOptions): DirectorySyncService {
  return {
    async syncDirectory(input) {
      const parsed = DirectorySyncInputSchema.parse(input.payload);
      const existingMembers = await options.directoryRepository.listMembers(input.orgId);
      const existingTeams = await options.directoryRepository.listTeams(input.orgId);
      const teamBySlug = new Map(existingTeams.map((t) => [t.slug, t]));

      const bySubject = new Map<string, Member>();
      const byEmail = new Map<string, Member>();
      for (const m of existingMembers) {
        if (m.externalSubject) bySubject.set(m.externalSubject, m);
        byEmail.set(m.email.toLowerCase(), m);
      }

      const addedMembers: Member[] = [];
      const offboardedMembers: MemberOffboardingResult[] = [];
      const pendingLinks: ExternalAccountLink[] = [];
      const seenSubjects = new Set<string>();
      const seenMemberIds = new Set<string>();

      for (const entry of parsed.members) {
        seenSubjects.add(entry.externalSubject);
        let target = bySubject.get(entry.externalSubject) ?? byEmail.get(entry.email.toLowerCase());

        if (!target && entry.active) {
          target = await options.directoryRepository.createMember({
            orgId: input.orgId,
            name: entry.name,
            email: entry.email,
            source: 'idp',
            externalSubject: entry.externalSubject,
            createdBy: input.actorId,
          });
          addedMembers.push(target);
          bySubject.set(entry.externalSubject, target);
          byEmail.set(entry.email.toLowerCase(), target);

          await options.assignDefault?.(input.orgId, target.id, input.actorId, input.requestId);
        }
        if (target && entry.active && !target.deactivatedAt) {
          const current = await options.directoryRepository.listTeamsForMember(input.orgId, target.id);
          for (const slug of new Set(entry.teamSlugs)) {
            const team = teamBySlug.get(slug);
            if (team && !team.deactivatedAt && !current.some((t) => t.id === team.id))
              await options.directoryRepository.addMemberToTeam({
                orgId: input.orgId,
                teamId: team.id,
                memberId: target.id,
                createdBy: input.actorId,
              });
          }
          for (const t of current)
            if (t.syncSource !== 'manual' && !entry.teamSlugs.includes(t.slug))
              await options.directoryRepository.removeMemberFromTeam(input.orgId, t.id, target.id);
        }
        if (target) {
          seenMemberIds.add(target.id);
          if (!entry.active && target.deactivatedAt === null) {
            const offboarded = await options.offboardingService.offboardMember({
              orgId: input.orgId,
              memberId: target.id,
              triggeredBy: 'directory_sync',
              reason: `directory_sync_deactivated:${parsed.provider}`,
              actorId: input.actorId,
              requestId: input.requestId,
            });
            offboardedMembers.push(offboarded);
          }

          for (const extLink of entry.externalLinks) {
            if (extLink.ambiguous) {
              const pending = await options.directoryRepository.upsertExternalAccountLink({
                orgId: input.orgId,
                provider: extLink.provider,
                externalUserId: extLink.externalUserId,
                externalUsername: extLink.externalUsername ?? null,
                memberId: null,
                status: 'pending_confirmation',
                createdBy: input.actorId,
              });
              pendingLinks.push(pending);
            } else {
              if (
                input.trustedDirectory &&
                entry.active &&
                !target.deactivatedAt &&
                entry.email.toLowerCase() === target.email.trim().toLowerCase()
              ) {
                const sub = await options.linkIdentity?.(target, extLink.provider, extLink.externalUserId);
                if (sub && sub !== target.externalSubject)
                  await options.directoryRepository.updateMemberExternalSubject(input.orgId, target.id, sub);
              }
              await options.directoryRepository.upsertExternalAccountLink({
                orgId: input.orgId,
                provider: extLink.provider,
                externalUserId: extLink.externalUserId,
                externalUsername: extLink.externalUsername ?? null,
                memberId: target.id,
                status: 'linked',
                createdBy: input.actorId,
              });
            }
          }
        }
      }

      for (const unmatched of parsed.unmatchedExternalLinks) {
        const pending = await options.directoryRepository.upsertExternalAccountLink({
          orgId: input.orgId,
          provider: unmatched.provider,
          externalUserId: unmatched.externalUserId,
          externalUsername: unmatched.externalUsername ?? null,
          memberId: null,
          status: 'pending_confirmation',
          createdBy: input.actorId,
        });
        pendingLinks.push(pending);
      }

      if (parsed.deactivateMissing) {
        for (const existing of existingMembers) {
          if (existing.deactivatedAt !== null) continue;
          if (existing.source !== 'idp') continue;
          const present =
            seenMemberIds.has(existing.id) ||
            (existing.externalSubject !== null && seenSubjects.has(existing.externalSubject));
          if (!present) {
            const offboarded = await options.offboardingService.offboardMember({
              orgId: input.orgId,
              memberId: existing.id,
              triggeredBy: 'directory_sync',
              reason: `directory_sync_removed:${parsed.provider}`,
              actorId: input.actorId,
              requestId: input.requestId,
            });
            offboardedMembers.push(offboarded);
          }
        }
      }

      const run = await options.serviceAccountRepository.insertDirectorySyncRun({
        orgId: input.orgId,
        provider: parsed.provider,
        addedCount: addedMembers.length,
        deactivatedCount: offboardedMembers.length,
        pendingLinkCount: pendingLinks.length,
        status: pendingLinks.length ? 'partial' : 'completed',
        summary: {
          addedMemberIds: addedMembers.map((m) => m.id),
          offboardedMemberIds: offboardedMembers.map((r) => r.memberId),
          pendingLinkIds: pendingLinks.map((l) => l.id),
        },
        createdBy: input.actorId,
      });

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'identity.directory_sync_completed',
        {
          syncRunId: run.id,
          provider: parsed.provider,
          addedCount: run.addedCount,
          deactivatedCount: run.deactivatedCount,
          pendingLinkCount: run.pendingLinkCount,
        },
      );

      return { run, addedMembers, offboardedMembers, pendingLinks };
    },

    listSyncRuns(orgId) {
      return options.serviceAccountRepository.listDirectorySyncRuns(orgId);
    },

    listPendingExternalLinks(orgId) {
      return options.directoryRepository.listPendingExternalAccountLinks(orgId);
    },

    async confirmExternalLink(input) {
      const targetMember = await options.directoryRepository.getMemberById(input.orgId, input.memberId);
      if (!targetMember) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Member "${input.memberId}" not found`, {
          memberId: input.memberId,
          problemCode: 'identity.member_not_found',
        });
      }
      if (targetMember.deactivatedAt !== null) {
        throw new FasrunError(
          ErrorCodes.CONFLICT,
          `Cannot link external account to deactivated member "${targetMember.id}"`,
          {
            memberId: targetMember.id,
            problemCode: 'identity.member_deactivated',
          },
        );
      }

      const confirmed = await options.directoryRepository.confirmExternalAccountLink(
        input.orgId,
        input.linkId,
        targetMember.id,
      );
      if (!confirmed) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `External account link "${input.linkId}" not found`, {
          linkId: input.linkId,
          problemCode: 'identity.external_link_not_found',
        });
      }

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'identity.external_account_confirmed',
        {
          linkId: confirmed.id,
          provider: confirmed.provider,
          externalUserId: confirmed.externalUserId,
          memberId: targetMember.id,
        },
      );

      return confirmed;
    },
  };
}
