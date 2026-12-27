// Unit & theme verification tests for Keycloakify A0 theme and OAuth 2.0 device authorization state machine (SF-7 T002, D-2, R-identity-006.S1, TC-PRF-001).
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { installProblemErrorHandler } from '@fasrun/backend-defaults';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { newId } from '@fasrun/contracts-core';
import Fastify from 'fastify';
import { decodeJwt, jwtVerify } from 'jose';
import { describe, expect, it } from 'vitest';
import { createDeviceAuthService } from './device-auth-service.js';
import { registerDeviceAuthRoutes } from '../starter/plugin.js';

const REPO_ROOT = resolve(fileURLToPath(new URL('../../../../..', import.meta.url)));
const THEME_LOGIN_DIR = join(REPO_ROOT, 'deploy/keycloak-theme/theme/fasrun/login');
const UI_TOKENS_CSS_PATH = join(REPO_ROOT, 'packages/ui/src/tokens.css');

function createInMemoryAudit(): {
  audit: AuditService;
  events: Array<{ action: string; details: Record<string, unknown> }>;
} {
  const events: Array<{ action: string; details: Record<string, unknown> }> = [];
  const audit: AuditService = {
    record(_ctx, action, details = {}) {
      events.push({ action, details });
      return Promise.resolve();
    },
  };
  return { audit, events };
}

