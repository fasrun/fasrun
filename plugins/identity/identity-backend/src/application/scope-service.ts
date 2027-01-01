// Multi-org/team scope switcher metadata service and per-request withOrg scope guard (SF-7 T002, D-2, R-identity-006.S2, TC-PRF-002).
import type { AuditService, AuthenticatedPrincipal, AuthService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, isId, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import {
  isAdminConsoleRole,
  isPlatformRole,
  TEAM_SERVICE_SCOPES,
  type AccessibleScopesResponse,
  type BuiltInRoleCode,
  type Member,
  type ResolvedRequestScope,
  type ScopeOrganizationEntry,
  type ScopeTeamEntry,
} from '@fasrun/plugin-identity-common';
import type { ScopeService } from '@fasrun/plugin-identity-node';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { IdentityDirectoryRepository } from '../infrastructure/directory-repository.js';
import type { RbacRepository } from '../infrastructure/rbac-repository.js';

export const FASRUN_ORG_HEADER = 'x-fasrun-org-id';
export const FASRUN_TEAM_HEADER = 'x-fasrun-team-id';

declare module 'fastify' {
  interface FastifyRequest {
    fasrunScope?: ResolvedRequestScope;
  }
}

export interface CreateScopeServiceOptions {
  readonly directoryRepository: IdentityDirectoryRepository;
  readonly rbacRepository: RbacRepository;
  readonly audit: AuditService;
  /** Supplies candidate org IDs to inspect per-org via isolated `withOrg(orgId)` transactions. */
  readonly listCandidateOrgIds?: () => Promise<readonly string[]> | readonly string[];
}

function uniqueSortedRoles(roles: Iterable<BuiltInRoleCode>): readonly BuiltInRoleCode[] {
  return [...new Set(roles)].sort();
}

async function resolveMemberInOrg(
  directoryRepository: IdentityDirectoryRepository,
  orgId: string,
  principalId: string,
  externalSubject?: string,
): Promise<Member | undefined> {
  if (isId('mem', principalId)) {
    const byId = await directoryRepository.getMemberById(orgId, principalId);
    if (byId && byId.deactivatedAt === null) return byId;
  }
  if (externalSubject) {
    const bySubject = await directoryRepository.findMemberBySubject(orgId, externalSubject);
    if (bySubject && bySubject.deactivatedAt === null) return bySubject;
  }
  const byPrincipalSubject = await directoryRepository.findMemberBySubject(orgId, principalId);
  if (byPrincipalSubject && byPrincipalSubject.deactivatedAt === null) return byPrincipalSubject;
  return undefined;
}

export function createScopeService(options: CreateScopeServiceOptions): ScopeService {
  async function inferExternalSubject(
    orgId: string | undefined,
    principalId: string,
    explicitSubject?: string,
  ): Promise<string | undefined> {
    if (explicitSubject) return explicitSubject;
    if (orgId && isId('org', orgId) && isId('mem', principalId)) {
      const current = await options.directoryRepository.getMemberById(orgId, principalId);
      if (current?.externalSubject) return current.externalSubject;
    }
    return undefined;
  }

  async function scopedAssignments(orgId: string, memberId: string) {
    return (await options.rbacRepository.listActiveRoleAssignments(orgId, memberId)).filter((a) => {
      if (a.scopeType === 'platform' || a.roleCode === 'platform_admin' || a.roleCode === 'platform_auditor')
        return (
          orgId === PLATFORM_ORG_ID &&
          a.scopeType === 'platform' &&
          a.scopeRefId === PLATFORM_ORG_ID &&
          isPlatformRole(a.roleCode)
        );
      return a.scopeType !== 'organization' || a.scopeRefId === orgId;
    });
  }
  return {
    async listAccessibleScopes(input): Promise<AccessibleScopesResponse> {
      const discovered = (await options.listCandidateOrgIds?.()) ?? [];
      const candidateSet = new Set<string>();
      for (const candidate of [input.currentOrgId, ...(input.candidateOrgIds ?? []), ...discovered]) {
        if (candidate && isId('org', candidate)) candidateSet.add(candidate);
      }

      const effectiveSubject = await inferExternalSubject(input.currentOrgId, input.principalId, input.externalSubject);

      const workbenchScopes: ScopeOrganizationEntry[] = [];
      const adminScopes: ScopeOrganizationEntry[] = [];

      for (const orgId of candidateSet) {
        const org = await options.directoryRepository.getOrganization(orgId);
        if (!org || org.deactivatedAt !== null || org.archivedAt !== null) continue;

        const memberRecord = await resolveMemberInOrg(
          options.directoryRepository,
          orgId,
          input.principalId,
          effectiveSubject,
        );
        if (!memberRecord) continue;

        const assignments = await scopedAssignments(orgId, memberRecord.id);
        if (assignments.length === 0) continue;

        const orgLevelRoles = uniqueSortedRoles(
          assignments
            .filter((a) => a.scopeType === 'organization' || a.scopeType === 'platform')
            .map((a) => a.roleCode),
        );

        // Log access alone must not add any team to the member's workbench.
        const orgTeamAccess = orgLevelRoles.includes('org_admin');
        const teamRoleMap = new Map<string, Set<BuiltInRoleCode>>();
        for (const a of assignments) {
          if (a.scopeType === 'team') {
            const set = teamRoleMap.get(a.scopeRefId) ?? new Set<BuiltInRoleCode>();
            set.add(a.roleCode);
            teamRoleMap.set(a.scopeRefId, set);
          }
        }

        const [allTeams, memberTeams] = await Promise.all([
          options.directoryRepository.listTeams(orgId),
          options.directoryRepository.listTeamsForMember(orgId, memberRecord.id),
        ]);
        const activeTeams = allTeams.filter((t) => t.deactivatedAt === null);
        const memberTeamIds = new Set(memberTeams.filter((t) => t.deactivatedAt === null).map((t) => t.id));

        const workbenchTeams: ScopeTeamEntry[] = [];
        const adminTeams: ScopeTeamEntry[] = [];

        for (const teamRecord of activeTeams) {
          const directTeamRoles = teamRoleMap.get(teamRecord.id);
          const hasAccessToTeam = orgTeamAccess || memberTeamIds.has(teamRecord.id);
          if (!hasAccessToTeam) {
            const management = orgLevelRoles.filter(
              (role) => role === 'operator' || role === 'budget_admin' || role === 'org_auditor',
            );
            if (management.length)
              adminTeams.push({
                teamId: teamRecord.id,
                name: teamRecord.name,
                slug: teamRecord.slug,
                logoVersion: teamRecord.logoVersion ?? null,
                roles: management,
              });
            continue;
          }

          const combinedTeamRoles = uniqueSortedRoles([...orgLevelRoles, ...(directTeamRoles ?? [])]);
          if (combinedTeamRoles.length === 0) continue;

          workbenchTeams.push({
            teamId: teamRecord.id,
            name: teamRecord.name,
            slug: teamRecord.slug,
            logoVersion: teamRecord.logoVersion ?? null,
            roles: combinedTeamRoles,
          });

          const teamAdminRoles = combinedTeamRoles.filter(
            (role) =>
              isAdminConsoleRole(role) &&
              (role !== 'team_lead' || (memberTeamIds.has(teamRecord.id) && directTeamRoles?.has(role))),
          );
          if (teamAdminRoles.length > 0) {
            adminTeams.push({
              teamId: teamRecord.id,
              name: teamRecord.name,
              slug: teamRecord.slug,
              logoVersion: teamRecord.logoVersion ?? null,
              roles: teamAdminRoles,
            });
          }
        }

        workbenchScopes.push({
          orgId: org.id,
          ...(org.watermarkEnabled ? { watermarkEnabled: true, watermark: org.watermark } : {}),
          ...(org.memberSecurity ? { memberSecurity: org.memberSecurity } : {}),
          name: org.name,
          slug: org.slug,
          timezone: org.timezone ?? 'Asia/Shanghai',
          logoVersion: org.logoVersion ?? null,
          memberId: memberRecord.id,
          memberName: memberRecord.name,
          orgRoles: orgLevelRoles,
          allTeamsOption: orgTeamAccess || workbenchTeams.length > 1,
          teams: workbenchTeams,
        });

        const orgAdminRoles = orgLevelRoles.filter(isAdminConsoleRole);
        if (orgAdminRoles.length > 0 || adminTeams.length > 0) {
          adminScopes.push({
            orgId: org.id,
            ...(org.watermarkEnabled ? { watermarkEnabled: true, watermark: org.watermark } : {}),
            ...(org.memberSecurity ? { memberSecurity: org.memberSecurity } : {}),
            name: org.name,
            slug: org.slug,
            timezone: org.timezone ?? 'Asia/Shanghai',
            logoVersion: org.logoVersion ?? null,
            memberId: memberRecord.id,
            memberName: memberRecord.name,
            orgRoles: orgAdminRoles,
            allTeamsOption: orgAdminRoles.length > 0,
            teams: adminTeams,
          });
        }
      }

      return {
        currentOrgId: input.currentOrgId,
        currentTeamId: input.currentTeamId ?? null,
        workbenchScopes,
        adminScopes,
      };
    },

    async resolveRequestScope(input): Promise<ResolvedRequestScope> {
      if (!isId('org', input.targetOrgId)) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, `Invalid target organization id "${input.targetOrgId}"`, {
          targetOrgId: input.targetOrgId,
          problemCode: 'identity.invalid_scope_org',
        });
      }

      const org = await options.directoryRepository.getOrganization(input.targetOrgId);
      if (!org || org.deactivatedAt !== null || org.archivedAt !== null)
        throw new FasrunError(ErrorCodes.FORBIDDEN, 'Organization inactive', {
          problemCode: 'identity.organization_inactive',
        });
      const service = input.serviceScope;
      if (service) {
        const teamId = service.scopeType === 'team' ? service.scopeRefId : (input.targetTeamId ?? null);
        if (
          input.sourceOrgId !== input.targetOrgId ||
          (service.scopeType === 'organization' && service.scopeRefId !== input.targetOrgId) ||
          (input.targetTeamId && input.targetTeamId !== teamId) ||
          (teamId &&
            !(await options.directoryRepository.listTeams(input.targetOrgId)).some(
              (t) => t.id === teamId && !t.deactivatedAt,
            ))
        )
          throw new FasrunError(ErrorCodes.FORBIDDEN, 'Invalid service account scope', {
            problemCode: 'identity.scope_forbidden',
          });
        return { orgId: input.targetOrgId, memberId: input.principalId, roles: [], teamId };
      }
      const effectiveSubject = await inferExternalSubject(input.sourceOrgId, input.principalId, input.externalSubject);

      const memberRecord = await resolveMemberInOrg(
        options.directoryRepository,
        input.targetOrgId,
        input.principalId,
        effectiveSubject,
      );
      if (!memberRecord) {
        await options.audit.record(
          { orgId: PLATFORM_ORG_ID, actorId: input.principalId, requestId: input.requestId },
          'identity.scope_switch_denied',
          { targetOrgId: input.targetOrgId, reason: 'member_not_in_org' },
        );
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          `Caller has no active membership in organization "${input.targetOrgId}"`,
          { targetOrgId: input.targetOrgId, problemCode: 'identity.scope_forbidden' },
        );
      }

      const assignments = await scopedAssignments(input.targetOrgId, memberRecord.id);
      if (assignments.length === 0) {
        await options.audit.record(
          { orgId: input.targetOrgId, actorId: memberRecord.id, requestId: input.requestId },
          'identity.scope_switch_denied',
          { targetOrgId: input.targetOrgId, reason: 'no_active_roles' },
        );
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          `Caller has no active roles in organization "${input.targetOrgId}"`,
          { targetOrgId: input.targetOrgId, problemCode: 'identity.scope_forbidden' },
        );
      }

      let resolvedTeamId: string | null = null;
      if (input.targetTeamId) {
        if (!isId('tem', input.targetTeamId)) {
          throw new FasrunError(ErrorCodes.VALIDATION_FAILED, `Invalid target team id "${input.targetTeamId}"`, {
            targetTeamId: input.targetTeamId,
            problemCode: 'identity.invalid_scope_team',
          });
        }
        const teams = await options.directoryRepository.listTeams(input.targetOrgId);
        const targetTeam = teams.find((t) => t.id === input.targetTeamId && t.deactivatedAt === null);
        const allowed =
          targetTeam &&
          (assignments.some(
            (a) =>
              a.scopeType === 'organization' &&
              a.scopeRefId === input.targetOrgId &&
              ['org_admin', 'budget_admin', 'operator'].includes(a.roleCode),
          ) ||
            (await options.directoryRepository.listTeamsForMember(input.targetOrgId, memberRecord.id)).some(
              (t) => t.id === targetTeam.id,
            ));
        if (!targetTeam || !allowed) {
          await options.audit.record(
            { orgId: input.targetOrgId, actorId: memberRecord.id, requestId: input.requestId },
            'identity.scope_switch_denied',
            { targetOrgId: input.targetOrgId, targetTeamId: input.targetTeamId, reason: 'team_not_accessible' },
          );
          throw new FasrunError(ErrorCodes.FORBIDDEN, 'No access to requested team', {
            targetOrgId: input.targetOrgId,
            targetTeamId: input.targetTeamId,
            problemCode: 'identity.scope_forbidden',
          });
        }
        resolvedTeamId = targetTeam.id;
      }

      const roles = uniqueSortedRoles(assignments.map((a) => a.roleCode));
      return {
        orgId: input.targetOrgId,
        memberId: memberRecord.id,
        teamId: resolvedTeamId,
        roles,
      };
    },
  };
}

