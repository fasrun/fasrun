import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { randomUUID, randomBytes } from 'node:crypto';
import { it, expect, afterEach, vi } from 'vitest';
import { runStartup, startupConflict } from './lib/startup.js';
import { syncFeishuDirectory } from './lib/feishu-directory.js';
import { adapters } from './lib/startup-web-preparation.js';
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
    FASRUN_STARTUP_MASTER_KEY: randomBytes(32).toString('base64'),
    FASRUN_KEYCLOAK_SMTP_HOST: 'smtp.example.test',
    FASRUN_KEYCLOAK_SMTP_FROM: 'noreply@example.test',
    FASRUN_KEYCLOAK_SMTP_USER: 'sender',
    FASRUN_KEYCLOAK_SMTP_PASSWORD: randomUUID(),
    FASRUN_DATABASE_URL: 'invalid',
    FASRUN_FEISHU_APP_SECRET: randomUUID(),
    FASRUN_STARTUP_ADMIN_PASSWORD: randomUUID(),
  };
  const options = { outputDir, firstAdminIsPlatformAdmin: false, users: { org_admin: { subject: 'ou_test_admin' } } };
  const preview = await runStartup(options, env);
  expect(preview.mode).toBe('plan');
  expect(preview.plan.organization).toMatchObject({ name: '灵控智能', slug: 'lingkong-ai' });
  expect(preview.plan.team.slug).toBe('core-engineering');
  await runStartup({ ...options, planOnly: true, confirm: true }, env);
  expect(existsSync(outputDir)).toBe(false);
  const apply = () => runStartup({ ...options, confirm: true }, { ...env, FASRUN_DATABASE_URL: '' });
  expect(await apply()).toMatchObject({
    accountIntegrationBootstrapped: false,
    accountIntegrationReason: 'missing_connect_master_key',
  });
  const contents = () => readdirSync(outputDir).map((file) => readFileSync(join(outputDir, file), 'utf8'));
  const before = contents();
  const { readCredential } = await adapters.credentials();
  const syncSecret = await readCredential(outputDir, 'keycloak:admin-sync', env);
  expect(Buffer.from(syncSecret, 'base64url')).toHaveLength(32);
  expect(before.join('')).not.toContain(syncSecret);
  expect(statSync(join(outputDir, 'keycloak-admin-sync.enc')).mode & 0o777).toBe(0o600);
  expect(statSync(join(outputDir, '.env.example')).mode & 0o777).toBe(0o600);
  expect(before.join('')).not.toContain(env.FASRUN_FEISHU_APP_SECRET);
  expect(before.join('')).not.toContain(env.FASRUN_STARTUP_ADMIN_PASSWORD);
  const realm = JSON.parse(readFileSync(join(outputDir, 'realm-fasrun.json'), 'utf8')) as Record<string, unknown>;
  expect(before.join('')).not.toContain(env.FASRUN_KEYCLOAK_SMTP_PASSWORD);
  const profile = (realm['components'] as Record<string, { config: Record<string, string[]> }[]>)[
    'org.keycloak.userprofile.UserProfileProvider'
  ]![0]!;
  const { attributes } = JSON.parse(profile.config['kc.user.profile.config']![0]!) as {
    attributes: { name: string; permissions: { edit: string[] } }[];
  };
  for (const name of ['org_id', 'org_name', 'org_slug', 'member_id', 'team_id', 'team_name', 'roles'])
    expect(attributes.find((a) => a.name === name)?.permissions.edit).toEqual(['admin']);
  expect(realm['smtpServer']).toMatchObject({
    host: '${env.FASRUN_KEYCLOAK_SMTP_HOST}',
    password: '${env.FASRUN_KEYCLOAK_SMTP_PASSWORD}',
  });
  expect(realm['users']).toContainEqual(
    expect.objectContaining({
      serviceAccountClientId: 'fasrun-admin-sync',
      clientRoles: { 'realm-management': ['manage-users', 'view-users', 'query-users'] },
    }),
  );
  expect(realm).toMatchObject({
    realm: 'fasrun',
    loginTheme: 'fasrun',
    emailTheme: 'fasrun',
    displayName: '灵控智能',
    defaultLocale: 'zh-CN',
    clients: [
      {
        clientId: 'fasrun-admin-sync',
        secret: '${env.FASRUN_KEYCLOAK_ADMIN_CLIENT_SECRET}',
        serviceAccountsEnabled: true,
      },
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
  expect(realm.users).toContainEqual(
    expect.objectContaining({ id: preview.plan.accounts.find((a) => a.role === 'org_admin')!.memberId, enabled: true }),
  );
  await apply();
  expect(contents()).toEqual(before);
  await expect(runStartup({ ...options, feishuSecretEnv: 'SECRET\nBAD=1' }, {})).rejects.toThrow();
});
it('preserves mixed-case organization slugs without changing IDs or accepting invalid separators', async () => {
  const original = await runStartup({}, {});
  const mixed = await runStartup({ orgSlug: 'LingKong-AI' }, {});
  expect(mixed.plan.organization).toEqual({ ...original.plan.organization, slug: 'LingKong-AI' });
  expect(mixed.plan.team).toEqual(original.plan.team);
  expect(mixed.plan.accounts).toEqual(original.plan.accounts);
  const max = 'A1b'.repeat(21);
  expect((await runStartup({ orgSlug: max }, {})).plan.organization.slug).toBe(max);
  for (const orgSlug of ['', '-A', 'A-', 'A--B', 'A_B', 'A B', max + 'b']) {
    await expect(runStartup({ orgSlug }, {})).rejects.toThrow('Invalid organization');
  }
});

it('requires a single-use local unlock and an explicit reviewed plan before applying Web configuration', async () => {
  const outputDir = temp();
  const wizard = await startWizard({ outputDir, confirm: true, feishuSecretEnv: 'FEISHU_SECRET' }, {});
  try {
    const { origin, keyFile } = wizard;
    const key = readFileSync(keyFile, 'utf8');
    expect(statSync(keyFile).mode & 0o777).toBe(0o600);
    const login = await (await fetch(origin)).text();
    const checkGuide = (page: string, step: number) => {
      const items = page.match(/<li class="guide-step [^>]*>/g) ?? [];
      expect(items).toHaveLength(5);
      expect(items.findIndex((item) => item.includes('aria-current="step"'))).toBe(step - 1);
      expect(items.filter((item) => item.includes('is-complete'))).toHaveLength(step === 5 ? 5 : step - 1);
      expect(page.includes('data-deadline=')).toBe(step !== 5);
    };
    checkGuide(login, 1);
    const icon = await fetch(origin + '/feishu.png');
    expect(icon.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await icon.arrayBuffer())).toEqual(
      readFileSync(
        new URL('../../../deploy/keycloak-theme/theme/fasrun/login/resources/img/feishu.png', import.meta.url),
      ),
    );
    expect(login).toContain('解锁 Fasrun');
    expect(login).not.toContain(key);
    const post = async (path: string, data: Record<string, string>, cookie = '', from = origin) => {
      const res = await fetch(origin + path, {
        method: 'POST',
        redirect: 'manual',
        headers: { origin: from, cookie, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(data),
      });
      const body = await res.text();
      return { status: res.status, headers: res.headers, text: () => Promise.resolve(body) };
    };
    expect((await post('/unlock', { key }, '', 'http://127.0.0.1:1')).status).toBe(403);
    const invalid = await post('/unlock', { key: 'wrong' });
    expect(invalid.status).toBe(403);
    if (process.platform === 'darwin' && process.env.TMPDIR) {
      const dir = basename(dirname(keyFile));
      const command =
        'pbcopy &lt; &quot;${TMPDIR}' +
        (process.env.TMPDIR.endsWith('/') ? '' : '/') +
        dir +
        '/initialAdminPassword&quot;';
      for (const page of [login, await invalid.text(), await (await fetch(origin)).text()]) {
        expect(page).toContain('复制命令');
        expect(page).toContain(command);
        expect(page).not.toContain(keyFile);
        expect(page).not.toContain(key);
      }
    } else expect(login).not.toContain('pbcopy');
    const unlocked = await post('/unlock', { key });
    expect(unlocked.status).toBe(303);
    const cookie = unlocked.headers.get('set-cookie')!.split(';')[0]!;
    expect(existsSync(keyFile)).toBe(false);
    expect(await (await fetch(origin)).text()).not.toContain('pbcopy');
    expect((await post('/unlock', { key })).status).toBe(403);
    expect((await post('/apply', { confirm: 'true' }, cookie)).status).toBe(403);
    const password = randomUUID();
    const form = await (await fetch(origin, { headers: { cookie } })).text();
    expect(form).toContain('name="firstAdminIsPlatformAdmin" checked');
    const accountData = {
      adminUsername: 'admin',
      adminEmail: 'super@example.org',
      adminPassword: password,
      orgName: '灵控智能',
      orgSlug: 'LingKong-AI',
      org_admin: '李明',
      portalUrl: 'http://127.0.0.1:7013',
      keycloakUrl: 'http://127.0.0.1:8080/realms/fasrun',
    };
    const select = await post(
      '/accounts',
      { ...accountData, keycloakUrl: 'http://127.0.0.1:18080/realms/fasrun' },
      cookie,
    );
    const linkPage = await select.text();
    checkGuide(linkPage, 3);
    expect(linkPage).toContain('<details class="disclosure-wrap" open>');
    expect(linkPage).toContain('当前端口为 18080。');
    expect(linkPage).toContain('http://127.0.0.1:18080/realms/fasrun/broker/feishu/endpoint');
    expect(linkPage).not.toContain('http://127.0.0.1:8080/realms/fasrun/broker/feishu/endpoint');
    expect(linkPage).toContain('返回上一步');
    const back = await (await post('/back', {}, cookie)).text();
    checkGuide(back, 2);
    expect(back).toContain('李明');
    expect(back).toContain('value="LingKong-AI"');
    await post('/accounts', accountData, cookie);
    const review = await post(
      '/review',
      {
        orgName: '灵控智能',
        orgSlug: 'LingKong-AI',
        portalUrl: 'http://127.0.0.1:7013',
        keycloakUrl: 'http://127.0.0.1:8080/realms/fasrun',
        feishuSecretEnv: 'FEISHU_SECRET',
      },
      cookie,
    );
    const html = await review.text();
    checkGuide(html, 4);
    expect(html).toContain('<strong>李明</strong><span class="role-pill">');
    expect(html.match(/class="bind-badge is-pending"/g)).toHaveLength(4);
    expect(html).toContain('>暂不关联</span>');
    expect(html).toContain('LingKong-AI');
    expect(html).toContain('<code>admin</code>');
    expect(html).toContain('super@example.org');
    expect(html.includes(password)).toBe(false);
    expect(html).toContain('账号和密码');
    expect(html).toContain('一次性解锁码已失效');
    expect(html).toContain('确认并开始初始化</span></button>');
    expect(html).toContain('请核对以下配置信息。确认后系统将写入本机安全存储、初始化身份域并创建系统账号。');
    expect(html).not.toContain('预览模式');
    expect(html).not.toContain('配置目录');
    expect(existsSync(outputDir)).toBe(false);
    const confirm = html.match(/name="confirm" value="([^"]+)"/)![1]!;
    const result = await post('/apply', { confirm }, cookie);
    const finished = await result.text();
    checkGuide(finished, 5);
    expect(finished).toContain('配置文件已生成');
    const localRealm = JSON.parse(readFileSync(join(outputDir, 'realm-fasrun.json'), 'utf8')) as {
      users: { username: string }[];
      identityProviders: unknown[];
    };
    expect(JSON.parse(readFileSync(join(outputDir, 'startup.json'), 'utf8'))).toMatchObject({ orgSlug: 'LingKong-AI' });
    expect(localRealm.identityProviders).toEqual([]);
    expect(finished.includes(password)).toBe(false);
    const { readCredential } = await adapters.credentials();
    expect((await readCredential(outputDir, 'keycloak:fasrun-admin', {})) === password).toBe(true);
    expect(localRealm.users).toContainEqual(expect.objectContaining({ username: 'admin', email: 'super@example.org' }));
    expect(localRealm.users.find((user) => user.username === 'org_admin')).toMatchObject({
      firstName: '李明',
      enabled: false,
      attributes: { org_slug: ['LingKong-AI'] },
    });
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
  const unlock = async (origin: string, key: string) => {
    const res = await fetch(origin + '/unlock', {
      method: 'POST',
      redirect: 'manual',
      headers: { origin, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ key }),
    });
    const body = await res.text();
    return { status: res.status, headers: res.headers, text: () => Promise.resolve(body) };
  };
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
    expect(html).toContain('系统账号');
  } finally {
    reopened.close();
    await reopened.closed;
  }
});

