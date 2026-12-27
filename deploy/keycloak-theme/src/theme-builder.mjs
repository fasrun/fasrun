// Keycloakify-aligned Fasrun A0 theme generator & preview renderer (SF-7 T002, D-2, R-identity-006.S1).
// Consumes @fasrun/ui --fasrun-* light/dark design tokens and emits standard Keycloak 26 theme artifacts with zero JDK dependency.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(MODULE_DIR, '../../..');
export const DEFAULT_UI_TOKENS_CSS_PATH = join(REPO_ROOT, 'packages/ui/src/tokens.css');
export const DEFAULT_THEME_OUTPUT_DIR = resolve(MODULE_DIR, '../theme/fasrun/login');

/** Authoritative pure-text product brand displayed on A0 authentication pages (no logo image or SVG). */
export const THEME_BRAND_NAME = 'Fasrun 帆驭';
export const THEME_NAME = 'fasrun';

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// Static resources live alongside the checked-in templates. Copy them unchanged for custom outputs.
const assets = [
  'js/auth.js',
  'img/server.svg',
  'img/fasrun.svg',
  'img/feishu.png',
  'img/shield.svg',
  'img/eye.svg',
  'img/eye-off.svg',
];
const resource = (name) =>
  readFileSync(join(DEFAULT_THEME_OUTPUT_DIR, 'resources', name), name.endsWith('.png') ? null : 'utf8');
export function buildLoginCss() {
  return resource('css/fasrun-login.css');
}
export function buildThemeProperties() {
  return `parent=keycloak.v2
import=common/keycloak
styles=css/fasrun-tokens.css css/fasrun-login.css
locales=zh-CN,zh-TW,en
`;
}

const messages = {
  Brand: [THEME_BRAND_NAME, THEME_BRAND_NAME],
  Auth: ['身份认证', 'Authentication'],
  Managed: ['身份认证由 Keycloak 提供', 'Identity powered by Keycloak'],
  ProductLicense: ['产品授权 · Fasrun Team', 'Product license · Fasrun Team'],
  Sso: ['组织单点登录', 'Organization SSO'],
  SlackLogin: ['使用 Slack 登录', 'Sign in with Slack'],
  GitHubLogin: ['使用 GitHub 登录', 'Sign in with GitHub'],
  OidcLogin: ['使用 {0} 登录', 'Sign in with {0}'],
  ProviderHint: ['使用组织已启用的身份提供方继续', 'Continue with your organization’s identity provider'],
  SetupOtp: ['绑定身份验证器', 'Set up your authenticator'],
  Scan: ['使用验证器扫描二维码，或手动输入密钥', 'Scan this QR code or enter the key manually'],
  Reset: ['重置密码', 'Reset password'],
  Send: ['发送重置链接', 'Send reset link'],
  Continue: ['继续', 'Continue'],
  Logout: ['确认退出', 'Confirm sign out'],
  Device: ['设备名称', 'Device name'],
  SignIn: ['登录', 'Sign in'],
  Org: ['登录到 {0}', 'Sign in to {0}'],
  LoginSubtitle: ['使用组织的飞书账号快速进入工作台', 'Access your workspace with your organization Feishu account'],
  FeishuLogin: ['使用飞书登录', 'Sign in with Feishu'],
  Caption: ['使用组织的飞书账号登录', 'Use your organization Feishu account'],
  Or: ['或', 'or'],
  LocalEmergencySummary: ['平台管理员应急登录', 'Platform Admin Emergency Sign-In'],
  Local: ['本地账号登录', 'Local Account Sign-In'],
  Account: ['账号', 'Account'],
  Username: ['请输入平台管理员账号', 'Enter your administrator account'],
  Password: ['密码', 'Password'],
  PassHint: ['请输入密码', 'Enter your password'],
  UpdatePassword: ['设置新密码', 'Set a new password'],
  UpdatePasswordHint: [
    '请为当前账号设置新密码，保存后即可继续登录。',
    'Choose a new password for this account to continue signing in.',
  ],
  NewPassword: ['新密码', 'New password'],
  NewPasswordHint: ['请输入新密码', 'Enter a new password'],
  ConfirmPassword: ['确认新密码', 'Confirm new password'],
  ConfirmPasswordHint: ['请再次输入新密码', 'Enter the new password again'],
  LogoutOthers: ['同时退出其他设备', 'Sign out of other devices'],
  SavePassword: ['保存并继续', 'Save and continue'],
  Show: ['显示密码', 'Show password'],
  Hide: ['隐藏密码', 'Hide password'],
  Emergency: ['仅限平台管理员应急使用', 'For emergency use by platform administrators only'],
  Back: ['返回登录', 'Back to sign-in'],
  MfaTitle: ['多因素认证', 'Multi-Factor Authentication'],
  MfaSubtitle: ['打开身份验证器应用，输入当前显示的动态码', 'Enter the current code from your authenticator app'],
  Otp: ['动态验证码', 'One-time code'],
  Verify: ['验证', 'Verify'],
  ErrorTitle: ['无法完成登录', 'Unable to sign in'],
  Expired: ['会话已过期', 'Session expired'],
  Restart: ['重新登录', 'Sign in again'],
  Return: ['返回应用', 'Back to application'],
  DeviceVerifyTitle: ['设备授权验证', 'Device Authorization'],
  DeviceVerifySubtitle: ['请输入 CLI 或 IDE 显示的设备码', 'Enter the device code shown in your CLI or IDE'],
  DeviceConfirmTitle: ['确认设备授权', 'Confirm Device Authorization'],
  DeviceConfirmClientLabel: ['请求客户端', 'Requesting client'],
  DeviceConfirmCodeLabel: ['设备码', 'Device code'],
  DeviceConfirmScopesLabel: ['申请的权限范围', 'Requested permissions'],
  Check: [
    '请核对客户端和权限。如非本人发起，请拒绝。',
    'Check the client and permissions. Deny requests you did not initiate.',
  ],
  NoScopes: ['未列出权限', 'No permissions listed'],
  Copy: ['复制', 'Copy'],
  Copied: ['已复制', 'Copied'],
  Manual: ['请手动复制', 'Copy manually'],
  DeviceApprove: ['确认授权', 'Approve authorization'],
  DeviceDeny: ['拒绝', 'Deny'],
};
const bundle = (i) =>
  Object.entries(messages)
    .map(([key, pair]) => 'fasrun' + key + '=' + pair[i])
    .join('\n') + '\n';
