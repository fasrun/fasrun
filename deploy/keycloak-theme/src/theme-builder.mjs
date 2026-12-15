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

export function buildLoginCss() {
  return `/* Fasrun A0 Keycloakify Theme Styles — consumes @fasrun/ui --fasrun-* semantic tokens */
@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) {
    --fasrun-color-bg: #0b1120;
    --fasrun-color-surface: #111827;
    --fasrun-color-surface-elevated: #1e293b;
    --fasrun-color-border: #334155;
    --fasrun-color-text-primary: #f8fafc;
    --fasrun-color-text-secondary: #cbd5e1;
    --fasrun-color-text-muted: #94a3b8;
    --fasrun-color-accent: #60a5fa;
    --fasrun-color-accent-contrast: #0b1120;
  }
}

* {
  box-sizing: border-box;
}

body.fasrun-auth-body {
  margin: 0;
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--fasrun-space-6);
  background: var(--fasrun-color-bg);
  color: var(--fasrun-color-text-primary);
  font-family: var(--fasrun-font-sans);
  line-height: 1.5;
}

.fasrun-auth-card {
  width: 100%;
  max-width: 440px;
  background: var(--fasrun-color-surface);
  border: 1px solid var(--fasrun-color-border);
  border-radius: var(--fasrun-radius-lg);
  padding: var(--fasrun-space-8);
}

.fasrun-auth-brand {
  margin: 0 0 var(--fasrun-space-2);
  font-size: 20px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: var(--fasrun-color-text-primary);
}

.fasrun-auth-subtitle {
  margin: 0 0 var(--fasrun-space-6);
  font-size: 14px;
  color: var(--fasrun-color-text-secondary);
}

.fasrun-btn-primary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  padding: var(--fasrun-space-3) var(--fasrun-space-4);
  border: 1px solid transparent;
  border-radius: var(--fasrun-radius-md);
  background: var(--fasrun-color-accent);
  color: var(--fasrun-color-accent-contrast);
  font-size: 14px;
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
}

.fasrun-btn-secondary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  padding: var(--fasrun-space-3) var(--fasrun-space-4);
  border: 1px solid var(--fasrun-color-border);
  border-radius: var(--fasrun-radius-md);
  background: var(--fasrun-color-surface-elevated);
  color: var(--fasrun-color-text-primary);
  font-size: 14px;
  font-weight: 500;
  text-decoration: none;
  cursor: pointer;
}

.fasrun-local-emergency {
  margin-top: var(--fasrun-space-6);
  padding-top: var(--fasrun-space-4);
  border-top: 1px solid var(--fasrun-color-border);
}

.fasrun-local-emergency > summary {
  cursor: pointer;
  font-size: 13px;
  color: var(--fasrun-color-text-muted);
}

.fasrun-field {
  margin-top: var(--fasrun-space-4);
}

.fasrun-field label {
  display: block;
  margin-bottom: var(--fasrun-space-1);
  font-size: 13px;
  font-weight: 500;
  color: var(--fasrun-color-text-secondary);
}

.fasrun-field input {
  width: 100%;
  padding: var(--fasrun-space-2) var(--fasrun-space-3);
  border: 1px solid var(--fasrun-color-border);
  border-radius: var(--fasrun-radius-md);
  background: var(--fasrun-color-bg);
  color: var(--fasrun-color-text-primary);
  font-size: 14px;
}

.fasrun-device-code {
  display: inline-block;
  margin: var(--fasrun-space-2) 0 var(--fasrun-space-4);
  padding: var(--fasrun-space-2) var(--fasrun-space-4);
  border-radius: var(--fasrun-radius-md);
  background: var(--fasrun-color-surface-elevated);
  border: 1px solid var(--fasrun-color-border);
  font-family: var(--fasrun-font-mono);
  font-variant-numeric: tabular-nums;
  font-size: 20px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: var(--fasrun-color-text-primary);
}

.fasrun-scope-list {
  margin: var(--fasrun-space-3) 0 var(--fasrun-space-5);
  padding-left: var(--fasrun-space-5);
  color: var(--fasrun-color-text-secondary);
  font-size: 14px;
}

.fasrun-alert-error {
  margin-bottom: var(--fasrun-space-4);
  padding: var(--fasrun-space-3);
  border-radius: var(--fasrun-radius-md);
  background: var(--fasrun-color-danger-bg);
  color: var(--fasrun-color-danger);
  font-size: 13px;
}

.fasrun-actions-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--fasrun-space-3);
  margin-top: var(--fasrun-space-4);
}
`;
}

