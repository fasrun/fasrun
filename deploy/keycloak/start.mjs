import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { readCredential, readOptionalCredential } from './credentials.mjs';

const base = fileURLToPath(new URL('.', import.meta.url));
const dir = resolve(process.env.FASRUN_STARTUP_DIR || join(base, 'generated'));
const config = JSON.parse(await readFile(join(dir, 'startup.json'), 'utf8'));
const slack = config.provider === 'slack';
const idKey = slack ? 'FASRUN_SLACK_CLIENT_ID' : 'FASRUN_FEISHU_APP_ID';
const secretKey = slack ? 'FASRUN_SLACK_CLIENT_SECRET' : 'FASRUN_FEISHU_APP_SECRET';
const stored = slack ? config.slackClientId : config.feishuAppId;
const id = stored || process.env[idKey];
if (!config.deferLogin && (!id || (stored && process.env[idKey] && stored !== process.env[idKey])))
  throw new Error('请检查应用标识');
const secret = config.deferLogin
  ? ''
  : process.env[secretKey] || (await readCredential(dir, slack ? 'slack:' + id : 'feishu:' + id, process.env));
const env = { ...process.env, FASRUN_STARTUP_DIR: dir, [idKey]: id, [secretKey]: secret };
if (!env.FASRUN_KEYCLOAK_ADMIN_CLIENT_SECRET && config.adminSyncCredential === 'local') {
  env.FASRUN_KEYCLOAK_ADMIN_CLIENT_SECRET = await readCredential(dir, 'keycloak:admin-sync', process.env);
}
if (config.adminSyncCredential && !env.FASRUN_KEYCLOAK_ADMIN_CLIENT_SECRET)
  throw new Error('请为 Keycloak 设置 FASRUN_KEYCLOAK_ADMIN_CLIENT_SECRET');
// Startup and recovery use the same encrypted credential. Existing realms ignore import on restart.
env.FASRUN_STARTUP_ADMIN_PASSWORD =
  (await readOptionalCredential(dir, 'keycloak:fasrun-admin', process.env)) ?? env.FASRUN_STARTUP_ADMIN_PASSWORD;
if (!env.FASRUN_STARTUP_ADMIN_PASSWORD) throw new Error('缺少超级管理员初始密码');
delete env[slack ? 'FASRUN_FEISHU_APP_SECRET' : 'FASRUN_SLACK_CLIENT_SECRET'];
delete env.FASRUN_STARTUP_MASTER_KEY;
const child = spawn('docker', ['compose', '-f', join(base, 'docker-compose.yml'), 'up', '--build', '-d'], {
  env,
  stdio: 'inherit',
});
child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