export const buildMessagesZhCn = () => bundle(0);
export const buildMessagesEn = () => bundle(1);

// Use the same skeleton and controls in Keycloak and the offline preview.
const msg = (key) => '${msg("fasrun' + key + '")}';
const pages = {
  login: ['Sso', 1],
  update_password: ['UpdatePassword', 1],
  mfa: ['MfaTitle', 3],
  expired: ['Expired', '!'],
  error: ['ErrorTitle', '!'],
  device_verify: ['DeviceVerifyTitle', 1],
  device_confirm: ['DeviceConfirmTitle', 2],
};
const liveDot = '<span class="node-live-dot" aria-hidden="true"></span>';
const stepBadge = (number) => `<span class="context-step-badge">${number}</span>`;
function shell(t, step, marker, org, language, content) {
  return `<div class="split-shell">
  <aside class="studio-panel">
    <header class="brand-bar">
      <span class="brand-icon-box" aria-hidden="true"></span>
      <span class="brand-wordmark">${THEME_BRAND_NAME}</span>
      <span class="brand-team-badge">Team</span>
    </header>
    <div class="hardware-stage" aria-hidden="true"><div class="hardware-rig"></div></div>
    <div class="context-stack">
      <div class="context-row"><span class="context-row-left"><span class="context-check" aria-hidden="true">✓</span>${org}</span></div>
      <div class="context-row"><span class="context-row-left"><span class="context-check" aria-hidden="true">✓</span>${t('ProductLicense')}</span></div>
      <div class="context-row is-active"><span class="context-row-left">${marker}<span id="step" data-local="${t('LocalEmergencySummary')}">${step}</span></span></div>
    </div>
  </aside>
  <main class="auth-panel" aria-label="${t('Auth')}">
    <div class="auth-topbar">${language}</div>
    <div class="auth-center"><div class="auth-slot view-animate">${content}</div></div>
    <footer class="auth-footer">Fasrun · ${t('Managed')}</footer>
  </main>
</div>`;
}
const alert = `<#if message?has_content><div class="alert <#if message.type == "success">alert-success<#elseif message.type == "info">alert-info<#elseif message.type == "warning">alert-warning<#else>alert-error</#if>" role="alert">\${kcSanitize(message.summary)?no_esc}</div></#if>`;
export function buildTemplateFtl() {
  const marker = `<#if step == "fasrunSso" || step == "fasrunUpdatePassword">${liveDot}<#else>${stepBadge('${number}')}</#if>`;
  const language = `<#if realm.internationalizationEnabled && locale?? && locale.supported?size gt 1>
      <nav class="lang-switch" aria-label="\${locale.current}">
        <#list locale.supported as lang>
          <a class="lang-btn<#if lang.languageTag == locale.currentLanguageTag> is-active</#if>" href="\${lang.url}" hreflang="\${lang.languageTag}"><#if lang.languageTag == "en">EN<#elseif lang.languageTag == "zh-TW">繁體<#elseif lang.languageTag?starts_with("zh")>简体<#else>\${lang.label}</#if></a>
        </#list>
      </nav>
    </#if>`;
  return `<#macro registrationLayout bodyClass="" displayMessage=true step="fasrunAuth" number="1">
<!DOCTYPE html>
<html lang="\${(locale.currentLanguageTag)!'zh-CN'}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>\${msg("fasrunBrand")} · Team \${msg("fasrunAuth")}</title>
  <#list properties.styles?split(' ') as style>
    <link href="\${url.resourcesPath}/\${style}" rel="stylesheet" />
  </#list>
  <script src="\${url.resourcesPath}/js/auth.js" defer></script>
</head>
<body class="fasrun-auth-body \${bodyClass}">
${shell(msg, '<#if step == "fasrunSso"><#if (social.providers)?has_content><#list social.providers as idp>${idp.displayName!idp.alias}<#sep> · </#sep></#list> · ${msg(step)}<#else>${msg("fasrunLocal")}</#if><#else>${msg(step)}</#if>', marker, '<#if realm.displayName?has_content>${realm.displayName}<#else>Fasrun Team</#if>', language, '<#if displayMessage>' + alert + '</#if><#nested "form">')}
</body>
</html>
</#macro>
`;
}
function layout(page, body, options = '') {
  const [key, number] = pages[page];
  return `<#import "template.ftl" as layout>
<@layout.registrationLayout step="fasrun${key}" number="${number}"${options}; section>
  <#if section == "form">
    ${body}
  </#if>
</@layout.registrationLayout>
`;
}
const heading = (title, subtitle = '') =>
  `<div class="view-header"><h1 class="view-title">${title}</h1>${subtitle ? '<p class="view-subtitle">' + subtitle + '</p>' : ''}</div>`;
