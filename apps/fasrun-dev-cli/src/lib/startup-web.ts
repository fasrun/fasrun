import { slackAuthorize, slackGrant, syncSlack } from './slack-directory.js';
import { FeishuSyncError, syncFeishuDirectory, type Contact } from './feishu-directory.js';
// eslint-disable-next-line fasrun/dependency-direction -- Shared deployment credential format bundled by tsdown.
import { saveCredential, readCredential } from '../../../../deploy/keycloak/credentials.mjs';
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
.pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(235px,100%),1fr));gap:0 16px}select{font:inherit;font-weight:400;width:100%;margin-top:5px;border:1px solid #cbd5e1;background:white;color:inherit;padding:11px;border-radius:8px}.pair label{min-width:0;margin:8px 0}.secret{position:relative;margin-top:-9px}.secret input{padding-right:48px}.secret button{position:absolute;right:2px;top:2px;margin:0;padding:0;display:grid;place-items:center;height:calc(100% - 4px);width:44px;background:transparent;color:#475569}.slash{display:none}[aria-pressed=true] .slash{display:block}p a{margin:0}p{font-size:14px}
.source{display:flex;gap:12px;margin:8px 0}.source button{margin:0;flex:1;background:white;color:#34435b;border:1px solid #cbd5e1}.source [aria-pressed=true]{border-color:#235ad5;color:#1749b8;background:#edf4ff}.copy{font-size:13px;padding:5px 10px;margin-top:6px}.secondary{background:white;color:#25447a;border:1px solid #cbd5e1}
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
<ol>${['解锁', '系统账号', '登录关联', '确认', '完成'].map((label, i) => '<li' + (step === i ? ' aria-current="step"' : '') + '>' + String(i + 1) + '　' + label + '</li>').join('')}</ol>
<section><h1>${title}</h1>${body}</section><footer>本机安装向导 · 15 分钟后自动关闭</footer></main></body></html>`;
}
const clientScript = `
document.querySelectorAll(".copy").forEach(b=>b.onclick=async()=>{try{await navigator.clipboard.writeText(b.previousElementSibling.textContent);b.textContent="已复制"}catch{b.textContent="请选中地址复制"}});
const button = document.getElementById("eye");
const input = document.getElementById("secret");
button.onclick = () => {
  input.type = input.type === "password" ? "text" : "password";
  button.setAttribute("aria-pressed", String(input.type === "text"));
  button.title = input.type === "text" ? "隐藏密钥" : "查看密钥";
  button.setAttribute("aria-label",button.title);
};
const filter=document.getElementById("search");
const lists=[...document.querySelectorAll("select")];
const choices=lists.map(list=>[...list.options]);
function update() {
  const taken=lists.map(list=>list.value);
  lists.forEach((list,i)=>{
    const selected=list.value;
    const visible=choices[i].filter(o=>!o.value || o.value===selected || o.text.toLowerCase().includes(filter.value.trim().toLowerCase()));
    list.replaceChildren(...visible);
    list.value=selected;
    visible.forEach(o=>o.disabled=!!o.value && o.value!==selected && taken.includes(o.value));
  });
}
if(filter){filter.oninput=update;lists.forEach(list=>list.onchange=update);update();}
document.querySelector("form").onsubmit = e => {
  if(e.submitter?.formAction.endsWith("/sync")) e.submitter.textContent="正在同步通讯录…";
  input.type="password";
};
`;
function accounts(options: StartupOptions, message = '') {
  const { plan, portalUrl } = describeStartup(options);
  const field = (label: string, key: string, value: string) =>
    '<label>' + label + '<input name="' + key + '" required value="' + escapeHtml(value) + '"></label>';
  return page(
    1,
    '创建 Fasrun 系统账号',
    `
<form method="post" action="/accounts">
${message ? '<strong role="alert">' + escapeHtml(message) + '</strong>' : ''}
${field('组织名称', 'orgName', plan.organization.name)}
<h2>核心研发组</h2><p>系统会创建以下账号并分配权限。可直接使用默认名称，也可修改显示名称。下一步可以关联飞书或 Slack。</p>
<div class="pair">${roleKeys.map((r) => field(roles[r], r, plan.accounts.find((a) => a.role === r)!.name)).join('')}</div>
<p>平台应急管理员 fasrun-admin 单独创建，不需要关联第三方账号。</p>
<details><summary>高级设置</summary><label>组织标识<input name="orgSlug" required maxlength="63" pattern="[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*" aria-describedby="slug-help" value="${escapeHtml(plan.organization.slug)}"></label>
<p id="slug-help">可混用大小写英文字母和数字，短横线只能用在两段之间。最多 63 个字符，大小写不同也视为同一组织。</p>${field('门户地址', 'portalUrl', portalUrl)}${field('Keycloak 签发地址', 'keycloakUrl', plan.identityProvider.issuer)}</details>
<button>下一步 · 选择登录方式</button></form>`,
  );
}
function form(
  options: StartupOptions,
  contacts: Contact[],
  connected: boolean,
  message = '',
  redirect = '',
  managed = false,
  verified = false,
) {
  const { plan } = describeStartup(options);
  const slack = options.provider === 'slack';
  const feishuConsole = options.feishuAppId
    ? 'https://open.feishu.cn/app/' + encodeURIComponent(options.feishuAppId) + '/auth'
    : 'https://open.feishu.cn/app';
  const copy = (value: string) =>
    '<code>' + escapeHtml(value) + '</code><button class="copy secondary" type="button">复制地址</button>';
  const field = (label: string, key: string, value = '', required = true) =>
    `<label>${label}<input name="${key}" value="${escapeHtml(value)}" ${required ? 'required' : ''}></label>`;
  const counts = new Map<string, number>();
  for (const person of contacts) counts.set(person.name, (counts.get(person.name) ?? 0) + 1);
  const picker = roleKeys
    .map((role) => {
      const current = options.users?.[role];
      const entries = contacts.map((person) => {
        const label = [
          person.name,
          person.department,
          counts.get(person.name)! > 1 ? '尾号 ' + person.subject.slice(-6) : '',
        ]
          .filter(Boolean)
          .join(' · ');
        return (
          '<option value="' +
          escapeHtml(person.subject) +
          '" ' +
          (current?.subject === person.subject ? 'selected' : '') +
          '>' +
          escapeHtml(label) +
          '</option>'
        );
      });
      return (
        '<label>' +
        escapeHtml(options.accountNames?.[role] || roles[role]) +
        ' · ' +
        roles[role] +
        '<select name="' +
        role +
        '"><option value="">暂不关联' +
        '</option>' +
        entries.join('') +
        '</select></label>'
      );
    })
    .join('');
  return page(
    2,
    '关联登录账号',
    `
<form method="post" action="/review" autocomplete="off">
<p>${escapeHtml(plan.organization.name)} · 关联后即可使用对应账号登录。可以跳过此步，稍后再关联。</p>
<div class="source"><button type="submit" formnovalidate formaction="/source" name="provider" value="feishu" aria-pressed="${!slack}">飞书</button><button type="submit" formnovalidate formaction="/source" name="provider" value="slack" aria-pressed="${slack}">Slack</button></div>
${slack ? '<p>在 <a href="https://api.slack.com/apps" target="_blank" rel="noreferrer">Slack 应用管理 ↗</a> 选择应用，允许读取成员（users:read）。</p>' : '<p>在 <a href="https://open.feishu.cn/app" target="_blank" rel="noreferrer">飞书开放平台 ↗</a> 打开企业自建应用，授权读取通讯录并发布。</p>'}
<details><summary>查看并复制回调地址</summary><p>登录回调</p>${copy(slack ? plan.identityProvider.issuer + '/broker/slack/endpoint' : plan.identityProvider.feishu.callback)}${slack && redirect ? '<p>成员授权回调</p>' + copy(redirect) : ''}</details>
${field(slack ? 'Client ID' : 'App ID', 'appId', slack ? options.slackClientId : options.feishuAppId, false)}
<label for="secret">${slack ? 'Client Secret' : 'App Secret'}</label><div class="secret"><input id="secret" name="secret" type="password" autocomplete="new-password" maxlength="256" spellcheck="false" placeholder="${connected || verified ? '已验证，留空继续使用' : '粘贴应用密钥，已保存时可留空'}"><button type="button" id="eye" aria-label="查看密钥" title="查看密钥" aria-pressed="false"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/><path class="slash" d="M3 3L21 21"/></svg></button></div>
<p>${managed ? '密钥由部署环境提供，无需填写。' : '密钥将在确认后加密保存。已有密钥可留空。'}</p>

${slack && !redirect ? '<p>Slack 登录需使用 HTTPS 回调地址。当前未配置 HTTPS 授权回调。可在 Slack 安装应用后，使用已授权的 Bot Token 同步。</p>' : ''}
${slack ? '<details ' + (!redirect ? 'open' : '') + '><summary>使用已授权的工作区</summary><label>Bot Token（仅用于本次同步）<input type="password" name="botToken" autocomplete="off" placeholder="已在部署环境配置时可留空"></label></details>' : ''}
<button formaction="/sync"  formnovalidate>${connected ? '重新同步' : slack ? '授权并同步 Slack 成员' : verified ? '重试同步' : '连接并同步飞书成员'}</button>
${message ? '<div role="alert"><p><strong>' + escapeHtml(message) + '</strong></p>' + (!slack ? '<a href="' + feishuConsole + '" target="_blank" rel="noreferrer">打开飞书权限管理 ↗</a>' + (verified ? '<p>应用凭证已验证，当前向导内可直接重试。</p>' : '') : '') + '</div>' : ''}
${connected ? '<h2>关联已有系统账号 · 已同步 ' + String(contacts.length) + ' 人</h2><p>默认团队为核心研发组。同一人只能选择一次。</p><input type="search" id="search" aria-label="搜索成员" placeholder="按姓名或部门筛选"><div class="pair">' + picker + '</div>' : '<p>同步后可按姓名选择成员。未关联的账号仍会创建，暂时无法通过第三方登录。</p>'}
<div><button type="submit" class="secondary" formnovalidate formaction="/back">← 返回上一步</button><button type="submit" formaction="/review">${connected ? '预览配置' : '稍后关联，预览配置'}</button></div></form><script src="/wizard.js"></script>`,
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
  const feishuKey = options.feishuSecretEnv ?? 'FASRUN_FEISHU_APP_SECRET';
  let draft: StartupOptions = { ...options, feishuAppId: options.feishuAppId || env.FASRUN_FEISHU_APP_ID || '' };
  let retry: { id: string; secret: string } | undefined;
  let connection: { id: string; secret: string; people: Contact[]; external: boolean } | undefined;
  let grant: { state: string; id: string; secret: string; expires: number; external: boolean } | undefined;
  const redirect = env.FASRUN_SLACK_REDIRECT_URL ?? '';
  const render = (message = '') =>
    form(
      draft,
      connection?.people ?? [],
      !!connection,
      message,
      redirect,
      !!env[draft.provider === 'slack' ? 'FASRUN_SLACK_CLIENT_SECRET' : feishuKey],
      !!retry && retry.id === draft.feishuAppId,
    );
  let linking = false;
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
      "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self' https://slack.com; base-uri 'none'",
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
        const result = await slackGrant(current.id, current.secret, redirect, code);
        connection = { id: current.id, secret: current.secret, external: current.external, people: result.people };
        draft = { ...draft, slackTeamId: result.team };
        return res.end(
          page(
            2,
            'Slack 已授权',
            '<p>' +
              escapeHtml(result.name) +
              ' · 已同步 ' +
              String(result.people.length) +
              ' 人</p><a href="' +
              origin +
              '/continue">返回向导选择成员</a>',
          ),
        );
      } catch {
        return res.end(page(2, 'Slack 授权未完成', '<a href="' + origin + '/continue">返回向导重试</a>'));
      } finally {
        busy = false;
      }
    }
    if ('http://' + String(req.headers.host) !== origin || busy || closedForInput) return reject(403);
    const authenticated = !unlock && req.headers.cookie?.split('; ').includes(cookie);
    if (req.method === 'GET' && req.url === '/continue') {
      return res.end(page(2, '继续配置', '<a href="/">返回向导</a><meta http-equiv="refresh" content="0;url=/">'));
    }
    if (req.method === 'GET' && req.url === '/wizard.js' && authenticated) {
      res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
      return res.end(clientScript);
    }
    if (req.method === 'GET' && req.url === '/') {
      if (authenticated) {
        pending = '';
        return res.end(linking ? render() : accounts(draft));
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
        } = JSON.parse(saved) as Required<StartupOptions>;
        draft = {
          ...options,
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
        accountNames,
        orgName: get('orgName'),
        orgSlug: get('orgSlug'),
        keycloakUrl: get('keycloakUrl'),
        portalUrl: get('portalUrl'),
      };
      try {
        describeStartup(next);
      } catch {
        res.statusCode = 400;
        return res.end(accounts(draft, '请检查账号名称、组织标识和服务地址。'));
      }
      draft = next;
      linking = true;
      return res.end(render());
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
      return res.end(accounts(draft));
    }
    if (req.url === '/source') {
      linking = true;
      const provider = data.get('provider') === 'slack' ? 'slack' : 'feishu';
      if (provider !== (draft.provider ?? 'feishu')) {
        connection = undefined;
        retry = undefined;
        grant = undefined;
        pending = '';
        draft = {
          ...options,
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
        ...options,
        accountNames: draft.accountNames ?? {},
        orgName: draft.orgName ?? '灵控智能',
        orgSlug: draft.orgSlug ?? 'lingkong-ai',
        portalUrl: draft.portalUrl ?? 'http://127.0.0.1:7013',
        keycloakUrl: draft.keycloakUrl ?? 'http://127.0.0.1:8080/realms/fasrun',
        deferLogin: !connection && !Object.keys(draft.users ?? {}).length,
        provider: draft.provider ?? 'feishu',
        ...(slack ? { slackClientId: appId, slackTeamId: draft.slackTeamId ?? '' } : { feishuAppId: appId }),
        feishuSecretEnv: secretName,
        users,
      };
      const invalid = (message: string) => {
        res.statusCode = 400;
        return res.end(render(message));
      };
      try {
        describeStartup(next);
      } catch {
        return invalid('请检查组织标识、门户地址、签发地址与 App ID。');
      }
      if (req.url === '/sync') {
        busy = true;
        const retained = appId === oldId ? (draft.users ?? {}) : {};
        draft = { ...next, users: retained };
        const previous = connection?.id === appId ? connection.secret : retry?.id === appId ? retry.secret : '';
        retry = undefined;
        connection = undefined;
        try {
          if (!appId) return invalid(slack ? '请先填写 Slack Client ID。' : '请先填写飞书 App ID。');
          const provided = get('secret');
          const external = env[secretName];
          if (external && provided && provided !== external)
            return invalid('密钥已由部署环境管理，请留空或在部署环境中更新。');
          const secret =
            external || provided || previous || (await readCredential(outputDir, prefix + appId, env).catch(() => ''));
          if (!secret || secret.length > 256 || /\s/.test(secret)) return invalid('请粘贴应用密钥，再同步通讯录。');
          if (slack) {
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
            connection = { id: appId, secret, external: !!external, people: result.people };
            return res.end(render());
          }
          const { people, warning } = await syncFeishuDirectory(appId, secret, () => {
            retry = { id: appId, secret };
          });
          if (!people.length && warning) return invalid(warning);
          if (!people.length) return invalid('没有找到可用成员，请检查通讯录授权范围是否包含部门或人员。');
          connection = { id: appId, secret, people, external: !!external };
          retry = undefined;
          return res.end(render(warning ? '仅同步了部分成员。' + warning : ''));
        } catch (error) {
          if (error instanceof FeishuSyncError) return invalid(error.message);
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
        const { plan, callback, portalUrl } = describeStartup(next);
        linking = true;
        draft = next;
        pending = randomBytes(24).toString('hex');
        return res.end(
          page(
            3,
            '确认初始化范围',
            `<p>${escapeHtml(plan.organization.name)} · ${escapeHtml(plan.organization.slug)} / 核心研发组</p>
 <p>${roleKeys.map((r) => roles[r] + ' · ' + escapeHtml(plan.accounts.find((a) => a.role === r)!.name) + ' → ' + escapeHtml(users[r]?.name ?? (users[r] ? '已关联' : '暂不关联'))).join('<br>')}</p>
 <h2>门户</h2><code>${escapeHtml(portalUrl)}</code><h2>${slack ? 'Slack · ' + escapeHtml(draft.slackTeamId ?? '') : '飞书'} 登录回调</h2><code>${escapeHtml(callback)}</code>
 <h2>${slack ? 'Slack' : '飞书'} 应用</h2><p>${escapeHtml(appId || '从环境变量读取')}<br>${connection ? (connection.external ? '使用部署环境提供的密钥' : '应用密钥将加密保存') : '本次未同步通讯录'}</p>
 <p>配置文件将写入 ${escapeHtml(outputDir)}</p>
 <p>${env.FASRUN_DATABASE_URL ? '将同步组织、账号与权限，并在首次创建应急管理员时显示一次 TOTP 绑定地址。' : '<strong>尚未配置数据库。本次仅生成文件，不创建账号。</strong>'}</p>
 <form method="post" action="/apply"><input type="hidden" name="confirm" value="${pending}"><button>${env.FASRUN_DATABASE_URL ? '确认初始化' : '确认生成配置'}</button><a href="/">← 返回上一步</a></form>`,
          ),
        );
      } catch {
        res.statusCode = 400;
        return res.end(render('请为不同角色选择不同成员。'));
      }
    }
    if (req.url !== '/apply' || !pending || data.get('confirm') !== pending) return reject(403);
    busy = true;
    pending = '';
    try {
      if (connection && !connection.external) {
        await saveCredential(outputDir, prefix + connection.id, connection.secret, env);
      }
      const result = await runStartup(draft, connection ? { ...env, [secretName]: connection.secret } : env);
      finish(res);
      res.setHeader('Set-Cookie', 'fasrun_setup=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
      res.end(
        page(
          4,
          result.mode === 'applied' ? '初始化完成' : '配置文件已生成',
          `${'totpUri' in result && result.totpUri ? '<strong>请立即绑定应急管理员 TOTP，此地址仅显示一次。</strong><code>' + escapeHtml(result.totpUri) + '</code>' : ''}
 ${draft.deferLogin ? '<p>已跳过第三方登录。稍后可重新打开向导关联账号。</p>' : '<p>请将以下地址添加至' + (slack ? ' Slack ' : '飞书') + '应用的重定向 URL。</p><code>' + escapeHtml(result.callback) + '</code>'}
 <p>设置本机环境变量并导入 Realm 后即可登录。已存在的 Realm 需要在 Keycloak 中同步更新。</p><a href="${escapeHtml(result.portalUrl)}/auth/login">前往登录 →</a>`,
        ),
      );
    } catch {
      busy = false;
      res.statusCode = 500;
      res.end(
        page(
          3,
          '初始化未完成',
          '<p>请确认输出目录可写，数据库已迁移，账号为 fasrun_app，已设置应急密码和 TOTP 密钥，已有账号绑定未发生冲突。</p><a href="/">返回配置</a>',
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
