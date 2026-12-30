import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, writeFile, rename, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

async function masterKey(env, create) {
  if (env.FASRUN_STARTUP_MASTER_KEY) {
    const key = Buffer.from(env.FASRUN_STARTUP_MASTER_KEY, 'base64');
    if (key.length !== 32) throw new Error('Invalid master key');
    return key;
  }
  const path = join(homedir(), '.fasrun', 'secrets', 'startup.key');
  if (create) {
    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    try {
      await writeFile(path, randomBytes(32), { mode: 0o600, flag: 'wx' });
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
  }
  const key = await readFile(path);
  if (key.length !== 32) throw new Error('Invalid key file');
  return key;
}

function credentialFile(appId) {
  if (appId === 'keycloak:admin-sync') return 'keycloak-admin-sync.enc';
  if (appId === 'keycloak:fasrun-admin') return 'keycloak-admin.enc';
  return appId.startsWith('slack:') ? 'slack.enc' : 'feishu.enc';
}

export async function saveCredential(dir, appId, secret, env) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', await masterKey(env, true), iv);
  cipher.setAAD(Buffer.from(appId));
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const tmp = join(dir, randomUUID());
  try {
    await writeFile(tmp, Buffer.concat([iv, cipher.getAuthTag(), encrypted]), { flag: 'wx', mode: 0o600 });
    await rename(tmp, join(dir, credentialFile(appId)));
  } finally {
    await rm(tmp, { force: true });
  }
}
// Only a missing ciphertext is optional. A missing master key must abort recovery.
export async function readOptionalCredential(dir, appId, env) {
  const file = await lstat(join(dir, credentialFile(appId))).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!file) return undefined;
  if (!file.isFile()) throw new Error('Invalid credential file');
  return readCredential(dir, appId, env);
}

export async function readCredential(dir, appId, env) {
  const bytes = await readFile(join(dir, credentialFile(appId)));
  const cipher = createDecipheriv('aes-256-gcm', await masterKey(env, false), bytes.subarray(0, 12));
  cipher.setAAD(Buffer.from(appId));
  cipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8');
}