const submit = (id, text) => `<button id="${id}" class="btn btn-primary btn-full" type="submit">${text}</button>`;
function providers(t, title, links, hasFeishu, showDivider = (html) => html) {
  return `<div class="providers">
      ${heading(title, hasFeishu ? t('LoginSubtitle') : '')}
      ${links}
      ${hasFeishu ? '<p class="soft-caption">' + t('Caption') + '</p>' : ''}
      ${showDivider(`<div class="divider">${t('Or')}</div>`)}
    </div>`;
}
function passwordField(t, id, label, hint, errorKey) {
  const current = id === 'password';
  const invalid = errorKey ? `<#if messagesPerField.existsError("${errorKey}")>` : '';
  const attrs = invalid ? `${invalid} aria-invalid="true" aria-describedby="error-${id}"</#if>` : '';
  const error = invalid
    ? `${invalid}<span id="error-${id}" class="field-error" role="alert">\${kcSanitize(messagesPerField.get("${errorKey}"))?no_esc}</span></#if>`
    : '';
  return `<div class="field-group">
          <label class="field-label" id="label-${id}" for="${id}">${t(label)}</label>
          <div class="input-wrap">
            <input class="field-input has-suffix" id="${id}" name="${id}" type="password" required autocomplete="${current ? 'current' : 'new'}-password" placeholder="${t(hint)}"${id === 'password-new' ? ' autofocus' : ''}${attrs} />
            <button type="button" hidden id="${current ? 'reveal' : 'reveal-' + id}" class="input-suffix-btn" aria-controls="${id}" aria-describedby="label-${id}" aria-pressed="false" aria-label="${t('Show')}" data-show="${t('Show')}" data-hide="${t('Hide')}"></button>
          </div>${error}
        </div>`;
}
function updatePassword(t, action, cancel = '') {
  return `${heading(t('UpdatePassword'), t('UpdatePasswordHint'))}
    <form id="kc-passwd-update-form" action="${action}" method="post">
        ${passwordField(t, 'password-new', 'NewPassword', 'NewPasswordHint', t === msg && 'password')}
        ${passwordField(t, 'password-confirm', 'ConfirmPassword', 'ConfirmPasswordHint', t === msg && 'password-confirm')}
        <label class="logout-others">
          <input type="checkbox" id="logout-sessions" name="logout-sessions" value="on" />
          ${t('LogoutOthers')}
        </label>
        <button class="btn btn-primary btn-full" name="login" type="submit">${t('SavePassword')}</button>
        ${cancel}
    </form>`;
}
export const buildUpdatePasswordFtl = () =>
  layout(
    'update_password',
    updatePassword(
      msg,
      '${url.loginAction}',
      '<#if isAppInitiatedAction??><button class="btn btn-link btn-full" type="submit" name="cancel-aia" value="true" formnovalidate>${msg("doCancel")}</button></#if>',
    ),
    ' displayMessage=(message?has_content && message.type == "error" && !messagesPerField.existsError("password","password-confirm"))',
  );
