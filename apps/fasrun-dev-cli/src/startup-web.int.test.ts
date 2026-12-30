import { sql } from 'drizzle-orm';
import { resetAdminPassword } from './lib/admin-password.js';
import { verifyLocalPassword } from '@fasrun/plugin-identity-backend';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { runStartup, savedStartup } from './lib/startup.js';
import {
  createConnectStoreRepository,
  parseMasterKeyring,
  decryptSecretEnvelope,
} from '@fasrun/plugin-connect-backend';
import { createIdentityDirectoryRepository, createPlatformAdminRepository } from '@fasrun/plugin-identity-backend';
import { createDatabaseService, discoverPluginMigrations, runMigrations } from '@fasrun/backend-defaults';
import { createTestDatabase } from '@fasrun/test-utils';
import { expect, inject, it, vi } from 'vitest';
import { adapters } from './lib/startup-web-preparation.js';
import { startWizard } from './lib/startup-web.js';

it('initializes identity in PostgreSQL after Web confirmation and only shows the temporary Keycloak password on first creation', async () => {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  const outputDir = await mkdtemp(join(tmpdir(), 'fasrun-db-wizard-'));
  const env = {
    FASRUN_STARTUP_MASTER_KEY: randomBytes(32).toString('base64'),
    FASRUN_DATABASE_URL: db.appUrl,
    FASRUN_TOTP_MASTER_KEY: randomBytes(32).toString('base64'),
  };
  try {
    await runMigrations({
      connectionString: db.ownerUrl,
      plugins: discoverPluginMigrations(fileURLToPath(new URL('../../../', import.meta.url))),
    });
    let realmInode: number | undefined;
    for (const first of [true, false]) {
      const wizard = await startWizard({ outputDir, confirm: true }, env);
      const { origin, keyFile } = wizard;
      try {
        let cookie = '';
        const post = async (path: string, data: Record<string, string>) => {
          const res = await fetch(origin + path, {
            method: 'POST',
            redirect: 'manual',
            headers: { origin, cookie, 'content-type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams(data),
          });
          const body = await res.text();
          return { status: res.status, headers: res.headers, text: () => Promise.resolve(body) };
        };
        await (await fetch(origin)).text();
        const unlocked = await post('/unlock', { key: await readFile(keyFile, 'utf8') });
        cookie = unlocked.headers.get('set-cookie')!.split(';')[0]!;
        const data = {
          ...(first ? { firstAdminIsPlatformAdmin: 'on' } : {}),
          orgName: '灵控智能',
          orgSlug: 'LIKONE',
          portalUrl: 'http://127.0.0.1:17013',
          keycloakUrl: 'http://127.0.0.1:8080/realms/fasrun',
        };
        if (!first) {
          const snapshot = async () =>
            Promise.all(
              ['startup.json', 'realm-fasrun.json', 'keycloak-admin.enc', '.env.example'].map((file) =>
                readFile(join(outputDir, file)),
              ),
            );
          const before = await snapshot();
          for (const edit of [{ orgName: '同标识不同名称' }, { orgSlug: 'another-org' }, { member: '管理员' }]) {
            const conflict = await post('/accounts', { ...data, ...edit });
            expect(conflict.status).toBe(409);
          }
          expect(await snapshot()).toEqual(before);
          data.orgSlug = 'likone';
        }
        expect((await post('/accounts', data)).status).toBe(200);
        const review = await (await post('/review', data)).text();
        const confirm = review.match(/name="confirm" value="([^"]+)"/)![1]!;
        const response = await post('/apply', { confirm });
        expect(response.status).toBe(200);
        const html = await response.text();
        expect(html).not.toContain('本次初始化未注入');
        expect(html.includes('Fasrun 已准备就绪')).toBe(true);
        expect(html.includes('<strong>灵控智能</strong>')).toBe(true);
        expect(html.includes('的工作空间与系统账号已完成初始化，本机安装向导服务已安全关闭。')).toBe(true);
        expect(html.includes('请将以下登录回调地址')).toBe(false);
        expect(html.includes('4 个（含超管）')).toBe(true);
        expect(html.includes('已锁定关闭')).toBe(true);
        expect(html.includes('初始临时密码')).toBe(first);
        const { readCredential } = await adapters.credentials();
        const temporary = await readCredential(outputDir, 'keycloak:fasrun-admin', env);
        expect(html.includes(temporary)).toBe(first);
        expect([/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/].every((pattern) => pattern.test(temporary))).toBe(true);
        const realm = await readFile(join(outputDir, 'realm-fasrun.json'), 'utf8');
        const ino = (await stat(join(outputDir, 'realm-fasrun.json'))).ino;
        if (first) realmInode = ino;
        else expect(ino).toBe(realmInode);
        expect(realm).toContain('LIKONE');
        const { users } = JSON.parse(realm) as { users: { username: string; attributes: Record<string, string[]> }[] };
        expect(users.find((user) => user.username === 'fasrun-admin')?.attributes).toMatchObject({
          org_id: ['org_00000000000000000000000000'],
          org_slug: ['fasrun-platform'],
          org_name: ['Fasrun Platform'],
        });
        expect(realm.includes(temporary)).toBe(false);
        expect(realm).toContain('UPDATE_PASSWORD');
        expect(realm).not.toContain('CONFIGURE_TOTP');
        expect(html.includes('otpauth://totp/')).toBe(false);
        expect(html).toContain('fasrun admin reset-password');
      } finally {
        wizard.close();
      }
    }
  } finally {
    await db.drop();
    await rm(outputDir, { recursive: true, force: true });
  }
});

