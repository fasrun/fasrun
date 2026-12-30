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
  username?: string;
  id: string;
  email: string;
  enabled: boolean;
  emailVerified?: boolean;
  firstName?: string;
  attributes?: Record<string, string[]>;
}
export type KeycloakAdminClient = ReturnType<typeof createKeycloakAdminClient>;
export function createKeycloakAdminClient(
  issuer: string,
  clientId: string,
  secret: string | { accessToken: string },
  send = fetch,
) {
  const base = issuer.replace(/\/+$/, '');
  const admin = base.replace(/\/realms\/([^/]+)$/, '/admin/realms/$1');
  const fail = () => new FasrunError(ErrorCodes.CONFLICT, 'Keycloak 同步失败，请检查服务账号权限与关联状态');
  let cached: { token: string; until: number } | undefined;
  let inFlight: Promise<string> | undefined;
  async function issue() {
    if (typeof secret !== 'string') return secret.accessToken;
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
  async function call(path: string, method = 'GET', body?: unknown, allowMissing = false, resource = '/users') {
    for (let attempt = 0; attempt < 2; attempt++) {
      const token =
        cached && cached.until > Date.now()
          ? cached.token
          : await (inFlight ??= issue().finally(() => {
              inFlight = undefined;
            }));
      const result = await send(admin + resource + path, {
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
        method,
        headers: { Authorization: 'Bearer ' + token, 'content-type': 'application/json' },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      if (result.ok || (allowMissing && method === 'GET' && result.status === 404)) return result;
      await result.body?.cancel();
      if (result.status !== 401) throw fail();
      if (cached?.token === token) cached = undefined;
    }
    throw fail();
  }
  const user = (id: string) => {
    if (!id || id === '.' || id === '..') throw fail();
    return '/' + encodeURIComponent(id);
  };
  async function representation(id: string) {
    const current = (await (await call(user(id))).json()) as User;
    if (current.id !== id) throw fail();
    return current;
  }
  function orgs(current: User) {
    return new Set([...(current.attributes?.org_id ?? []), ...(current.attributes?.org_ids ?? [])]);
  }
  function checkTenant(current: User, org: string) {
    if (!org || !orgs(current).has(org) || current.attributes?.roles?.some((r) => r.startsWith('platform_')))
      throw fail();
  }
  async function tenantUser(id: string, orgId: string) {
    const current = await representation(id);
    checkTenant(current, orgId);
    return current;
  }
  async function enableUser(id: string, orgId: string) {
    const current = await tenantUser(id, orgId);
    if (!current.enabled) await call(user(id), 'PUT', { ...current, enabled: true });
  }
  return {
    async resetStartupPassword(input: {
      subject: string;
      username: string;
      password: string;
      temporary: boolean;
      memberId: string;
      platformOrgId: string;
      legacyOrgId: string;
    }) {
      // Address only the database-bound subject. A username or email match alone is insufficient.
      const current = await representation(input.subject);
      const attrs = current.attributes;
      if (
        !current.enabled ||
        current.username !== input.username ||
        attrs?.roles?.length !== 1 ||
        attrs.roles[0] !== 'platform_admin' ||
        attrs.org_id?.length !== 1 ||
        attrs.member_id?.length !== 1
      )
        throw fail();
      const target = user(input.subject);
      if (attrs.org_id[0] !== input.platformOrgId || attrs.member_id[0] !== input.memberId) {
        if (
          input.subject === input.memberId ||
          attrs.org_id[0] !== input.legacyOrgId ||
          attrs.member_id[0] !== input.subject
        )
          throw fail();
        await call(target, 'PUT', {
          ...current,
          attributes: {
            ...attrs,
            org_id: [input.platformOrgId],
            org_ids: [input.platformOrgId],
            org_name: ['Fasrun Platform'],
            org_slug: ['fasrun-platform'],
            member_id: [input.memberId],
            team_id: [],
            team_name: [],
          },
        });
      }
      await call(target + '/reset-password', 'PUT', {
        type: 'password',
        value: input.password,
        temporary: input.temporary,
      });
      await call(target + '/logout', 'POST');
      await call(target, 'DELETE', undefined, false, '/attack-detection/brute-force/users');
    },
    async feishuIdentity(this: void, id: string, orgId: string) {
      await tenantUser(id, orgId);
      const links = (await (await call(user(id) + '/federated-identity')).json()) as {
        identityProvider: string;
        userId: string;
      }[];
      return links.find((l) => l.identityProvider === 'feishu')?.userId;
    },
    async validateImportedSubject(this: void, id: string, orgId: string) {
      // An upstream UUID may be a directory-native ID or an existing realm account.
      // Only the pre-import probe tolerates missing accounts. Mutations always require a tenant match.
      if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) return;
      const response = await call(user(id), 'GET', undefined, true);
      if (response.status === 404) {
        await response.body?.cancel();
        return;
      }
      const current = (await response.json()) as User;
      if (current.id !== id) throw fail();
      checkTenant(current, orgId);
    },
    // Only signed-in invitees and platform provisioning can extend a realm account.
    // Never call this from directory import, email lookup, or reactivation.
    async enrollOrganization(id: string, orgId: string, email: string) {
      const current = await representation(id);
      if (
        !orgId ||
        !current.email ||
        current.email.toLowerCase() !== email.trim().toLowerCase() ||
        current.attributes?.roles?.some((r) => r.startsWith('platform_'))
      )
        throw fail();
      if (current.attributes?.org_ids?.includes(orgId)) return;
      await call(user(id), 'PUT', {
        ...current,
        attributes: { ...current.attributes, org_ids: [...orgs(current).add(orgId)] },
      });
    },
    async syncProfile(id: string, orgId: string, email: string, name: string) {
      const current = await tenantUser(id, orgId);
      const normalized = email?.trim().toLowerCase();
      if (!normalized || !current.enabled) throw fail();
      const changed = current.email?.trim().toLowerCase() !== normalized;
      if (!changed && current.firstName === name) return;
      await call(user(id), 'PUT', {
        ...current,
        email: normalized,
        firstName: name,
        ...(changed ? { emailVerified: false } : {}),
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
    async linkFederatedIdentity(id: string, provider: 'feishu' | 'slack', externalUserId: string, homeOrg: string) {
      const current = await tenantUser(id, homeOrg);
      if (!current.enabled) throw fail();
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
        current.email?.toLowerCase() !== email.toLowerCase() ||
        !orgs(current).has(orgId) ||
        current.attributes?.['member_id']?.[0] !== memberId
      )
        return false;
      const links: unknown = await (await call(user(id) + '/federated-identity')).json();
      return Array.isArray(links) && links.length === 0;
    },
    async sendPasswordResetEmail(id: string, orgId: string, email: string) {
      const account = await tenantUser(id, orgId);
      if (
        !account.enabled ||
        !account.emailVerified ||
        !account.email ||
        account.email.toLowerCase() !== email.toLowerCase()
      )
        throw fail();
      const credentials: unknown = await (await call(user(id) + '/credentials')).json();
      if (!Array.isArray(credentials) || !credentials.some((item: { type?: string }) => item?.type === 'password'))
        throw new FasrunError(ErrorCodes.CONFLICT, '该账号未设置系统登录密码，请通过身份提供方管理。');
      await call(user(id) + '/execute-actions-email', 'PUT', ['UPDATE_PASSWORD']);
    },
    async sendSetupPasswordEmail(id: string) {
      await call(user(id) + '/execute-actions-email', 'PUT', ['UPDATE_PASSWORD', 'VERIFY_EMAIL']);
    },
    async logoutAndDisableUser(id: string, orgId: string) {
      const current = await tenantUser(id, orgId);
      await call(user(id) + '/logout', 'POST');
      await call(user(id), 'PUT', { ...current, enabled: false });
    },
    enableUser,
  };
}
