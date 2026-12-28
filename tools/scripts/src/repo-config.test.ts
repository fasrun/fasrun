// Repository config and naming checks (SF-2).
// TC-PLATFORM-051 — R-platform-017.S1: the repository's fasrun.yaml and Fasfile pass the minimal schema.
// TC-PLATFORM-052 — R-platform-017.S2: unknown top-level keys and a wrong version are rejected.
// TC-PLATFORM-053 — R-platform-017.S3: fasrun.local.yaml is ignored by git.
// TC-PLATFORM-054 — R-platform-018.S1: no old names from the residue check configuration remain.
// TC-PLATFORM-055 — R-platform-018.S2: workspace packages use the new names.
// TC-PLATFORM-056 — R-platform-018.S3: README and CONTRIBUTING follow the brand rules.
// TC-PLATFORM-057 — R-platform-017.S4–S5: Fasfile accepts extension keys and checks rule structure.
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse, stringify } from 'yaml';
import { findOldNames, loadOldNames, OLD_NAMES_CONFIG } from './old-names.js';
import { validateRepoConfig } from './repo-config.js';

const REPO_ROOT = resolve(import.meta.dirname, '../../..');
const read = (path: string) => readFileSync(join(REPO_ROOT, path), 'utf8');
const trackedFiles = () =>
  execFileSync('git', ['ls-files'], { cwd: REPO_ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);

const ENTITY_SENTENCE =
  '帆驭 (Fasrun) 是一套 Spec 驱动的面向软件交付团队的 AI Agent 控制平面与运行时基础设施。它通过 Fasfile 将企业治理公理与安全约束（Guardrails）代码化，为自主 Agent 提供确定性执行保障。';

describe('repository config (R-platform-017)', () => {
  it('TC-PLATFORM-051 fasrun.yaml and Fasfile pass the minimal schema', () => {
    expect(validateRepoConfig('fasrun.yaml', read('fasrun.yaml'))).toEqual([]);
    expect(validateRepoConfig('Fasfile', read('Fasfile'))).toEqual([]);
    expect((parse(read('fasrun.yaml')) as { spec_root: string }).spec_root).toBe('fasrun/');
    const fasfile = parse(read('Fasfile')) as { high_risk_paths: string[]; stack: Record<string, string> };
    expect(fasfile.high_risk_paths).toEqual(expect.arrayContaining(['.github/', 'fasrun/specs/']));
    expect(fasfile.stack).toMatchObject({
      node: '24',
      pnpm: '12',
      typescript: '6.0',
      eslint: '10.13',
      vitest: '4.1.12',
    });
  });

  it('TC-PLATFORM-052 unknown top-level keys and a wrong version are rejected', () => {
    expect(validateRepoConfig('Fasfile', 'version: 1\nallow_everything: true\n')).toEqual([
      'Fasfile: unknown top-level key "allow_everything"',
    ]);
    expect(validateRepoConfig('Fasfile', 'version: 2\n')).toEqual(['Fasfile: version must be 1, got 2']);
    expect(validateRepoConfig('fasrun.yaml', 'version: 1\n')).toEqual(['fasrun.yaml: spec_root must be a string']);
    expect(validateRepoConfig('Fasfile', '- not a mapping\n')).toEqual(['Fasfile: the top level must be a mapping']);
  });

  it('TC-PLATFORM-053 fasrun.local.yaml is ignored by git', () => {
    const result = spawnSync('git', ['check-ignore', '-q', 'fasrun.local.yaml'], { cwd: REPO_ROOT });
    expect(result.status).toBe(0);
  });
});

describe('TC-PLATFORM-057 Fasfile extensions', () => {
  it('accepts all extension keys with valid rules', () => {
    const config = stringify({
      version: 1,
      review_rules: [{ domain: 'database', instructions: 'Review migration compatibility', severity: 'blocking' }],
      pre_confirm_domains: [{ domain: 'security', confirmers: ['security-owner'], match_tags: ['security'] }],
      forbidden_paths: ['secrets/'],
      protected_paths: ['fasrun/changes/archive/'],
      security_overrides: { excluded_paths: ['secrets/'] },
      spec_first: true,
      spec_validate: 'fasrun spec validate fasrun/',
      autoRepairOnCiFailure: true,
      maxCiRepairAttempts: 2,
      commitPolicy: { requireDco: true },
    });
    expect(validateRepoConfig('Fasfile', config)).toEqual([]);
  });

  it('accepts empty rule lists', () => {
    expect(validateRepoConfig('Fasfile', 'version: 1\nreview_rules: []\npre_confirm_domains: []\n')).toEqual([]);
  });

  it('reports version, unknown key, and rule errors together', () => {
    const config = stringify({
      version: 2,
      unexpected: true,
      review_rules: [{ domain: 'database', instructions: 'Review changes' }, {}],
      pre_confirm_domains: [{}, { domain: 'security', confirmers: ['owner', 'reviewer'] }],
    });
    expect(validateRepoConfig('Fasfile', config)).toEqual([
      'Fasfile: version must be 1, got 2',
      'Fasfile: unknown top-level key "unexpected"',
      'Fasfile: review_rules[1].domain must be a non-blank string',
      'Fasfile: review_rules[1].instructions must be a non-blank string',
      'Fasfile: pre_confirm_domains[0].domain must be a non-blank string',
      'Fasfile: pre_confirm_domains[0].confirmers must be a non-empty array of non-blank strings',
    ]);
  });

  it.each(['review_rules', 'pre_confirm_domains'])('requires %s to be an array of mappings', (key) => {
    expect(validateRepoConfig('Fasfile', stringify({ version: 1, [key]: null }))).toEqual([
      `Fasfile: ${key} must be an array`,
    ]);
    expect(validateRepoConfig('Fasfile', stringify({ version: 1, [key]: [null, [], 'rule'] }))).toEqual([
      `Fasfile: ${key}[0] must be a mapping`,
      `Fasfile: ${key}[1] must be a mapping`,
      `Fasfile: ${key}[2] must be a mapping`,
    ]);
  });

  it.each([undefined, '', '  ', 42])('rejects invalid rule strings (%j)', (value) => {
    const config = stringify({
      version: 1,
      review_rules: [
        { domain: value, instructions: 'Review changes' },
        { domain: 'database', instructions: value },
      ],
      pre_confirm_domains: [{ domain: value, confirmers: ['owner'] }],
    });
    expect(validateRepoConfig('Fasfile', config)).toEqual([
      'Fasfile: review_rules[0].domain must be a non-blank string',
      'Fasfile: review_rules[1].instructions must be a non-blank string',
      'Fasfile: pre_confirm_domains[0].domain must be a non-blank string',
    ]);
  });

  it.for([undefined, 'owner', [], ['owner', ''], ['  '], [42]])('rejects invalid confirmers (%j)', (confirmers) => {
    const config = stringify({ version: 1, pre_confirm_domains: [{ domain: 'security', confirmers }] });
    expect(validateRepoConfig('Fasfile', config)).toEqual([
      'Fasfile: pre_confirm_domains[0].confirmers must be a non-empty array of non-blank strings',
    ]);
  });
});

describe('naming and brand (R-platform-018)', () => {
  it('TC-PLATFORM-054 no old names from tools/scripts/old-names.yaml remain', () => {
    const config = loadOldNames(join(REPO_ROOT, OLD_NAMES_CONFIG));
    // R-platform-018 fixes the exceptions: the list itself, GradoAI/sf-optio and the SF-2 archive directory.
    expect(config.exceptions).toEqual({
      files: [OLD_NAMES_CONFIG],
      directories: ['fasrun/changes/archive/*-SF-2-rename-fasrun/'],
      text: ['GradoAI/sf-optio'],
    });
    expect(config.names.length).toBeGreaterThan(0);
    expect(findOldNames(config, trackedFiles(), read)).toEqual([]);
  });

  it('TC-PLATFORM-055 workspace packages use the new names', () => {
    const names = trackedFiles()
      .filter((path) => path.endsWith('package.json') && !path.includes('/test/fixtures/'))
      .map((path) => [path, (JSON.parse(read(path)) as { name: string }).name] as const);
    for (const [path, name] of names) {
      if (path === 'package.json') expect(name).toBe('fasrun');
      else expect(name, path).toMatch(/^@fasrun\//);
    }
  });

  it('TC-PLATFORM-056 README and CONTRIBUTING follow the brand rules', () => {
    const paragraphs = read('README.md')
      .split(/\n\s*\n/)
      .map((p) => p.trim());
    const firstText = paragraphs.findIndex((p) => !p.startsWith('#') && !p.includes('https://fasrun.dev'));
    expect(paragraphs.slice(0, firstText).join('\n')).toContain('https://fasrun.dev');
    expect(paragraphs[firstText]).toBe(ENTITY_SENTENCE);
    expect(read('CONTRIBUTING.md')).toContain('docs/brand-and-naming.md');
    // The guide carries a version line; the spec does not pin its number, so the test does not either.
    expect(read('docs/brand-and-naming.md')).toMatch(/^\*\*版本\*\*：v\d+\.\d+ {2}$/m);
  });
});
