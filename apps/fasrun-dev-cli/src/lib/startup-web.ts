import { randomBytes } from 'node:crypto';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describeStartup, runStartup, type StartupOptions } from './startup.js';

const escapeHtml = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const roles = { org_admin: '组织管理员', team_lead: '团队负责人', member: '成员', viewer: '只读成员' } as const;
const roleKeys = Object.keys(roles) as (keyof typeof roles)[];
function page(step: number, title: string, body: string) {
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Fasrun Team</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f5f7fb;color:#111b32;font:15px/1.6 system-ui,sans-serif}
main{width:min(690px,94%);margin:6vh auto}header{display:flex;align-items:center;gap:10px;font-weight:700;font-size:19px}
small{color:#164ac1;background:#ebf1ff;border-radius:20px;padding:1px 10px;font-size:12px}
ol{list-style:none;display:flex;gap:6px;padding:0;margin:30px 0 18px}li{flex:1;border-top:3px solid #dae1ec;padding-top:8px;color:#53627a;font-size:14px}li[aria-current]{border-color:#2058d5;color:#154ac0;font-weight:bold}
section{background:white;border:1px solid #dde4ef;box-shadow:0 4px 18px #25375109;border-radius:16px;padding:clamp(18px,4vw,34px)}
h1{margin:0;font-size:23px}h2{font-size:16px;margin:24px 0 5px}p,footer{color:#526078}label{display:block;font-weight:600;margin:14px 0}
input,code{display:block;width:100%;border:1px solid #cbd5e1;border-radius:8px;padding:10px 12px;margin-top:5px;font:inherit;font-weight:400;overflow-wrap:anywhere}code{font:14px/1.6 monospace;background:#f6f8fc}
input:focus{outline:2px solid #245ad0}button,a{display:inline-block;cursor:pointer;margin:12px 12px 0 0;font:inherit;font-weight:600;color:#184ab7}button{border:0;border-radius:8px;background:#1c52cc;padding:9px 20px;color:white}
footer{font-size:13px;margin:18px 0;text-align:center}strong{color:#a63a0b}details{padding:10px 0}summary{cursor:pointer}
</style></head><body><main><header><svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28">
  <defs>
    <linearGradient id="brand" x2="0" y2="1">
      <stop stop-color="#2563eb"/>
      <stop offset="1" stop-color="#1B56C6"/>
    </linearGradient>
  </defs>
  <rect width="28" height="28" rx="7" fill="url(#brand)"/>
  <rect x=".5" y=".5" width="27" height="27" rx="6.5" fill="none" stroke="white" stroke-opacity=".22"/>
  <path fill="white" d="M9.8 6.5H21L19.9 10.6H13.2L12.6 13H16.3V11L20.8 14.9L16.3 18.8V16.8H11.6L10.2 21.7H5.9L9.8 6.5Z"/>
</svg> Fasrun 帆驭 <small>Team</small></header>
<ol>${['解锁', '配置', '确认', '完成'].map((label, i) => '<li' + (step === i ? ' aria-current="step"' : '') + '>' + String(i + 1) + '　' + label + '</li>').join('')}</ol>
<section><h1>${title}</h1>${body}</section><footer>本机安装向导 · 15 分钟后自动关闭</footer></main></body></html>`;
}
function form(options: StartupOptions, error = false) {
  const { plan, portalUrl, feishuSecretEnv } = describeStartup(options);
  const field = (label: string, key: string, value = '', required = true) =>
    `<label>${label}<input name="${key}" value="${escapeHtml(value)}" ${required ? 'required' : ''}></label>`;
  return page(
    1,
    '配置团队工作空间',
    `${error ? '<strong role="alert">请检查组织标识、地址与飞书账号。仅本机可使用 HTTP。</strong>' : ''}
<form method="post" action="/review">
${field('组织名称', 'orgName', plan.organization.name)}${field('组织标识（小写字母、数字和连字符）', 'orgSlug', plan.organization.slug)}
<h2>首位管理员与成员</h2><p>填写飞书应用内的唯一用户标识。留空的账号无法登录。默认团队为核心研发组。</p>
${field('组织管理员 · 飞书 Open ID', 'org_admin', options.users?.org_admin?.subject, false)}
<details><summary>添加团队负责人和成员</summary>${roleKeys
      .slice(1)
      .map((r) => field(roles[r] + ' · 飞书 Open ID', r, options.users?.[r]?.subject, false))
      .join('')}</details>
<h2>登录与回调</h2>${field('门户地址', 'portalUrl', portalUrl)}${field('Keycloak 签发地址', 'keycloakUrl', plan.identityProvider.issuer)}
${field('飞书 App ID', 'feishuAppId', options.feishuAppId, false)}${field('飞书 App Secret 所在环境变量名', 'feishuSecretEnv', feishuSecretEnv)}
<p>请在本机设置密钥与应急管理员密码，无需在网页中输入。</p><button>预览配置</button></form>`,
  );
}

export async function startWizard(options: StartupOptions, env: NodeJS.ProcessEnv = process.env) {
  if (!options.confirm || options.planOnly) throw new Error('Web configuration requires --confirm');
  const { outputDir } = describeStartup(options);
  const dir = await mkdtemp(join(tmpdir(), 'fasrun-startup-'));
  const keyFile = join(dir, 'initialAdminPassword');
  let unlock = randomBytes(32).toString('hex');
  const cookie = 'fasrun_setup=' + randomBytes(32).toString('hex');
  await writeFile(keyFile, unlock, { mode: 0o600, flag: 'wx' });
  let origin = '';
  let draft = options;
  let attempts = 0;
  let pending = '';
  let busy = false;
  const server = createServer((req, res) => {
    void handle(req, res).catch(() => {
      res.writeHead(500);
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
      "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
    );
    res.setHeader('Referrer-Policy', 'same-origin');
    const reject = (status: number) => {
      res.statusCode = status;
      res.end('访问已拒绝。');
    };
    if ('http://' + String(req.headers.host) !== origin || busy || closedForInput) return reject(403);
    const authenticated = !unlock && req.headers.cookie?.split('; ').includes(cookie);
    if (req.method === 'GET' && req.url === '/') {
      if (authenticated) {
        pending = '';
        return res.end(form(draft));
      }
      return res.end(
        page(
          0,
          '解锁 Fasrun',
          `<p>请在安装服务器上读取终端提示的文件，将一次性解锁码粘贴到下方。只有能访问该文件的管理员才能继续。</p><form method="post" action="/unlock"><label>初始解锁码<input type="password" name="key" required autocomplete="off" autofocus></label><button>解锁并继续</button></form>`,
        ),
      );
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
          return res.end(page(0, '向导已锁定', '<p>解锁失败次数过多。请重新启动安装向导，使用新的解锁码。</p>'));
        }
        return res.end(page(0, '解锁码无效', '<a href="/">返回重试</a>'));
      }
      unlock = '';
      await rm(keyFile, { force: true });
      res.setHeader('Set-Cookie', cookie + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=900');
      // Only load editable fields, never a path, command or secret from disk.
      const saved = await readFile(join(outputDir, 'startup.json'), 'utf8').catch(() => null);
      if (saved) {
        const { orgName, orgSlug, portalUrl, keycloakUrl, feishuAppId, feishuSecretEnv, users } = JSON.parse(
          saved,
        ) as Required<StartupOptions>;
        draft = { ...options, orgName, orgSlug, portalUrl, keycloakUrl, feishuAppId, feishuSecretEnv, users };
      }
      res.writeHead(303, { location: '/' });
      return res.end();
    }
    if (!authenticated || busy) return reject(403);
    if (req.url === '/review') {
      pending = '';
      const get = (k: string) => data.get(k)?.trim() ?? '';
      const users: StartupOptions['users'] = {};
      for (const role of roleKeys) if (get(role)) users[role] = { subject: get(role) };
      const next = {
        ...options,
        orgName: get('orgName'),
        orgSlug: get('orgSlug'),
        portalUrl: get('portalUrl'),
        keycloakUrl: get('keycloakUrl'),
        feishuAppId: get('feishuAppId'),
        feishuSecretEnv: get('feishuSecretEnv'),
        users,
      };
      try {
        const { plan, callback, portalUrl } = describeStartup(next);
        draft = next;
        pending = randomBytes(24).toString('hex');
        return res.end(
          page(
            2,
            '确认初始化范围',
            `<p>${escapeHtml(plan.organization.name)} · ${escapeHtml(plan.organization.slug)} / 核心研发组</p>
 <p>${roleKeys.map((r) => roles[r] + '　' + escapeHtml(users[r]?.subject ?? '未绑定')).join('<br>')}</p>
 <h2>门户</h2><code>${escapeHtml(portalUrl)}</code><h2>飞书开放平台 → 安全设置 → 重定向 URL</h2><code>${escapeHtml(callback)}</code>
 <h2>飞书应用</h2><p>App ID ${escapeHtml(next.feishuAppId || '从环境变量读取')}<br>密钥环境变量 ${escapeHtml(next.feishuSecretEnv)}</p>
 <p>配置文件将写入 ${escapeHtml(outputDir)}</p>
 <p>${env.FASRUN_DATABASE_URL ? '将同步组织、账号与权限，并在首次创建应急管理员时显示一次 TOTP 绑定地址。' : '<strong>尚未配置数据库。本次仅生成文件，不创建账号。</strong>'}</p>
 <form method="post" action="/apply"><input type="hidden" name="confirm" value="${pending}"><button>${env.FASRUN_DATABASE_URL ? '确认初始化' : '确认生成配置'}</button><a href="/">返回修改</a></form>`,
          ),
        );
      } catch {
        res.statusCode = 400;
        return res.end(form(draft, true));
      }
    }
    if (req.url !== '/apply' || !pending || data.get('confirm') !== pending) return reject(403);
    busy = true;
    pending = '';
    try {
      const result = await runStartup(draft, env);
      finish(res);
      res.setHeader('Set-Cookie', 'fasrun_setup=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
      res.end(
        page(
          3,
          result.mode === 'applied' ? '初始化完成' : '配置文件已生成',
          `${'totpUri' in result && result.totpUri ? '<strong>请立即绑定应急管理员 TOTP，此地址仅显示一次。</strong><code>' + escapeHtml(result.totpUri) + '</code>' : ''}
 <p>请将以下地址添加至飞书应用的重定向 URL。</p><code>${escapeHtml(result.callback)}</code>
 <p>设置本机环境变量并导入 Realm 后即可登录。已存在的 Realm 需要在 Keycloak 中同步更新。</p><a href="${escapeHtml(result.portalUrl)}/auth/login">前往登录 →</a>`,
        ),
      );
    } catch {
      busy = false;
      res.statusCode = 500;
      res.end(
        page(
          2,
          '初始化未完成',
          '<p>请确认输出目录可写，数据库已迁移，账号为 fasrun_app，已设置应急密码和 TOTP 密钥，已有账号绑定未发生冲突。</p><a href="/">返回配置</a>',
        ),
      );
    }
  }
  await new Promise<void>((ok, fail) => {
    server.once('error', fail);
    server.listen(0, '127.0.0.1', ok);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Cannot start local setup');
  origin = 'http://127.0.0.1:' + String(address.port);
  return { origin, keyFile, closed, close };
}