it('initializes encrypted Feishu once and respects explicit notification and removal decisions', async () => {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  const outputDir = await mkdtemp(join(tmpdir(), 'fasrun-first-app-'));
  const pool = new pg.Pool({ connectionString: db.appUrl });
  const key = randomBytes(32).toString('base64');
  const env = {
    FASRUN_DATABASE_URL: db.appUrl,
    FASRUN_STARTUP_MASTER_KEY: key,
    FASRUN_CONNECT_MASTER_KEY: key,
    FASRUN_TOTP_MASTER_KEY: key,
    FASRUN_STARTUP_ADMIN_PASSWORD: randomBytes(24).toString('hex'),
    FASRUN_FEISHU_APP_SECRET: 'private-demo-value',
    FASRUN_FEISHU_API_BASE_URL: 'https://open.larksuite.com',
  };
  const options = { confirm: true, outputDir, provider: 'feishu' as const, feishuAppId: 'cli_boot' };
  try {
    await runMigrations({
      connectionString: db.ownerUrl,
      plugins: discoverPluginMigrations(fileURLToPath(new URL('../../../', import.meta.url))),
    });
    const first = await runStartup(options, env);
    expect(first).toMatchObject({ accountIntegrationBootstrapped: true });
    const org = first.plan.organization.id;
    const database = createDatabaseService(pool, 'identity');
    const directory = createIdentityDirectoryRepository(database);
    const platform = createPlatformAdminRepository(database);
    const store = createConnectStoreRepository(createDatabaseService(pool, 'connect'));
    const items = await store.listIntegrations(org);
    expect(items).toHaveLength(1);
    const item = items[0]!;
    expect(item).toMatchObject({
      provider: 'feishu',
      healthStatus: 'unknown',
      scope: [],
      config: { appId: 'cli_boot', apiBaseUrl: 'https://open.larksuite.com', source: 'startup' },
    });
    const [app] = await store.listEnvelopes(org, item.id);
    expect(decryptSecretEnvelope(parseMasterKeyring(key), app!)).toBe(env.FASRUN_FEISHU_APP_SECRET);
    expect((await directory.getOrganization(org))?.accountProviders).toEqual({ feishu: true });
    expect((await platform.getPlatformSetting('platform_settings'))?.payload).toMatchObject({
      notificationChannels: { feishuEnabled: true, feishuAppId: 'cli_boot' },
    });
    const template = await readFile(join(outputDir, '.env.example'), 'utf8');
    expect(template).toContain('FASRUN_CONNECT_MASTER_KEY');
    expect(JSON.stringify([template, first, app, items])).not.toContain(env.FASRUN_FEISHU_APP_SECRET);
    const owner = new pg.Client({ connectionString: db.ownerUrl });
    await owner.connect();
    try {
      await owner.query('update identity.organization set account_providers=$1 where id=$2', [{ feishu: false }, org]);
      await runStartup(options, env);
      expect((await directory.getOrganization(org))?.accountProviders).toEqual({ feishu: false });
      await store.disableIntegration(org, item.id, new Date());
      await runStartup(options, env);
      expect(await store.listIntegrations(org)).toMatchObject([{ id: item.id, healthStatus: 'disabled' }]);
      const events = await owner.query(
        "select details from governance.audit_event where action='connect.startup_feishu_bootstrapped'",
      );
      expect(events.rows).toHaveLength(1);
      expect(JSON.stringify(events.rows)).not.toContain(env.FASRUN_FEISHU_APP_SECRET);
    } finally {
      await owner.end();
    }
  } finally {
    await pool.end();
    await db.drop();
    await rm(outputDir, { recursive: true, force: true });
  }
});

