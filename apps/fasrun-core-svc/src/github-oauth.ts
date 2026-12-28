import { randomBytes } from 'node:crypto';
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  memberOAuthStore,
  githubAuthRequired,
  sealedGrant,
  type githubClient,
  type SealedGrant,
} from '@fasrun/plugin-connect-backend';
import { bindGithubOAuth, createIdentityDirectoryRepository } from '@fasrun/plugin-identity-backend';
import { withOrganizationLock } from '@fasrun/plugin-knowledge-backend';
import type { FastifyInstance } from 'fastify';

const canRefresh = (g: SealedGrant) => g.refreshExpiresAt !== null && Date.parse(g.refreshExpiresAt) > Date.now();
type Target = { repo: string; id: string; prNumber: number; expectedHeadSha: string };
export function registerGithubOAuth(
  server: FastifyInstance,
  database: OrgScopedDatabaseService,
  github: ReturnType<typeof githubClient>,
  audit: AuditService,
) {
  const base = '/api/connect/v1/me/github-oauth';
  const enabled = async (org: string, member: string) =>
    (await github<{ enabled: boolean }>(org, member, { action: 'oauthStatus' })).enabled === true;
  function locked<T>(
    orgId: string,
    memberId: string,
    fn: (store: ReturnType<typeof memberOAuthStore>, identity: OrgScopedDatabaseService) => Promise<T>,
  ) {
    return withOrganizationLock(database, orgId, 'member-oauth:' + memberId, (db) =>
      fn(memberOAuthStore(db('connect'), orgId, memberId), db('identity')),
    );
  }
  async function bound(identity: OrgScopedDatabaseService, org: string, member: string, id: string) {
    const directory = createIdentityDirectoryRepository(identity);
    if ((await directory.getMemberById(org, member))?.deactivatedAt !== null) return false;
    return (await directory.listExternalAccountLinksForMember(org, member)).some(
      (l) => l.provider === 'github' && l.status === 'linked' && l.externalUserId === id,
    );
  }
  for (const action of ['status', 'start', 'callback', 'revoke'] as const) {
    server.route({
      method: action === 'revoke' ? 'DELETE' : action === 'start' ? 'POST' : 'GET',
      url: base + (action === 'revoke' ? '' : '/' + action),
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: {
            readOnly: action === 'status',
            destructive: action === 'revoke',
            idempotent: action === 'revoke' || action === 'status',
          },
          summary: 'Manage personal GitHub approval: ' + action,
        },
      },
      handler: async (req, reply) => {
        reply.header('cache-control', 'no-store').header('referrer-policy', 'no-referrer');
        const principal = req.fasrunPrincipal;
        if (!principal?.memberId || principal.kind !== 'member' || principal.scopes) return reply.code(403).send();
        const { orgId, memberId } = principal;
        const actor = { orgId, actorId: memberId, requestId: req.id };
        if (action === 'revoke') {
          await locked(orgId, memberId, (store) => store.revoke());
          await audit.record(actor, 'connect.member_oauth.revoked', { provider: 'github' });
          return { revoked: true };
        }
        if (action === 'status') {
          const configured = await enabled(orgId, memberId).catch(() => false);
          const grant = await memberOAuthStore(database, orgId, memberId).read();
          const expired = !!grant?.tokenExpiresAt && Date.parse(grant.tokenExpiresAt) <= Date.now();
          const authorized =
            configured &&
            !!grant &&
            (!expired || canRefresh(grant)) &&
            (await locked(orgId, memberId, (_, identity) => bound(identity, orgId, memberId, grant.externalId)));
          return { enabled: configured, authorized, expired, externalUsername: grant?.externalUsername ?? null };
        }
        if (action === 'start') {
          const state = randomBytes(32).toString('base64url');
          const { url } = await github<{ url: string }>(orgId, memberId, { action: 'oauthStart', state });
          if (!url.startsWith('https://github.com/login/oauth/authorize?')) return reply.code(502).send();
          await locked(orgId, memberId, (store) => store.start(state));
          return { url };
        }
        const { state, code } = req.query as Record<string, unknown>;
        const grant = await locked(orgId, memberId, async (store, identity) => {
          if (typeof state !== 'string' || !/^[\w-]{43}$/.test(state) || !(await store.consume(state)))
            return 'invalid';
          if (typeof code !== 'string' || !/^[\w.-]{1,512}$/.test(code)) return 'invalid';
          const result = await github(orgId, memberId, { action: 'oauthExchange', state, code })
            .then((data) => sealedGrant.parse(data))
            .catch(() => null);
          if (!result) return 'failed';
          if (!(await bindGithubOAuth(identity, orgId, memberId, result.externalId, result.externalUsername)))
            return 'conflict';
          await store.save(result);
          return result;
        });
        if (grant === 'invalid') return reply.code(403).send({ detail: '授权请求无效或已过期，请重新发起。' });
        if (grant === 'failed') return reply.code(502).send({ detail: 'GitHub 授权失败，请重新发起。' });
        if (grant === 'conflict')
          return reply.code(409).send({ detail: 'GitHub 身份与既有账号关联冲突，请检查绑定。' });
        await audit.record(actor, 'connect.member_oauth.connected', {
          provider: 'github',
          externalUserId: grant.externalId,
        });
        return { authorized: true, externalUsername: grant.externalUsername };
      },
    });
  }
  return async (orgId: string, memberId: string, excluded: string[], target: Target) => {
    if (!(await enabled(orgId, memberId))) return;
    if (excluded.includes(memberId)) throw new FasrunError(ErrorCodes.FORBIDDEN, '触发人不能使用 GitHub 自批');
    const result = await locked(orgId, memberId, async (store, identity) => {
      let grant = await store.read();
      if (!grant || !(await bound(identity, orgId, memberId, grant.externalId))) throw githubAuthRequired();
      const expectedExternalUserId = grant.externalId;
      if (excluded.includes(expectedExternalUserId) || excluded.includes(grant.externalUsername.toLowerCase()))
        throw new FasrunError(ErrorCodes.FORBIDDEN, 'GitHub 评审人须独立于触发人和 PR 作者');
      try {
        if (
          grant.tokenExpiresAt &&
          Date.parse(grant.tokenExpiresAt) < Date.now() + 60000 &&
          (!grant.refreshExpiresAt || canRefresh(grant))
        ) {
          grant = sealedGrant.parse(
            await github(orgId, memberId, { action: 'oauthRefresh', expectedExternalUserId, envelope: grant.envelope }),
          );
          if (grant.externalId !== expectedExternalUserId) throw githubAuthRequired();
          await store.save(grant);
        }
        const review = await github<{ approved: boolean }>(orgId, memberId, {
          action: 'approvePr',
          ...target,
          expectedExternalUserId,
          envelope: grant.envelope,
        });
        if (review.approved !== true) throw githubAuthRequired();
        return { id: expectedExternalUserId };
      } catch (error) {
        // Keep a rotated refresh token even if review or the subsequent merge fails.
        if (error instanceof FasrunError && error.details.problemCode === 'connect.github_user_auth_required')
          await store.revoke();
        return { error };
      }
    });
    if ('error' in result) throw result.error;
    return result.id;
  };
}
