// TC-PRF-003: real Core host and RLS, with only the issuer's JWKS served offline.
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import { runStartupBootstrap } from '@fasrun/plugin-identity-backend';
import { createTestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { pino } from 'pino';
import { expect, inject, it } from 'vitest';
import { createCoreHost, type CoreHost } from './host.js';

it('TC-PRF-003 accepts a portal login through the configured Core issuer without an injected auth service', async () => {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  const pool = new pg.Pool({ connectionString: db.appUrl });
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwks = createServer((req, res) => {
    if (req.url !== '/realms/fasrun/protocol/openid-connect/certs') {
      res.writeHead(404).end();
      return;
    }
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'test', alg: 'RS256' }] }));
  });
  let core: CoreHost | undefined;
  try {
    await new Promise<void>((done) => jwks.listen(0, '127.0.0.1', done));
    const address = jwks.address();
    if (!address || typeof address === 'string') throw new Error('Missing issuer port');
    const issuer = 'http://127.0.0.1:' + String(address.port) + '/realms/fasrun';
    await runMigrations({
      connectionString: db.ownerUrl,
      plugins: discoverPluginMigrations(fileURLToPath(new URL('../../..', import.meta.url))),
    });
    const { plan } = await runStartupBootstrap(
      { keycloakUrl: issuer, users: { org_admin: { subject: 'ou_test' } } },
      {
        database: createDatabaseService(pool, 'identity'),
        audit: createPostgresAuditService(pool),
        password: randomBytes(24).toString('hex'),
        masterKey32: randomBytes(32),
      },
    );
    const orgId = plan.organization.id,
      teamId = plan.team.id;
    const memberId = plan.accounts.find((a) => a.role === 'org_admin')!.memberId;
    core = createCoreHost({
      env: {
        FASRUN_CORE_DATABASE_URL: db.appUrl,
        FASRUN_CORE_OIDC_ISSUER: issuer,
        FASRUN_CORE_OIDC_AUDIENCE: 'fasrun-api',
      },
      logger: pino({ level: 'silent' }),
    });
    await core.backend.start();
    const server = core.backend.server;
    const encode = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
    const get = (path: string, overrides: Record<string, string> = {}) => {
      const claims = {
        iss: issuer,
        aud: 'fasrun-api',
        azp: 'fasrun-web',
        exp: Math.floor(Date.now() / 1000) + 120,
        scope: 'openid email profile',
        sub: memberId,
        org_id: orgId,
        member_id: memberId,
        ...overrides,
      };
      const body = encode({ alg: 'RS256', kid: 'test' }) + '.' + encode(claims);
      const token = body + '.' + sign('sha256', Buffer.from(body), privateKey).toString('base64url');
      return server.inject({
        url: '/api/identity/v1' + path,
        headers: { authorization: 'Bearer ' + token, 'x-fasrun-org-id': orgId, 'x-fasrun-team-id': teamId },
      });
    };
    const roster = async () => {
      const result = await get('/members');
      expect(result.statusCode).toBe(200);
      return result.json<{ items: { id: string; name: string }[] }>().items.find((m) => m.id === memberId);
    };
    expect(await roster()).toMatchObject({ name: '组织管理员' });
    await get('/scopes', { name: '不应同步', aud: 'other' });
    await get('/scopes', { name: 'team_lead' });
    await get('/scopes', { name: '另一位用户', member_id: 'wrong' });
    expect(await roster()).toMatchObject({ name: '组织管理员' });
    const scopes = await get('/scopes', { name: '远洋' });
    expect(scopes.statusCode).toBe(200);
    expect(scopes.json()).toMatchObject({
      workbenchScopes: [{ memberId, memberName: '远洋', orgId, teams: [{ teamId }] }],
      adminScopes: [{ memberId, memberName: '远洋' }],
    });
    expect(await roster()).toMatchObject({ name: '远洋' });
    await get('/me/scopes', { name: '后续登录名' });
    expect(await roster()).toMatchObject({ name: '远洋' });
    expect(
      (await createPostgresAuditService(pool).list!(orgId)).filter(
        (e) => e.action === 'identity.member_name_synced_from_idp',
      ),
    ).toHaveLength(1);
    const access = await get('/me/permissions?teamId=' + teamId);
    expect(access.statusCode).toBe(200);
    expect(access.json()).toMatchObject({ orgId, memberId, effective: { roles: ['org_admin'] } });
    expect((await get('/scopes', { aud: 'fasrun-web' })).statusCode).toBe(401);
    expect((await get('/scopes', { sub: 'unknown' })).statusCode).toBe(401);
    expect((await get('/scopes', { member_id: 'different' })).statusCode).toBe(401);
  } finally {
    await core?.stop();
    jwks.close();
    await pool.end();
    await db.drop();
  }
});