function localLogin(t, action, username, open) {
  return `<details class="fasrun-local-emergency" data-testid="local-emergency-login"${open}>
      <summary class="btn btn-ghost-entry btn-full">${t('LocalEmergencySummary')}</summary>
      ${heading(t('Local'))}
      <form id="kc-form-login" action="${action}" method="post">
        <div class="field-group">
          <label class="field-label" for="username">${t('Account')}</label>
          <input class="field-input" id="username" name="username" type="text" autocomplete="username" required value="${username}" placeholder="${t('Username')}" />
        </div>
        ${passwordField(t, 'password', 'Password', 'PassHint')}
        ${submit('kc-login', t('SignIn'))}
      </form>
      ${t === msg ? '<#if realm.resetPasswordAllowed><a href="${url.loginResetCredentialsUrl}">' + t('Reset') + '</a></#if>' : ''}
      <p class="alert alert-warning">${t('Emergency')}</p>
      <button hidden type="button" id="back" class="btn btn-link btn-full">← ${t('Back')}</button>
    </details>`;
}
export function buildLoginFtl() {
  const links = `<#if (social.providers)?has_content>
        <#list social.providers as p>
          <a id="social-\${p.alias}" class="btn btn-full btn-primary <#if p.alias == 'feishu'>feishu<#elseif p.alias == 'slack'>slack<#elseif p.alias == 'github'>github<#else>oidc</#if>" href="\${p.loginUrl}">
<#if p.alias == 'feishu'>\${msg("fasrunFeishuLogin")}<#elseif p.alias == 'slack'>\${msg("fasrunSlackLogin")}<#elseif p.alias == 'github'>\${msg("fasrunGitHubLogin")}<#else>\${msg("fasrunOidcLogin",p.displayName!p.alias)}</#if>
          </a>
        </#list>
      </#if>`;
  const title = `<#if realm.displayName?has_content>\${msg("fasrunOrg",realm.displayName)}<#else>\${msg("fasrunSignIn")}</#if>`;
  const t = (key) =>
    ['LoginSubtitle', 'Caption'].includes(key)
      ? `<#if hasFeishu>${msg(key)}${key === 'LoginSubtitle' ? '<#elseif (social.providers)?has_content>' + msg('ProviderHint') : ''}</#if>`
      : msg(key);
  return layout(
    'login',
    `<#assign hasFeishu = false>
    <#list (social.providers)![] as provider><#if provider.alias == "feishu"><#assign hasFeishu=true></#if></#list>
    ${providers(t, title, links, true, (html) => `<#if (social.providers)?has_content>${html}</#if>`)}
    <#if realm.password>
      ${localLogin(msg, '${url.loginAction}', "${(login.username)!''}", '<#if !((social.providers)?has_content) || (message?has_content && message.type == "error" && (login.username)?has_content)> open</#if>')}
    </#if>`,
  );
}
function otp(t, action) {
  return `${heading(t('MfaTitle'), t('MfaSubtitle'))}
    <form id="kc-otp-login-form" action="${action}" method="post">
      <label class="field-label" for="otp">${t('Otp')}</label>
      <div class="otp-wrap">
        <input class="field-input" id="otp" name="otp" type="text" inputmode="numeric" required autocomplete="one-time-code" />
        <div class="otp-grid" aria-hidden="true" hidden>${'<span class="otp-box"></span>'.repeat(6)}</div>
      </div>
      ${submit('kc-login-otp', t('Verify'))}
    </form>`;
}
export const buildLoginOtpFtl = () => layout('mfa', otp(msg, '${url.loginAction}'));
export const buildErrorFtl = () =>
  layout(
    'error',
    `${heading('<#if message?has_content && (message.summary == msg("expiredCodeMessage") || message.summary == msg("loginTimeout"))>${msg("fasrunExpired")}<#else>${msg("fasrunErrorTitle")}</#if>')}
    <#if !(skipLink?? && skipLink)>
      <#if client?? && client.baseUrl?has_content>
        <a class="btn btn-primary btn-full" href="\${client.baseUrl}">\${msg("fasrunReturn")}</a>
      </#if>
    </#if>`,
  );
