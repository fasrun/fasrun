// Application service for teams, members, deactivation, and exact external account resolution (SF-5 T003, D-3, R-identity-002).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type {
  ExternalAccountLink,
  Member,
  MemberSource,
  ResolveExternalAccountResult,
  Team,
  TeamMembership,
  TeamSyncSource,
} from '@fasrun/plugin-identity-common';
import type { IdentityDirectoryRepository } from '../infrastructure/directory-repository.js';

export interface DirectoryService {
  createTeam(input: {
    orgId: string;
    name: string;
    slug: string;
    syncSource?: TeamSyncSource;
    actorId: string;
  }): Promise<Team>;
  listTeams(orgId: string): Promise<readonly Team[]>;

  createMember(input: {
    orgId: string;
    name: string;
    email: string;
    source?: MemberSource;
    externalSubject?: string | null;
    actorId: string;
  }): Promise<Member>;
  getMember(orgId: string, memberId: string): Promise<Member | undefined>;
  deactivateMember(input: { orgId: string; memberId: string; actorId: string; requestId: string }): Promise<Member>;

  addMemberToTeam(input: { orgId: string; teamId: string; memberId: string; actorId: string }): Promise<TeamMembership>;
  listMemberTeams(orgId: string, memberId: string): Promise<readonly Team[]>;

  linkExternalAccount(input: {
    orgId: string;
    memberId: string;
    provider: string;
    externalUserId: string;
    externalUsername?: string | null;
    actorId: string;
    requestId: string;
  }): Promise<ExternalAccountLink>;

  /**
   * Resolves an external account strictly by `(orgId, provider, externalUserId)`.
   * Never guesses by username or email: unlinked accounts are recorded as `pending_confirmation` and rejected.
   */
  resolveExternalAccount(input: {
    orgId: string;
    provider: string;
    externalUserId: string;
    externalUsername?: string | null;
    requestId: string;
  }): Promise<ResolveExternalAccountResult>;
}

export function createDirectoryService(options: {
  repository: IdentityDirectoryRepository;
  audit: AuditService;
}): DirectoryService {
  return {
    createTeam: (input) =>
      options.repository.createTeam({
        orgId: input.orgId,
        name: input.name,
        slug: input.slug,
        ...(input.syncSource ? { syncSource: input.syncSource } : {}),
        createdBy: input.actorId,
      }),

    listTeams: (orgId) => options.repository.listTeams(orgId),

    createMember: (input) =>
      options.repository.createMember({
        orgId: input.orgId,
        name: input.name,
        email: input.email,
        ...(input.source ? { source: input.source } : {}),
        ...(input.externalSubject !== undefined ? { externalSubject: input.externalSubject } : {}),
        createdBy: input.actorId,
      }),

    getMember: (orgId, memberId) => options.repository.getMemberById(orgId, memberId),

    async deactivateMember(input) {
      const updated = await options.repository.deactivateMember(input.orgId, input.memberId);
      if (!updated) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Member "${input.memberId}" not found`, {
          memberId: input.memberId,
          problemCode: 'identity.member_not_found',
        });
      }
      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'identity.member_deactivated',
        { memberId: updated.id },
      );
      return updated;
    },

    addMemberToTeam: (input) =>
      options.repository.addMemberToTeam({
        orgId: input.orgId,
        teamId: input.teamId,
        memberId: input.memberId,
        createdBy: input.actorId,
      }),

    listMemberTeams: (orgId, memberId) => options.repository.listTeamsForMember(orgId, memberId),

    async linkExternalAccount(input) {
      const target = await options.repository.getMemberById(input.orgId, input.memberId);
      if (!target) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Member "${input.memberId}" not found`, {
          memberId: input.memberId,
          problemCode: 'identity.member_not_found',
        });
      }
      const link = await options.repository.upsertExternalAccountLink({
        orgId: input.orgId,
        provider: input.provider,
        externalUserId: input.externalUserId,
        externalUsername: input.externalUsername ?? null,
        memberId: target.id,
        status: 'linked',
        createdBy: input.actorId,
      });
      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'identity.external_account_linked',
        { linkId: link.id, provider: input.provider, externalUserId: input.externalUserId, memberId: target.id },
      );
      return link;
    },

    async resolveExternalAccount(input): Promise<ResolveExternalAccountResult> {
      const existing = await options.repository.findExternalAccountLink(
        input.orgId,
        input.provider,
        input.externalUserId,
      );

      if (existing && existing.status === 'linked' && existing.memberId) {
        const resolvedMember = await options.repository.getMemberById(input.orgId, existing.memberId);
        if (!resolvedMember || resolvedMember.deactivatedAt !== null) {
          await options.audit.record(
            { orgId: input.orgId, actorId: 'system', requestId: input.requestId },
            'identity.external_account_rejected_deactivated',
            { provider: input.provider, externalUserId: input.externalUserId, memberId: existing.memberId },
          );
          return { resolved: false, reason: 'member_deactivated', memberId: existing.memberId, link: existing };
        }
        return { resolved: true, member: resolvedMember, link: existing };
      }

      // Never guess by username or email: register/refresh a pending_confirmation record and reject attribution.
      const pending = await options.repository.upsertExternalAccountLink({
        orgId: input.orgId,
        provider: input.provider,
        externalUserId: input.externalUserId,
        externalUsername: input.externalUsername ?? null,
        memberId: null,
        status: 'pending_confirmation',
        createdBy: 'system',
      });
      await options.audit.record(
        { orgId: input.orgId, actorId: 'system', requestId: input.requestId },
        'identity.external_account_pending_confirmation',
        { linkId: pending.id, provider: input.provider, externalUserId: input.externalUserId },
      );
      return { resolved: false, reason: 'pending_confirmation', link: pending };
    },
  };
}