export function buildThemeProperties() {
  return [
    'parent=keycloak.v2',
    'import=common/keycloak',
    'styles=css/fasrun-tokens.css css/fasrun-login.css',
    'locales=zh-CN,en',
    '',
  ].join('\n');
}

export function buildMessagesZhCn() {
  return [
    `fasrunBrand=${THEME_BRAND_NAME}`,
    'fasrunLoginSubtitle=登录到团队软件交付控制平面',
    'fasrunFeishuLogin=使用飞书账号登录',
    'fasrunLocalEmergencySummary=应急本地管理员账号登录',
    'fasrunMfaTitle=多因素认证',
    'fasrunMfaSubtitle=请输入验证器应用生成的 6 位动态验证码',
    'fasrunErrorTitle=会话已过期或请求无效',
    'fasrunDeviceVerifyTitle=设备授权验证',
    'fasrunDeviceVerifySubtitle=请输入 CLI 或 IDE 显示的设备码',
    'fasrunDeviceConfirmTitle=确认设备授权',
    'fasrunDeviceConfirmClientLabel=请求客户端',
    'fasrunDeviceConfirmCodeLabel=设备码',
    'fasrunDeviceConfirmScopesLabel=申请的权限范围',
    'fasrunDeviceApprove=确认授权',
    'fasrunDeviceDeny=拒绝',
    '',
  ].join('\n');
}

export function buildMessagesEn() {
  return [
    `fasrunBrand=${THEME_BRAND_NAME}`,
    'fasrunLoginSubtitle=Sign in to the AI Agent software delivery control plane',
    'fasrunFeishuLogin=Sign in with Feishu',
    'fasrunLocalEmergencySummary=Emergency local administrator sign-in',
    'fasrunMfaTitle=Multi-Factor Authentication',
    'fasrunMfaSubtitle=Enter the 6-digit code from your authenticator app',
    'fasrunErrorTitle=Session Expired or Request Error',
    'fasrunDeviceVerifyTitle=Device Authorization',
    'fasrunDeviceVerifySubtitle=Enter the device code shown in your CLI or IDE',
    'fasrunDeviceConfirmTitle=Confirm Device Authorization',
    'fasrunDeviceConfirmClientLabel=Requesting client',
    'fasrunDeviceConfirmCodeLabel=Device code',
    'fasrunDeviceConfirmScopesLabel=Requested permission scopes',
    'fasrunDeviceApprove=Approve authorization',
    'fasrunDeviceDeny=Deny',
    '',
  ].join('\n');
}

export function buildTemplateFtl() {
  return `<#macro registrationLayout bodyClass="" displayMessage=true>
<!DOCTYPE html>
<html lang="\${locale.currentLanguageTag!'zh-CN'}" data-theme="light">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>\${msg("fasrunBrand")}</title>
  <#if properties.styles?has_content>
    <#list properties.styles?split(' ') as style>
      <link href="\${url.resourcesPath}/\${style}" rel="stylesheet" />
    </#list>
  </#if>
</head>
<body class="fasrun-auth-body \${bodyClass}">
  <main class="fasrun-auth-card" role="main" aria-label="\${msg('fasrunBrand')}">
    <h1 class="fasrun-auth-brand">${THEME_BRAND_NAME}</h1>
    <#if displayMessage && message?has_content>
      <div class="fasrun-alert-error" role="alert">\${kcSanitize(message.summary)?no_esc}</div>
    </#if>
    <#nested "form">
  </main>
</body>
</html>
</#macro>
`;
}