export const buildExpiredFtl = () =>
  layout(
    'expired',
    `${heading(msg('Expired'))}
    <#if url.loginRestartFlowUrl?has_content>
      <a class="btn btn-primary btn-full" href="\${url.loginRestartFlowUrl}">${msg('Restart')}</a>
    </#if>`,
  );
function deviceVerify(t, action) {
  return `${heading(t('DeviceVerifyTitle'), t('DeviceVerifySubtitle'))}
    <form id="kc-user-verify-device-user-code-form" action="${action}" method="post">
      <label class="field-label" for="device-user-code">${t('DeviceConfirmCodeLabel')}</label>
      <input class="field-input mono" id="device-user-code" name="device_user_code" type="text" required autocomplete="off" />
      ${submit('kc-submit', t('Verify'))}
    </form>`;
}
export const buildDeviceVerifyUserCodeFtl = () =>
  layout('device_verify', deviceVerify(msg, '${url.oauth2DeviceVerificationAction}'));
function deviceCode(t, code) {
  return `<div class="device-code-wrap">
        <div class="field-label">${t('DeviceConfirmCodeLabel')}</div>
        <div class="device-code-box">
          <span class="device-code-value" data-testid="device-user-code">${code}</span>
          <button hidden type="button" class="copy-code-btn" aria-live="polite" id="copy" data-done="${t('Copied')}" data-manual="${t('Manual')}">${t('Copy')}</button>
        </div>
      </div>`;
}
function confirmDevice(t, client, scopes, code, action, fields) {
  return `${heading(t('DeviceConfirmTitle'))}
    <div class="meta-card">
      <div class="meta-row"><span class="meta-key">${t('DeviceConfirmClientLabel')}</span><strong class="meta-val" data-testid="device-client-name">${client}</strong></div>
      <div class="meta-row"><span class="meta-key">${t('DeviceConfirmScopesLabel')}</span><ul class="scope-list meta-val" data-testid="device-scopes">${scopes}</ul></div>
    </div>
    ${code}
    <p class="alert alert-warning">${t('Check')}</p>
    <form action="${action}" method="post">
      ${fields}
      <div class="btn-row-2">
        <button id="kc-cancel" name="cancel" class="btn btn-danger-outline" type="submit">${t('DeviceDeny')}</button>
        <button id="kc-login" name="accept" class="btn btn-primary" type="submit">${t('DeviceApprove')}</button>
      </div>
    </form>`;
}
export const buildOAuthGrantFtl = () =>
  layout(
    'device_confirm',
    confirmDevice(
      msg,
      '${client.name!client.clientId}',
      `<#list oauth.clientScopesRequested as scope><li>\${advancedMsg(scope.consentScreenText)}</li><#else><li>${msg('NoScopes')}</li></#list>`,
      `<#if oauth.userCode?has_content>${deviceCode(msg, '${oauth.userCode}')}</#if>`,
      '${url.oauthAction}',
      '<input type="hidden" name="code" value="${oauth.code}" />',
    ),
  );
