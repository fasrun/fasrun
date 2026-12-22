import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { it, expect, afterEach } from 'vitest';
import { runStartup } from './lib/startup.js';
import { startWizard } from './lib/startup-web.js';

const dirs: string[] = [];
function temp() {
  const parent = mkdtempSync(join(tmpdir(), 'startup-test-'));
  dirs.push(parent);
  return join(parent, 'install');
}
afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));
it('TC-PRF-003 plans without disk or DB access and writes deterministic password-free Keycloak files only on confirmation', async () => {
  const outputDir = temp();
  const env = {
    FASRUN_DATABASE_URL: 'invalid',
    FASRUN_FEISHU_APP_SECRET: randomUUID(),
    FASRUN_STARTUP_ADMIN_PASSWORD: randomUUID(),
  };
  const options = { outputDir, users: { org_admin: { subject: 'ou_test_admin' } } };
  const preview = await runStartup(options, env);
  expect(preview.mode).toBe('plan');
  expect(preview.plan.organization).toMatchObject({ name: '灵控智能', slug: 'lingkong-ai' });
  expect(preview.plan.team.slug).toBe('core-engineering');
  await runStartup({ ...options, planOnly: true, confirm: true }, env);
  expect(existsSync(outputDir)).toBe(false);
  const apply = () => runStartup({ ...options, confirm: true }, { ...env, FASRUN_DATABASE_URL: '' });
  await apply();
  const contents = () => readdirSync(outputDir).map((file) => readFileSync(join(outputDir, file), 'utf8'));
  const before = contents();
  expect(statSync(join(outputDir, '.env.example')).mode & 0o777).toBe(0o600);
  expect(before.join('')).not.toContain(env.FASRUN_FEISHU_APP_SECRET);
  expect(before.join('')).not.toContain(env.FASRUN_STARTUP_ADMIN_PASSWORD);
  const realm = JSON.parse(readFileSync(join(outputDir, 'realm-fasrun.json'), 'utf8')) as Record<string, unknown>;
  expect(realm).toMatchObject({
    realm: 'fasrun',
    loginTheme: 'fasrun',
    displayName: '灵控智能',
    defaultLocale: 'zh-CN',
    clients: [
      {
        clientId: 'fasrun-web',
        attributes: { 'pkce.code.challenge.method': 'S256' },
        redirectUris: ['http://127.0.0.1:7013/auth/callback'],
      },
      { clientId: 'fasrun-cli', attributes: { 'oauth2.device.authorization.grant.enabled': 'true' } },
    ],
    identityProviders: [
      {
        alias: 'feishu',
        providerId: 'oidc',
        config: {
          clientSecret: '${env.FASRUN_FEISHU_APP_SECRET}',
          authorizationUrl: 'https://open.feishu.cn/open-apis/authen/v1/authorize',
        },
      },
    ],
  });
  expect(realm.users).toContainEqual(expect.objectContaining({ id: 'ou_test_admin', enabled: true }));
  await apply();
  expect(contents()).toEqual(before);
  await expect(runStartup({ ...options, feishuSecretEnv: 'SECRET\nBAD=1' }, {})).rejects.toThrow();
});
it('requires a single-use local unlock and an explicit reviewed plan before applying Web configuration', async () => {
  const outputDir = temp();
  const wizard = await startWizard({ outputDir, confirm: true }, {});
  try {
    const { origin, keyFile } = wizard;
    const key = readFileSync(keyFile, 'utf8');
    expect(statSync(keyFile).mode & 0o777).toBe(0o600);
    const login = await (await fetch(origin)).text();
    expect(login).toContain('解锁 Fasrun');
    expect(login).not.toContain(key);
    const post = (path: string, data: Record<string, string>, cookie = '', from = origin) =>
      fetch(origin + path, {
        method: 'POST',
        redirect: 'manual',
        headers: { origin: from, cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(data),
      });
    expect((await post('/unlock', { key }, '', 'http://127.0.0.1:1')).status).toBe(403);
    expect((await post('/unlock', { key: 'wrong' })).status).toBe(403);
    const unlocked = await post('/unlock', { key });
    expect(unlocked.status).toBe(303);
    const cookie = unlocked.headers.get('set-cookie')!.split(';')[0]!;
    expect(existsSync(keyFile)).toBe(false);
    expect((await post('/unlock', { key })).status).toBe(403);
    expect((await post('/apply', { confirm: 'true' }, cookie)).status).toBe(403);
    const review = await post(
      '/review',
      {
        orgName: '灵控智能',
        orgSlug: 'lingkong-ai',
        org_admin: 'ou_demo',
        portalUrl: 'http://127.0.0.1:7013',
        keycloakUrl: 'http://127.0.0.1:8080/realms/fasrun',
        feishuSecretEnv: 'FEISHU_SECRET',
      },
      cookie,
    );
    const html = await review.text();
    expect(html).toContain('ou_demo');
    expect(existsSync(outputDir)).toBe(false);
    const confirm = html.match(/name="confirm" value="([^"]+)"/)![1]!;
    const result = await post('/apply', { confirm }, cookie);
    expect(await result.text()).toContain('配置文件已生成');
    expect(readFileSync(join(outputDir, '.env.example'), 'utf8')).toContain('${FEISHU_SECRET}');
  } finally {
    wizard.close();
    await wizard.closed;
  }
});

it('locks after five failed unlocks and issues a fresh file before reopening saved Web settings', async () => {
  const outputDir = temp();
  const options = { outputDir, confirm: true };
  await runStartup({ ...options, orgName: '测试团队', feishuAppId: 'cli_example' }, {});
  const unlock = (origin: string, key: string) =>
    fetch(origin + '/unlock', {
      method: 'POST',
      redirect: 'manual',
      headers: { origin, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ key }),
    });
  const wizard = await startWizard(options, {});
  const expired = readFileSync(wizard.keyFile, 'utf8');
  try {
    for (let i = 0; i < 5; i++) {
      const result = await unlock(wizard.origin, 'invalid');
      expect(result.status).toBe(403);
      if (i === 4) expect(await result.text()).toContain('向导已锁定');
    }
    await wizard.closed;
    expect(existsSync(wizard.keyFile)).toBe(false);
  } finally {
    wizard.close();
  }
  const reopened = await startWizard(options, {});
  try {
    expect((await unlock(reopened.origin, expired)).status).toBe(403);
    const session = await unlock(reopened.origin, readFileSync(reopened.keyFile, 'utf8'));
    const cookie = session.headers.get('set-cookie')!.split(';')[0]!;
    const response = await fetch(reopened.origin, { headers: { cookie } });
    const html = await response.text();
    expect(html).toContain('测试团队');
    expect(html).toContain('cli_example');
  } finally {
    reopened.close();
    await reopened.closed;
  }
});
