import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
interface Profile {
  email: string;
  name: string;
  orgId: string;
  orgName: string;
  orgSlug: string;
  memberId: string;
  teamId?: string;
  teamName?: string;
  roleCode: string;
}
interface User {
  id: string;
  email: string;
  enabled: boolean;
  emailVerified?: boolean;
  attributes?: Record<string, string[]>;
}
export type KeycloakAdminClient = ReturnType<typeof createKeycloakAdminClient>;
export function createKeycloakAdminClient(issuer: string, clientId: string, secret: string, send = fetch) {
  const base = issuer.replace(/\/+$/, '');
  const users = base.replace(/\/realms\/([^/]+)$/, '/admin/realms/$1') + '/users';
  const fail = () => new FasrunError(ErrorCodes.CONFLICT, 'Keycloak 同步失败，请检查服务账号权限与关联状态');
  let cached: { token: string; until: number } | undefined;
  let inFlight: Promise<string> | undefined;
  async function issue() {
    const response = await send(base + '/protocol/openid-connect/token', {
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId, client_secret: secret }),
    });
    if (!response.ok) throw fail();
    const { access_token: token, expires_in: ttl } = (await response.json()) as {
      access_token: string;
      expires_in: number;
    };
    if (!token) throw fail();
    cached = { token, until: Date.now() + 1000 * (ttl - 30) };
    return token;
  }
  async function call(path: string, method = 'GET', body?: unknown) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const token =
        cached && cached.until > Date.now()
          ? cached.token
          : await (inFlight ??= issue().finally(() => {
              inFlight = undefined;
            }));
      const result = await send(users + path, {
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
        method,
        headers: { Authorization: 'Bearer ' + token, 'content-type': 'application/json' },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      if (result.ok) return result;
      await result.body?.cancel();
      if (result.status !== 401) throw fail();
      if (cached?.token === token) cached = undefined;
    }
    throw fail();
  }
  const user = (id: string) => '/' + encodeURIComponent(id);
  async function representation(id: string) {
    const current = (await (await call(user(id))).json()) as User;
    if (current.id !== id) throw fail();
    return current;
  }
  function orgs(current: User) {
    return new Set([...(current.attributes?.org_id ?? []), ...(current.attributes?.org_ids ?? [])]);
  }
  function checkTenant(current: User, org: string, verified = false) {
    if (current.attributes?.roles?.some((r) => r.startsWith('platform_')) || (!verified && !orgs(current).has(org)))
      throw fail();
  }
  async function enableUser(id: string, orgId?: string, verified = false) {
    const current = await representation(id);
    if (orgId) checkTenant(current, orgId, verified);
    if (current.enabled && (!orgId || current.attributes?.org_ids?.includes(orgId))) return;
    await call(user(id), 'PUT', {
      ...current,
      enabled: true,
      ...(orgId ? { attributes: { ...current.attributes, org_ids: [...orgs(current).add(orgId)] } } : {}),
    });
  }
  return {
    async syncProfile(id: string, orgId: string, email: string, name: string) {
      const current = await representation(id);
      checkTenant(current, orgId, true);
      if (
        current.email.toLowerCase() === email &&
        current.attributes?.org_ids?.includes(orgId) &&
        (current as User & { firstName?: string }).firstName === name
      )
        return;
      await call(user(id), 'PUT', {
        ...current,
        email,
        firstName: name,
        ...(current.email.toLowerCase() !== email ? { emailVerified: false } : {}),
        attributes: { ...current.attributes, org_ids: [...orgs(current).add(orgId)] },
      });
    },
    async ensureUser(p: Profile) {
      const email = p.email.trim().toLowerCase();
      async function find() {
        const result = await call('?exact=true&email=' + encodeURIComponent(email));
        const matches = ((await result.json()) as User[]).filter((u) => u.email?.toLowerCase() === email);
        if (matches.length > 1) throw fail();
        return matches[0];
      }
      const attributes = {
        org_id: [p.orgId],
        org_ids: [p.orgId],
        org_name: [p.orgName],
        org_slug: [p.orgSlug],
        member_id: [p.memberId],
        roles: [p.roleCode],
        ...(p.teamId ? { team_id: [p.teamId], team_name: [p.teamName ?? ''] } : {}),
      };
      const found = await find();
      // Email lookup never grants permission to modify a global account.
      if (found) return { id: found.id, created: false };
      const created = await call('', 'POST', {
        username: email,
        email,
        firstName: p.name,
        enabled: true,
        emailVerified: false,
        attributes,
      });
      const id = created.headers.get('location')?.split('/').pop() ?? (await find())?.id;
      if (!id) throw fail();
      return { id, created: true };
    },
    async linkFederatedIdentity(id: string, provider: 'feishu' | 'slack', externalUserId: string, homeOrg?: string) {
      if (homeOrg) {
        const current = await representation(id);
        checkTenant(current, homeOrg);
        if (!current.enabled) throw fail();
      }
      const path = user(id) + '/federated-identity';
      const existing = ((await (await call(path)).json()) as { identityProvider: string; userId: string }[]).find(
        (v) => v.identityProvider === provider,
      );
      if (existing) {
        if (existing.userId !== externalUserId) throw fail();
        return;
      }
      await call(path + '/' + provider, 'POST', {
        identityProvider: provider,
        userId: externalUserId,
        userName: externalUserId,
      });
    },
    async needsInitialSetup(id: string, orgId: string, memberId: string, email: string) {
      const current = await representation(id);
      if (
        !current.enabled ||
        current.emailVerified !== false ||
        current.email.toLowerCase() !== email.toLowerCase() ||
        !orgs(current).has(orgId) ||
        current.attributes?.['member_id']?.[0] !== memberId
      )
        return false;
      const links: unknown = await (await call(user(id) + '/federated-identity')).json();
      return Array.isArray(links) && links.length === 0;
    },
    async sendSetupPasswordEmail(id: string) {
      await call(user(id) + '/execute-actions-email', 'PUT', ['UPDATE_PASSWORD', 'VERIFY_EMAIL']);
    },
    async logoutAndDisableUser(id: string, disableAccount: boolean) {
      if (!disableAccount) return;
      await call(user(id) + '/logout', 'POST');
      const current = await representation(id);
      await call(user(id), 'PUT', { ...current, enabled: false });
    },
    enableUser,
  };
}