/**
 * Generates all files for the Keycloak 26 `fasrun` login theme in memory (and optionally writes them to `outputDir`).
 */
export function buildKeycloakTheme(options = {}) {
  const tokensCssPath = options.tokensCssPath ?? DEFAULT_UI_TOKENS_CSS_PATH;
  const tokensCss = options.tokensCss ?? readFileSync(tokensCssPath, 'utf8');
  const files = {
    ...Object.fromEntries(assets.map((name) => ['resources/' + name, resource(name)])),
    'theme.properties': buildThemeProperties(),
    'resources/css/fasrun-tokens.css': tokensCss,
    'resources/css/fasrun-login.css': buildLoginCss(),
    'messages/messages_zh_CN.properties': buildMessagesZhCn(),
    'messages/messages_zh_TW.properties': readFileSync(join(MODULE_DIR, 'messages_zh_TW.properties'), 'utf8'),
    'messages/messages_en.properties': buildMessagesEn(),
    'template.ftl': buildTemplateFtl(),
    'login.ftl': buildLoginFtl(),
    'login-update-password.ftl': buildUpdatePasswordFtl(),
    'login-config-totp.ftl': layout(
      'mfa',
      `${heading(msg('SetupOtp'), msg('Scan'))}
<img class="totp-qr" alt="QR" src="data:image/png;base64,\${totp.totpSecretQrCode}"/>
<code class="device-code-value">\${totp.totpSecretEncoded}</code><button hidden type="button" id="copy" class="btn btn-secondary" data-manual="${msg('Manual')}" data-done="${msg('Copied')}">${msg('Copy')}</button>
<form id="kc-totp-settings-form" method="post" action="\${url.loginAction}">
<input type="hidden" name="totpSecret" value="\${totp.totpSecret}"/>
<label class="field-label" for="userLabel">${msg('Device')}</label><input class="field-input" id="userLabel" name="userLabel" required/>
<label for="otp">${msg('Otp')}</label><div class="otp-wrap"><input class="field-input" id="otp" name="totp" required autocomplete="one-time-code" inputmode="numeric"/><div class="otp-grid" aria-hidden="true" hidden>${'<span class="otp-box"></span>'.repeat(6)}</div></div>
${submit('saveTOTP', msg('Verify'))}</form>`,
    ),
    'login-reset-password.ftl': layout(
      'login',
      `${heading(msg('Reset'))}<form method="post" action="\${url.loginAction}"><label for="username">${msg('Account')}</label><input required name="username" id="username" class="field-input" autocomplete="username" value="\${(auth.attemptedUsername)!''}"/>${submit('reset', msg('Send'))}</form><a href="\${url.loginUrl}">${msg('Back')}</a>`,
    ),
    'info.ftl': layout(
      'login',
      `<#if messageHeader?has_content><h1 class="view-title">\${messageHeader}</h1></#if><#if !(skipLink?? && skipLink)><#if pageRedirectUri?has_content><a class="btn btn-primary" href="\${pageRedirectUri}">${msg('Continue')}</a><#elseif actionUri?has_content><a class="btn btn-primary" href="\${actionUri}">${msg('Continue')}</a><#elseif (client.baseUrl)?has_content><a href="\${client.baseUrl}">${msg('Back')}</a></#if></#if>`,
    ),
    'logout-confirm.ftl': layout(
      'login',
      `${heading(msg('Logout'))}<form method="post" action="\${url.logoutConfirmAction}"><input type="hidden" name="session_code" value="\${logoutConfirm.code}"/><button class="btn btn-primary btn-full" name="confirmLogout" value="true">${msg('Logout')}</button></form>`,
    ),
    'login-otp.ftl': buildLoginOtpFtl(),
    'error.ftl': buildErrorFtl(),
    'login-page-expired.ftl': buildExpiredFtl(),
    'login-oauth2-device-verify-user-code.ftl': buildDeviceVerifyUserCodeFtl(),
    'login-oauth-grant.ftl': buildOAuthGrantFtl(),
  };

  const emailFiles = {};
  for (const path of [
    'theme.properties',
    ...['zh_CN', 'zh_TW', 'en'].map((locale) => 'messages/messages_' + locale + '.properties'),
    ...['html', 'text'].flatMap((mode) =>
      ['template', 'email-verification', 'password-reset', 'executeActions'].map((file) => mode + '/' + file + '.ftl'),
    ),
  ]) {
    emailFiles[path] = readFileSync(join(DEFAULT_THEME_OUTPUT_DIR, '../email', path), 'utf8');
  }
  if (options.write !== false) {
    const outputDir = options.outputDir ?? DEFAULT_THEME_OUTPUT_DIR;
    if (resolve(outputDir) !== DEFAULT_THEME_OUTPUT_DIR) {
      for (const [path, content] of Object.entries(emailFiles)) {
        const target = join(outputDir, '../email', path);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, content);
      }
    }
    for (const [relativePath, content] of Object.entries(files)) {
      const fullPath = join(outputDir, relativePath);
      if (
        resolve(outputDir) === DEFAULT_THEME_OUTPUT_DIR &&
        (relativePath === 'resources/css/fasrun-login.css' ||
          assets.some((name) => relativePath === 'resources/' + name))
      )
        continue;
      mkdirSync(dirname(fullPath), { recursive: true });
      writeFileSync(fullPath, content, 'utf8');
    }
  }

  return {
    emailFiles,
    themeName: THEME_NAME,
    brandName: THEME_BRAND_NAME,
    files,
  };
}

