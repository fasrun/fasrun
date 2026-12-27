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
  attributes?: Record<string, string[]>;
}
export type KeycloakAdminClient = ReturnType<typeof createKeycloakAdminClient>;
export function createKeycloakAdminClient(issuer: string, clientId: string, secret: string, send = fetch) {
  const base = issuer.replace(/\/+$/, '');
  const users = base.replace(/\/realms\/([^/]+)$/, '/admin/realms/$1') + '/users';
  const fail = () => new FasrunError(ErrorCodes.CONFLICT, 'Keycloak 同步失败，请检查服务账号权限与关联状态');
  async function call(path: string, method = 'GET', body?: unknown) {
    const opts = { redirect: 'error' as const, signal: AbortSignal.timeout(10000) };
    const response = await send(base + '/protocol/openid-connect/token', {
      ...opts,
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId, client_secret: secret }),
    });
    if (!response.ok) throw fail();
    const token = ((await response.json()) as { access_token: string }).access_token;
    if (!token) throw fail();
    const result = await send(users + path, {
      ...opts,
      method,
      headers: { Authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (!result.ok) throw fail();
    return result;
  }
  const user = (id: string) => '/' + encodeURIComponent(id);
  const enableUser = async (id: string) => {
    await call(user(id), 'PUT', { enabled: true });
  };
  return {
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
        org_name: [p.orgName],
        org_slug: [p.orgSlug],
        member_id: [p.memberId],
        roles: [p.roleCode],
        ...(p.teamId ? { team_id: [p.teamId], team_name: [p.teamName ?? ''] } : {}),
      };
      const found = await find();
      if (found) {
        // Never overwrite the home realm claims of a multi-organization user.
        if (!found.attributes?.['member_id']?.[0])
          await call(user(found.id), 'PUT', { enabled: true, attributes: { ...found.attributes, ...attributes } });
        else if (!found.enabled) await enableUser(found.id);
        return found.id;
      }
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
      return id;
    },
    async linkFederatedIdentity(id: string, provider: 'feishu' | 'slack', externalUserId: string) {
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
    async sendSetupPasswordEmail(id: string) {
      await call(user(id) + '/execute-actions-email', 'PUT', ['UPDATE_PASSWORD', 'VERIFY_EMAIL']);
    },
    async logoutAndDisableUser(id: string, disableAccount: boolean) {
      await call(user(id) + '/logout', 'POST');
      if (disableAccount) await call(user(id), 'PUT', { enabled: false });
    },
    enableUser,
  };
}