it.each(['lark-no-key', 'slack-bot', 'slack-oauth'])(
  'keeps wizard credentials private and provisions account integration on confirmation (%s)',
  async (scenario) => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    const outputDir = await mkdtemp(join(tmpdir(), 'fasrun-account-integration-'));
    const pool = new pg.Pool({ connectionString: db.appUrl });
    const owner = new pg.Pool({ connectionString: db.ownerUrl });
    const key = randomBytes(32).toString('base64');
    const botToken = 'xoxb-' + randomBytes(20).toString('hex');
    const secret = randomBytes(20).toString('hex');
    const slack = scenario !== 'lark-no-key';
    const appId = slack ? '123.456' : 'cli_lark';
    const env = {
      FASRUN_DATABASE_URL: db.appUrl,
      FASRUN_STARTUP_MASTER_KEY: randomBytes(32).toString('base64'),
      FASRUN_TOTP_MASTER_KEY: randomBytes(32).toString('base64'),
      FASRUN_STARTUP_ADMIN_PASSWORD: randomBytes(24).toString('hex'),
      FASRUN_FEISHU_API_BASE_URL: 'https://open.larksuite.com',
      FASRUN_SLACK_REDIRECT_URL: 'https://setup.example.org/startup/slack/callback',
      ...(slack ? { FASRUN_CONNECT_MASTER_KEY: key } : {}),
    };
    try {
      await runMigrations({
        connectionString: db.ownerUrl,
        plugins: discoverPluginMigrations(fileURLToPath(new URL('../../../', import.meta.url))),
      });
      const wizard = await startWizard({ confirm: true, outputDir }, env);
      const { origin } = wizard;
      const local = globalThis.fetch;
      const json = (value: unknown) => Promise.resolve(Response.json(value));
      const spy = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
        const url = new URL(input instanceof Request ? input.url : input);
        if (slack && url.hostname === 'slack.com') {
          if (url.pathname === '/api/oauth.v2.access')
            return json({ ok: true, access_token: botToken, team: { id: 'T01' } });
          if (new Headers(init?.headers).get('authorization') !== 'Bearer ' + botToken)
            throw Error('Unexpected authorization');
          if (url.pathname === '/api/auth.test') return json({ ok: true, team_id: 'T01', team: '研发' });
          if (url.pathname === '/api/users.list') return json({ ok: true, members: [{ id: 'U01', name: '测试用户' }] });
        }
        if (!slack && url.origin === env.FASRUN_FEISHU_API_BASE_URL) {
          if (url.pathname.endsWith('/internal')) return json({ code: 0, tenant_access_token: 'mocked' });
          if (url.pathname.endsWith('/scopes')) return json({ code: 0, data: { user_ids: ['ou_test'] } });
          if (url.pathname.endsWith('/batch'))
            return json({ code: 0, data: { items: [{ open_id: 'ou_test', name: '测试用户' }] } });
        }
        throw Error('Unexpected directory endpoint');
      });
      const pages: string[] = [];
      try {
        let cookie = '';
        const post = async (path: string, values: Record<string, string>) => {
          const res = await local(origin + path, {
            method: 'POST',
            headers: { cookie, origin, 'content-type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams(values),
            redirect: 'manual',
          });
          const html = await res.text();
          pages.push(html);
          expect([200, 303]).toContain(res.status);
          return { html, headers: res.headers };
        };
        cookie = (await post('/unlock', { key: await readFile(wizard.keyFile, 'utf8') })).headers
          .get('set-cookie')!
          .split(';')[0]!;
        await post('/source', { provider: slack ? 'slack' : 'feishu' });
        const sync = await post('/sync', { appId, secret, ...(scenario === 'slack-bot' ? { botToken } : {}) });
        if (scenario === 'slack-oauth') {
          const state = new URL(sync.headers.get('location')!).searchParams.get('state');
          const grant = await local(origin + '/startup/slack/callback?code=mocked&state=' + state);
          pages.push(await grant.text());
        }
        const review = await post('/review', { appId, org_admin: slack ? 'T01.U01' : 'ou_test' });
        const confirm = review.html.match(/name="confirm" value="([^"]+)"/)![1]!;
        const result = await post('/apply', { confirm });
        expect(result.html.includes('本次初始化未注入 FASRUN_CONNECT_MASTER_KEY')).toBe(!slack);
        if (!slack) expect(result.html).toContain('组织配置 → 账号集成');
      } finally {
        spy.mockRestore();
        wizard.close();
      }
      const stored = await savedStartup(outputDir);
      expect(stored?.provider).toBe(slack ? 'slack' : 'feishu');
      const options = { ...stored, confirm: true, outputDir };
      const replayEnv = {
        ...env,
        ...(slack ? { FASRUN_SLACK_BOT_TOKEN: botToken } : { FASRUN_FEISHU_APP_SECRET: secret }),
      };
      const replay = await runStartup(options, replayEnv);
      const org = replay.plan.organization.id;
      const store = createConnectStoreRepository(createDatabaseService(pool, 'connect'));
      const directory = createIdentityDirectoryRepository(createDatabaseService(pool, 'identity'));
      const linked = replay.plan.accounts.find((a) => a.role === 'org_admin')!;
      expect((await directory.getMemberById(org, linked.memberId))?.name).toBe('测试用户');
      const generated = JSON.parse(await readFile(join(outputDir, 'realm-fasrun.json'), 'utf8')) as {
        users: { username: string; firstName: string }[];
      };
      expect(generated.users).toContainEqual(expect.objectContaining({ username: 'org_admin', firstName: '测试用户' }));
      const items = await store.listIntegrations(org);
      if (slack) {
        expect(replay).toMatchObject({
          accountIntegrationBootstrapped: false,
          accountIntegrationReason: 'already_exists',
        });
        expect(items).toMatchObject([
          {
            provider: 'custom',
            config: { provider: 'slack', workspaceId: 'T01', source: 'startup' },
            healthStatus: 'unknown',
          },
        ]);
        expect((await directory.getOrganization(org))?.accountProviders).toEqual({ slack: true });
        const [token] = await store.listEnvelopes(org, items[0]!.id);
        expect(token?.secretKind).toBe('access_token');
        expect(decryptSecretEnvelope(parseMasterKeyring(key), token!)).toBe(botToken);
        await store.disableIntegration(org, items[0]!.id, new Date());
        await owner.query('update identity.organization set account_providers=$1 where id=$2', [{ slack: false }, org]);
        await runStartup(options, replayEnv);
        expect(await store.listIntegrations(org)).toMatchObject([{ id: items[0]!.id, healthStatus: 'disabled' }]);
        expect((await directory.getOrganization(org))?.accountProviders).toEqual({ slack: false });
      } else {
        expect(replay).toMatchObject({
          accountIntegrationBootstrapped: false,
          accountIntegrationReason: 'missing_connect_master_key',
        });
        expect(items).toHaveLength(0);
      }
      const events = (
        await owner.query<{ action: string; details: unknown }>('select action,details from governance.audit_event')
      ).rows;
      expect(events.filter((e) => e.action === 'connect.startup_slack_bootstrapped')).toHaveLength(slack ? 1 : 0);
      const files = await Promise.all(
        (await readdir(outputDir)).map((file) => readFile(join(outputDir, file), 'utf8')),
      );
      const published = JSON.stringify([pages, files, events, replay, items]);
      for (const value of [botToken, secret, key]) expect(published.includes(value)).toBe(false);
    } finally {
      await pool.end();
      await owner.end();
      await db.drop();
      await rm(outputDir, { recursive: true, force: true });
    }
  },
);

