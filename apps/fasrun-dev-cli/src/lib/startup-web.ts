import { validStartupPassword } from '@fasrun/plugin-identity-backend';
import type { Contact } from './feishu-directory.js';
import { adapters, createPreparation } from './startup-web-preparation.js';
import {
  head,
  progress,
  page,
  accounts,
  complete,
  form,
  type LinkIssue,
  review,
  unlockView,
  roleKeys,
  esc as escapeHtml,
  t,
} from './startup-web-view.js';
import { scriptHash } from './startup-web-client.js';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { describeStartup, runStartup, savedStartup, startupConflict, type StartupOptions } from './startup.js';

// Directory sync also reports departures. Only active contacts are eligible for initial account binding.
function eligibleContacts(people: Contact[]) {
  return people.filter((person) => person.active !== false);
}

export async function startWizard(options: StartupOptions, env: NodeJS.ProcessEnv = process.env) {
  if (!options.confirm || options.planOnly) throw new Error('Web configuration requires --confirm');
  const { outputDir } = describeStartup(options);
  const dir = await mkdtemp(join(tmpdir(), 'fasrun-startup-'));
  const keyFile = join(dir, 'initialAdminPassword');
  // Only the random directory name is public. Resolve the private temp path in the administrator's shell.
  const unlockCommand =
    process.platform === 'darwin' && process.env.TMPDIR
      ? 'pbcopy < "${TMPDIR}' + (process.env.TMPDIR.endsWith('/') ? '' : '/') + basename(dir) + '/initialAdminPassword"'
      : '';
  let unlock = randomBytes(32).toString('hex');
  const cookie = 'fasrun_setup=' + randomBytes(32).toString('hex');
  await writeFile(keyFile, unlock, { mode: 0o600, flag: 'wx' });
  const preparation = createPreparation();
  const deadline = Date.now() + 15 * 60 * 1000;
  let origin = '';
  const feishuKey = options.feishuSecretEnv ?? 'FASRUN_FEISHU_APP_SECRET';
  let initialPassword = '';
  let installed: StartupOptions | undefined;
  let draft: StartupOptions = { ...options, feishuAppId: options.feishuAppId || env.FASRUN_FEISHU_APP_ID || '' };
  let retry: { id: string; secret: string } | undefined;
  let connection: { botToken?: string; id: string; secret: string; people: Contact[]; external: boolean } | undefined;
  let grant: { state: string; id: string; secret: string; expires: number; external: boolean } | undefined;
  const redirect = env.FASRUN_SLACK_REDIRECT_URL ?? '';
  const render = (message: LinkIssue = '') =>
    form(
      draft,
      deadline,
      connection?.people ?? [],
      !!connection,
      message,
      redirect,
      !!env[draft.provider === 'slack' ? 'FASRUN_SLACK_CLIENT_SECRET' : feishuKey],
      !!retry && retry.id === draft.feishuAppId,
      env.FASRUN_FEISHU_API_BASE_URL,
    );
  let linking = false;
  let attempts = 0;
  let pending = '';
  let busy = false;
  const server = createServer((req, res) => {
    void handle(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(500);
      res.end('暂时无法配置，请检查本机环境。');
    });
  });
  const closed = new Promise<void>((done) =>
    server.once('close', () => {
      clearTimeout(timer);
      void rm(dir, { recursive: true, force: true }).then(done);
    }),
  );
  let closedForInput = false;
  const close = () => {
    closedForInput = true;
    connection = undefined;
    grant = undefined;
    retry = undefined;
    server.close();
  };
  const timer = setTimeout(close, 15 * 60 * 1000);
  const finish = (res: ServerResponse) => {
    closedForInput = true;
    res.setHeader('Connection', 'close');
    res.once('finish', close);
  };
  async function handle(req: IncomingMessage, res: ServerResponse) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; script-src 'sha256-" +
        scriptHash +
        "'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self' https://slack.com; base-uri 'none'",
    );
    res.setHeader('Referrer-Policy', 'same-origin');
    const reject = (status: number) => {
      res.statusCode = status;
      res.end('访问已拒绝。');
    };
    if (req.method === 'GET' && req.url?.startsWith('/startup/slack/callback?') && !closedForInput && !busy && grant) {
      const query = new URL(req.url, origin).searchParams;
      if (grant.state !== query.get('state') || grant.expires < Date.now()) return reject(403);
      const current = grant;
      grant = undefined;
      busy = true;
      res.setHeader('Referrer-Policy', 'no-referrer');
      try {
        const code = query.get('code');
        if (!code) throw new Error('Missing authorization code');
        const { slackGrant } = await adapters.slack();
        const result = await slackGrant(current.id, current.secret, redirect, code);
        connection = {
          id: current.id,
          botToken: result.botToken,
          secret: current.secret,
          external: current.external,
          people: eligibleContacts(result.people),
        };
        draft = { ...draft, slackTeamId: result.team };
        return res.end(
          page(
            2,
            t('Slack 已授权', 'Slack authorized'),
            '<p>' +
              escapeHtml(result.name) +
              ' · 已同步 ' +
              String(connection.people.length) +
              ' 人</p><a href="' +
              origin +
              '/continue">' +
              t('返回向导选择成员', 'Choose members') +
              '</a>',
            deadline,
          ),
        );
      } catch {
        return res.end(
          page(
            2,
            t('Slack 授权未完成', 'Slack authorization failed'),
            '<a href="' + origin + '/continue">' + t('返回向导重试', 'Retry') + '</a>',
            deadline,
          ),
        );
      } finally {
        busy = false;
      }
    }
    if ('http://' + String(req.headers.host) !== origin || busy || closedForInput) return reject(403);
    const authenticated = !unlock && req.headers.cookie?.split('; ').includes(cookie);
    if (req.method === 'GET' && req.url === '/feishu.png') {
      // tsdown copies the Keycloak theme asset next to the bundled CLI.
      const path = import.meta.url.endsWith('.ts')
        ? '../../../../deploy/keycloak-theme/theme/fasrun/login/resources/img/feishu.png'
        : './feishu.png';
      res.setHeader('Content-Type', 'image/png');
      return res.end(await readFile(new URL(path, import.meta.url)));
    }
    if (req.method === 'GET' && req.url === '/continue') {
      return res.end(
        page(
          2,
          t('继续配置', 'Continue setup'),
          '<a href="/">返回向导</a><meta http-equiv="refresh" content="0;url=/">',
          deadline,
        ),
      );
    }
    if (req.method === 'GET' && req.url === '/') {
      if (authenticated) {
        pending = '';
        return res.end(linking ? render() : accounts(draft, deadline, '', !!installed));
      }
      if (!unlock) return res.end(unlockView(deadline, ''));
      // A streamed response also works without JavaScript and needs no public status endpoint.
      res.write(head);
      let failure = '';
      try {
        await preparation.prepare((count, total, stage) => {
          failure = progress(count, total, stage, true);
          if (!res.destroyed) res.write(progress(count, total, stage));
        });
      } catch {
        return res.end(failure + '</body></html>');
      }
      return res.end(unlockView(deadline, unlockCommand, false, true));
    }
    if (
      req.method !== 'POST' ||
      req.headers.origin !== origin ||
      req.headers['content-type'] !== 'application/x-www-form-urlencoded'
    )
      return reject(403);
    let raw = '';
    req.setEncoding('utf8');
    for await (const chunk of req) {
      raw += String(chunk);
      if (raw.length > 8192) return reject(413);
    }
    if (closedForInput) return reject(403);
    const data = new URLSearchParams(raw);
    if (req.url === '/unlock' && unlock) {
      if (data.get('key')?.trim() !== unlock) {
        res.statusCode = 403;
        if (++attempts >= 5) {
          finish(res);
          return res.end(
            page(
              0,
              t('向导已锁定', 'Setup locked'),
              '<p role="alert">' +
                t(
                  '解锁失败次数过多。请重新启动安装向导，使用新的解锁码。',
                  'Too many attempts. Restart setup to get a new code.',
                ) +
                '</p>',
              0,
            ),
          );
        }
        return res.end(unlockView(deadline, unlockCommand, true));
      }
      await preparation.prepare();
      if (!unlock || closedForInput) return reject(403);
      unlock = '';
      await rm(keyFile, { force: true });
      res.setHeader('Set-Cookie', cookie + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=900');
      // Only load editable fields, never a path, command or secret from disk.
      const saved = await savedStartup(outputDir);
      if (saved) {
        const {
          orgName,
          orgSlug,
          portalUrl,
          keycloakUrl,
          feishuAppId,
          users,
          provider,
          slackTeamId,
          slackClientId,
          accountNames,
        } = saved as Required<StartupOptions>;
        installed = saved;
        draft = {
          ...options,
          adminUsername: saved.adminUsername ?? 'fasrun-admin',
          adminEmail: saved.adminEmail ?? '',
          firstAdminIsPlatformAdmin: saved.firstAdminIsPlatformAdmin ?? false,
          deferLogin: saved.deferLogin ?? false,
          orgName,
          orgSlug,
          portalUrl,
          keycloakUrl,
          provider: provider === 'slack' ? 'slack' : 'feishu',
          ...(provider === 'slack' ? { slackClientId, slackTeamId } : { feishuAppId }),
          accountNames: accountNames ?? {},
          feishuSecretEnv: feishuKey,
          users,
        };
      }
      res.writeHead(303, { location: '/' });
      return res.end();
    }
    if (!authenticated || busy) return reject(403);
    if (req.url === '/accounts') {
      pending = '';
      grant = undefined;
      const get = (key: string) => data.get(key)?.trim() ?? '';
      const accountNames: NonNullable<StartupOptions['accountNames']> = {};
      for (const role of roleKeys) if (get(role)) accountNames[role] = get(role);
      const next = {
        ...draft,
        adminUsername: get('adminUsername') || draft.adminUsername || 'fasrun-admin',
        adminEmail: data.has('adminEmail') ? get('adminEmail') : (draft.adminEmail ?? ''),
        firstAdminIsPlatformAdmin: installed
          ? !!installed.firstAdminIsPlatformAdmin
          : data.has('firstAdminIsPlatformAdmin'),
        accountNames,
        orgName: get('orgName'),
        orgSlug: get('orgSlug'),
        keycloakUrl: get('keycloakUrl'),
        portalUrl: get('portalUrl'),
      };
      try {
        describeStartup(next);
        const conflict = startupConflict(installed, next, true);
        if (conflict) {
          res.statusCode = 409;
          return res.end(accounts(draft, deadline, conflict, true));
        }
        if (installed?.orgSlug) next.orgSlug = installed.orgSlug;
      } catch {
        res.statusCode = 400;
        return res.end(
          accounts(draft, deadline, '请检查账号名称、超级管理员用户名与邮箱、组织标识和服务地址。', !!installed),
        );
      }
      if (!installed) {
        const secret = data.get('adminPassword') || '';
        if (secret && !validStartupPassword(secret)) {
          res.statusCode = 400;
          return res.end(accounts(next, deadline, '初始密码需为 16 至 256 个字符，不能包含首尾空白或控制字符。'));
        }
        initialPassword = secret;
      }
      draft = next;
      linking = true;
      return res.end(render());
    }
    if (req.url === '/edit-links' && pending) {
      pending = '';
      linking = true;
      return res.end(render());
    }
    if (req.url === '/edit-accounts' && pending) {
      pending = '';
      linking = false;
      return res.end(accounts(draft, deadline, '', !!installed));
    }
    if (req.url === '/back') {
      pending = '';
      grant = undefined;
      if (connection) {
        const users: NonNullable<StartupOptions['users']> = {};
        for (const role of roleKeys) {
          const person = connection.people.find((p) => p.subject === data.get(role));
          if (person) users[role] = { subject: person.subject, name: person.name };
        }
        if (new Set(Object.values(users).map((u) => u.subject)).size === Object.keys(users).length)
          draft = { ...draft, users };
      } else {
        const id = data.get('appId')?.trim();
        if (id && !Object.keys(draft.users ?? {}).length) {
          const edited = { ...draft, ...(draft.provider === 'slack' ? { slackClientId: id } : { feishuAppId: id }) };
          try {
            describeStartup(edited);
            draft = edited;
          } catch {
            /* Ignore incomplete application IDs on back navigation. */
          }
        }
      }
      linking = false;
      return res.end(accounts(draft, deadline, '', !!installed));
    }
    if (req.url === '/source') {
      linking = true;
      const provider = data.get('provider') === 'slack' ? 'slack' : 'feishu';
      if (installed && !installed.deferLogin && provider !== installed.provider) {
        res.statusCode = 409;
        return res.end(render('已配置登录应用，请在配置中心更换身份源。'));
      }
      if (provider !== (draft.provider ?? 'feishu')) {
        connection = undefined;
        retry = undefined;
        grant = undefined;
        pending = '';
        draft = {
          ...draft,
          provider,
          accountNames: draft.accountNames ?? {},
          orgName: draft.orgName ?? '灵控智能',
          orgSlug: draft.orgSlug ?? 'lingkong-ai',
          keycloakUrl: draft.keycloakUrl ?? 'http://127.0.0.1:8080/realms/fasrun',
          portalUrl: draft.portalUrl ?? 'http://127.0.0.1:7013',
          users: {},
          ...(provider === 'slack'
            ? { slackClientId: env.FASRUN_SLACK_CLIENT_ID ?? '' }
            : { feishuAppId: options.feishuAppId || env.FASRUN_FEISHU_APP_ID || '' }),
        };
      }
      return res.end(render());
    }
    const slack = draft.provider === 'slack';
    const secretName = slack ? 'FASRUN_SLACK_CLIENT_SECRET' : feishuKey;
    const prefix = slack ? 'slack:' : 'feishu:';
    if (req.url === '/review' || req.url === '/sync') {
      pending = '';
      const get = (k: string) => data.get(k)?.trim() ?? '';
      grant = undefined;
      const appId = get('appId');
      const oldId = slack ? draft.slackClientId : draft.feishuAppId;
      const users: NonNullable<StartupOptions['users']> = {};
      const next = {
        ...draft,
        firstAdminIsPlatformAdmin: draft.firstAdminIsPlatformAdmin ?? false,
        accountNames: draft.accountNames ?? {},
        orgName: draft.orgName ?? '灵控智能',
        orgSlug: draft.orgSlug ?? 'lingkong-ai',
        portalUrl: draft.portalUrl ?? 'http://127.0.0.1:7013',
        keycloakUrl: draft.keycloakUrl ?? 'http://127.0.0.1:8080/realms/fasrun',
        deferLogin: !connection && (installed?.deferLogin ?? !Object.keys(draft.users ?? {}).length),
        provider: draft.provider ?? 'feishu',
        ...(slack ? { slackClientId: appId, slackTeamId: draft.slackTeamId ?? '' } : { feishuAppId: appId }),
        feishuSecretEnv: secretName,
        users,
      };
      const invalid = (message: LinkIssue) => {
        res.statusCode = 400;
        return res.end(render(message));
      };
      try {
        describeStartup(next);
      } catch {
        return invalid('请检查组织标识、门户地址、签发地址与 App ID。');
      }
      if (installed && !installed.deferLogin && appId !== (slack ? installed.slackClientId : installed.feishuAppId))
        return invalid('应用标识与已保存的配置不一致，请使用原应用。');
      if (req.url === '/sync') {
        busy = true;
        const retained = appId === oldId ? (draft.users ?? {}) : {};
        draft = { ...next, users: retained };
        const previous = connection?.id === appId ? connection.secret : retry?.id === appId ? retry.secret : '';
        retry = undefined;
        connection = undefined;
        const { FeishuSyncError, syncFeishuDirectory } = await adapters.feishu();
        try {
          const { readCredential } = await adapters.credentials();
          if (!appId) return invalid({ field: 'appId' });
          const provided = get('secret');
          const external = env[secretName];
          if (external && provided && provided !== external)
            return invalid('密钥已由部署环境管理，请留空或在部署环境中更新。');
          const secret =
            external || provided || previous || (await readCredential(outputDir, prefix + appId, env).catch(() => ''));
          if (!secret || secret.length > 256 || /\s/.test(secret)) return invalid({ field: 'secret' });
          if (slack) {
            const { slackAuthorize, syncSlack } = await adapters.slack();
            const bot = get('botToken') || env.FASRUN_SLACK_BOT_TOKEN;
            if (!bot) {
              if (!redirect || new URL(redirect).pathname !== '/startup/slack/callback')
                return invalid('请设置 HTTPS 授权回调或使用已授权工作区的 Bot Token。');
              const state = randomBytes(32).toString('hex');
              const location = slackAuthorize(appId, redirect, state);
              grant = { id: appId, secret, state, expires: Date.now() + 300000, external: !!external };
              res.setHeader('Referrer-Policy', 'no-referrer');
              res.writeHead(303, { location });
              return res.end();
            }
            const result = await syncSlack(bot);
            draft = { ...draft, slackTeamId: result.team };
            connection = {
              id: appId,
              secret,
              botToken: bot,
              external: !!external,
              people: eligibleContacts(result.people),
            };
            return res.end(render());
          }
          const { people: contacts, warning } = await syncFeishuDirectory(
            appId,
            secret,
            () => {
              retry = { id: appId, secret };
            },
            env.FASRUN_FEISHU_API_BASE_URL === 'https://open.larksuite.com',
          );
          const people = eligibleContacts(contacts);
          if (!people.length && warning) return invalid(warning);
          if (!people.length) return invalid('没有找到可用成员，请检查通讯录授权范围是否包含部门或人员。');
          connection = { id: appId, secret, people, external: !!external };
          retry = undefined;
          return res.end(render(warning ? '仅同步了部分成员。' + warning : ''));
        } catch (error) {
          if (error instanceof FeishuSyncError) return invalid(error);
          return invalid(
            slack ? 'Slack 同步失败，请检查工作区授权和 users:read 权限。' : '飞书通讯录数据无法读取，请稍后重试。',
          );
        } finally {
          busy = false;
        }
      }

      if (get('secret') || get('botToken') || (connection && appId !== connection.id))
        return invalid('凭证已改变，请先重新同步通讯录。');
      if (connection) {
        for (const role of roleKeys) {
          const subject = get(role);
          if (!subject) continue;
          const person = connection.people.find((p) => p.subject === subject);
          if (!person) return invalid('请从已同步的通讯录选择成员。');
          users[role] = { subject, name: person.name };
        }
      } else {
        if (roleKeys.some((role) => get(role))) return invalid('请先同步通讯录。');
        if (draft.users && Object.keys(draft.users).length) {
          if (appId !== oldId) return invalid('更换应用后请重新同步。');
          Object.assign(users, draft.users);
        }
      }
      try {
        const conflict = startupConflict(installed, next);
        if (conflict) return invalid(conflict);
        linking = true;
        const token = randomBytes(24).toString('hex');
        const html = review(next, deadline, token, !connection || connection.external);
        draft = next;
        pending = token;
        return res.end(html);
      } catch {
        res.statusCode = 400;
        return res.end(render('请为不同角色选择不同成员。'));
      }
    }
    if (req.url !== '/apply' || !pending || data.get('confirm') !== pending) return reject(403);
    busy = true;
    pending = '';
    try {
      let password: string | undefined;
      const result = await runStartup(
        {
          ...draft,
          onGeneratedPassword: (value) => {
            password = value;
          },
        },
        {
          ...env,
          ...(initialPassword ? { FASRUN_STARTUP_ADMIN_PASSWORD: initialPassword } : {}),
          ...(connection ? { [secretName]: connection.secret } : {}),
          ...(slack && connection?.botToken ? { FASRUN_SLACK_BOT_TOKEN: connection.botToken } : {}),
        },
      );
      if (connection && !connection.external) {
        const { saveCredential, readCredential } = await adapters.credentials();
        const key = prefix + connection.id;
        const prior = await readCredential(outputDir, key, env).catch(() => undefined);
        if (prior !== connection.secret) await saveCredential(outputDir, key, connection.secret, env);
      }

      initialPassword = '';
      finish(res);
      res.setHeader('Set-Cookie', 'fasrun_setup=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
      res.end(
        complete(
          { ...draft, adminUsername: result.plan.accounts.find((a) => a.role === 'platform_admin')!.username },
          result.mode === 'applied',
          password,
          'adminSync' in result ? result.adminSync.credential : undefined,
          'accountIntegrationReason' in result && result.accountIntegrationReason === 'missing_connect_master_key',
        ),
      );
    } catch {
      busy = false;
      res.statusCode = 500;
      res.end(
        page(
          3,
          t('初始化未完成', 'Setup failed'),
          '<p class="view-subtitle" role="alert">' +
            t(
              '请确认配置目录可写，数据库和 TOTP 主密钥已配置，已有账号绑定未发生冲突。',
              'Check output permissions, database settings, administrator credentials and existing links.',
            ) +
            '</p><a class="btn btn-secondary" href="/">' +
            t('返回配置', 'Back') +
            '</a>',
          deadline,
        ),
      );
    }
  }
  await new Promise<void>((ok, fail) => {
    server.once('error', fail);
    server.listen(Number(env.FASRUN_STARTUP_PORT ?? 0), '127.0.0.1', ok);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Cannot start local setup');
  origin = 'http://127.0.0.1:' + String(address.port);
  return { origin, keyFile, closed, close };
}
