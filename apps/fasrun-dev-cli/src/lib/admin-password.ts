import { mkdtemp, rename, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { createDatabaseService, createPostgresAuditService } from '@fasrun/backend-defaults';
import { createKeycloakAdminClient, resetStartupAdminPassword, startupPlan } from '@fasrun/plugin-identity-backend';
import pg from 'pg';
import { adapters } from './startup-web-preparation.js';
import { savedStartup } from './startup.js';

export async function promptAdminPassword() {
  if (!process.stdin.isTTY || !process.stderr.isTTY) throw new Error('请在终端输入密码或使用密码环境变量');
  const reader = createInterface({
    input: process.stdin,
    terminal: true,
    output: new Writable({
      write(_chunk, _encoding, done) {
        done();
      },
    }),
  });
  const cancel = new AbortController();
  reader.on('SIGINT', () => cancel.abort());
  const ask = async (prompt: string) => {
    process.stderr.write(prompt);
    const value = await reader.question('', { signal: cancel.signal });
    process.stderr.write('\n');
    return value;
  };
  try {
    const secret = await ask('新密码（至少 16 个字符，不回显） ');
    if (!secret || secret !== (await ask('请再次输入新密码 '))) throw new Error('两次输入不一致');
    return secret;
  } finally {
    reader.close();
  }
}

export async function resetAdminPassword(
  options: { username?: string; outputDir?: string; temporary?: boolean; password: string },
  env: NodeJS.ProcessEnv = process.env,
  send = fetch,
) {
  const dir = resolve(options.outputDir ?? env.FASRUN_STARTUP_DIR ?? 'deploy/keycloak/generated');
  const saved = await savedStartup(dir);
  if (!saved?.keycloakUrl || !env.FASRUN_DATABASE_URL)
    throw new Error('请指定已初始化的配置目录并设置 FASRUN_DATABASE_URL');
  const plan = startupPlan(saved);
  const username = options.username?.trim().toLowerCase() ?? 'fasrun-admin';
  if (plan.accounts.find((a) => a.role === 'platform_admin')?.username !== username)
    throw new Error('用户名与已安装的系统超级管理员不匹配');
  if (
    options.password.length < 16 ||
    options.password.length > 256 ||
    !options.password.trim() ||
    /[\r\n\0]/.test(options.password)
  )
    throw new Error('密码需为 16 至 256 个字符');
  const pool = new pg.Pool({ connectionString: env.FASRUN_DATABASE_URL, connectionTimeoutMillis: 5000 });
  let stage: string | undefined;
  try {
    const { readCredential, saveCredential } = await adapters.credentials();
    const secret = env.FASRUN_KEYCLOAK_ADMIN_ACCESS_TOKEN
      ? { accessToken: env.FASRUN_KEYCLOAK_ADMIN_ACCESS_TOKEN }
      : env.FASRUN_KEYCLOAK_ADMIN_CLIENT_SECRET || (await readCredential(dir, 'keycloak:admin-sync', env));
    if (!secret || (await pool.query<{ role: string }>('select current_user as role')).rows[0]?.role !== 'fasrun_app')
      throw new Error();
    // Ensure that recovery cannot replace an encrypted store under a different master key.
    await readCredential(dir, 'keycloak:fasrun-admin', env).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
    });
    // Stage the encrypted replacement before any upstream change. Do not overwrite a working credential on rejection.
    stage = await mkdtemp(join(dir, '.admin-reset-'));
    await saveCredential(stage, 'keycloak:fasrun-admin', options.password, env);
    const file = 'keycloak-admin.enc';
    const from = join(stage, file);
    return await resetStartupAdminPassword(
      { ...saved, adminUsername: username, password: options.password, temporary: !!options.temporary },
      {
        database: createDatabaseService(pool, 'identity'),
        audit: createPostgresAuditService(pool),
        keycloak: createKeycloakAdminClient(
          plan.identityProvider.issuer,
          env.FASRUN_KEYCLOAK_ADMIN_CLIENT_ID || 'fasrun-admin-sync',
          secret,
          send,
        ),
        publish: () => rename(from, join(dir, file)),
      },
    );
  } catch {
    throw new Error(
      '重置未完成，请检查平台角色、数据库、初始化主密钥及 Keycloak 服务账号权限（含 kc-admin-api）。若连接中断，请使用同一新密码重试。',
    );
  } finally {
    await pool.end();
    if (stage) await rm(stage, { force: true, recursive: true });
  }
}