describe('Keycloakify A0 theme and OAuth 2.0 device authorization (R-identity-006.S1)', () => {
  it('TC-PRF-001 Keycloakify A0 theme uses @fasrun/ui tokens, pure-text brand, Feishu primary CTA, and device confirmation fields', async () => {
    const requiredFiles = [
      'theme.properties',
      'resources/css/fasrun-tokens.css',
      'resources/css/fasrun-login.css',
      'messages/messages_zh_CN.properties',
      'messages/messages_en.properties',
      'template.ftl',
      'login.ftl',
      'login-otp.ftl',
      'login-update-password.ftl',
      'login-page-expired.ftl',
      'resources/js/auth.js',
      'resources/img/fasrun.svg',
      'resources/img/feishu.png',
      'resources/img/eye.svg',
      'resources/img/eye-off.svg',
      'resources/img/server.svg',
      'error.ftl',
      'login-oauth2-device-verify-user-code.ftl',
      'login-oauth-grant.ftl',
    ];
    for (const rel of requiredFiles) {
      expect(existsSync(join(THEME_LOGIN_DIR, rel)), `missing theme file ${rel}`).toBe(true);
    }

    const template = readFileSync(join(THEME_LOGIN_DIR, 'template.ftl'), 'utf8');
    expect(template).toContain('class="brand-team-badge">Team');
    for (const kind of ['success', 'warning', 'error', 'info']) expect(template).toContain('alert-' + kind);
    expect(readFileSync(join(THEME_LOGIN_DIR, 'theme.properties'), 'utf8')).toContain('zh-CN,zh-TW,en');
    for (const name of [
      'login-config-totp.ftl',
      'login-reset-password.ftl',
      'info.ftl',
      'logout-confirm.ftl',
      'messages/messages_zh_TW.properties',
    ])
      expect(readFileSync(join(THEME_LOGIN_DIR, name), 'utf8').length).toBeGreaterThan(20);
    for (const mode of ['html', 'text'])
      for (const page of ['template', 'email-verification', 'password-reset', 'executeActions'])
        expect(readFileSync(join(THEME_LOGIN_DIR, '../email', mode, page + '.ftl'), 'utf8').length).toBeGreaterThan(20);
    expect(template).toContain('lang.url');
    for (const page of requiredFiles.filter((name) => name.endsWith('.ftl') && name !== 'template.ftl')) {
      expect(readFileSync(join(THEME_LOGIN_DIR, page), 'utf8')).toContain('; section>');
    }
    const login = readFileSync(join(THEME_LOGIN_DIR, 'login.ftl'), 'utf8');
    expect(template).toContain('class="lang-switch"');
    expect(template).toContain('<footer class="auth-footer">Fasrun · ${msg("fasrunManaged")}</footer>');
    expect(login).toContain('msg("fasrunSlackLogin")');
    expect(login).toContain('realm.password');
    expect(login).toContain('p.loginUrl');
    expect(login).toContain('url.loginAction');
    const grant = readFileSync(join(THEME_LOGIN_DIR, 'login-oauth-grant.ftl'), 'utf8');
    expect(grant).toContain('url.oauthAction');
    for (const name of ['code', 'accept', 'cancel']) expect(grant).toContain(`name="${name}"`);
    const uiTokensCss = readFileSync(UI_TOKENS_CSS_PATH, 'utf8');
    const themeTokensCss = readFileSync(join(THEME_LOGIN_DIR, 'resources/css/fasrun-tokens.css'), 'utf8');
    expect(themeTokensCss).toBe(uiTokensCss);

    const themeLoginCss = readFileSync(join(THEME_LOGIN_DIR, 'resources/css/fasrun-login.css'), 'utf8');
    expect(themeLoginCss).toContain('var(--fasrun-color-bg)');
    expect(themeLoginCss).toContain('var(--fasrun-color-accent)');
    expect(themeLoginCss).toContain('var(--fasrun-font-mono)');

    const themeBuilderUrl = pathToFileURL(join(REPO_ROOT, 'deploy/keycloak-theme/src/theme-builder.mjs')).href;
    const themeBuilder = (await import(themeBuilderUrl)) as {
      buildKeycloakTheme: (opts: { write: false }) => {
        files: Record<string, string | Buffer>;
        emailFiles: Record<string, string>;
      };
      renderThemePreviewHtml: (opts: {
        page: 'login' | 'update_password' | 'device_confirm' | 'mfa' | 'error';
        locale?: 'zh-CN' | 'en';
        themeMode?: 'light' | 'dark';
        clientName?: string;
        userCode?: string;
        scopes?: string[];
      }) => string;
    };

    const built = themeBuilder.buildKeycloakTheme({ write: false });
    for (const [dir, files] of [
      [THEME_LOGIN_DIR, built.files],
      [join(THEME_LOGIN_DIR, '../email'), built.emailFiles],
    ] as const) {
      for (const [name, content] of Object.entries(files))
        expect(readFileSync(join(dir, name)).equals(Buffer.from(content)), name).toBe(true);
    }
    expect(built.files['info.ftl']).toContain('!(skipLink?? && skipLink)');
    expect(built.files['info.ftl']).toContain('messageHeader');
    expect(built.emailFiles['html/template.ftl']).toContain('fasrunBrand');
    const loginLightHtml = themeBuilder.renderThemePreviewHtml({ page: 'login', themeMode: 'light' });
    expect(loginLightHtml).toContain('Fasrun 帆驭');
    expect(loginLightHtml).not.toMatch(/<img\b|<svg\b/i);
    expect(loginLightHtml).toContain('--fasrun-color-bg');
    expect(loginLightHtml).toContain('id="social-feishu"');
    expect(loginLightHtml.match(/class="context-check"/g)).toHaveLength(2);
    expect(loginLightHtml).toContain('产品授权 · Fasrun Team');
    expect(loginLightHtml.match(/身份认证由 Keycloak 提供/g)).toHaveLength(1);
    expect(loginLightHtml).toContain('class="node-live-dot"');
    expect(loginLightHtml).not.toContain('class="context-step-badge"');
    expect(loginLightHtml).toContain('使用飞书登录');
    expect(loginLightHtml).toContain('使用组织的飞书账号登录');
    expect(loginLightHtml).toContain('data:image/png;base64,');
    expect(loginLightHtml).toContain('<details class="fasrun-local-emergency"');

    const update = readFileSync(join(THEME_LOGIN_DIR, 'login-update-password.ftl'), 'utf8');
    expect(update).toContain('action="${url.loginAction}"');
    expect(update).toContain('message.type == "error"');
    expect(update).toContain('name="cancel-aia" value="true" formnovalidate');
    for (const key of ['password', 'password-confirm']) {
      expect(update).toContain(`messagesPerField.existsError("${key}")`);
      expect(update).toContain(`kcSanitize(messagesPerField.get("${key}"))`);
    }
    const passwordLight = themeBuilder.renderThemePreviewHtml({ page: 'update_password' });
    const passwordDark = themeBuilder.renderThemePreviewHtml({
      page: 'update_password',
      themeMode: 'dark',
      locale: 'en',
    });
    expect(loginLightHtml).toContain('aria-label="显示密码"');
    expect(passwordLight.match(/aria-label="显示密码"/g)).toHaveLength(2);
    expect(passwordDark.match(/aria-label="Show password"/g)).toHaveLength(2);
    expect(passwordLight).not.toContain('>显示</button>');
    expect(passwordLight).toContain('保存并继续');
    expect(passwordDark).toContain('Save and continue');
    for (const html of [update, passwordLight, passwordDark]) {
      expect(html.match(/autocomplete="new-password"/g)).toHaveLength(2);
      for (const id of ['password-new', 'password-confirm']) {
        expect(html).toContain(`name="${id}" type="password" required`);
        expect(html).toContain(`aria-controls="${id}"`);
      }
      expect(html).toContain('name="logout-sessions" value="on"');
      expect(html).toContain('class="btn btn-primary btn-full" name="login"');
    }
    expect(passwordLight).not.toMatch(/<#if|role="alert"|name="otp"/);

    const mfaHtml = themeBuilder.renderThemePreviewHtml({ page: 'mfa' });
    expect(mfaHtml.match(/name="otp"/g)).toHaveLength(1);
    expect(mfaHtml).toContain('autocomplete="one-time-code"');
    expect(mfaHtml.match(/class="otp-box"/g)).toHaveLength(6);
    expect(mfaHtml).not.toContain('maxlength=');
    const deviceDarkHtml = themeBuilder.renderThemePreviewHtml({
      page: 'device_confirm',
      themeMode: 'dark',
      clientName: 'Fasrun Dev CLI',
      userCode: 'WXYZ-2345',
      scopes: ['work.view', 'work.create'],
    });
    expect(deviceDarkHtml).toContain('data-theme="dark"');
    expect(deviceDarkHtml).toContain('Fasrun 帆驭');
    expect(deviceDarkHtml).toContain('Fasrun Dev CLI');
    expect(deviceDarkHtml).toContain('WXYZ-2345');
    expect(deviceDarkHtml).toContain('<li>work.view</li>');
    expect(deviceDarkHtml).toContain('<li>work.create</li>');
    expect(deviceDarkHtml).toContain('确认授权');
  });

  it('TC-PRF-001 device authorization returns authorization_pending before explicit confirmation and issues token only after approval', async () => {
    const signingSecret = 'sf7-t002-device-auth-test-signing-secret-32bytes';
    let nowMs = Date.parse('2026-12-15T00:00:00.000Z');
    const { audit, events } = createInMemoryAudit();
    const deviceAuth = createDeviceAuthService({
      audit,
      signingSecret,
      issuer: 'https://auth.fasrun.test/realms/fasrun',
      defaultAudience: 'fasrun-cli',
      clock: () => new Date(nowMs),
    });

    const orgId = newId('org');
    const memberId = newId('mem');

    const server = Fastify({ logger: false });
    installProblemErrorHandler(server);
    server.addHook('preHandler', (request, _reply, done) => {
      if (request.headers['x-test-member']) {
        request.fasrunPrincipal = {
          principalId: String(request.headers['x-test-member']),
          memberId: String(request.headers['x-test-member']),
          orgId,
          kind: request.headers['x-test-kind'] === 'agent' ? 'agent' : 'member',
        };
      }
      done();
    });
    registerDeviceAuthRoutes(server, deviceAuth, { prefix: '/api/identity/v1' });
    await server.ready();

    try {
      // 1. Start device authorization
      const startRes = await server.inject({
        method: 'POST',
        url: '/api/identity/v1/device-auth/start',
        payload: {
          clientId: 'fasrun-cli',
          clientName: 'Fasrun Dev CLI',
          scopes: ['work.view', 'work.create'],
        },
      });
      expect(startRes.statusCode).toBe(201);
      const started = startRes.json<{
        deviceCode: string;
        userCode: string;
        verificationUriComplete: string;
        clientName: string;
        scopes: string[];
        status: string;
      }>();
      expect(started.status).toBe('pending');
      expect(started.clientName).toBe('Fasrun Dev CLI');
      expect(started.scopes).toEqual(['work.view', 'work.create']);
      expect(started.userCode).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
      expect(started.verificationUriComplete).toContain(encodeURIComponent(started.userCode));

      // 2. Poll before confirmation MUST return authorization_pending and NEVER issue a token
      const pendingRes = await server.inject({
        method: 'POST',
        url: '/api/identity/v1/device-auth/token',
        payload: { deviceCode: started.deviceCode, clientId: 'fasrun-cli' },
      });
      expect(pendingRes.statusCode).toBe(400);
      expect(pendingRes.json()).toMatchObject({ error: 'authorization_pending' });
      expect(pendingRes.json<Record<string, unknown>>().access_token).toBeUndefined();

      // 3. Agent identity cannot confirm device authorization
      const agentConfirmRes = await server.inject({
        method: 'POST',
        url: '/api/identity/v1/device-auth/confirm',
        headers: { 'x-test-member': memberId, 'x-test-kind': 'agent' },
        payload: { userCode: started.userCode, decision: 'approve' },
      });
      expect(agentConfirmRes.statusCode).toBe(403);

      // 4. Human user explicitly approves on the device confirmation page
      const confirmRes = await server.inject({
        method: 'POST',
        url: '/api/identity/v1/device-auth/confirm',
        headers: { 'x-test-member': memberId },
        payload: { userCode: started.userCode, decision: 'approve' },
      });
      expect(confirmRes.statusCode).toBe(200);
      expect(confirmRes.json()).toMatchObject({
        userCode: started.userCode,
        status: 'approved',
        confirmedBy: memberId,
      });

      // 5. Polling after confirmation issues an audience-restricted short-lived JWT
      const tokenRes = await server.inject({
        method: 'POST',
        url: '/api/identity/v1/device-auth/token',
        payload: { deviceCode: started.deviceCode, clientId: 'fasrun-cli' },
      });
      expect(tokenRes.statusCode).toBe(200);
      const tokenBody = tokenRes.json<{
        access_token: string;
        token_type: string;
        expires_in: number;
        scope: string;
        audience: string;
        org_id: string;
      }>();
      expect(tokenBody.token_type).toBe('Bearer');
      expect(tokenBody.scope).toBe('work.view work.create');
      expect(tokenBody.audience).toBe('fasrun-cli');
      expect(tokenBody.org_id).toBe(orgId);

      const verified = await jwtVerify(tokenBody.access_token, new TextEncoder().encode(signingSecret), {
        issuer: 'https://auth.fasrun.test/realms/fasrun',
        audience: 'fasrun-cli',
        currentDate: new Date(nowMs),
      });
      expect(verified.payload.sub).toBe(memberId);
      expect(decodeJwt(tokenBody.access_token).org_id).toBe(orgId);

      // 6. Replaying the consumed device code fails with invalid_grant
      const replayRes = await server.inject({
        method: 'POST',
        url: '/api/identity/v1/device-auth/token',
        payload: { deviceCode: started.deviceCode, clientId: 'fasrun-cli' },
      });
      expect(replayRes.statusCode).toBe(400);
      expect(replayRes.json()).toMatchObject({ error: 'invalid_grant' });

      // 7. Denied flow returns access_denied; expired flow returns expired_token
      const deniedStart = await deviceAuth.start({ clientId: 'fasrun-ide', scopes: ['work.view'] });
      await deviceAuth.confirm({
        userCode: deniedStart.userCode,
        decision: 'deny',
        orgId,
        actorId: memberId,
        requestId: newId('req'),
      });
      const deniedPoll = await deviceAuth.exchangeToken({
        deviceCode: deniedStart.deviceCode,
        clientId: 'fasrun-ide',
      });
      expect(deniedPoll.ok).toBe(false);
      if (!deniedPoll.ok) expect(deniedPoll.payload.error).toBe('access_denied');

      const expiringStart = await deviceAuth.start({ clientId: 'fasrun-ide', scopes: ['work.view'] });
      nowMs += 601_000;
      const expiredPoll = await deviceAuth.exchangeToken({
        deviceCode: expiringStart.deviceCode,
        clientId: 'fasrun-ide',
      });
      expect(expiredPoll.ok).toBe(false);
      if (!expiredPoll.ok) expect(expiredPoll.payload.error).toBe('expired_token');

      expect(events.map((e) => e.action)).toEqual(
        expect.arrayContaining([
          'identity.device_auth_approved',
          'identity.device_auth_token_issued',
          'identity.device_auth_denied',
        ]),
      );
    } finally {
      await server.close();
    }
  });

  it('TC-MCP-001 rejects unregistered and disabled third-party MCP clients at confirm and token exchange with audit logging', async () => {
    const { audit, events } = createInMemoryAudit();
    const activeClients = new Set<string>(['cursor-mcp']);
    const deviceAuth = createDeviceAuthService({
      audit,
      verifyRegisteredClient: ({ clientId }) =>
        Promise.resolve(
          activeClients.has(clientId)
            ? { allowed: true, clientName: 'Cursor MCP' }
            : { allowed: false, reason: `MCP client "${clientId}" is not registered or disabled` },
        ),
    });

    const orgId = newId('org');
    const memberId = newId('mem');

    // Unregistered MCP client rejected on confirm
    const unregStart = await deviceAuth.start({ clientId: 'rogue-mcp', scopes: ['work.view'] });
    await expect(
      deviceAuth.confirm({
        userCode: unregStart.userCode,
        decision: 'approve',
        orgId,
        actorId: memberId,
        requestId: newId('req'),
      }),
    ).rejects.toMatchObject({ details: { problemCode: 'identity.mcp_client_not_registered' } });

    // Registered MCP client approved, then disabled before token exchange -> 403 unauthorized_client
    const regStart = await deviceAuth.start({ clientId: 'cursor-mcp', scopes: ['work.view'] });
    const confirmed = await deviceAuth.confirm({
      userCode: regStart.userCode,
      decision: 'approve',
      orgId,
      actorId: memberId,
      requestId: newId('req'),
    });
    expect(confirmed.clientName).toBe('Cursor MCP');

    activeClients.delete('cursor-mcp');
    const tokenRes = await deviceAuth.exchangeToken({
      deviceCode: regStart.deviceCode,
      clientId: 'cursor-mcp',
    });
    expect(tokenRes.ok).toBe(false);
    if (!tokenRes.ok) {
      expect(tokenRes.status).toBe(403);
      expect(tokenRes.payload.error).toBe('unauthorized_client');
    }

    // First-party fasrun-cli remains exempt from third-party MCP client registry
    const cliStart = await deviceAuth.start({ clientId: 'fasrun-cli', scopes: ['work.view'] });
    await deviceAuth.confirm({
      userCode: cliStart.userCode,
      decision: 'approve',
      orgId,
      actorId: memberId,
      requestId: newId('req'),
    });
    const cliToken = await deviceAuth.exchangeToken({
      deviceCode: cliStart.deviceCode,
      clientId: 'fasrun-cli',
    });
    expect(cliToken.ok).toBe(true);
    expect(events.filter((e) => e.action === 'identity.mcp_client_token_denied')).toHaveLength(2);
  });
});