it.each(['slack', 'feishu'])(
  'connects %s, limits choices to authorized users and encrypts credentials on confirmation',
  async (provider) => {
    const outputDir = temp();
    const secret = randomUUID();
    const slack = provider === 'slack';
    const appId = slack ? '123.456' : 'cli_test';
    const subject = slack ? 'T01.U01' : 'ou_user';
    const env = {
      FASRUN_STARTUP_MASTER_KEY: randomBytes(32).toString('base64'),
      FASRUN_SLACK_REDIRECT_URL: 'https://setup.example.org/startup/slack/callback',
    };
    const wizard = await startWizard({ outputDir, confirm: true }, env);
    const local = globalThis.fetch;
    const calls: string[] = [];
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input);
      const sent =
        typeof init?.body === 'string' ? init.body : init?.body instanceof URLSearchParams ? init.body.toString() : '';
      calls.push(url.pathname);
      const json = (data: unknown) => Promise.resolve(Response.json(data));
      if (url.hostname === 'slack.com') {
        if (url.pathname === '/api/oauth.v2.access' && sent.includes(secret))
          return json({ ok: true, access_token: 'test-access', team: { id: 'T01' } });
        if (url.pathname === '/api/auth.test') return json({ ok: true, team_id: 'T01', team: '团队' });
        if (url.pathname === '/api/users.list')
          return json({
            ok: true,
            members: [
              { id: 'U01', real_name: '林一', name: 'lin' },
              { id: 'U02', name: 'excluded', is_bot: true },
              { id: 'U03', name: 'excluded', team_id: 'T09' },
              { id: 'U04', name: 'excluded', deleted: true },
            ],
          });
      }
      if (url.hostname === 'open.feishu.cn') {
        if (url.pathname.endsWith('/internal') && sent.includes(secret))
          return json({ code: 0, tenant_access_token: 'test-access' });
        if (url.pathname.endsWith('/scopes') && calls.filter((path) => path === url.pathname).length === 1)
          return Response.json(
            {
              code: 99991672,
              msg: secret,
              error: {
                permission_violations: [
                  { subject: 'contact:contact:access_as_app' },
                  { subject: 'contact:contact:readonly_as_app' },
                  { subject: 'contact:contact.base:readonly' },
                  { subject: secret },
                ],
              },
            },
            { status: 400 },
          );
        if (url.pathname.endsWith('/scopes'))
          return json({
            code: 0,
            data: url.searchParams.has('page_token')
              ? { user_ids: ['ou_user'] }
              : { department_ids: ['0'], has_more: true, page_token: 'next' },
          });
        if (url.pathname.endsWith('/children')) return json({ code: 0, data: { items: [] } });
        if (url.pathname.endsWith('/find_by_department'))
          return json({
            code: 0,
            data: { items: [{ name: 'excluded', open_id: 'ou_old', status: { is_resigned: true } }] },
          });
        if (url.pathname.endsWith('/batch'))
          return json({ code: 0, data: { items: [{ open_id: 'ou_user', name: '林一' }] } });
      }
      throw new Error('unrecognized endpoint');
    });
    try {
      const { origin } = wizard;
      let cookie = '';
      const post = async (path: string, body: Record<string, string>) => {
        const res = await local(origin + path, {
          method: 'POST',
          headers: { cookie, origin, 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams(body),
          redirect: 'manual',
        });
        const text = await res.text();
        return { status: res.status, headers: res.headers, text: () => Promise.resolve(text) };
      };
      const unlocked = await post('/unlock', { key: readFileSync(wizard.keyFile, 'utf8') });
      cookie = unlocked.headers.get('set-cookie')!.split(';')[0]!;
      const html = await (await post('/source', { provider })).text();
      expect(html).toContain(slack ? 'Client Secret' : 'App Secret');
      expect(html).not.toContain('Open ID');
      const missing = await post('/sync', { appId: '  ' });
      expect(missing.status).toBe(400);
      const errorPage = await missing.text();
      expect(errorPage).toContain('请先填写应用的 App ID / Client ID 后再发起同步。');
      expect(errorPage.indexOf('id="app-id-error"')).toBeLessThan(errorPage.indexOf('class="provider-grid"'));
      expect(errorPage).toContain('aria-invalid="true" aria-describedby="app-id-error"');
      expect(errorPage).not.toContain('打开飞书权限管理');
      const data = {
        orgName: '灵控智能',
        orgSlug: 'lingkong-ai',
        portalUrl: 'http://127.0.0.1:7013',
        keycloakUrl: 'https://auth.example.org/realms/fasrun',
        appId,
      };
      const missingSecret = await post('/sync', { ...data, secret: '  ' });
      expect(missingSecret.status).toBe(400);
      const secretPage = await missingSecret.text();
      expect(secretPage).toContain('请先填写应用的 App Secret / Client Secret 后再发起同步。');
      expect(secretPage.indexOf('id="app-secret-error"')).toBeLessThan(secretPage.indexOf('class="provider-grid"'));
      expect(secretPage).toMatch(/name="secret"[^>]*aria-invalid="true" aria-describedby="app-secret-error"/);
      expect(secretPage).not.toContain('打开飞书权限管理');
      expect(secretPage).not.toContain('app-id-error');
      expect(calls).toEqual([]);
      if (!slack) {
        const failed = await post('/sync', { ...data, secret });
        expect(failed.status).toBe(400);
        const detail = await failed.text();
        expect(detail).toContain('读取通讯录授权范围');
        expect(detail).toContain('99991672');
        expect(detail).toContain('获取通讯录基本信息');
        expect(detail).toContain('>contact:contact.base:readonly</code>');
        expect(detail).not.toContain('contact:contact:access_as_app');
        expect(detail).not.toContain('contact:contact:readonly_as_app');
        expect(detail).toContain('重试同步');
        expect(detail).toContain('placeholder="••••••••••••"');
        expect(detail).not.toContain(secret);
        expect(detail).not.toContain('test-access');
      }
      const sync = await post('/sync', slack ? { ...data, secret } : data);
      if (slack) {
        const url = new URL(sync.headers.get('location')!);
        expect(url.origin).toBe('https://slack.com');
        expect(url.searchParams.get('scope')).toBe('users:read');
        expect(url.href).not.toContain(secret);
        const cb = async (state: string) => {
          const res = await local(origin + '/startup/slack/callback?code=code&state=' + state);
          const text = await res.text();
          return { status: res.status, headers: res.headers, text: () => Promise.resolve(text) };
        };
        expect((await cb('invalid')).status).toBe(403);
        const state = url.searchParams.get('state')!;
        expect(await (await cb(state)).text()).toContain('已授权');
        expect((await cb(state)).status).toBe(403);
      } else expect(sync.status).toBe(200);
      const people = await (await local(origin, { headers: { cookie } })).text();
      expect(people).toContain('林一');
      expect(people).toContain('placeholder="••••••••••••"');
      expect(people).not.toContain('value="••••••••••••"');
      expect(people).toContain('已同步企业成员，可为系统账号关联对应登录人');
      expect(people).toContain('class="mapping-count mono">1 ');
      expect(people).not.toContain('id="search"');
      expect(people.match(/暂不关联（稍后在控制台配置）/g)).toHaveLength(4);
      expect(people).not.toContain('excluded');
      expect(people).not.toContain(secret);
      expect((await post('/review', { ...data, org_admin: 'unknown' })).status).toBe(400);
      expect((await post('/review', { ...data, org_admin: slack ? 'T01.U04' : 'ou_old' })).status).toBe(400);
      expect((await post('/review', { ...data, org_admin: subject, member: subject })).status).toBe(400);
      const preview = await (await post('/review', { ...data, org_admin: subject })).text();
      expect(preview).toContain('已关联：林一');
      expect(preview).toContain('登录关联方式');
      expect(preview).toContain('密钥状态');
      expect(preview).not.toContain('登录回调');
      expect(preview.match(/class="bind-badge is-bound"/g)).toHaveLength(1);
      expect(preview.match(/class="bind-badge is-pending"/g)).toHaveLength(3);
      expect(preview).toContain('返回上一步');
      expect(preview).toContain('action="/edit-links"');
      const previous = await (await post('/edit-links', {})).text();
      expect(previous).toContain('value="' + subject + '" selected');
      const stale = preview.match(/name="confirm" value="([^"]+)"/)![1]!;
      expect((await post('/apply', { confirm: stale })).status).toBe(403);
      const finalReview = await (await post('/review', { ...data, org_admin: subject })).text();
      expect(preview).not.toContain(secret);
      expect(existsSync(outputDir)).toBe(false);
      const confirm = finalReview.match(/name="confirm" value="([^"]+)"/)![1]!;
      const applied = await post('/apply', { confirm });
      expect(applied.status).toBe(200);
      const completed = await applied.text();
      expect(completed.includes('本次初始化未注入 FASRUN_CONNECT_MASTER_KEY')).toBe(true);
      expect(completed.includes('test-access')).toBe(false);
      const realm = JSON.parse(readFileSync(join(outputDir, 'realm-fasrun.json'), 'utf8')) as {
        identityProviders: { alias: string; config: { defaultScope?: string } }[];
      };
      expect(realm.identityProviders.map((p) => p.alias)).toEqual([provider]);
      expect(realm.identityProviders[0]?.config.defaultScope).toBe(slack ? 'openid profile email' : undefined);
      expect(JSON.stringify(realm)).toContain(subject);
      expect(statSync(join(outputDir, provider + '.enc')).mode & 0o777).toBe(0o600);
      for (const f of readdirSync(outputDir)) expect(readFileSync(join(outputDir, f), 'utf8')).not.toContain(secret);
      expect(calls.length).toBeGreaterThan(2);
    } finally {
      spy.mockRestore();
      wizard.close();
      await wizard.closed;
    }
  },
);

