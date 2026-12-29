// External identity directory synchronization service & pending external link confirmation (SF-8 T002, D-2, R-identity-007).
import { z, ZodError } from 'zod';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  DirectorySyncInputSchema,
  DirectorySyncMemberEntrySchema,
  DirectorySyncExternalLinkSchema,
  type ExternalAccountLink,
  type Member,
  type MemberOffboardingResult,
} from '@fasrun/plugin-identity-common';
import type { DirectorySyncService, MemberOffboardingService } from '@fasrun/plugin-identity-node';
import type { IdentityDirectoryRepository } from '../infrastructure/directory-repository.js';
import type { ServiceAccountRepository } from '../infrastructure/service-account-repository.js';

import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { invitationTransaction } from '../infrastructure/invitation-repository.js';
import { teamDepartments } from '../infrastructure/team-department-repository.js';
import type { MembershipOptions } from './invitation-service.js';

// Validate the envelope first. Each row is validated inside its own error boundary
// so a malformed profile cannot suppress a later explicit deactivation.
export const directoryBatchSchema = DirectorySyncInputSchema.extend({
  members: z.array(z.unknown()).max(5000),
  unmatchedExternalLinks: z.array(z.unknown()).default([]),
});

export async function connectorDirectory(
  membership: Pick<MembershipOptions, 'candidates'>,
  orgId: string,
  provider: 'feishu' | 'slack',
  deactivateMissing = false,
) {
  const people = await membership.candidates(orgId, provider);
  const complete = people.length > 0 && !people.some((p) => p.partial);
  if (deactivateMissing && !complete) throw new FasrunError(ErrorCodes.CONFLICT, '通讯录不完整，已阻止按缺失成员离职');
  return {
    trustedDirectory: people.length > 0 && people.every((p) => p.realmMatched === true),
    payload: directoryBatchSchema.parse({
      provider,
      deactivateMissing,
      members: people.map((person) => ({
        email: person.email,
        name: person.name,
        active: person.active,
        departmentPath: person.departmentPath,
        externalSubject: person.externalUserId,
        externalLinks: [{ provider, externalUserId: person.externalUserId }],
      })),
    }),
  };
}

export interface CreateDirectorySyncServiceOptions {
  readonly directoryRepository: IdentityDirectoryRepository;
  readonly serviceAccountRepository: ServiceAccountRepository;
  readonly offboardingService: MemberOffboardingService;
  validateImportedSubject?: (id: string, orgId: string) => Promise<void>;
  linkIdentity?: (member: Member, provider: string, externalId: string) => Promise<string | undefined>;
  database?: OrgScopedDatabaseService;
  assignDefault?: (
    orgId: string,
    memberId: string,
    actorId: string,
    requestId: string,
    teamId: string,
  ) => Promise<void>;
  onRemoved?: (orgId: string, teamId: string, memberId: string, actorId: string, requestId: string) => Promise<void>;

  readonly audit: AuditService;
}

