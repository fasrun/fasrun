import { createHash, createHmac, hkdfSync } from 'node:crypto';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import { z } from 'zod';
import { decryptSecretEnvelope, encryptSecretEnvelope, type MasterKeyring } from './envelope-crypto.js';

export const authRequired = {
  code: 'connect.github_user_auth_required',
  detail: '请在个人设置中授权 GitHub 站内审批，并确认拥有该仓库的 PR 评审权限。',
};
export function githubAuthRequired() {
  return new FasrunError(ErrorCodes.FORBIDDEN, authRequired.detail, { status: 412, problemCode: authRequired.code });
}
const id = z.string().regex(/^[1-9]\d{0,19}$/);
const user = z.object({
  id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  login: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),
});
const token = z.object({
  access_token: z.string().min(1).max(4096),
  refresh_token: z.string().min(1).max(4096).optional(),
  expires_in: z.number().int().positive().optional(),
  refresh_token_expires_in: z.number().int().positive().optional(),
  scope: z.string().optional(),
});
const owner = z.object({ orgId: z.string(), memberId: z.string(), externalId: id, clientId: z.string() });
const envelope = z
  .object({
    secretKind: z.literal('access_token'),
    masterKeyId: z.string(),
    encryptedDek: z.string(),
    dekIv: z.string(),
    dekAuthTag: z.string(),
    ciphertext: z.string(),
    iv: z.string(),
    authTag: z.string(),
    keyFingerprint: z.string(),
  })
  .strict();
const state = z.string().regex(/^[\w-]{43}$/);
export const userCommands = [
  z.object({ action: z.literal('oauthStatus') }),
  z.object({ action: z.literal('oauthStart'), state }),
  z.object({ action: z.literal('oauthExchange'), state, code: z.string().regex(/^[\w.-]{1,512}$/) }),
  z.object({ action: z.literal('oauthRefresh'), expectedExternalUserId: id, envelope }),
] as const;
export const approvalCredential = z.object({ expectedExternalUserId: id, envelope });
export const sealedGrant = z
  .object({
    externalId: id,
    externalUsername: user.shape.login,
    envelope,
    tokenExpiresAt: z.string().datetime().nullable(),
    refreshExpiresAt: z.string().datetime().nullable(),
    scopes: z.array(z.string().regex(/^[a-z_:.-]{1,80}$/)),
  })
  .strict();
export type SealedGrant = z.infer<typeof sealedGrant>;
export type GithubOAuthConfig = { clientId: string; secret: string; keyring: MasterKeyring; redirectUri?: string };
type UserCommand = z.infer<(typeof userCommands)[number]>;
type Actor = { orgId: string; memberId: string };