it('distinguishes Feishu credential rejection from a connection failure without reflecting raw errors', async () => {
  const secret = randomUUID();
  const verified = vi.fn();
  const spy = vi
    .spyOn(globalThis, 'fetch')
    .mockRejectedValue(new Error(secret))
    .mockResolvedValueOnce(Response.json({ code: 10014, msg: secret }));
  try {
    await expect(syncFeishuDirectory('cli_test', secret, verified)).rejects.toThrow(/验证应用凭证.*App Secret.*10014/);
    await expect(syncFeishuDirectory('cli_test', secret, verified)).rejects.toThrow(/无法连接 open.feishu.cn/);
    expect(verified).not.toHaveBeenCalled();
  } finally {
    spy.mockRestore();
  }
});

it('keeps authorized Feishu members when reading department metadata is forbidden', async () => {
  const denied = () => Response.json({ code: 99991672 }, { status: 403 });
  const spy = vi
    .spyOn(globalThis, 'fetch')
    .mockRejectedValue(new Error('unexpected request'))
    .mockResolvedValueOnce(Response.json({ code: 0, tenant_access_token: 'test-access' }))
    .mockResolvedValueOnce(Response.json({ code: 0, data: { department_ids: ['od_test'] } }))
    .mockResolvedValueOnce(denied())
    .mockResolvedValueOnce(denied())
    .mockResolvedValueOnce(Response.json({ code: 0, data: { items: [{ open_id: 'ou_user', name: '林一' }] } }));
  try {
    const result = await syncFeishuDirectory('cli_test', randomUUID());
    expect(result.people).toEqual([
      { subject: 'ou_user', name: '林一', department: '', departmentPath: [], active: true },
    ]);
    expect(result.warning).toMatch(/读取子部门.*99991672/);
  } finally {
    spy.mockRestore();
  }
});

