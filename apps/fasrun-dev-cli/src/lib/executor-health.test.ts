import { mkdtempSync, mkdirSync, utimesSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it, expect } from 'vitest';
import { keychainModified, credentialStamp, ExecutorHealth } from './executor-health.js';
import { discoverModels } from './node-capabilities.js';

it('discovers Claude models via initialize only, validates metadata, and falls back safely', async () => {
  const root = mkdtempSync(join(tmpdir(), 'claude-init-'));
  try {
    const cmd = join(root, 'claude');
    writeFileSync(
      cmd,
      `#!/bin/sh
printf '%s\\n' "$@" > "$0.argv"
cat > "$0.input"
cat "$0.reply"
`,
      { mode: 0o700 },
    );
    const response = {
      models: [
        {
          value: 'opus',
          displayName: 'Opus',
          supportedEffortLevels: ['low', 'high', 'high', 'unknown'],
          defaultEffort: 'high',
          description: 'never return this',
        },
        { value: 'bad', displayName: 'Bearer secret' },
        { value: 'invalid id' },
      ],
    };
    for (const data of [response, { response }]) {
      writeFileSync(
        cmd + '.reply',
        JSON.stringify({ type: 'control_response', response: { request_id: '1', ...data } }),
      );
      expect(await discoverModels('claude-code', cmd)).toEqual([
        { id: 'opus', label: 'Opus', supportedEfforts: ['low', 'high'], defaultEffort: 'high' },
      ]);
    }
    const { readFileSync } = await import('node:fs');
    expect(JSON.parse(readFileSync(cmd + '.input', 'utf8'))).toEqual({
      type: 'control_request',
      request_id: '1',
      request: { subtype: 'initialize' },
    });
    expect(
      readFileSync(cmd + '.argv', 'utf8')
        .trim()
        .split('\n'),
    ).toEqual([
      '-p',
      '--input-format',
      'stream-json',
      '--output-format',
      'stream-json',
      '--verbose',
      '--no-session-persistence',
      '--tools',
      '',
      '--strict-mcp-config',
      '--setting-sources',
      '',
      '--disable-slash-commands',
    ]);
    writeFileSync(cmd + '.reply', 'invalid');
    expect((await discoverModels('claude-code', cmd)).map((m) => m.id)).toEqual(['sonnet', 'opus', 'haiku']);
    writeFileSync(
      cmd,
      '#!/bin/sh\nprintf "orchestrator-neon  Orchestrator (Neon)\\ngemini-4-neon-medium  Gemini Neon (Medium)\\n"',
    );
    expect(await discoverModels('agy', cmd)).toEqual([
      { id: 'orchestrator-neon', label: 'Orchestrator (Neon)' },
      {
        id: 'gemini-4-neon-medium',
        label: 'Gemini Neon (Medium)',
        defaultEffort: 'medium',
        supportedEfforts: ['medium'],
      },
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
it('invalidates only the changed credential stamp and expires per-account cooldowns', async () => {
  const home = mkdtempSync(join(tmpdir(), 'stamp-'));
  try {
    const file = join(home, '.codex/auth.json');
    mkdirSync(join(home, '.codex'));
    writeFileSync(file, 'private', { mode: 0o000 });
    const health = new ExecutorHealth();
    const entries = (['codex', 'agy'] as const).map((executor) => ({
      executor,
      version: '1',
      personalSubscriptionLoggedIn: true,
    }));
    const stamp = () => credentialStamp('codex', home, 'linux');
    expect(health.changed('codex', await stamp())).toBe(false);
    const base = {
      summary: 'private',
      lastActivity: 'private',
      toolCalls: 0,
      workspaceChanged: false,
      commitCreated: false,
      retryable: false,
    };
    health.record('codex', { ...base, failureKind: 'auth_required' });
    health.record('agy', { ...base, failureKind: 'quota_exhausted', retryAfterSeconds: 10 }, 1000);
    expect(health.apply(entries, 2000).map((e) => e.availability)).toEqual(['auth_required', 'cooldown']);
    expect(JSON.stringify(health.apply(entries, 2000))).not.toContain('private');
    expect(health.changed('codex', await stamp())).toBe(false);
    utimesSync(file, 1, 1);
    const invalidated = await health.invalidateChanged(
      entries.map((e) => ({ ...e, models: [{ id: 'old' }] })),
      (k) => (k === 'codex' ? stamp() : Promise.resolve('-')),
    );
    expect(invalidated?.[0]).toMatchObject({ personalSubscriptionLoggedIn: false, models: [] });
    expect(invalidated?.[1]?.models).toEqual([{ id: 'old' }]);
    expect(health.apply(entries, 2000).map((e) => e.availability)).toEqual(['ready', 'cooldown']);
    expect(health.apply(entries, 11000).map((e) => e.availability)).toEqual(['ready', 'ready']);
    health.record('agy', { ...base, failureKind: 'network_blocked' });
    expect(health.apply(entries)[1]?.availability).toBe('network_blocked');
    expect(health.apply(entries)[1]?.cooldownUntil).toBeUndefined();
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

it('extracts only the Keychain mdat attribute with or without a hex prefix', () => {
  expect(keychainModified('    "mdat"<timedate>=0x3230  "20261228000432Z\\000"')).toBe('20261228000432Z');
  expect(keychainModified('"mdat"<timedate>="20261228000432Z"')).toBe('20261228000432Z');
  expect(keychainModified('"acct"<blob>="example"')).toBe('-');
});
