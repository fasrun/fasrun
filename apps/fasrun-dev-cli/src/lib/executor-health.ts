import { execFile } from 'node:child_process';
import { statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { ExecutorFailureContext } from '@fasrun/plugin-environment-backend';
import type { ExecutorKey, InstalledExecutor } from '@fasrun/plugin-environment-common';

const markers = {
  codex: ['.codex/auth.json'],
  'claude-code': ['.claude/.credentials.json'],
  agy: ['.gemini/antigravity-unified-session', 'Library/Application Support/antigravity/credential-user-scope'],
};
const services = { 'claude-code': 'Claude Code-credentials', codex: 'Codex Auth', agy: 'antigravity' };

export function keychainModified(attributes: string) {
  // macOS may print the timestamp as a hex blob followed by its quoted representation.
  return /^\s*"mdat"[^=\n]*=\s*(?:0x[0-9a-f]+\s+)?"(\d{14}Z?)/im.exec(attributes)?.[1] ?? '-';
}

export async function credentialStamp(key: ExecutorKey, home = homedir(), platform = process.platform) {
  const times = markers[key].map((path) => {
    try {
      return statSync(join(home, path), { bigint: true }).mtimeNs.toString();
    } catch {
      return '-';
    }
  });
  if (platform === 'darwin') {
    try {
      // Attributes only. Never pass -g or -w, never retain any account or secret fields.
      const { stdout } = await promisify(execFile)(
        '/usr/bin/security',
        ['find-generic-password', '-s', services[key]],
        { timeout: 2000, killSignal: 'SIGKILL', maxBuffer: 16384, env: { HOME: home } },
      );
      times.push(keychainModified(stdout));
    } catch {
      times.push('-');
    }
  }
  return times.join(':');
}

type Health = Pick<InstalledExecutor, 'availability' | 'cooldownUntil' | 'lastFailureReason'>;
export class ExecutorHealth {
  private states = new Map<ExecutorKey, Health>();
  private stamps = new Map<ExecutorKey, string>();
  private networkUntil = new Map<ExecutorKey, number>();
  changed(key: ExecutorKey, stamp: string) {
    const previous = this.stamps.get(key);
    this.stamps.set(key, stamp);
    if (previous === undefined || previous === stamp) return false;
    this.clear(key);
    return true;
  }
  async invalidateChanged(entries: readonly InstalledExecutor[], stamp: (key: ExecutorKey) => Promise<string>) {
    const stamps = await Promise.all(entries.map((e) => stamp(e.executor)));
    let changed = false;
    const invalidated = entries.map((entry, i) => {
      if (!this.changed(entry.executor, stamps[i]!)) return entry;
      changed = true;
      return { ...entry, models: [], personalSubscriptionLoggedIn: false };
    });
    return changed ? invalidated : undefined;
  }
  private clear(key: ExecutorKey) {
    this.states.delete(key);
    this.networkUntil.delete(key);
  }
  record(key: ExecutorKey, failure?: ExecutorFailureContext, now = Date.now()) {
    if (!failure) {
      this.clear(key);
      return;
    }
    switch (failure.failureKind) {
      case 'quota_exhausted': {
        const reset = Date.parse(failure.resetAt ?? '');
        const until = Number.isFinite(reset) ? reset : now + 1000 * (failure.retryAfterSeconds ?? 300);
        if (until <= now) return this.clear(key);
        this.states.set(key, {
          availability: 'cooldown',
          cooldownUntil: new Date(until).toISOString(),
          lastFailureReason: '额度耗尽',
        });
        break;
      }
      case 'auth_required':
        this.states.set(key, { availability: 'auth_required', lastFailureReason: '登录失效' });
        break;
      case 'network_blocked':
        this.states.set(key, { availability: 'network_blocked', lastFailureReason: '网络受限' });
        this.networkUntil.set(key, now + 60000);
        break;
    }
  }
  apply(entries: readonly InstalledExecutor[], now = Date.now()): InstalledExecutor[] {
    return entries.map((entry) => {
      const key = entry.executor;
      const state = this.states.get(key);
      if (
        (state?.cooldownUntil && Date.parse(state.cooldownUntil) <= now) ||
        (state?.availability === 'network_blocked' && (this.networkUntil.get(key) ?? 0) <= now)
      )
        this.clear(key);
      const result = { ...entry };
      delete result.cooldownUntil;
      delete result.lastFailureReason;
      return { ...result, availability: 'ready', ...this.states.get(key) };
    });
  }
}