export function buildLoginFtl() {
  return `<#import "template.ftl" as layout>
<@layout.registrationLayout>
  <#if section == "form">
    <p class="fasrun-auth-subtitle">\${msg("fasrunLoginSubtitle")}</p>
    <#if social.providers??>
      <#list social.providers as p>
        <a id="social-\${p.alias}" class="fasrun-btn-primary" href="\${p.loginUrl}">
          <#if p.alias == "feishu">\${msg("fasrunFeishuLogin")}<#else>\${p.displayName!p.alias}</#if>
        </a>
      </#list>
    <#else>
      <a id="social-feishu" class="fasrun-btn-primary" href="\${url.loginUrl}">\${msg("fasrunFeishuLogin")}</a>
    </#if>

    <#if realm.password>
      <details class="fasrun-local-emergency" data-testid="local-emergency-login">
        <summary>\${msg("fasrunLocalEmergencySummary")}</summary>
        <form id="kc-form-login" action="\${url.loginAction}" method="post">
          <div class="fasrun-field">
            <label for="username">\${msg("usernameOrEmail")}</label>
            <input id="username" name="username" type="text" autocomplete="username" value="\${(login.username!'')}" />
          </div>
          <div class="fasrun-field">
            <label for="password">\${msg("password")}</label>
            <input id="password" name="password" type="password" autocomplete="current-password" />
          </div>
          <div class="fasrun-field">
            <button id="kc-login" class="fasrun-btn-secondary" type="submit">\${msg("doLogIn")}</button>
          </div>
        </form>
      </details>
    </#if>
  </#if>
</@layout.registrationLayout>
`;
}

export function buildLoginOtpFtl() {
  return `<#import "template.ftl" as layout>
<@layout.registrationLayout>
  <#if section == "form">
    <h2 class="fasrun-auth-subtitle">\${msg("fasrunMfaTitle")}</h2>
    <p class="fasrun-auth-subtitle">\${msg("fasrunMfaSubtitle")}</p>
    <form id="kc-otp-login-form" action="\${url.loginAction}" method="post">
      <div class="fasrun-field">
        <label for="otp">\${msg("loginOtpOneTime")}</label>
        <input id="otp" name="otp" type="text" inputmode="numeric" autocomplete="one-time-code" class="fasrun-tabular-nums" />
      </div>
      <div class="fasrun-field">
        <button id="kc-login-otp" class="fasrun-btn-primary" type="submit">\${msg("doLogIn")}</button>
      </div>
    </form>
  </#if>
</@layout.registrationLayout>
`;
}

export function buildErrorFtl() {
  return `<#import "template.ftl" as layout>
<@layout.registrationLayout displayMessage=false>
  <#if section == "form">
    <h2 class="fasrun-auth-subtitle">\${msg("fasrunErrorTitle")}</h2>
    <div class="fasrun-alert-error" role="alert">\${kcSanitize(message.summary)?no_esc}</div>
    <#if client?? && client.baseUrl?has_content>
      <a class="fasrun-btn-secondary" href="\${client.baseUrl}">\${msg("backToApplication")}</a>
    </#if>
  </#if>
</@layout.registrationLayout>
`;
}

export function buildDeviceVerifyUserCodeFtl() {
  return `<#import "template.ftl" as layout>
<@layout.registrationLayout>
  <#if section == "form">
    <h2 class="fasrun-auth-subtitle">\${msg("fasrunDeviceVerifyTitle")}</h2>
    <p class="fasrun-auth-subtitle">\${msg("fasrunDeviceVerifySubtitle")}</p>
    <form id="kc-user-verify-device-user-code-form" action="\${url.oauth2DeviceVerificationAction}" method="post">
      <div class="fasrun-field">
        <label for="device-user-code">\${msg("fasrunDeviceConfirmCodeLabel")}</label>
        <input id="device-user-code" name="device_user_code" type="text" autocomplete="off" class="fasrun-tabular-nums" />
      </div>
      <div class="fasrun-field">
        <button class="fasrun-btn-primary" type="submit">\${msg("doSubmit")}</button>
      </div>
    </form>
  </#if>
</@layout.registrationLayout>
`;
}

