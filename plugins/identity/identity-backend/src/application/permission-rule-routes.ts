import { ErrorCodes, FasrunError, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import {
  BUILT_IN_ROLE_CODES,
  BUILT_IN_PERMISSION_MATRIX,
  APPROVAL_PERMISSIONS,
  PLATFORM_ONLY_PERMISSIONS,
  type BuiltInRoleCode,
} from '@fasrun/plugin-identity-common';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { invitationStore, invitationTransaction } from '../infrastructure/invitation-repository.js';
import { isRestrictedCredential } from './credential-policy.js';
import { approvalRoles } from './rbac-evaluator.js';
import { checkApprovers } from './team-exit.js';
import { denied } from './invitation-service.js';
import type { MembershipRoutes } from './membership-routes.js';

const changes = z
  .object({ grantedRoles: z.array(z.enum(BUILT_IN_ROLE_CODES)).max(BUILT_IN_ROLE_CODES.length), enabled: z.boolean() })
  .strict();
function constraints(permission: string) {
  const lockReason =
    PLATFORM_ONLY_PERMISSIONS.has(permission) || permission.startsWith('platform.')
      ? '平台权限仅由平台管理'
      : permission === 'machine.own'
        ? '由节点所有权决定'
        : null;
  const requiredRoles: BuiltInRoleCode[] = ['audit.view', 'audit.read'].includes(permission)
    ? ['org_admin', 'org_auditor', 'security_admin']
    : ['member.manage', 'org.manage', 'permission_rule.manage'].includes(permission)
      ? ['org_admin']
      : [];
  const allowedRoles = BUILT_IN_ROLE_CODES.filter(
    (role) =>
      !role.startsWith('platform_') &&
      role !== 'machine_owner' &&
      !(APPROVAL_PERMISSIONS.has(permission) && role === 'viewer'),
  );
  return { locked: !!lockReason, lockReason, requiredRoles, allowedRoles };
}
export function permissionRuleRoutes(
  server: FastifyInstance,
  prefix: string,
  options: MembershipRoutes,
  sendError: (reply: FastifyReply, error: unknown) => FastifyReply,
) {
  for (const method of ['GET', 'PUT', 'POST'] as const) {
    const read = method === 'GET';
    server.route({
      method,
      url: prefix + '/permission-rules' + (read ? '' : method === 'PUT' ? '/:ruleKey' : '/:ruleKey/reset'),
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: read, destructive: !read, idempotent: true },
          summary: '组织权限矩阵',
        },
      },
      async handler(request, reply) {
        try {
          const p = request.fasrunPrincipal;
          if (
            !p ||
            p.kind !== 'member' ||
            !p.memberId ||
            p.serviceScope ||
            isRestrictedCredential(p) ||
            p.orgId === PLATFORM_ORG_ID
          )
            denied();
          const { orgId, memberId: actorId } = p;
          let previousApprovers: string[] = [];
          const run = async (store: ReturnType<typeof invitationStore>) => {
            const { roles, directory } = store;
            const member = await directory.getMemberById(orgId, actorId);
            if (!member || member.deactivatedAt) denied();
            const codes = (await roles.listActiveRoleAssignments(orgId, actorId))
              .filter((a) => a.scopeType === 'organization' && a.scopeRefId === orgId)
              .map((a) => a.roleCode);
            const canAdmin = codes.includes('org_admin');
            if (!canAdmin && (!read || !codes.some((c) => c === 'org_auditor' || c === 'security_admin'))) denied();
            if (read) {
              const overrides = new Map(
                (await roles.listOrgPermissionRules(orgId)).filter((r) => r.isCustomized).map((r) => [r.ruleKey, r]),
              );
              return {
                canAdmin,
                items: BUILT_IN_PERMISSION_MATRIX.map((rule) => {
                  const security = constraints(rule.permission);
                  const custom = security.locked ? undefined : overrides.get(rule.ruleKey);
                  return {
                    ...rule,
                    ...security,
                    grantedRoles: custom?.grantedRoles ?? rule.grantedRoles,
                    enabled: custom?.enabled ?? true,
                    isBuiltin: true,
                    isCustomized: !!custom,
                  };
                }),
              };
            }
            const { ruleKey } = z.object({ ruleKey: z.string() }).parse(request.params);
            const rule = BUILT_IN_PERMISSION_MATRIX.find((r) => r.ruleKey === ruleKey);
            if (!rule) throw new FasrunError(ErrorCodes.NOT_FOUND, '未知权限规则');
            const { locked, requiredRoles, allowedRoles } = constraints(rule.permission);
            if (locked) denied();
            if (rule.permission === 'pr.merge') {
              const previous = approvalRoles(await roles.listOrgPermissionRules(orgId), 'pr.merge');
              previousApprovers = (await roles.listAllActiveRoleAssignments(orgId))
                .filter((r) => previous.has(r.roleCode))
                .map((r) => r.memberId);
            }
            const context = { orgId, actorId, requestId: request.id };
            if (method === 'POST') {
              await roles.resetPermissionRule!(orgId, ruleKey);
              await options.audit.record(context, 'identity.permission_rule_reset', { ruleKey });
            } else {
              const { grantedRoles, enabled } = changes.parse(request.body);
              if (
                grantedRoles.some((code) => !allowedRoles.includes(code)) ||
                requiredRoles.some((c) => !enabled || !grantedRoles.includes(c))
              )
                throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '禁止授予此角色或移除必要治理权限');
              const values = { grantedRoles: [...new Set(grantedRoles)], enabled };
              await roles.upsertPermissionRule({
                orgId,
                ruleKey,
                permission: rule.permission,
                ...values,
                dynamicDomains: rule.dynamicDomains,
                additionalCheck: rule.additionalCheck ?? null,
                createdBy: actorId,
              });
              await options.audit.record(context, 'identity.permission_rule_updated', { ruleKey, ...values });
            }
            return { ruleKey };
          };
          const result = await (read
            ? run(invitationStore(options.database, orgId))
            : invitationTransaction(options.database, orgId, run));
          await checkApprovers(options, orgId, previousApprovers);
          return result;
        } catch (e) {
          return sendError(reply, e);
        }
      },
    });
  }
}