export function githubUser(config: GithubOAuthConfig, actor: Actor, http: typeof fetch = fetch) {
  const { clientId, secret, redirectUri } = config;
  // Older deployments share the connector keyring with directory sync in Core.
  // Require Connect's OAuth secret as well, even for holders of that legacy keyring.
  const context = JSON.stringify(['fasrun:member-github-oauth:v1', clientId, actor.orgId, actor.memberId]);
  const keyring: MasterKeyring = {
    activeKeyId: config.keyring.activeKeyId,
    keys: new Map(
      Array.from(config.keyring.keys, ([id, key]) => [id, Buffer.from(hkdfSync('sha256', key, secret, context, 32))]),
    ),
  };
  // Derive a separate PKCE verifier for each random nonce. Never persist the verifier.
  const verifier = (nonce: string) =>
    createHmac('sha256', secret)
      .update(JSON.stringify(['github-pkce', actor.orgId, actor.memberId, nonce]))
      .digest('base64url');
  async function request(url: string, init: RequestInit) {
    const res = await http(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(15000) });
    if (res.status === 401 || res.status === 403) throw githubAuthRequired();
    if (!res.ok) throw new Error('GitHub request rejected');
    return res.json();
  }
  async function exchange(fields: Record<string, string>, expected?: string): Promise<SealedGrant> {
    const raw = await request('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { accept: 'application/json' },
      body: new URLSearchParams({ client_id: clientId, client_secret: secret, ...fields }),
    });
    const tokens = token.safeParse(raw);
    if (!tokens.success) throw githubAuthRequired();
    const t = tokens.data;
    const profile = user.parse(
      await request('https://api.github.com/user', {
        headers: { authorization: 'Bearer ' + t.access_token, 'user-agent': 'Fasrun' },
      }),
    );
    const externalId = String(profile.id);
    if (expected && expected !== externalId) throw githubAuthRequired();
    const expires = (sec?: number) => (sec ? new Date(Date.now() + sec * 1000).toISOString() : null);
    const tokenExpiresAt = expires(t.expires_in);
    const payload = {
      ...actor,
      clientId,
      externalId,
      access: t.access_token,
      refresh: t.refresh_token,
      tokenExpiresAt,
    };
    return sealedGrant.parse({
      externalId,
      externalUsername: profile.login,
      tokenExpiresAt,
      refreshExpiresAt: t.refresh_token ? expires(t.refresh_token_expires_in) : null,
      scopes: t.scope?.split(/[ ,]+/).filter(Boolean) ?? [],
      envelope: encryptSecretEnvelope(keyring, 'access_token', JSON.stringify(payload)),
    });
  }
  function open(input: z.infer<typeof approvalCredential>) {
    let plaintext: string;
    try {
      plaintext = decryptSecretEnvelope(keyring, input.envelope);
    } catch {
      throw githubAuthRequired();
    }
    const data = owner
      .extend({ access: z.string(), refresh: z.string().optional(), tokenExpiresAt: z.string().nullable() })
      .parse(JSON.parse(plaintext));
    if (
      data.orgId !== actor.orgId ||
      data.memberId !== actor.memberId ||
      data.externalId !== input.expectedExternalUserId ||
      data.clientId !== clientId
    )
      throw githubAuthRequired();
    return data;
  }
  return {
    async oauth(op: UserCommand) {
      if (op.action === 'oauthStatus') return { enabled: true };
      if (op.action === 'oauthRefresh') {
        const saved = open(op);
        if (!saved.refresh) throw githubAuthRequired();
        return exchange({ grant_type: 'refresh_token', refresh_token: saved.refresh }, saved.externalId);
      }
      const redirect: Record<string, string> = redirectUri ? { redirect_uri: redirectUri } : {};
      if (op.action === 'oauthExchange')
        return exchange({ code: op.code, code_verifier: verifier(op.state), ...redirect });
      const url = new URL('https://github.com/login/oauth/authorize');
      url.search = new URLSearchParams({
        client_id: clientId,
        state: op.state,
        code_challenge_method: 'S256',
        code_challenge: createHash('sha256').update(verifier(op.state)).digest('base64url'),
        ...redirect,
      }).toString();
      return { url: url.href };
    },
    async approve(
      input: z.infer<typeof approvalCredential> & { repo: string; prNumber: number; expectedHeadSha: string },
    ) {
      const saved = open(input);
      if (saved.tokenExpiresAt && Date.parse(saved.tokenExpiresAt) <= Date.now()) throw githubAuthRequired();
      const review = z
        .object({
          state: z.literal('APPROVED'),
          commit_id: z.literal(input.expectedHeadSha),
          user: z.object({ id: user.shape.id }),
        })
        .parse(
          await request('https://api.github.com/repos/' + input.repo + '/pulls/' + input.prNumber + '/reviews', {
            method: 'POST',
            headers: {
              authorization: 'Bearer ' + saved.access,
              accept: 'application/vnd.github+json',
              'content-type': 'application/json',
              'user-agent': 'Fasrun',
            },
            body: JSON.stringify({
              event: 'APPROVE',
              commit_id: input.expectedHeadSha,
              body: '通过 Fasrun 工作台批准当前提交。',
            }),
          }),
        );
      if (String(review.user.id) !== saved.externalId) throw githubAuthRequired();
      return { approved: true };
    },
  };
}
