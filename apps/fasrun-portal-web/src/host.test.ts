// FASRUN-PORTAL-WEB static host (SF-1 T007, D-5). The page and `fasrun --version` are covered in T008 (TC-PLATFORM-013).
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pino } from 'pino';
import { afterEach, describe, expect, it } from 'vitest';
import { createPortalHost } from './host.js';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));
const webRoot = (withIndex: boolean) => {
  const dir = mkdtempSync(join(tmpdir(), 'portal-'));
  dirs.push(dir);
  if (withIndex) writeFileSync(join(dir, 'index.html'), '<!doctype html><title>Fasrun 帆驭</title>');
  writeFileSync(join(dir, 'app.js'), 'console.log(1)');
  return dir;
};
const silent = pino({ level: 'silent' });

describe('fasrun-portal-web', () => {
  it('serves the page, its assets and the health endpoints', async () => {
    const host = createPortalHost({ webRoot: webRoot(true), logger: silent });
    const page = await host.server.inject({ method: 'GET', url: '/' });
    expect(page.statusCode).toBe(200);
    expect(page.headers['content-type']).toContain('text/html');
    expect(page.headers['content-security-policy']).toContain("default-src 'self'");
    expect(page.headers['content-security-policy']).toContain("connect-src 'self'");
    expect(page.body).toContain('Fasrun 帆驭');
    expect((await host.server.inject({ method: 'GET', url: '/app.js' })).headers['content-type']).toContain(
      'javascript',
    );
    expect((await host.server.inject({ method: 'GET', url: '/work/SF-1051' })).body).toContain('Fasrun 帆驭');
    expect((await host.server.inject({ method: 'GET', url: '/healthz' })).statusCode).toBe(200);
    expect((await host.server.inject({ method: 'GET', url: '/readyz' })).statusCode).toBe(200);
    await host.stop();
  });

  it('listens on 127.0.0.1 unless FASRUN_PORTAL_HOST is set', async () => {
    const local = createPortalHost({ env: {}, webRoot: webRoot(true), logger: silent });
    const open = createPortalHost({ env: { FASRUN_PORTAL_HOST: '0.0.0.0' }, webRoot: webRoot(true), logger: silent });
    expect([local.hostname, open.hostname]).toEqual(['127.0.0.1', '0.0.0.0']);
    await Promise.all([local.stop(), open.stop()]);
  });

  it('is not ready without a page and never serves files outside its directory', async () => {
    const host = createPortalHost({ webRoot: webRoot(false), logger: silent });
    expect((await host.server.inject({ method: 'GET', url: '/readyz' })).statusCode).toBe(503);
    expect((await host.server.inject({ method: 'GET', url: '/healthz' })).statusCode).toBe(200);
    expect((await host.server.inject({ method: 'GET', url: '/%2e%2e/%2e%2e/etc/passwd' })).statusCode).toBe(404);
    await host.stop();
  });

  it('TC-PLG-008 emits CSP allowlisting only declared frontend plugin origins and blocking undeclared origins', async () => {
    const host = createPortalHost({
      webRoot: webRoot(true),
      logger: silent,
      plugins: [
        {
          id: 'third-party.metrics',
          displayName: 'Metrics Panel',
          version: '1.0.0',
          externalOrigins: ['https://metrics.partner.example'],
          extensions: [],
        },
      ],
    });
    const res = await host.server.inject({ method: 'GET', url: '/specimen' });
    expect(res.statusCode).toBe(200);
    const csp = String(res.headers['content-security-policy'] ?? '');
    expect(csp).toContain('https://metrics.partner.example');
    expect(csp).not.toContain('https://undeclared.evil.example');
    await host.stop();
  });
});