/**
 * Offline preview. No credentials, authorization decisions or redirects are simulated.
 */
export function renderThemePreviewHtml(options) {
  const {
    page,
    themeMode = 'light',
    locale = 'zh-CN',
    clientName = 'Fasrun CLI',
    userCode = 'ABCD-EFGH',
    scopes = ['work.view'],
  } = options;
  const traditional =
    locale === 'zh-TW'
      ? Object.fromEntries(
          readFileSync(join(MODULE_DIR, 'messages_zh_TW.properties'), 'utf8')
            .split('\n')
            .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
        )
      : {};
  const t = (key) => traditional['fasrun' + key] ?? messages[key][locale === 'en' ? 1 : 0];
  const [key, number] = pages[page];
  const action = '/realms/fasrun/login-actions/authenticate';
  let body;
  switch (page) {
    case 'login':
      body =
        providers(
          t,
          t('SignIn'),
          `<a id="social-feishu" class="btn btn-primary btn-full feishu" href="/realms/fasrun/broker/feishu/login">${t('FeishuLogin')}</a>`,
          true,
        ) + localLogin(t, action, '', '');
      break;
    case 'update_password':
      body = updatePassword(t, '/realms/fasrun/login-actions/required-action');
      break;
    case 'mfa':
      body = otp(t, action);
      break;
    case 'device_verify':
      body = deviceVerify(t, action);
      break;
    case 'device_confirm':
      body = confirmDevice(
        t,
        escapeHtml(clientName),
        scopes.map((scope) => `<li>${escapeHtml(scope)}</li>`).join(''),
        deviceCode(t, escapeHtml(userCode)),
        '/realms/fasrun/login-actions/consent',
        '',
      );
      break;
    case 'expired':
      body = heading(t('Expired'));
      break;
    case 'error':
      body =
        heading(t('ErrorTitle')) +
        `<div class="alert alert-error" role="alert">${escapeHtml(options.errorMessage ?? t('Expired'))}</div>`;
      break;
    default:
      throw new Error('Unknown authentication page');
  }
  const css = buildLoginCss().replace(
    /\.\.\/img\/[\w-]+\.(?:svg|png)/g,
    (path) =>
      'data:image/' +
      (path.endsWith('.png') ? 'png' : 'svg+xml') +
      ';base64,' +
      Buffer.from(resource(path.slice(3))).toString('base64'),
  );
  return `<!doctype html><html lang="${escapeHtml(locale)}" data-theme="${themeMode === 'dark' ? 'dark' : 'light'}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${THEME_BRAND_NAME} · Team ${t('Auth')}</title>
<style>${options.tokensCss ?? readFileSync(DEFAULT_UI_TOKENS_CSS_PATH, 'utf8')}\n${css}</style></head>
<body class="fasrun-auth-body">${shell(t, t(key), page === 'login' || page === 'update_password' ? liveDot : stepBadge(number), 'Fasrun Team', '', body)}
<script>${resource('js/auth.js')}</script></body></html>`;
}