it('keeps same-name directory users distinct and protects saved subjects on replay', () => {
  const saved = {
    portalUrl: 'http://127.0.0.1:7013',
    feishuAppId: 'cli_test',
    users: { org_admin: { name: '陈月', subject: 'ou_1' } },
  };
  const other = { name: '陈月', subject: 'ou_2' };
  expect(startupConflict(saved, { ...saved, users: { ...saved.users, member: other } })).toBeUndefined();
  expect(startupConflict(saved, { ...saved, users: { org_admin: other } })).toContain('已有账号关联');
  expect(startupConflict(saved, { ...saved, users: {} })).toContain('已有账号关联');
  expect(startupConflict(saved, { ...saved, feishuAppId: 'cli_different' })).toContain('已有登录配置');
});

it('generates a confidential directory client without persisting its secret and permits UUID-backed linked accounts', async () => {
  const outputDir = temp();
  const secret = randomUUID();
  await runStartup({ outputDir, confirm: true }, { FASRUN_KEYCLOAK_ADMIN_CLIENT_SECRET: secret });
  const raw = readFileSync(join(outputDir, 'realm-fasrun.json'), 'utf8');
  expect(raw).not.toContain(secret);
  const realm = JSON.parse(raw) as { registrationAllowed: boolean; clients: object[]; users: object[] };
  expect(realm.registrationAllowed).toBe(false);
  expect(realm.clients).toContainEqual(
    expect.objectContaining({
      clientId: 'fasrun-admin-sync',
      publicClient: false,
      serviceAccountsEnabled: true,
      defaultClientScopes: ['basic', 'roles', 'kc-admin-api'],
    }),
  );
  expect(realm.users).toContainEqual(
    expect.objectContaining({
      serviceAccountClientId: 'fasrun-admin-sync',
      clientRoles: { 'realm-management': ['manage-users', 'view-users', 'query-users'] },
    }),
  );
  const java = readFileSync(new URL('../../../deploy/keycloak/FeishuFactory.java', import.meta.url), 'utf8');
  expect(java.split('getFirstAttribute("member_id").isBlank')).toHaveLength(3);
  expect(java).not.toContain('getId().equals(');
});

it('keeps untrusted Feishu URLs out of startup artifacts and rejects malformed Slack workspace IDs', async () => {
  const outputDir = temp();
  const env = {
    FASRUN_KEYCLOAK_ADMIN_CLIENT_SECRET: randomUUID(),
    FASRUN_FEISHU_API_BASE_URL: 'https://open.larksuite.com.example.org',
  };
  await runStartup({ outputDir, confirm: true }, env);
  const template = readFileSync(join(outputDir, '.env.example'), 'utf8');
  expect(template).toContain('FASRUN_FEISHU_API_BASE_URL=https://open.feishu.cn');
  expect(template).not.toContain(env.FASRUN_FEISHU_API_BASE_URL);
  for (const slackTeamId of ['T', 'TX/invalid', 'T' + 'A'.repeat(64)]) {
    await expect(runStartup({ provider: 'slack', slackTeamId }, {})).rejects.toThrow('Invalid Slack workspace');
  }
});
