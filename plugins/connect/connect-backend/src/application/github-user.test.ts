import { createHash, randomBytes } from 'node:crypto';
import { it, expect, vi } from 'vitest';
import { decryptSecretEnvelope, parseMasterKeyring } from './envelope-crypto.js';
import { githubUser, sealedGrant } from './github-user.js';

it.each([401, 403])(
  'binds PKCE and sealed credentials to tenant, member, app and GitHub ID and refuses rejected reviews (%i)',
  async (status) => {
    const config = {
      clientId: 'client',
      secret: 'private',
      keyring: parseMasterKeyring(randomBytes(32).toString('base64')),
    };
    const actor = { orgId: 'org', memberId: 'member' };
    const state = randomBytes(32).toString('base64url');
    const http = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ access_token: 'access-value', refresh_token: 'refresh-value' }))
      .mockResolvedValueOnce(Response.json({ id: 123, login: 'alice' }))
      .mockResolvedValueOnce(new Response(null, { status }));
    const client = githubUser(config, actor, http);
    const start = await client.oauth({ action: 'oauthStart', state });
    if (!('url' in start)) throw Error();
    const query = new URL(start.url).searchParams;
    expect(query.get('state')).toBe(state);
    const sealed = sealedGrant.parse(await client.oauth({ action: 'oauthExchange', state, code: 'code' }));
    expect(() => decryptSecretEnvelope(config.keyring, sealed.envelope)).toThrow();
    const verifier = (http.mock.calls[0]![1]?.body as URLSearchParams).get('code_verifier')!;
    expect(query.get('code_challenge')).toBe(createHash('sha256').update(verifier).digest('base64url'));
    expect(JSON.stringify(sealed)).not.toMatch(/access-value|refresh-value/);
    const target = {
      repo: 'demo/repo',
      prNumber: 7,
      expectedHeadSha: '0'.repeat(40),
      expectedExternalUserId: '123',
      envelope: sealed.envelope,
    };
    const problem = { details: { status: 412, problemCode: 'connect.github_user_auth_required' } };
    for (const other of [
      { ...actor, orgId: 'other' },
      { ...actor, memberId: 'other' },
    ]) {
      await expect(githubUser(config, other, http).approve(target)).rejects.toMatchObject(problem);
    }
    await expect(githubUser({ ...config, clientId: 'other' }, actor, http).approve(target)).rejects.toMatchObject(
      problem,
    );
    await expect(client.approve({ ...target, expectedExternalUserId: '124' })).rejects.toMatchObject(problem);
    expect(http).toHaveBeenCalledTimes(2);
    await expect(client.approve(target)).rejects.toMatchObject(problem);
    expect(http).toHaveBeenCalledTimes(3);
    expect(http.mock.calls[2]?.[0]).toBe('https://api.github.com/repos/demo/repo/pulls/7/reviews');
  },
);
