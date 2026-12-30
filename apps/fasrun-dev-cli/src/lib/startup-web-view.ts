import { startupFeishuApiBaseUrl } from '@fasrun/plugin-connect-backend';
import { icons as i, logo, serverArt } from './startup-web-art.js';
import { script } from './startup-web-client.js';
import { styles } from './startup-web-styles.js';
import { describeStartup, missingConnectKeyNotice, type StartupOptions } from './startup.js';
import type { Contact, FeishuSyncError } from './feishu-directory.js';

export const esc = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
export const t = (zh: string, en: string) => `<span data-en="${esc(en)}">${esc(zh)}</span>`;
const roles = {
  org_admin: ['组织管理员', 'Organization admin'],
  team_lead: ['团队负责人', 'Team lead'],
  member: ['成员', 'Member'],
  viewer: ['只读成员', 'Viewer'],
} as const;
export const roleKeys = Object.keys(roles) as (keyof typeof roles)[];
const badges = {
  org_admin: t('组织管理', 'Administration'),
  team_lead: t('管理与审批', 'Approvals'),
  member: t('日常执行', 'Execution'),
  viewer: t('只读访问', 'Read only'),
};
const steps = [
  {
    label: t('解锁', 'Unlock'),
    title: t('解锁安装向导', 'Unlock setup'),
  },
  {
    label: t('系统账号', 'Accounts'),
    title: t('设置组织与团队账号', 'Set up your organization and accounts'),
  },
  {
    label: t('登录关联', 'Sign-in'),
    title: t('关联飞书或 Slack', 'Link Feishu or Slack'),
  },
  {
    label: t('确认', 'Review'),
    title: t('核对并保存设置', 'Review and save your settings'),
  },
  {
    label: t('完成', 'Done'),
    title: t('查看结果与登录指引', 'Check the results and sign-in instructions'),
  },
] as const;
export const head = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fasrun 帆驭 · Team 系统初始化向导</title><style>${styles}</style></head><body data-fasrun-form>`;

export function progress(completed: number, total: number, stage: string, failed = false) {
  const label = failed ? stage + '准备失败，请检查本机安装后重试。' : stage ? '正在准备' + stage : '准备就绪';
  return `<section class="boot" role="status">${logo.replaceAll('brand', 'boot' + String(completed) + (failed ? 'error' : ''))}<strong>Fasrun 帆驭</strong>
  <progress aria-label="准备进度" max="${total}" value="${completed}"></progress>
  <span>${esc(label)}</span>${failed ? '<a class="btn btn-secondary" href="/">重试</a>' : ''}</section>`;
}

export function page(step: number, title: string, body: string, deadline: number, streamed = false) {
  const done = step === 4;
  const error = body.includes('role="alert"');
  const color = error ? '#DC2626' : done ? '#16A34A' : step === 0 ? '#D97706' : '#1B56C6';
  const countdown = !done && deadline > 0;
  const guide = steps
    .map(({ title }, idx) => {
      const active = idx === step;
      const complete = idx < step || done;
      return `<li class="guide-step ${complete ? 'is-complete' : active ? 'is-current' : ''}" ${active ? 'aria-current="step"' : ''}>
      <span class="guide-marker" aria-hidden="true">${complete ? i.checkSm : active ? '' : idx + 1}</span>
      <strong>${title}</strong>
    </li>`;
    })
    .join('');
  const nav = steps
    .map(({ label }, idx) => {
      const active = idx === step;
      const complete = idx < step || done;
      const back =
        idx === 1 && step === 2
          ? 'form="link" formaction="/back" formnovalidate'
          : step === 3 && idx === 1
            ? 'form="edit-accounts"'
            : step === 3 && idx === 2
              ? 'form="edit-links"'
              : 'disabled';
      return `<button type="submit" ${back} class="stepper-item ${done ? 'is-done-all' : active ? 'is-active' : complete ? 'is-done' : ''}" ${active ? 'aria-current="step"' : ''}><span class="stepper-bar"></span><span class="stepper-label-row"><span class="stepper-num">${complete ? i.checkSm : idx + 1}</span>${label}</span></button>`;
    })
    .join('');
  return `${streamed ? '' : head}<div class="split-shell" style="--led:${color}">
  <section class="studio-panel">
    <header class="brand-bar">${logo}<strong class="brand-en">Fasrun 帆驭</strong><span class="brand-team-badge">Team</span></header>
    <div class="hardware-stage">${serverArt}</div>
    <details class="setup-guide" open>
      <summary><span>${t('安装步骤', 'Setup steps')} ${step + 1}/${steps.length} · ${steps[step]!.title}</span>${i.chevronRight}</summary>
      <ol role="list">${guide}</ol>
    </details>
  </section>
  <main class="wizard-panel">
    <header class="wizard-header">
    <div class="wizard-topbar"><span class="topbar-meta-pill"><span class="topbar-meta-dot"></span>${t('系统初始化向导', 'System setup')}</span>
    <div class="lang-switch" role="group" aria-label="Language"><button type="button" class="lang-btn is-active" data-language="zh-CN">中文</button><button class="lang-btn" type="button" data-language="en">EN</button></div></div>
      <nav class="wizard-stepper" aria-label="配置步骤">${nav}</nav>
    </header>
    <div class="wizard-center">
      <div class="wizard-slot view-animate">${done ? '<div class="status-badge-circle ok">' + i.checkCircle + '</div>' : ''}<h1 class="view-title">${title}</h1>${body}</div>
    </div>
    <footer class="wizard-footer">${i.lock}${countdown ? t('系统初始化向导 · 15 分钟后自动关闭', 'System setup · Closes after 15 minutes') + `<span class="footer-countdown-pill">${t('剩余', 'Left')} <time class="mono" data-deadline="${deadline}"></time></span>` : t('系统初始化向导已关闭', 'System setup closed')}</footer>
  </main></div><script>${script}</script></body></html>`;
}

const alertBox = (body: string, type = 'info') =>
  `<div class="alert alert-${type}" ${type === 'error' ? 'role="alert"' : ''}><span class="alert-icon">${type === 'error' || type === 'warning' ? i.warning : i.info}</span><div>${body}</div></div>`;
const input = (label: string, key: string, value: string, attrs = 'required', tag = '') =>
  `<label class="field-group"><span class="field-label-row"><span class="field-label">${label}</span>${tag ? `<span class="field-role-tag">${tag}</span>` : ''}</span><input data-fr-input="default" class="field-input" name="${key}" ${attrs} value="${esc(value)}"></label>`;
function password(label: string, name: string, zh: string, en: string, attributes = '') {
  return `<div class="field-group"><label class="field-label" for="${name}">${label}</label>
  <div class="input-wrap"><input data-fr-input="default" class="field-input has-suffix" type="password" data-private id="${name}" name="${name}" autocomplete="new-password" spellcheck="false" maxlength="256" placeholder="${zh}" data-placeholder="${en}" ${attributes}>
  <button class="btn input-suffix-btn eye-icon" data-size="xs" data-icon-only type="button" ${name === 'secret' ? 'id="eye"' : ''} aria-pressed="false" aria-label="显示内容">${i.eyeOff}${i.eye}</button></div></div>`;
}
const fold = (label: string, body: string, open = false) =>
  `<details class="disclosure-wrap" ${open ? 'open' : ''}><summary class="disclosure-trigger"><span class="disclosure-chevron">${i.chevronRight}</span>${label}</summary><div class="disclosure-panel">${body}</div></details>`;
const primary = (label: string, attrs = '', tint = false) =>
  `<button type="submit" class="btn ${tint ? 'btn-tint' : 'btn-primary'}" ${attrs}>${label}${i.arrowRight}</button>`;
const back = (attrs: string) =>
  `<button type="submit" class="btn btn-secondary" ${attrs}>${i.arrowLeft}${t('返回上一步', 'Back')}</button>`;
const copy = (value: string) =>
  `<div class="copy-box"><code class="copy-box-val mono">${esc(value)}</code><button class="btn copy-btn copy" data-size="xs" type="button">${i.copy}${t('复制', 'Copy')}</button></div>`;
export function unlockView(deadline: number, command: string, invalid = false, streamed = false) {
  return page(
    0,
    t('解锁 Fasrun', 'Unlock Fasrun'),
    `
  <div class="view-header"><p class="view-subtitle">${t('请在启动向导的终端上获取一次性解锁码，粘贴到下方后继续。', 'Get the one-time code from the terminal where you started setup, then paste it below to continue.')}</p></div>
  <form method="post" action="/unlock">
  ${password(t('初始解锁码', 'Initial unlock code'), 'key', '粘贴一次性解锁码', 'Paste the one-time code', 'required')}
  ${
    command
      ? `<div class="unlock-command"><p class="hint-muted">${t('在终端执行以下命令，复制一次性解锁码。', 'Run this command in Terminal to copy the one-time code.')}</p>
    <div class="terminal-line">
      <span aria-hidden="true">$</span><code class="copy-box-val mono">${esc(command)}</code>
      <button type="button" class="btn copy-btn copy" data-size="xs" data-icon-only title="复制命令">${i.copy}${i.checkSm}<span class="visually-hidden" aria-live="polite">${t('复制命令', 'Copy command')}</span></button>
    </div></div>`
      : `<p class="hint-muted">${t('请打开终端提示的 initialAdminPassword 文件，复制其中的解锁码。', 'Open the initialAdminPassword file shown in the terminal and copy the code.')}</p>`
  }
  ${invalid ? alertBox(t('解锁码无效，请使用本次启动时生成的解锁码。', 'Invalid code. Use the code generated for this session.'), 'error') : ''}
  <div class="step-actions is-single">${primary(t('解锁并继续', 'Unlock and continue'), 'data-busy="正在校验…" data-busy-en="Checking…"')}</div></form>`,
    deadline,
    streamed,
  );
}

export function accounts(options: StartupOptions, deadline: number, message = '', reopening = false) {
  const { plan, portalUrl } = describeStartup(options);
  return page(
    1,
    reopening
      ? t('核对 Fasrun 系统账号', 'Review Fasrun accounts')
      : t('创建 Fasrun 系统账号', 'Create Fasrun accounts'),
    `
 <form method="post" action="/accounts" style="margin-top:22px">
 ${message ? alertBox(t(message, 'Check your account names, organization identifier and service URLs.'), 'error') : ''}
 ${input(t('组织名称', 'Organization name'), 'orgName', plan.organization.name, 'required maxlength="128"')}
 <div class="section-block">
 <div class="section-block-head"><h2 class="section-block-title">${t('核心研发组', 'Core engineering')}</h2><span class="field-role-tag">${t('4 个预设账号', '4 accounts')}</span></div>
 <p class="section-block-desc">${reopening ? t('已读取上次保存的配置。重复确认不会重置密码或替换已有绑定。若要修改组织或账号名称，请前往配置中心。', 'Saved settings loaded. Repeating setup keeps existing passwords and links. Rename organizations or accounts in the configuration center.') : t('系统会创建以下账号并分配权限。可直接使用默认名称，也可修改显示名称。下一步可以关联飞书或 Slack。', 'Keep the default display names or edit them below. You can link Feishu or Slack accounts in the next step.')}</p>
 <div class="form-grid-2">${roleKeys.map((r) => input(t(roles[r][0], roles[r][1]), r, plan.accounts.find((a) => a.role === r)!.name, 'required maxlength="64"', badges[r])).join('')}</div>
 </div>
 <div class="section-block">
 <h2 class="section-block-title">${t('系统超级管理员', 'System administrator')}</h2>
 <div class="form-grid-2">
 ${input(t('登录用户名', 'Username'), 'adminUsername', plan.accounts.find((a) => a.role === 'platform_admin')!.username, 'required maxlength="100" autocomplete="username" ' + (reopening ? 'readonly' : ''))}
 ${input(t('超级管理员邮箱（可选）', 'Administrator email (optional)'), 'adminEmail', options.adminEmail ?? '', 'type="email" maxlength="254" ' + (reopening ? 'readonly' : ''))}
 </div>
 ${reopening ? '<p class="hint-muted">' + t('重置密码请在安装机运行', 'To reset the password, run') + ' <code>fasrun admin reset-password</code></p>' : password(t('初始密码（可选）', 'Initial password (optional)'), 'adminPassword', '至少 16 个字符，留空使用环境变量或自动生成', 'At least 16 characters. Leave blank for environment or generation', 'minlength="16"')}
 <label class="switch-row"><input type="checkbox" name="firstAdminIsPlatformAdmin" ${(options.firstAdminIsPlatformAdmin ?? true) ? 'checked' : ''} ${reopening ? 'disabled' : ''}>${t('同时将首个组织管理员设为平台超级管理员', 'Make the first organization administrator a platform administrator')}</label>
 <p class="hint-muted">${t('勾选后共用登录身份，首个组织管理员关联的飞书或 Slack 账号也可管理平台。需要职责隔离时请取消勾选。', 'With a shared login, the linked Feishu or Slack account also manages the platform. Clear for separate accounts.')}</p>
 </div>
 ${fold(
   t('高级设置', 'Advanced settings'),
   `
 ${input(t('组织标识', 'Organization identifier'), 'orgSlug', plan.organization.slug, 'required maxlength="63" pattern="[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*" aria-describedby="slug-help"')}
 <p class="hint-muted" id="slug-help">${t('最多 63 个字符，可用大小写英文字母、数字和分隔用的短横线。仅大小写不同视为同一组织。', 'Up to 63 characters. Use letters, numbers and hyphen separators. Identifiers are case-insensitive.')}</p>
 ${input(t('门户地址', 'Portal URL'), 'portalUrl', portalUrl, 'type="url" required')}
 ${input(t('Keycloak 签发地址', 'Keycloak issuer URL'), 'keycloakUrl', plan.identityProvider.issuer, 'type="url" required')}
 <div class="switch-row">${i.shield}<span class="switch-title">${t('超级管理员首次登录需修改密码', 'Change the password at first sign-in')}</span></div>`,
   !!message,
 )}
 <div class="step-actions next-only">${primary(t('下一步 · 选择登录方式', 'Next · Choose sign-in method'))}</div></form>`,
    deadline,
  );
}

function mappings(options: StartupOptions, contacts: Contact[]) {
  const counts = new Map<string, number>();
  for (const c of contacts) counts.set(c.name, (counts.get(c.name) ?? 0) + 1);
  return `<section class="mapping-card"><div class="mapping-head">
 <span class="mapping-title">${i.checkSm}${t('已同步企业成员，可为系统账号关联对应登录人', 'Members synced. Link each account to a member.')}</span>
 <span class="mapping-count mono">${contacts.length} ${t('人', contacts.length === 1 ? 'person' : 'people')}</span>
 </div><div class="mapping-body">
 ${roleKeys
   .map(
     (
       r,
     ) => `<label class="mapping-row"><span class="mapping-account"><strong class="mapping-account-name">${esc(options.accountNames?.[r] || roles[r][0])}</strong><span class="mapping-account-role">${t(roles[r][0], roles[r][1])}</span></span>
 <span class="mapping-arrow">${i.arrowRight}</span>
 <select name="${r}" class="field-select mapping-select"><option value="" data-en="Link later in console">暂不关联（稍后在控制台配置）</option>
 ${contacts
   .map((person) => {
     const department = person.department ? ' (' + person.department + ')' : '';
     const suffix = counts.get(person.name)! > 1 ? ' · …' + person.subject.slice(-6) : '';
     const label = person.name + department + suffix;
     return `<option value="${esc(person.subject)}" ${options.users?.[r]?.subject === person.subject ? 'selected' : ''}>${esc(label)}</option>`;
   })
   .join('')}</select></label>`,
   )
   .join('')}</div></section>`;
}
const ext = (url: string, label: string) =>
  `<a class="ext-link" target="_blank" rel="noreferrer" href="${esc(url)}">${label}${i.extLink}</a>`;
export type LinkIssue = string | FeishuSyncError | { field: 'appId' | 'secret' };
export function form(
  options: StartupOptions,
  deadline: number,
  contacts: Contact[],
  connected: boolean,
  issue: LinkIssue = '',
  redirect = '',
  managed = false,
  verified = false,
  apiBaseUrl?: string,
) {
  const { plan, callback } = describeStartup(options);
  const slack = options.provider === 'slack';
  const port = new URL(callback).port;
  const callbackGuide = slack
    ? t('请将下方地址添加到 Slack 应用的 Redirect URLs。', 'Add the URLs below to your Slack app’s Redirect URLs.')
    : t(
        '请在飞书应用的「安全设置 → 重定向 URL」中添加下方完整地址。' + (port ? '当前端口为 ' + port + '。' : ''),
        'Add the full URL below under Security Settings → Redirect URLs in Feishu.' +
          (port ? ' Current port: ' + port + '.' : ''),
      );
  const appId = (slack ? options.slackClientId : options.feishuAppId) ?? '';
  const message = typeof issue === 'string' ? issue : 'message' in issue ? issue.message : '';
  const field = typeof issue !== 'string' && 'field' in issue ? issue.field : undefined;
  const errorId = field === 'appId' ? 'app-id-error' : 'app-secret-error';
  const validation = (name: string) => (field === name ? `aria-invalid="true" aria-describedby="${errorId}"` : '');
  const fieldMessage =
    field === 'appId'
      ? t('请先填写应用的 App ID / Client ID 后再发起同步。', 'Enter the App ID or Client ID before syncing.')
      : t(
          '请先填写应用的 App Secret / Client Secret 后再发起同步。',
          'Enter the App Secret or Client Secret before syncing.',
        );
  const example = slack ? '1234567890.123456789012' : 'cli_a7f39c2b8e10d00b';
  const scope = typeof issue !== 'string' && 'suggestedScope' in issue ? issue.suggestedScope : undefined;
  const advice = slack
    ? 'Check Slack authorization, the callback URL and users:read access.'
    : scope
      ? 'Enable basic contact information under App Identity Permissions, set directory access, publish and retry after approval.'
      : 'Check the app credentials and directory access.';
  const diagnostics = message.match(/HTTP [0-9]+|\d{4,}|contact:[a-z0-9.:_]+/g) ?? [];
  const hasSecret = (connected || verified || managed) && field !== 'secret';
  const mask = '••••••••••••';
  const appConsole = startupFeishuApiBaseUrl(apiBaseUrl) + '/app';
  const feishuConsole = appId ? appConsole + '/' + encodeURIComponent(appId) + '/auth' : appConsole;
  const action = connected
    ? t('重新同步成员', 'Refresh members')
    : slack
      ? t('授权并同步 Slack 成员', 'Authorize Slack and sync')
      : verified
        ? t('重试同步', 'Retry sync')
        : t('连接并同步飞书成员', 'Connect and sync Feishu');
  const provider = (key: string, selected: boolean, label: string) =>
    `<button type="submit" class="btn provider-card ${selected ? 'is-selected' : ''}" formnovalidate formaction="/source" name="provider" value="${key}" aria-pressed="${selected}">${label}</button>`;
  return page(
    2,
    t('关联登录账号', 'Connect sign-in accounts'),
    `
 <form method="post" id="link" action="/review" autocomplete="off">
 <div class="view-header"><p class="view-subtitle">${esc(plan.organization.name)} · ${t('关联后即可使用对应账号登录。可以跳过此步，稍后再关联。', 'Connect a sign-in provider now or link your accounts later.')}</p></div>
 ${field ? `<div id="${errorId}">${alertBox(fieldMessage, 'error')}</div>` : ''}
 <div class="provider-grid">${provider('feishu', !slack, i.feishuColor + t('飞书', 'Feishu'))}${provider('slack', slack, i.slackColor + 'Slack')}</div>
 <div class="section-block">
 <p class="guide-link-line">${t('在 ', 'Open ')}${slack ? ext('https://api.slack.com/apps', t('Slack 应用管理', 'Slack apps')) + t(' 授予 users:read 权限并安装至工作区。', ' to grant users:read and install the app.') : ext(appConsole, t('飞书开放平台', 'Feishu Open Platform')) + t(' 打开企业自建应用，授权读取通讯录并发布。', ' to grant directory access and publish your app.')}</p>
 ${fold(t('登录回调地址', 'Sign-in callback URL'), `<p class="callback-guide">${callbackGuide}</p>` + copy(callback) + (slack && redirect ? `<p class="callback-guide">${t('成员授权回调', 'Directory authorization callback')}</p>` + copy(redirect) : ''), !slack && !connected && !issue)}
 ${input(slack ? 'Client ID' : 'App ID', 'appId', appId, `spellcheck="false" placeholder="例如 ${example}" data-placeholder="e.g. ${example}" ${validation('appId')}`)}
 ${password(slack ? 'Client Secret' : 'App Secret', 'secret', hasSecret ? mask : '粘贴应用密钥，已保存时可留空', hasSecret ? mask : 'Paste the secret or leave blank if saved', hasSecret ? 'data-masked aria-describedby="secret-status"' : validation('secret'))}
 <p class="hint-muted" id="secret-status">${hasSecret ? `<span id="secret-current">${managed ? t('正在使用部署环境提供的密钥。', 'Using the secret provided by your deployment.') : t('密钥已验证，将继续使用。粘贴新密钥即可替换。', 'Verified secret in use. Paste a new secret to replace it.')}</span>` : ''}<span id="secret-new" ${hasSecret ? 'hidden' : ''}>${t('密钥将在确认后加密保存。', 'The secret will be encrypted and saved on confirmation.')}</span></p>
 ${slack && !redirect ? alertBox(t('当前未配置 HTTPS 授权回调。可使用已授权的 Bot Token 同步。', 'No HTTPS callback is configured. Use an authorized bot token instead.'), 'warning') : ''}
 ${slack ? fold(t('使用已授权的工作区', 'Use an authorized workspace'), password('Bot Token', 'botToken', '配置连接器主密钥后将加密保存', 'Stored encrypted if the connector master key is configured'), !redirect) : ''}
 <button type="submit" class="btn btn-${connected ? 'tint' : 'primary'} success-action" formaction="/sync" formnovalidate data-busy="正在同步通讯录…" data-busy-en="Syncing directory…">${connected ? i.refresh : i.users}${action}</button>
 ${message ? alertBox(t(message, [advice, ...diagnostics].join(' · ')) + (scope ? copy(scope) : '') + (!slack ? `<div class="error-detail">${ext(feishuConsole, t('打开飞书权限管理', 'Feishu permissions'))}${verified ? t(' 应用凭证已验证，可直接重试。', ' Credentials verified. Retry without re-entering them.') : ''}</div>` : ''), 'error') : ''}
 ${connected ? mappings(options, contacts) : options.deferLogin === false ? `<p class="hint-muted helper">${t('已保留上次的登录配置和账号关联。可直接进入下一步，或同步通讯录补充关联。', 'Existing sign-in settings and links are preserved. Continue or sync to add links.')}</p>` : `<p class="hint-muted helper">${t('同步后可按姓名选择成员。未关联的账号仍会创建，暂时无法通过第三方登录。', 'Choose people after syncing. Unlinked accounts will be created without third-party sign-in.')}</p>`}
 </div>
 <div class="step-actions">${back('formaction="/back" formnovalidate')}${primary(connected || options.deferLogin === false ? t('下一步 · 预览配置', 'Next · Review') : t('稍后关联，预览配置', 'Link later · Review'), 'formaction="/review"', !connected)}</div></form>`,
    deadline,
  );
}

function row(label: string, value: string) {
  return `<div class="summary-kv"><dt class="summary-k">${label}</dt><dd class="summary-v">${value}</dd></div>`;
}
function card(title: string, rows: string, edit = '') {
  return `<section class="summary-card"><div class="summary-card-head"><h2 class="summary-card-title">${title}</h2>${edit ? `<button type="submit" form="${edit}" class="btn summary-edit-btn" data-size="xs">${t('修改', 'Edit')}</button>` : ''}</div><dl class="summary-kv-list">${rows}</dl></section>`;
}
export function review(options: StartupOptions, deadline: number, pending: string, external: boolean) {
  const { plan, portalUrl } = describeStartup(options);
  const slack = options.provider === 'slack';
  const appId = slack ? options.slackClientId : options.feishuAppId;
  const org = plan.organization;
  const accountRows = roleKeys
    .map((r) => {
      const user = options.users?.[r];
      const name = plan.accounts.find((a) => a.role === r)!.name;
      const status = user?.name
        ? t('已关联：' + user.name, 'Linked: ' + user.name)
        : user
          ? t('已关联', 'Linked')
          : t('暂不关联', 'Not linked');
      return `<div class="account-review-item">
        <div class="account-review-left"><strong>${esc(name)}</strong><span class="role-pill">${t(roles[r][0], roles[r][1])}</span></div>
        <span class="bind-badge ${user ? 'is-bound' : 'is-pending'}">${status}</span>
      </div>`;
    })
    .join('');
  return page(
    3,
    t('确认初始配置', 'Review setup'),
    `
 <form id="edit-accounts" method="post" action="/edit-accounts"></form><form id="edit-links" action="/edit-links" method="post"></form>
 <div class="view-header"><p class="view-subtitle">${t('请核对以下配置信息。确认后系统将写入本机安全存储、初始化身份域并创建系统账号。', 'Review the configuration below. Once confirmed, the system will save settings to local secure storage, initialize the identity realm, and create system accounts.')}</p></div>
 <div class="summary-stack">
 ${card(i.users + t('组织与系统账号', 'Organization and accounts'), row(t('组织名称', 'Organization'), esc(org.name) + ' · ' + esc(org.slug)) + row(t('默认团队', 'Team'), t('核心研发组', 'Core engineering')) + row(t('门户地址', 'Portal'), esc(portalUrl)) + `<div class="account-review-list">${accountRows}</div>`, 'edit-accounts')}
 ${card(i.link + t('登录关联方式', 'Sign-in method'), row(t('身份源', 'Provider'), options.deferLogin ? t('暂未关联', 'Skipped') : slack ? i.slackColor + 'Slack' : i.feishuColor + t('飞书', 'Feishu')) + (options.deferLogin ? '' : row(t('应用凭据', 'Application ID'), esc(appId || '—')) + row(t('密钥状态', 'Secret status'), `<span class="summary-secret">${external ? t('沿用已保存密钥', 'Reuse existing secret') : t('确认后加密保存', 'Encrypt on confirmation')}</span>`)), 'edit-links')}
 ${card(i.shield + t('系统超级管理员', 'System administrator'), row(t('登录用户名', 'Account'), '<code>' + esc(plan.accounts.find((a) => a.role === 'platform_admin')!.username) + '</code>') + row(t('邮箱', 'Email'), esc(options.adminEmail || '—')) + row(t('兼任组织管理员', 'Also organization admin'), plan.firstAdminIsPlatformAdmin ? t('是', 'Yes') : t('否', 'No')) + row(t('登录方式', 'Sign-in method'), t('账号和密码', 'Username and password')))}
 </div>
 ${alertBox(t('一次性解锁码已失效。本机安装向导将在保存成功后自动关闭。', 'The single-use unlock code has expired. The local setup wizard will close automatically after saving.'), 'warning')}
 <form action="/apply" method="post" class="step-actions"><input type="hidden" name="confirm" value="${pending}">
 ${back('form="edit-links"')}<button type="submit" class="btn btn-primary" data-busy="正在保存配置…" data-busy-en="Saving…">${t('确认并开始初始化', 'Confirm and initialize')}</button></form>`,
    deadline,
  );
}

function adminCard(login: string, username: string, password?: string) {
  const iconCopy = (zh: string, en: string) =>
    `<button type="button" class="btn copy-btn copy" data-size="xs" data-icon-only>${i.copy}<span class="visually-hidden" aria-live="polite">${t(zh, en)}</span></button>`;
  return `<section class="vault-card">
    <div class="vault-header"><h2 class="vault-title">${i.key}${t('系统超级管理员', 'System administrator')}</h2>
    ${password ? `<span class="vault-once-tag">${t('仅显示一次', 'Shown once')}</span>` : ''}</div>
    <div class="vault-grid">
      <div class="vault-item"><div class="vault-item-label">${t('登录账号', 'Username')}</div>
      <div class="vault-item-val"><code class="mono">${esc(username)}</code>${iconCopy('复制账号', 'Copy username')}</div></div>
      <div class="vault-item"><div class="vault-item-label" id="password-label">${password ? t('初始临时密码', 'Temporary password') : t('密码', 'Password')}</div>
      <div class="vault-item-val">${
        password
          ? `<input data-fr-input="default" id="initial-password" class="mono" aria-labelledby="password-label" type="password" readonly autocomplete="off" data-private value="${esc(password)}">
      <button type="button" class="btn copy-btn eye-icon" data-size="xs" data-icon-only aria-controls="initial-password" aria-pressed="false" aria-label="显示密码">${i.eye}${i.eyeOff}</button>
      ${iconCopy('复制密码', 'Copy password')}`
          : t('使用已设置的密码', 'Use configured password')
      }</div></div>
    </div>
    <div><div class="vault-item-label">${t('工作台登录入口', 'Workbench sign-in')}</div>${copy(login)}</div>
    <p class="hint-muted">${t('首次登录需修改初始密码。忘记密码时，请在安装机运行', 'Change the initial password at first sign-in. To recover access, run')} <code>fasrun admin reset-password${username === 'fasrun-admin' ? '' : ' --username ' + esc(username)}</code></p>
  </section>`;
}

export function complete(
  options: StartupOptions,
  applied: boolean,
  password?: string,
  syncCredential?: string,
  missingConnectKey = false,
) {
  const { plan, portalUrl } = describeStartup(options);
  const login = portalUrl + '/auth/login';
  const metric = (key: string, value: string) =>
    `<div class="ready-metric"><div class="ready-metric-k">${key}</div><div class="ready-metric-v">${value}</div></div>`;
  return page(
    4,
    applied ? t('Fasrun 已准备就绪', 'Fasrun is ready') : t('配置文件已生成', 'Configuration generated'),
    `
 <div class="view-header"><p class="view-subtitle"><strong>${esc(plan.organization.name)}</strong> ${applied ? t('的工作空间与系统账号已完成初始化，本机安装向导服务已安全关闭。', 'workspace and system accounts have been initialized. The local setup wizard has shut down securely.') : t('本次仅生成配置文件，尚未创建账号。', 'Only files were generated. Accounts have not been created.')}</p></div>
 <div class="ready-metrics">${metric(t('系统账号', 'Accounts'), applied ? t(String(plan.accounts.length - Number(plan.firstAdminIsPlatformAdmin)) + ' 个（含超管）', String(plan.accounts.length - Number(plan.firstAdminIsPlatformAdmin)) + ' incl. admin') : t('待初始化', 'Pending'))}${metric(t('第三方登录', 'Sign-in'), options.deferLogin ? t('待关联', 'Skipped') : options.provider === 'slack' ? 'Slack' : t('飞书', 'Feishu'))}${metric(t('向导状态', 'Setup'), `<span class="wizard-closed">${t('已锁定关闭', 'Locked and closed')}</span>`)}</div>
 ${missingConnectKey && !options.deferLogin ? alertBox(t(missingConnectKeyNotice, 'FASRUN_CONNECT_MASTER_KEY was missing. To provision account integration, start fasrun-core-svc with the same FASRUN_CONNECT_MASTER_KEY as fasrun-connect-svc, FASRUN_DIRECTORY_ORG_ID and app credentials, or configure Account integrations under Organization settings.'), 'warning') : ''}
 ${syncCredential ? '<p>' + t('请将 Keycloak 同步密钥配置给 core-svc', 'Configure the Keycloak sync secret for core-svc') + ' <code>FASRUN_KEYCLOAK_ADMIN_CLIENT_SECRET</code> (' + esc(syncCredential) + ')</p>' : ''}
 ${applied ? adminCard(login, plan.accounts.find((a) => a.role === 'platform_admin')!.username, password) : ''}
 <div class="step-actions"><button class="btn btn-secondary copy" data-summary="true" type="button">${i.copy}${t('复制配置摘要', 'Copy summary')}</button><a class="btn btn-primary" href="${esc(login)}">${t('前往登录工作台', 'Sign in')}${i.arrowRight}</a></div>`,
    0,
  );
}