export function buildOAuthGrantFtl() {
  return `<#import "template.ftl" as layout>
<@layout.registrationLayout>
  <#if section == "form">
    <h2 class="fasrun-auth-subtitle">\${msg("fasrunDeviceConfirmTitle")}</h2>
    <div class="fasrun-field">
      <label>\${msg("fasrunDeviceConfirmClientLabel")}</label>
      <strong data-testid="device-client-name">\${client.name!client.clientId}</strong>
    </div>
    <#if oauth.userCode?has_content>
      <div class="fasrun-field">
        <label>\${msg("fasrunDeviceConfirmCodeLabel")}</label>
        <div class="fasrun-device-code" data-testid="device-user-code">\${oauth.userCode}</div>
      </div>
    </#if>
    <div class="fasrun-field">
      <label>\${msg("fasrunDeviceConfirmScopesLabel")}</label>
      <ul class="fasrun-scope-list" data-testid="device-scopes">
        <#list oauth.clientScopesRequested as clientScope>
          <li>\${advancedMsg(clientScope.consentScreenText)}</li>
        </#list>
      </ul>
    </div>
    <form action="\${url.oauthAction}" method="post">
      <input type="hidden" name="code" value="\${oauth.code}" />
      <div class="fasrun-actions-row">
        <button id="kc-cancel" name="cancel" class="fasrun-btn-secondary" type="submit">\${msg("fasrunDeviceDeny")}</button>
        <button id="kc-login" name="accept" class="fasrun-btn-primary" type="submit">\${msg("fasrunDeviceApprove")}</button>
      </div>
    </form>
  </#if>
</@layout.registrationLayout>
`;
}

/**
 * Generates all files for the Keycloak 26 `fasrun` login theme in memory (and optionally writes them to `outputDir`).
 */
export function buildKeycloakTheme(options = {}) {
  const tokensCssPath = options.tokensCssPath ?? DEFAULT_UI_TOKENS_CSS_PATH;
  const tokensCss = options.tokensCss ?? readFileSync(tokensCssPath, 'utf8');
  const files = {
    'theme.properties': buildThemeProperties(),
    'resources/css/fasrun-tokens.css': tokensCss,
    'resources/css/fasrun-login.css': buildLoginCss(),
    'messages/messages_zh_CN.properties': buildMessagesZhCn(),
    'messages/messages_en.properties': buildMessagesEn(),
    'template.ftl': buildTemplateFtl(),
    'login.ftl': buildLoginFtl(),
    'login-otp.ftl': buildLoginOtpFtl(),
    'error.ftl': buildErrorFtl(),
    'login-oauth2-device-verify-user-code.ftl': buildDeviceVerifyUserCodeFtl(),
    'login-oauth-grant.ftl': buildOAuthGrantFtl(),
  };

  if (options.write !== false) {
    const outputDir = options.outputDir ?? DEFAULT_THEME_OUTPUT_DIR;
    for (const [relativePath, content] of Object.entries(files)) {
      const fullPath = join(outputDir, relativePath);
      mkdirSync(dirname(fullPath), { recursive: true });
      writeFileSync(fullPath, content, 'utf8');
    }
  }

  return {
    themeName: THEME_NAME,
    brandName: THEME_BRAND_NAME,
    files,
  };
}

/**
 * Renders an A0 preview HTML document for automated DOM and accessibility checks (TC-PRF-001).
 */
