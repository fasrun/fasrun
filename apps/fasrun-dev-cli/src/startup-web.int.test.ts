import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverPluginMigrations, runMigrations } from '@fasrun/backend-defaults';
import { createTestDatabase } from '@fasrun/test-utils';
import { expect, inject, it } from 'vitest';
import { startWizard } from './lib/startup-web.js';

it('initializes identity in PostgreSQL after Web confirmation and only issues TOTP on first creation', async () => {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  const outputDir = await mkdtemp(join(tmpdir(), 'fasrun-db-wizard-'));
  const env = {
    FASRUN_DATABASE_URL: db.appUrl,
    FASRUN_STARTUP_ADMIN_PASSWORD: randomBytes(24).toString('base64url'),
    FASRUN_TOTP_MASTER_KEY: randomBytes(32).toString('base64'),
  };
  try {
    await runMigrations({
      connectionString: db.ownerUrl,
      plugins: discoverPluginMigrations(fileURLToPath(new URL('../../../', import.meta.url))),
    });
    for (const first of [true, false]) {
      const wizard = await startWizard({ outputDir, confirm: true }, env);
      const { origin, keyFile } = wizard;
      try {
        let cookie = '';
        const post = (path: string, data: Record<string, string>) =>
          fetch(origin + path, {
            method: 'POST',
            redirect: 'manual',
            headers: { origin, cookie, 'content-type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams(data),
          });
        await (await fetch(origin)).text();
        const unlocked = await post('/unlock', { key: await readFile(keyFile, 'utf8') });
        cookie = unlocked.headers.get('set-cookie')!.split(';')[0]!;
        const data = {
          orgName: '灵控智能',
          orgSlug: 'LIKONE',
          portalUrl: 'http://127.0.0.1:17013',
          keycloakUrl: 'http://127.0.0.1:8080/realms/fasrun',
        };
        expect((await post('/accounts', data)).status).toBe(200);
        const review = await (await post('/review', data)).text();
        const confirm = review.match(/name="confirm" value="([^"]+)"/)![1]!;
        const response = await post('/apply', { confirm });
        expect(response.status).toBe(200);
        const html = await response.text();
        expect(html.includes('组织和账号已完成初始化')).toBe(true);
        expect(html.includes('otpauth://totp/')).toBe(first);
        expect(html.includes(env.FASRUN_STARTUP_ADMIN_PASSWORD)).toBe(false);
      } finally {
        wizard.close();
      }
    }
  } finally {
    await db.drop();
    await rm(outputDir, { recursive: true, force: true });
  }
});
