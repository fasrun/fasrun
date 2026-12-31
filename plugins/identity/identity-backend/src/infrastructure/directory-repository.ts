import { reconcileTeamLead } from './rbac-repository.js';
import { personName } from '@fasrun/plugin-identity-common';
import type { Watermark, MemberSecurity, AccountProviders } from '@fasrun/plugin-identity-common';
// Infrastructure repository for identity directory and local admin tables (SF-5 T003, D-2, D-3).
// Row types stay strictly inside infrastructure/; methods map to @fasrun/plugin-identity-common contracts.
import type { DatabaseTransaction, OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { ErrorCodes, FasrunError, newId, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import type {
  ExternalAccountLink,
  ExternalAccountLinkStatus,
  Member,
  MemberSource,
  Team,
  TeamMembership,
  TeamSyncSource,
} from '@fasrun/plugin-identity-common';
import { and, eq, getTableColumns, sql, isNull, inArray } from 'drizzle-orm';
import type { LocalAdminRecord, LocalAdminRepository } from '../application/local-admin.js';
import {
  roleAssignment,
  externalAccountLink,
  localAdminAccount,
  member,
  organization,
  team,
  teamDepartment,
  teamMember,
} from './schema/index.js';

// Only replace a bootstrap placeholder. A concurrent rename wins, even if it happened after OIDC verification.
export async function backfillStartupMemberName(
  database: OrgScopedDatabaseService,
  orgId: string,
  memberId: string,
  subject: string,
  previous: string,
  candidate: string,
) {
  const name = personName(candidate);
  if (orgId === PLATFORM_ORG_ID || personName(previous) || !name || name.length > 200 || /\p{Cc}/u.test(name))
    return false;
  return database.withOrg(orgId, async (tx) => {
    const [changed] = await tx
      .update(member)
      .set({ name, updatedAt: new Date(), version: sql`${member.version} + 1` })
      .where(
        and(
          eq(member.orgId, orgId),
          eq(member.id, memberId),
          eq(member.externalSubject, subject),
          isNull(member.deactivatedAt),
          eq(member.name, previous),
        ),
      )
      .returning({ id: member.id });
    return !!changed;
  });
}

async function checkBinding(
  tx: DatabaseTransaction,
  org: string,
  provider: string,
  memberId: string,
  externalId: string,
) {
  const l = externalAccountLink;
  const [other] = await tx
    .select({ id: l.externalUserId })
    .from(l)
    .where(and(eq(l.orgId, org), eq(l.provider, provider), eq(l.memberId, memberId), eq(l.status, 'linked')));
  if (other && other.id !== externalId) throw new FasrunError(ErrorCodes.CONFLICT, '成员已绑定该渠道其他账号');
}

async function clearLeader(tx: DatabaseTransaction, orgId: string, id: string, teamId?: string) {
  const updatedAt = new Date();
  await tx
    .update(teamDepartment)
    .set({ leadMemberId: null, updatedAt, version: sql`${teamDepartment.version}+1` })
    .where(
      and(
        eq(teamDepartment.orgId, orgId),
        eq(teamDepartment.leadMemberId, id),
        teamId ? eq(teamDepartment.teamId, teamId) : undefined,
      ),
    );
  await tx
    .update(team)
    .set({ leadMemberId: null, updatedAt, version: sql`${team.version}+1` })
    .where(and(eq(team.orgId, orgId), eq(team.leadMemberId, id), teamId ? eq(team.id, teamId) : undefined));
}
export interface OrganizationRecord {
  readonly logoVersion?: number | null;
  readonly id: string;
  readonly orgId: string;
  readonly name: string;
  readonly slug: string;
  readonly deactivatedAt: string | null;
  readonly archivedAt: string | null;
  readonly retentionCleanupAfter: string | null;
  readonly maxPatDays: number;
  readonly notificationMailEnabled?: boolean;
  readonly memberPatDays?: number | null;
  readonly watermarkEnabled?: boolean;
  readonly watermark?: Watermark;
  readonly memberSecurity?: MemberSecurity;
  readonly accountProviders?: AccountProviders;
  readonly mailSubject?: string;
  readonly mailSenderName?: string;
  readonly timezone?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

const {
  logoPng: orgLogo,
  smsTokenEnvelope,
  mailConfig,
  mailSecretEnvelope,
  ...orgFields
} = getTableColumns(organization);
const organizationFields = {
  ...orgFields,
  logoVersion: sql<number | null>`case when ${orgLogo} is not null then ${organization.version} end`,
};
export async function readOrganizationMail(database: OrgScopedDatabaseService, orgId: string) {
  return database.withOrg(orgId, async (tx) => {
    const [row] = await tx
      .select({
        name: organization.name,
        timezone: organization.timezone,
        mailConfig,
        mailSecretEnvelope,
        notificationMailEnabled: organization.notificationMailEnabled,
        mailSubject: organization.mailSubject,
        mailSenderName: organization.mailSenderName,
        version: organization.version,
      })
      .from(organization)
      .where(and(eq(organization.id, orgId), isNull(organization.archivedAt), isNull(organization.deactivatedAt)));
    return row;
  });
}
export const organizationInfoFields = {
  mailConfig: sql<typeof organization.$inferSelect.mailConfig>`${mailConfig} - 'testTimes'::text`,
  mailSmtpPasswordConfigured: sql<boolean>`(${mailSecretEnvelope}->'smtp') is not null`,
  mailHttpSecretConfigured: sql<boolean>`(${mailSecretEnvelope}->'http') is not null`,
  slug: organization.slug,
  createdAt: organization.createdAt,
  version: organization.version,
  name: organization.name,
  logoPng: orgLogo,
  smsTokenConfigured: sql<boolean>`${smsTokenEnvelope} is not null`,
  mailSubject: organization.mailSubject,
  mailSenderName: organization.mailSenderName,
  smsBindingEnabled: organization.smsBindingEnabled,
  smsNotificationsEnabled: organization.smsNotificationsEnabled,
  smsEndpoint: organization.smsEndpoint,
  watermark: organization.watermark,
  memberSecurity: organization.memberSecurity,
  accountProviders: organization.accountProviders,
  timezone: organization.timezone,
  notificationMailEnabled: organization.notificationMailEnabled,
  smsTemplateId: organization.smsTemplateId,
  smsSignature: organization.smsSignature,
  memberPatDays: organization.memberPatDays,
  watermarkEnabled: organization.watermarkEnabled,
  maxPatDays: organization.maxPatDays,
};
function toOrganization(
  row: Omit<typeof organization.$inferSelect, 'logoPng' | 'smsTokenEnvelope' | 'mailSecretEnvelope' | 'mailConfig'> & {
    logoVersion?: number | null;
  },
): OrganizationRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    name: row.name,
    slug: row.slug,
    deactivatedAt: row.deactivatedAt ? row.deactivatedAt.toISOString() : null,
    logoVersion: row.logoVersion ?? null,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    retentionCleanupAfter: row.retentionCleanupAfter ? row.retentionCleanupAfter.toISOString() : null,
    maxPatDays: row.maxPatDays,
    notificationMailEnabled: row.notificationMailEnabled,
    memberPatDays: row.memberPatDays,
    watermarkEnabled: row.watermarkEnabled,
    ...(row.watermark ? { watermark: row.watermark } : {}),
    ...(row.memberSecurity ? { memberSecurity: row.memberSecurity } : {}),
    ...(row.accountProviders ? { accountProviders: row.accountProviders } : {}),
    ...(row.mailSubject ? { mailSubject: row.mailSubject } : {}),
    ...(row.mailSenderName ? { mailSenderName: row.mailSenderName } : {}),
    timezone: row.timezone,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

// Keep image data out of routine directory and scope lookups.
const { logoPng, ...baseTeamFields } = getTableColumns(team);
const teamFields = {
  ...baseTeamFields,
  logoVersion: sql<number | null>`case when ${logoPng} is not null then ${team.version} end`,
};
export const teamInfoFields = {
  id: team.id,
  name: team.name,
  slug: team.slug,
  version: team.version,
  createdAt: team.createdAt,
  syncSource: team.syncSource,
  logoPng,
};
function toTeam(row: Omit<typeof team.$inferSelect, 'logoPng'> & { logoVersion?: number | null }): Team {
  return {
    id: row.id,
    orgId: row.orgId,
    name: row.name,
    slug: row.slug,
    logoVersion: row.logoVersion ?? null,
    leadMemberId: row.leadMemberId,
    syncSource: row.syncSource as TeamSyncSource,
    externalGroupId: row.externalGroupId,
    deactivatedAt: row.deactivatedAt ? row.deactivatedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toMember(row: typeof member.$inferSelect): Member {
  return {
    id: row.id,
    orgId: row.orgId,
    name: row.name,
    email: row.email,
    source: row.source as MemberSource,
    externalSubject: row.externalSubject,
    suspended: row.suspended,
    deactivatedAt: row.deactivatedAt ? row.deactivatedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toLink(row: typeof externalAccountLink.$inferSelect): ExternalAccountLink {
  return {
    id: row.id,
    orgId: row.orgId,
    memberId: row.memberId,
    provider: row.provider,
    externalUserId: row.externalUserId,
    externalUsername: row.externalUsername,
    ...(row.provider === 'github' ? { issuesEnabled: row.issuesEnabled, issuesRepository: row.issuesRepository } : {}),
    status: row.status as ExternalAccountLinkStatus,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    version: row.version,
  };
}

export async function directoryCounts(db: OrgScopedDatabaseService, orgId: string) {
  return db.withOrg(orgId, async (tx) => {
    const teamCount = await tx.$count(team, and(eq(team.orgId, orgId), isNull(team.deactivatedAt)));
    const activeMemberCount = await tx.$count(
      member,
      and(eq(member.orgId, orgId), isNull(member.deactivatedAt), eq(member.suspended, false)),
    );
    return { teamCount, activeMemberCount };
  });
}
export async function activeAdminId(db: OrgScopedDatabaseService, orgId: string, preferred?: string | null) {
  return db.withOrg(orgId, async (tx) => {
    const [record] = await tx
      .select({ id: member.id })
      .from(member)
      .innerJoin(roleAssignment, and(eq(member.orgId, roleAssignment.orgId), eq(member.id, roleAssignment.memberId)))
      .where(
        and(
          eq(member.orgId, orgId),
          isNull(member.deactivatedAt),
          eq(member.suspended, false),
          eq(roleAssignment.roleCode, 'org_admin'),
          eq(roleAssignment.scopeType, 'organization'),
          eq(roleAssignment.scopeRefId, orgId),
          isNull(roleAssignment.revokedAt),
        ),
      )
      .orderBy(sql`case when ${member.id}=${preferred ?? null} then 0 else 1 end`, roleAssignment.createdAt, member.id)
      .limit(1);
    return record?.id;
  });
}
export interface IdentityDirectoryRepository extends LocalAdminRepository {
  createOrganization(input: {
    id?: string;
    name: string;
    slug: string;
    maxPatDays?: number;
    createdBy: string;
  }): Promise<OrganizationRecord>;
  getOrganization(orgId: string): Promise<OrganizationRecord | undefined>;
  updateOrganization?(
    orgId: string,
    patch: { name?: string; maxPatDays?: number; deactivatedAt?: null },
  ): Promise<OrganizationRecord | undefined>;
  deactivateOrganization(orgId: string, now?: Date): Promise<OrganizationRecord | undefined>;
  archiveOrganization(
    orgId: string,
    archivedAt: Date,
    retentionCleanupAfter: Date,
  ): Promise<OrganizationRecord | undefined>;
  createTeam(input: {
    id?: string;
    orgId: string;
    name: string;
    slug: string;
    syncSource?: TeamSyncSource;
    externalGroupId?: string;
    createdBy: string;
  }): Promise<Team>;
  listTeams(orgId: string): Promise<readonly Team[]>;

  createMember(input: {
    id?: string;
    orgId: string;
    name: string;
    email: string;
    source?: MemberSource;
    externalSubject?: string | null;
    createdBy: string;
  }): Promise<Member>;
  getMemberById(orgId: string, memberId: string): Promise<Member | undefined>;
  findMemberBySubject(orgId: string, externalSubject: string): Promise<Member | undefined>;
  updateTeam(
    orgId: string,
    id: string,
    fields: { name?: string; slug?: string; leadMemberId?: string | null; logoPng?: string | null },
    expectedVersion?: number,
  ): Promise<Team | undefined>;
  deactivateTeam(orgId: string, id: string): Promise<Team | undefined>;
  removeMemberFromTeam(orgId: string, teamId: string, memberId: string): Promise<void>;
  reactivateMember(orgId: string, memberId: string, actorId: string): Promise<Member | undefined>;
  updateDirectoryProfile?(orgId: string, id: string, name: string, email: string): Promise<Member | undefined>;
  deleteExternalAccountLink?(orgId: string, id: string): Promise<ExternalAccountLink | undefined>;
  updateMemberExternalSubject(orgId: string, memberId: string, externalSubject: string): Promise<Member | undefined>;
  findMemberByEmail(orgId: string, email: string): Promise<Member | undefined>;
  memberNames(orgId: string, ids?: readonly string[]): Promise<Map<string, string>>;
  allActiveFeishuMembers(orgId: string, openIds: readonly string[]): Promise<boolean>;
  listMembers(orgId: string): Promise<readonly Member[]>;
  deactivateMember(orgId: string, memberId: string): Promise<Member | undefined>;

  addMemberToTeam(input: {
    orgId: string;
    teamId: string;
    memberId: string;
    createdBy: string;
  }): Promise<TeamMembership>;
  listTeamsForMember(orgId: string, memberId: string): Promise<readonly Team[]>;
  listMembersInTeam(orgId: string, teamId: string): Promise<readonly Member[]>;

  upsertExternalAccountLink(input: {
    orgId: string;
    provider: string;
    externalUserId: string;
    externalUsername?: string | null;
    memberId: string | null;
    status: ExternalAccountLinkStatus;
    createdBy: string;
  }): Promise<ExternalAccountLink>;
  findExternalAccountLink(
    orgId: string,
    provider: string,
    externalUserId: string,
  ): Promise<ExternalAccountLink | undefined>;
  getExternalAccountLinkById(orgId: string, linkId: string): Promise<ExternalAccountLink | undefined>;
  listExternalAccountLinksForMember(orgId: string, memberId: string): Promise<readonly ExternalAccountLink[]>;
  listPendingExternalAccountLinks(orgId: string): Promise<readonly ExternalAccountLink[]>;
  restorePendingLink(link: ExternalAccountLink): Promise<void>;
  confirmExternalAccountLink(orgId: string, linkId: string, memberId: string): Promise<ExternalAccountLink | undefined>;

  createLocalAdmin(input: {
    username: string;
    passwordHash: string;
    totpSecretEncrypted: string;
    createdBy: string;
  }): Promise<LocalAdminRecord>;
}

/** PostgreSQL repository operating strictly through `database.withOrg(...)` so RLS is enforced on every query. */
export function createIdentityDirectoryRepository(database: OrgScopedDatabaseService): IdentityDirectoryRepository {
  return {
    async createOrganization(input) {
      const orgId = input.id ?? newId('org');
      return database.withOrg(orgId, async (tx) => {
        const [inserted] = await tx
          .insert(organization)
          .values({
            id: orgId,
            orgId,
            name: input.name,
            slug: input.slug,
            ...(input.maxPatDays !== undefined ? { maxPatDays: input.maxPatDays } : {}),
            createdBy: input.createdBy,
          })
          .returning();
        return toOrganization(inserted!);
      });
    },

    async getOrganization(orgId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx.select(organizationFields).from(organization).where(eq(organization.id, orgId));
        return row ? toOrganization(row) : undefined;
      });
    },

    async updateOrganization(orgId, patch) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .update(organization)
          .set({ ...patch, updatedAt: new Date(), version: sql`${organization.version}+1` })
          .where(and(eq(organization.id, orgId), sql`${organization.archivedAt} is null`))
          .returning();
        return row ? toOrganization(row) : undefined;
      });
    },
    async deactivateOrganization(orgId, now = new Date()) {
      return database.withOrg(orgId, async (tx) => {
        const [existing] = await tx.select(organizationFields).from(organization).where(eq(organization.id, orgId));
        if (!existing) return undefined;
        const [updated] = await tx
          .update(organization)
          .set({ deactivatedAt: now, updatedAt: now, version: existing.version + 1 })
          .where(eq(organization.id, orgId))
          .returning();
        return updated ? toOrganization(updated) : undefined;
      });
    },

    async archiveOrganization(orgId, archivedAt, retentionCleanupAfter) {
      return database.withOrg(orgId, async (tx) => {
        const [existing] = await tx.select(organizationFields).from(organization).where(eq(organization.id, orgId));
        if (!existing) return undefined;
        const [updated] = await tx
          .update(organization)
          .set({
            deactivatedAt: existing.deactivatedAt ?? archivedAt,
            archivedAt,
            retentionCleanupAfter,
            updatedAt: archivedAt,
            version: existing.version + 1,
          })
          .where(eq(organization.id, orgId))
          .returning();
        return updated ? toOrganization(updated) : undefined;
      });
    },

    async createTeam(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [inserted] = await tx
          .insert(team)
          .values({
            id: input.id ?? newId('tem'),
            orgId: input.orgId,
            name: input.name,
            slug: input.slug,
            syncSource: input.syncSource ?? 'manual',
            externalGroupId: input.externalGroupId ?? null,
            createdBy: input.createdBy,
          })
          .returning();
        return toTeam(inserted!);
      });
    },

    async listTeams(orgId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx.select(teamFields).from(team).where(eq(team.orgId, orgId));
        return rows.map(toTeam);
      });
    },

    async createMember(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [inserted] = await tx
          .insert(member)
          .values({
            id: input.id ?? newId('mem'),
            orgId: input.orgId,
            name: input.name,
            email: input.email.trim().toLowerCase(),
            source: input.source ?? 'idp',
            externalSubject: input.externalSubject ?? null,
            createdBy: input.createdBy,
          })
          .returning();
        return toMember(inserted!);
      });
    },

    async getMemberById(orgId, memberId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(member)
          .where(and(eq(member.orgId, orgId), eq(member.id, memberId)));
        return row ? toMember(row) : undefined;
      });
    },

    async findMemberBySubject(orgId, externalSubject) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(member)
          .where(and(eq(member.orgId, orgId), eq(member.externalSubject, externalSubject)));
        return row ? toMember(row) : undefined;
      });
    },

    async updateTeam(orgId, id, fields, expectedVersion) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .update(team)
          .set({ ...fields, updatedAt: new Date(), version: sql`${team.version} + 1` })
          .where(
            and(
              eq(team.orgId, orgId),
              eq(team.id, id),
              isNull(team.deactivatedAt),
              expectedVersion === undefined ? undefined : eq(team.version, expectedVersion),
            ),
          )
          .returning(teamFields);
        return row ? toTeam(row) : undefined;
      });
    },
    async deactivateTeam(orgId, id) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .update(team)
          .set({
            deactivatedAt: new Date(),
            leadMemberId: null,
            updatedAt: new Date(),
            version: sql`${team.version} + 1`,
          })
          .where(and(eq(team.orgId, orgId), eq(team.id, id)))
          .returning(teamFields);
        return row ? toTeam(row) : undefined;
      });
    },
    async reactivateMember(orgId, id) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .update(member)
          .set({ deactivatedAt: null, updatedAt: new Date(), version: sql`${member.version} + 1` })
          .where(and(eq(member.orgId, orgId), eq(member.id, id), eq(member.suspended, false)))
          .returning();
        return row ? toMember(row) : undefined;
      });
    },
    async updateDirectoryProfile(orgId, id, name, email) {
      return database.withOrg(orgId, async (tx) => {
        const [updated] = await tx
          .update(member)
          .set({ name, email, version: sql`${member.version}+1`, updatedAt: new Date() })
          .where(and(eq(member.orgId, orgId), eq(member.id, id), isNull(member.deactivatedAt)))
          .returning();
        return updated ? toMember(updated) : undefined;
      });
    },
    async deleteExternalAccountLink(orgId, id) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .delete(externalAccountLink)
          .where(and(eq(externalAccountLink.orgId, orgId), eq(externalAccountLink.id, id)))
          .returning();
        return row ? toLink(row) : undefined;
      });
    },
    async updateMemberExternalSubject(orgId, id, externalSubject) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .update(member)
          .set({ externalSubject, updatedAt: new Date(), version: sql`${member.version} + 1` })
          .where(and(eq(member.orgId, orgId), eq(member.id, id)))
          .returning();
        return row ? toMember(row) : undefined;
      });
    },
    async removeMemberFromTeam(orgId, teamId, memberId) {
      await database.withOrg(orgId, async (tx) => {
        await tx
          .update(roleAssignment)
          .set({ revokedAt: new Date(), updatedAt: new Date(), version: sql`${roleAssignment.version}+1` })
          .where(
            and(
              eq(roleAssignment.orgId, orgId),
              eq(roleAssignment.memberId, memberId),
              eq(roleAssignment.scopeType, 'team'),
              eq(roleAssignment.scopeRefId, teamId),
              isNull(roleAssignment.revokedAt),
            ),
          );
        await clearLeader(tx, orgId, memberId, teamId);
        await tx
          .delete(teamMember)
          .where(and(eq(teamMember.orgId, orgId), eq(teamMember.teamId, teamId), eq(teamMember.memberId, memberId)));
        await reconcileTeamLead(tx, orgId, teamId);
      });
    },
    async findMemberByEmail(orgId, email) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(member)
          .where(and(eq(member.orgId, orgId), sql`lower(trim(${member.email})) = ${email.trim().toLowerCase()}`));
        return row ? toMember(row) : undefined;
      });
    },

    async memberNames(orgId, ids) {
      if (ids && !ids.length) return new Map();
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select({ id: member.id, name: member.name })
          .from(member)
          .where(and(eq(member.orgId, orgId), ids ? inArray(member.id, [...ids]) : undefined));
        return new Map(rows.map((row) => [row.id, row.name]));
      });
    },

    async allActiveFeishuMembers(orgId, openIds) {
      if (!openIds.length) return false;
      const l = externalAccountLink;
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select({ id: l.externalUserId })
          .from(l)
          .innerJoin(member, and(eq(l.memberId, member.id), eq(l.orgId, member.orgId)))
          .where(
            and(
              eq(l.orgId, orgId),
              eq(l.provider, 'feishu'),
              eq(l.status, 'linked'),
              inArray(l.externalUserId, openIds),
              isNull(member.deactivatedAt),
              eq(member.suspended, false),
            ),
          );
        return new Set(rows.map((r) => r.id)).size === new Set(openIds).size;
      });
    },
    async listMembers(orgId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx.select().from(member).where(eq(member.orgId, orgId));
        return rows.map(toMember);
      });
    },

    async deactivateMember(orgId, memberId) {
      return database.withOrg(orgId, async (tx) => {
        const now = new Date();
        await clearLeader(tx, orgId, memberId);
        const revoked = await tx
          .update(roleAssignment)
          .set({ revokedAt: now, updatedAt: now, version: sql`${roleAssignment.version}+1` })
          .where(
            and(
              eq(roleAssignment.orgId, orgId),
              eq(roleAssignment.memberId, memberId),
              isNull(roleAssignment.revokedAt),
            ),
          )
          .returning();
        const lost = await tx
          .delete(teamMember)
          .where(and(eq(teamMember.orgId, orgId), eq(teamMember.memberId, memberId)))
          .returning({ teamId: teamMember.teamId });
        for (const teamId of new Set([
          ...lost.map((t) => t.teamId),
          ...revoked.filter((a) => a.scopeType === 'team' && a.roleCode === 'team_lead').map((a) => a.scopeRefId),
        ]))
          await reconcileTeamLead(tx, orgId, teamId);
        await tx
          .update(member)
          .set({ managerMemberId: null, updatedAt: now })
          .where(and(eq(member.orgId, orgId), eq(member.managerMemberId, memberId)));
        const [updated] = await tx
          .update(member)
          .set({
            deactivatedAt: now,
            suspended: false,
            sessionsRevokedAt: now,
            updatedAt: now,
            managerMemberId: null,
            version: sql`${member.version}+1`,
          })
          .where(and(eq(member.orgId, orgId), eq(member.id, memberId)))
          .returning();
        return updated ? toMember(updated) : undefined;
      });
    },

    async addMemberToTeam(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [inserted] = await tx
          .insert(teamMember)
          .values({
            id: newId('tmb'),
            orgId: input.orgId,
            teamId: input.teamId,
            memberId: input.memberId,
            createdBy: input.createdBy,
          })
          .returning();
        return {
          id: inserted!.id,
          orgId: inserted!.orgId,
          teamId: inserted!.teamId,
          memberId: inserted!.memberId,
          createdAt: inserted!.createdAt.toISOString(),
        };
      });
    },

    async listTeamsForMember(orgId, memberId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select({ team: teamFields })
          .from(teamMember)
          .innerJoin(team, and(eq(teamMember.teamId, team.id), eq(teamMember.orgId, team.orgId)))
          .where(and(eq(teamMember.orgId, orgId), eq(teamMember.memberId, memberId)));
        return rows.map((r) => toTeam(r.team));
      });
    },

    async listMembersInTeam(orgId, teamId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select({ member })
          .from(teamMember)
          .innerJoin(member, and(eq(teamMember.memberId, member.id), eq(teamMember.orgId, member.orgId)))
          .where(and(eq(teamMember.orgId, orgId), eq(teamMember.teamId, teamId)));
        return rows.map((r) => toMember(r.member));
      });
    },

    async upsertExternalAccountLink(input) {
      return database.withOrg(input.orgId, async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${input.orgId + ':membership'},0))`);
        if (input.memberId && input.status === 'linked')
          await checkBinding(tx, input.orgId, input.provider, input.memberId, input.externalUserId);
        const [existing] = await tx
          .select()
          .from(externalAccountLink)
          .where(
            and(
              eq(externalAccountLink.orgId, input.orgId),
              eq(externalAccountLink.provider, input.provider),
              eq(externalAccountLink.externalUserId, input.externalUserId),
            ),
          );
        if (existing) {
          if (existing.status === 'linked' && (existing.memberId !== input.memberId || input.status !== 'linked'))
            throw new FasrunError(ErrorCodes.CONFLICT, '外部账号已绑定');
          const [updated] = await tx
            .update(externalAccountLink)
            .set({
              memberId: input.memberId,
              externalUsername: input.externalUsername ?? existing.externalUsername,
              status: input.status,
              updatedAt: new Date(),
              version: existing.version + 1,
            })
            .where(and(eq(externalAccountLink.orgId, input.orgId), eq(externalAccountLink.id, existing.id)))
            .returning();
          return toLink(updated!);
        }
        const [inserted] = await tx
          .insert(externalAccountLink)
          .values({
            id: newId('eal'),
            orgId: input.orgId,
            memberId: input.memberId,
            provider: input.provider,
            externalUserId: input.externalUserId,
            externalUsername: input.externalUsername ?? null,
            status: input.status,
            createdBy: input.createdBy,
          })
          .returning();
        return toLink(inserted!);
      });
    },

    async findExternalAccountLink(orgId, provider, externalUserId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(externalAccountLink)
          .where(
            and(
              eq(externalAccountLink.orgId, orgId),
              eq(externalAccountLink.provider, provider),
              eq(externalAccountLink.externalUserId, externalUserId),
            ),
          );
        return row ? toLink(row) : undefined;
      });
    },

    async getExternalAccountLinkById(orgId, linkId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(externalAccountLink)
          .where(and(eq(externalAccountLink.orgId, orgId), eq(externalAccountLink.id, linkId)));
        return row ? toLink(row) : undefined;
      });
    },

    async listExternalAccountLinksForMember(orgId, memberId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(externalAccountLink)
          .where(and(eq(externalAccountLink.orgId, orgId), eq(externalAccountLink.memberId, memberId)));
        return rows.map(toLink);
      });
    },

    async listPendingExternalAccountLinks(orgId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(externalAccountLink)
          .where(and(eq(externalAccountLink.orgId, orgId), eq(externalAccountLink.status, 'pending_confirmation')));
        return rows.map(toLink);
      });
    },

    async restorePendingLink(link) {
      const t = externalAccountLink;
      await database.withOrg(link.orgId, (tx) =>
        tx
          .update(t)
          .set({ status: 'pending_confirmation', memberId: null, updatedAt: new Date(), version: sql`${t.version}+1` })
          .where(and(eq(t.orgId, link.orgId), eq(t.id, link.id), eq(t.status, 'linked'), eq(t.version, link.version))),
      );
    },
    async confirmExternalAccountLink(orgId, linkId, memberId) {
      return database.withOrg(orgId, async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${orgId + ':membership'},0))`);
        const [existing] = await tx
          .select()
          .from(externalAccountLink)
          .where(and(eq(externalAccountLink.orgId, orgId), eq(externalAccountLink.id, linkId)));
        if (!existing) return undefined;
        if (existing.status !== 'pending_confirmation') throw new FasrunError(ErrorCodes.CONFLICT, '外部账号已处理');
        await checkBinding(tx, orgId, existing.provider, memberId, existing.externalUserId);
        const [updated] = await tx
          .update(externalAccountLink)
          .set({
            memberId,
            status: 'linked',
            updatedAt: new Date(),
            version: existing.version + 1,
          })
          .where(
            and(
              eq(externalAccountLink.orgId, orgId),
              eq(externalAccountLink.id, linkId),
              eq(externalAccountLink.status, 'pending_confirmation'),
            ),
          )
          .returning();
        if (!updated) throw new FasrunError(ErrorCodes.CONFLICT, '外部账号已处理');
        return updated ? toLink(updated) : undefined;
      });
    },

    async createLocalAdmin(input) {
      return database.withOrg(PLATFORM_ORG_ID, async (tx) => {
        const [inserted] = await tx
          .insert(localAdminAccount)
          .values({
            id: newId('lad'),
            orgId: PLATFORM_ORG_ID,
            username: input.username,
            passwordHash: input.passwordHash,
            totpSecretEncrypted: input.totpSecretEncrypted,
            createdBy: input.createdBy,
          })
          .returning();
        return {
          id: inserted!.id,
          username: inserted!.username,
          passwordHash: inserted!.passwordHash,
          totpSecretEncrypted: inserted!.totpSecretEncrypted,
          deactivatedAt: inserted!.deactivatedAt ? inserted!.deactivatedAt.toISOString() : null,
        };
      });
    },

    async findByUsername(username) {
      return database.withOrg(PLATFORM_ORG_ID, async (tx) => {
        const [row] = await tx
          .select()
          .from(localAdminAccount)
          .where(and(eq(localAdminAccount.orgId, PLATFORM_ORG_ID), eq(localAdminAccount.username, username)));
        if (!row) return undefined;
        return {
          id: row.id,
          username: row.username,
          passwordHash: row.passwordHash,
          totpSecretEncrypted: row.totpSecretEncrypted,
          deactivatedAt: row.deactivatedAt ? row.deactivatedAt.toISOString() : null,
        };
      });
    },
  };
}