export function renderThemePreviewHtml(options) {
  const themeMode = options.themeMode === 'dark' ? 'dark' : 'light';
  const tokensCss = options.tokensCss ?? readFileSync(DEFAULT_UI_TOKENS_CSS_PATH, 'utf8');
  const loginCss = buildLoginCss();

  let bodyHtml;
  if (options.page === 'login') {
    bodyHtml = `
      <p class="fasrun-auth-subtitle">登录到团队软件交付控制平面</p>
      <a id="social-feishu" class="fasrun-btn-primary" href="/realms/fasrun/broker/feishu/login">使用飞书账号登录</a>
      <details class="fasrun-local-emergency" data-testid="local-emergency-login">
        <summary>应急本地管理员账号登录</summary>
        <form id="kc-form-login" method="post" action="/realms/fasrun/login-actions/authenticate">
          <div class="fasrun-field">
            <label for="username">用户名或邮箱</label>
            <input id="username" name="username" type="text" autocomplete="username" />
          </div>
          <div class="fasrun-field">
            <label for="password">密码</label>
            <input id="password" name="password" type="password" autocomplete="current-password" />
          </div>
          <div class="fasrun-field">
            <button id="kc-login" class="fasrun-btn-secondary" type="submit">登录</button>
          </div>
        </form>
      </details>`;
  } else if (options.page === 'device_confirm') {
    const clientName = escapeHtml(options.clientName ?? 'Fasrun CLI');
    const userCode = escapeHtml(options.userCode ?? 'ABCD-EFGH');
    const scopes = Array.isArray(options.scopes) ? options.scopes : ['work.view'];
    const scopeItems = scopes.map((scope) => `<li>${escapeHtml(scope)}</li>`).join('');
    bodyHtml = `
      <h2 class="fasrun-auth-subtitle">确认设备授权</h2>
      <div class="fasrun-field">
        <label>请求客户端</label>
        <strong data-testid="device-client-name">${clientName}</strong>
      </div>
      <div class="fasrun-field">
        <label>设备码</label>
        <div class="fasrun-device-code" data-testid="device-user-code">${userCode}</div>
      </div>
      <div class="fasrun-field">
        <label>申请的权限范围</label>
        <ul class="fasrun-scope-list" data-testid="device-scopes">${scopeItems}</ul>
      </div>
      <form method="post" action="/api/identity/v1/device-auth/confirm">
        <div class="fasrun-actions-row">
          <button id="kc-cancel" name="decision" value="deny" class="fasrun-btn-secondary" type="submit">拒绝</button>
          <button id="kc-login" name="decision" value="approve" class="fasrun-btn-primary" type="submit">确认授权</button>
        </div>
      </form>`;
  } else if (options.page === 'mfa') {
    bodyHtml = `
      <h2 class="fasrun-auth-subtitle">多因素认证</h2>
      <p class="fasrun-auth-subtitle">请输入验证器应用生成的 6 位动态验证码</p>
      <form id="kc-otp-login-form" method="post" action="/realms/fasrun/login-actions/authenticate">
        <div class="fasrun-field">
          <label for="otp">一次性验证码</label>
          <input id="otp" name="otp" type="text" inputmode="numeric" autocomplete="one-time-code" class="fasrun-tabular-nums" />
        </div>
        <div class="fasrun-field">
          <button id="kc-login-otp" class="fasrun-btn-primary" type="submit">验证并登录</button>
        </div>
      </form>`;
  } else {
    const errorMessage = escapeHtml(options.errorMessage ?? '登录会话已过期，请重新登录。');
    bodyHtml = `
      <h2 class="fasrun-auth-subtitle">会话已过期或请求无效</h2>
      <div class="fasrun-alert-error" role="alert">${errorMessage}</div>
      <a class="fasrun-btn-secondary" href="/">返回工作台</a>`;
  }

  return `<!DOCTYPE html>
<html lang="zh-CN" data-theme="${themeMode}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${THEME_BRAND_NAME}</title>
  <style>${tokensCss}\n${loginCss}</style>
</head>
<body class="fasrun-auth-body">
  <main class="fasrun-auth-card" role="main" aria-label="${THEME_BRAND_NAME}">
    <h1 class="fasrun-auth-brand">${THEME_BRAND_NAME}</h1>
    ${bodyHtml}
  </main>
</body>
</html>`;
}