export function createDirectorySyncService(options: CreateDirectorySyncServiceOptions): DirectorySyncService {
  return {
    async syncDirectory(input) {
      const parsed = directoryBatchSchema.parse(input.payload);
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
      const updatedMembers = new Set<string>();
      const offboardedMembers: MemberOffboardingResult[] = [];
      const pendingLinks: ExternalAccountLink[] = [];
      const seenSubjects = new Set<string>();
      const seenMemberIds = new Set<string>();
      const directory = options.directoryRepository;
      const byId = new Map(existingMembers.map((m) => [m.id, m]));
      const connector = parsed.provider === 'feishu' || parsed.provider === 'slack';
      const conflict = () => new FasrunError(ErrorCodes.CONFLICT, '目录身份与现有成员或外部账号不一致');

      const errors: { section: string; index: number; code: string }[] = [];
      function recordError(section: string, index: number, error: unknown) {
        errors.push({
          section,
          index,
          code:
            error instanceof FasrunError
              ? error.code
              : error instanceof ZodError
                ? ErrorCodes.VALIDATION_FAILED
                : 'identity.directory_entry_failed',
        });
      }
      let rejectedSubject = false;
      for (const [index, raw] of parsed.members.entries()) {
        try {
          const entry = DirectorySyncMemberEntrySchema.parse(raw);
          seenSubjects.add(entry.externalSubject);
          const email = entry.email.toLowerCase();
          const identity = entry.externalLinks.find((l) => l.provider === parsed.provider && !l.ambiguous);
          const linked = await directory.findExternalAccountLink(
            input.orgId,
            parsed.provider,
            identity?.externalUserId ?? entry.externalSubject,
          );
          const byLink = linked?.status === 'linked' && linked.memberId ? byId.get(linked.memberId) : undefined;
          const subject = bySubject.get(entry.externalSubject);
          let target = byLink ?? subject ?? (entry.active || !connector ? byEmail.get(email) : undefined);
          if (byLink && subject && subject.id !== byLink.id) throw conflict();
          if (target && entry.active && byEmail.has(email) && byEmail.get(email)?.id !== target.id) throw conflict();
          if (target && entry.active) {
            const currentLinks = await directory.listExternalAccountLinksForMember(input.orgId, target.id);
            for (const ext of entry.externalLinks.filter((e) => !e.ambiguous)) {
              const other = await directory.findExternalAccountLink(input.orgId, ext.provider, ext.externalUserId);
              if (
                (other?.status === 'linked' && other.memberId !== target.id) ||
                currentLinks.some(
                  (l) =>
                    l.status === 'linked' && l.provider === ext.provider && l.externalUserId !== ext.externalUserId,
                )
              )
                throw conflict();
            }
          }

          if (!target && entry.active) {
            if (!input.trustedDirectory && options.validateImportedSubject) {
              try {
                await options.validateImportedSubject(entry.externalSubject, input.orgId);
              } catch {
                rejectedSubject = true;
                throw new FasrunError(ErrorCodes.CONFLICT, '无法验证目录账号的组织归属');
              }
            }
            target = await options.directoryRepository.createMember({
              orgId: input.orgId,
              name: entry.name,
              email,
              source: 'idp',
              externalSubject: entry.externalSubject,
              createdBy: input.actorId,
            });
            addedMembers.push(target);
            bySubject.set(entry.externalSubject, target);
            byEmail.set(entry.email.toLowerCase(), target);

            byId.set(target.id, target);
          }
          if (target && entry.active && !target.deactivatedAt) {
            if (target.name !== entry.name || target.email !== email) {
              const updated = await directory.updateDirectoryProfile?.(input.orgId, target.id, entry.name, email);
              if (!updated) throw conflict();
              byEmail.delete(target.email.toLowerCase());
              target = updated;
              updatedMembers.add(updated.id);
              byEmail.set(email, target);
              byId.set(target.id, target);
              bySubject.set(entry.externalSubject, target);
            }
            if (entry.teamSlugs !== undefined) {
              const current = await directory.listTeamsForMember(input.orgId, target.id);
              for (const slug of new Set(entry.teamSlugs)) {
                const team = teamBySlug.get(slug);
                if (!team || team.deactivatedAt || current.some((t) => t.id === team.id)) continue;
                await directory.addMemberToTeam({
                  orgId: input.orgId,
                  teamId: team.id,
                  memberId: target.id,
                  createdBy: input.actorId,
                });
                await options.assignDefault?.(input.orgId, target.id, input.actorId, input.requestId, team.id);
              }
              for (const t of current)
                if (t.syncSource !== 'manual' && !entry.teamSlugs.includes(t.slug)) {
                  await directory.removeMemberFromTeam(input.orgId, t.id, target.id);
                  await options.onRemoved?.(input.orgId, t.id, target.id, input.actorId, input.requestId);
                }
            }
            const path = entry.departmentPath;
            if (options.database && parsed.provider === 'feishu' && path?.length) {
              const memberId = target.id;
              await invitationTransaction(options.database, input.orgId, async (s) => {
                for (const t of await s.directory.listTeamsForMember(input.orgId, memberId))
                  if (!t.deactivatedAt)
                    await teamDepartments(s.db, input.orgId, t.id).syncFeishu(path, memberId, input.actorId);
              });
            }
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

            if (!entry.active || target.deactivatedAt) continue;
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
                await options.directoryRepository.upsertExternalAccountLink({
                  orgId: input.orgId,
                  provider: extLink.provider,
                  externalUserId: extLink.externalUserId,
                  externalUsername: extLink.externalUsername ?? null,
                  memberId: target.id,
                  status: 'linked',
                  createdBy: input.actorId,
                });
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
              }
            }
          }
        } catch (error) {
          recordError('members', index, error);
        }
      }

      for (const [index, raw] of parsed.unmatchedExternalLinks.entries()) {
        try {
          const unmatched = DirectorySyncExternalLinkSchema.parse(raw);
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
        } catch (error) {
          recordError('unmatchedExternalLinks', index, error);
        }
      }

      // An incomplete match cannot prove absence. Explicit inactive entries were processed above.
      if (parsed.deactivateMissing && !errors.length) {
        for (const [index, existing] of existingMembers.entries()) {
          try {
            if (existing.deactivatedAt !== null) continue;
            if (existing.source !== 'idp') continue;
            if (
              connector &&
              !(await directory.listExternalAccountLinksForMember(input.orgId, existing.id)).some(
                (l) => l.provider === parsed.provider && l.status === 'linked',
              )
            )
              continue;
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
          } catch (error) {
            recordError('deactivateMissing', index, error);
          }
        }
      }

      const run = await options.serviceAccountRepository.insertDirectorySyncRun({
        ...(input.scheduledRunId ? { scheduledRunId: input.scheduledRunId } : {}),
        orgId: input.orgId,
        provider: parsed.provider,
        addedCount: addedMembers.length,
        deactivatedCount: offboardedMembers.length,
        pendingLinkCount: pendingLinks.length,
        status: pendingLinks.length || errors.length ? 'partial' : 'completed',
        summary: {
          updatedCount: updatedMembers.size,
          errors,
          ...(input.scheduledRunId ? { scheduled: true } : {}),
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

      if (
        !input.scheduledRunId &&
        rejectedSubject &&
        parsed.members.length === 1 &&
        !parsed.unmatchedExternalLinks.length
      )
        throw new FasrunError(ErrorCodes.CONFLICT, '无法验证目录账号的组织归属');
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

      const pending = await options.directoryRepository.getExternalAccountLinkById(input.orgId, input.linkId);
      if (pending && pending.status !== 'pending_confirmation')
        throw new FasrunError(ErrorCodes.CONFLICT, '外部账号已处理');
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

      try {
        const sub = await options.linkIdentity?.(targetMember, confirmed.provider, confirmed.externalUserId);
        if (sub && sub !== targetMember.externalSubject)
          await options.directoryRepository.updateMemberExternalSubject(input.orgId, targetMember.id, sub);
      } catch (error) {
        // Compare-and-set prevents undoing a concurrent change. Keycloak retries are idempotent.
        await options.directoryRepository.restorePendingLink(confirmed);
        throw error;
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