it('binds only the elected first organization, rotates the same secret and audits recovery without plaintext', async () => {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  const pool = new pg.Pool({ connectionString: db.appUrl });
  const outputDir = await mkdtemp(join(tmpdir(), 'fasrun-reset-'));
  const key = () => randomBytes(32).toString('base64');
  const initial = key(),
    password = key();
  const env = {
    FASRUN_DATABASE_URL: db.appUrl,
    FASRUN_STARTUP_MASTER_KEY: key(),
    FASRUN_TOTP_MASTER_KEY: key(),
    FASRUN_STARTUP_ADMIN_PASSWORD: initial,
  };
  const options = {
    outputDir,
    confirm: true,
    adminUsername: 'admin',
    adminEmail: 'owner@example.org',
    firstAdminIsPlatformAdmin: true,
    deferLogin: true,
  };
  try {
    await runMigrations({
      connectionString: db.ownerUrl,
      plugins: discoverPluginMigrations(fileURLToPath(new URL('../../../', import.meta.url))),
    });
    const { plan } = await runStartup(options, env);
    const database = createDatabaseService(pool, 'identity');
    const directory = createIdentityDirectoryRepository(database);
    const admin = plan.accounts.find((a) => a.role === 'platform_admin')!;
    const platform = plan.platformOrganization.id;
    const org = plan.organization.id;
    expect((await directory.findMemberBySubject(org, admin.memberId))?.id).toBe(
      plan.accounts.find((a) => a.role === 'org_admin')!.memberId,
    );
    expect((await directory.findMemberBySubject(platform, admin.memberId))?.orgId).toBe(platform);
    expect((await directory.listMembers(org)).some((m) => m.email.startsWith('platform_admin@'))).toBe(false);
    const local = () => directory.findByUsername(admin.username);
    const { readCredential } = await adapters.credentials();
    const encrypted = () => readCredential(outputDir, 'keycloak:fasrun-admin', env);
    expect(await encrypted()).toBe(initial);
    expect(verifyLocalPassword(initial, (await local())!.passwordHash)).toBe(true);
    const calls: string[] = [];
    const send: typeof fetch = async (url, init) => {
      const request = new Request(url, init);
      const path = new URL(request.url).pathname;
      calls.push(String(init?.method) + ' ' + path);
      if (path.endsWith('/token')) return Response.json({ access_token: 'test', expires_in: 100 });
      if (init?.method === 'GET')
        return Response.json({
          id: admin.memberId,
          username: 'admin',
          enabled: true,
          attributes: { member_id: [admin.memberId], org_id: [platform], roles: ['platform_admin'] },
        });
      if (init?.method === 'PUT')
        expect(await request.json()).toEqual({ type: 'password', value: password, temporary: true });
      return new Response(null, { status: 204 });
    };
    const request = { outputDir, username: 'admin', password, temporary: true };
    // Resolve the sync client independently so only the password store sees a missing master key.
    const missingKey = { ...env, FASRUN_STARTUP_MASTER_KEY: '', FASRUN_KEYCLOAK_ADMIN_CLIENT_SECRET: key() };
    const original = await readFile(join(outputDir, 'keycloak-admin.enc'));
    vi.stubEnv('HOME', outputDir);
    try {
      await expect(runStartup(options, missingKey)).rejects.toThrow('初始化主密钥');
      await expect(resetAdminPassword(request, missingKey, send)).rejects.toThrow('重置未完成');
      await expect(stat(join(outputDir, '.fasrun/secrets/startup.key'))).rejects.toMatchObject({ code: 'ENOENT' });
      expect(await readFile(join(outputDir, 'keycloak-admin.enc'))).toEqual(original);
      expect(verifyLocalPassword(initial, (await local())!.passwordHash)).toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }
    for (const invalid of [' ' + password, password + ' ', password + '\tX', 'x'.repeat(257)]) {
      await expect(resetAdminPassword({ ...request, password: invalid }, env, send)).rejects.toThrow('密码需为');
    }
    await expect(resetAdminPassword({ ...request, username: 'member' }, env, send)).rejects.toThrow('不匹配');
    expect(calls).toEqual([]);
    await expect(resetAdminPassword(request, env, () => Promise.reject(new Error(password)))).rejects.toThrow(
      '重置未完成',
    );
    expect(await encrypted()).toBe(initial);
    expect(verifyLocalPassword(initial, (await local())!.passwordHash)).toBe(true);
    expect(await resetAdminPassword(request, env, send)).toEqual({ username: 'admin', temporary: true });
    expect(calls.slice(-3)).toEqual([
      'PUT /admin/realms/fasrun/users/' + admin.memberId + '/reset-password',
      'POST /admin/realms/fasrun/users/' + admin.memberId + '/logout',
      'DELETE /admin/realms/fasrun/attack-detection/brute-force/users/' + admin.memberId,
    ]);
    expect(await encrypted()).toBe(password);
    expect(verifyLocalPassword(password, (await local())!.passwordHash)).toBe(true);
    const logs = await database.withOrg(platform, (tx) =>
      tx.execute(
        sql`select action,details from governance.audit_event where org_id=${platform} and action like 'identity.super_admin_password_reset%'`,
      ),
    );
    expect(logs.rows.filter((row) => row['action'] === 'identity.super_admin_password_reset')).toHaveLength(1);
    expect(JSON.stringify(logs.rows)).not.toContain(password);
    const rerun = await runStartup(options, env);
    expect(await encrypted()).toBe(password);
    expect(JSON.stringify(rerun)).not.toContain(password);
    expect(await readFile(join(outputDir, 'startup.json'), 'utf8')).not.toContain(password);
    await expect(runStartup({ ...options, firstAdminIsPlatformAdmin: false }, env)).rejects.toThrow('兼任');
  } finally {
    await pool.end();
    await db.drop();
    await rm(outputDir, { recursive: true, force: true });
  }
});
