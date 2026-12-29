import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { runStartup } from './lib/startup.js';
import {
  createConnectStoreRepository,
  parseMasterKeyring,
  decryptSecretEnvelope,
} from '@fasrun/plugin-connect-backend';
import { createIdentityDirectoryRepository, createPlatformAdminRepository } from '@fasrun/plugin-identity-backend';
import { createDatabaseService, discoverPluginMigrations, runMigrations } from '@fasrun/backend-defaults';
import { createTestDatabase } from '@fasrun/test-utils';
import { expect, inject, it } from 'vitest';
import { adapters } from './lib/startup-web-preparation.js';
import { startWizard } from './lib/startup-web.js';

it('initializes identity in PostgreSQL after Web confirmation and only shows the temporary Keycloak password on first creation', async () => {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  const outputDir = await mkdtemp(join(tmpdir(), 'fasrun-db-wizard-'));
  const env = {
    FASRUN_STARTUP_MASTER_KEY: randomBytes(32).toString('base64'),
    FASRUN_DATABASE_URL: db.appUrl,
    FASRUN_STARTUP_ADMIN_PASSWORD: randomBytes(24).toString('base64url'),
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
        expect(html.includes('Fasrun 已准备就绪')).toBe(true);
        expect(html.includes('<strong>灵控智能</strong>')).toBe(true);
        expect(html.includes('的工作空间与系统账号已完成初始化，本机安装向导服务已安全关闭。')).toBe(true);
        expect(html.includes('请将以下登录回调地址')).toBe(false);
        expect(html.includes('5 个（含应急）')).toBe(true);
        expect(html.includes('已锁定关闭')).toBe(true);
        expect(html.includes('初始临时密码')).toBe(first);
        const { readCredential } = await adapters.credentials();
        const temporary = await readCredential(outputDir, 'keycloak:fasrun-admin', env);
        expect(html.includes(temporary)).toBe(first);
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
        expect(html.includes(env.FASRUN_STARTUP_ADMIN_PASSWORD)).toBe(false);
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
  };
  const options = { confirm: true, outputDir, provider: 'feishu' as const, feishuAppId: 'cli_boot' };
  try {
    await runMigrations({
      connectionString: db.ownerUrl,
      plugins: discoverPluginMigrations(fileURLToPath(new URL('../../../', import.meta.url))),
    });
    const first = await runStartup(options, env);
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
      config: { appId: 'cli_boot', source: 'startup' },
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