function checkCredentialOrg(principal: AuthenticatedPrincipal, orgId: string) {
  if (
    orgId !== principal.orgId &&
    (principal.kind === 'service' || (principal.credentialKind && principal.credentialKind !== 'oidc'))
  )
    throw new FasrunError(ErrorCodes.FORBIDDEN, 'Credential is bound to a single organization', {
      problemCode: 'identity.credential_org_bound',
    });
}

function readSingleHeader(request: FastifyRequest, name: string): string | undefined {
  const raw = request.headers[name];
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (Array.isArray(raw) && raw[0]) {
    const trimmed = raw[0].trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  return undefined;
}

/**
 * Installs a Fastify `preHandler` hook that verifies `X-Fasrun-Org-Id` / `X-Fasrun-Team-Id` headers per request
 * against `scopeService` so every request enters its own verified `withOrg(orgId)` context and never reuses
 * a previous request's organization context (R-identity-006.S2).
 */
export function installRequestScopeHook(server: FastifyInstance, scopeService: ScopeService): void {
  server.addHook('preHandler', async (request: FastifyRequest) => {
    const principal = request.fasrunPrincipal;
    if (!principal) return;

    const requestedOrgId = readSingleHeader(request, FASRUN_ORG_HEADER);
    const requestedTeamId = readSingleHeader(request, FASRUN_TEAM_HEADER);
    if (!requestedOrgId && !requestedTeamId && !principal.serviceScope) return;

    const targetOrgId = requestedOrgId ?? principal.orgId;
    checkCredentialOrg(principal, targetOrgId);
    const resolved = await scopeService.resolveRequestScope({
      principalId: principal.principalId,
      sourceOrgId: principal.orgId,
      ...(principal.serviceScope ? { serviceScope: principal.serviceScope } : {}),
      targetOrgId,
      ...(requestedTeamId ? { targetTeamId: requestedTeamId } : {}),
      requestId: String(request.id),
    });

    request.fasrunScope = resolved;
    request.fasrunPrincipal = {
      ...principal,
      orgId: resolved.orgId,
      principalId: resolved.memberId,
      memberId: resolved.memberId,
    };
  });
}

function extractBearer(request: FastifyRequest): string | undefined {
  const header = request.headers.authorization;
  if (!header) return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim();
}

/**
 * Installs a combined authentication, per-request `X-Fasrun-Org-Id`/`X-Fasrun-Team-Id` scope verification,
 * and RBAC authorization guard so switching organizations always re-enters `withOrg(targetOrgId)` and evaluates
 * permissions in the switched organization (R-identity-006.S2).
 */
export function installScopeAwareAuthGuard(
  server: FastifyInstance,
  deps: {
    readonly auth: AuthService;
    readonly scopeService: ScopeService;
    readonly onPrincipalResolved?: (principal: AuthenticatedPrincipal, token: string) => void | Promise<void>;
  },
): void {
  server.addHook('preHandler', async (request: FastifyRequest) => {
    const decl = request.routeOptions.config?.fasrunAuth;
    if (!decl || decl.permission === 'public') return;

    const token = extractBearer(request);
    if (!token) {
      throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Missing Bearer authentication token', {
        problemCode: 'identity.missing_token',
      });
    }

    const requestedOrgId = readSingleHeader(request, FASRUN_ORG_HEADER);
    let principal = await deps.auth.authenticate(token, {
      discoverMembership: !!requestedOrgId || request.routeOptions.url?.endsWith('/me/scopes') === true,
    });
    const requestedTeamId = readSingleHeader(request, FASRUN_TEAM_HEADER);

    if (requestedOrgId || requestedTeamId || principal.serviceScope) {
      const targetOrgId = requestedOrgId ?? principal.orgId;
      checkCredentialOrg(principal, targetOrgId);
      const resolved = await deps.scopeService.resolveRequestScope({
        principalId: principal.principalId,
        sourceOrgId: principal.orgId,
        ...(principal.serviceScope ? { serviceScope: principal.serviceScope } : {}),
        targetOrgId,
        ...(requestedTeamId ? { targetTeamId: requestedTeamId } : {}),
        requestId: String(request.id),
      });
      request.fasrunScope = resolved;
      principal = {
        ...principal,
        orgId: resolved.orgId,
        principalId: resolved.memberId,
        memberId: resolved.memberId,
      };
    }

    request.fasrunPrincipal = principal;
    if (
      principal.serviceScope?.scopeType === 'team' &&
      decl.permission !== 'authenticated' &&
      !TEAM_SERVICE_SCOPES.has(decl.permission)
    )
      throw new FasrunError(ErrorCodes.FORBIDDEN, '团队服务账号不可操作组织资源', {
        problemCode: 'identity.scope_forbidden',
      });
    await deps.onPrincipalResolved?.(principal, token);

    if (deps.auth.authorize) {
      const decision = await deps.auth.authorize({
        principal,
        permission: decl.permission,
        scopeType: request.fasrunScope?.teamId ? 'team' : 'organization',
        scopeId: request.fasrunScope?.teamId ?? principal.orgId,
      });
      if (!decision.allowed) {
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          decision.reason ?? `Missing required permission "${decl.permission}"`,
          {
            permission: decl.permission,
            ...(decision.matchedRule ? { matchedRule: decision.matchedRule } : {}),
            problemCode: 'identity.forbidden',
          },
        );
      }
    }
  });
}
