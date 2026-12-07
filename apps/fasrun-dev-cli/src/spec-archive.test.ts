// End-to-end CLI tests for `fasrun spec archive` (SF-1 T016, D-13, R-spec-004).
// TC-SPEC-013 — R-spec-004.S1: merges ADDED/MODIFIED/REMOVED/RENAMED, moves change to archive/, validates clean.
// TC-SPEC-014 — R-spec-004.S2: conflict exits non-zero and leaves specs/ and changes/ untouched.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.setConfig({ testTimeout: 30_000 });

const BIN = fileURLToPath(new URL('../bin/run.js', import.meta.url));

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));

function cli(args: string[], cwd: string) {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve) => {
    const child = spawn(process.execPath, [BIN, ...args], { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    child.stdin.end();
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

function setupWorkspace(changeSpec: string, changeName: string): string {
  const root = mkdtempSync(join(tmpdir(), 'fasrun-spec-archive-'));
  dirs.push(root);
  mkdirSync(join(root, 'fasrun/specs/search'), { recursive: true });
  mkdirSync(join(root, `fasrun/changes/${changeName}/specs/search`), { recursive: true });
  writeFileSync(join(root, 'fasrun/config.yaml'), 'version: 1\nallowedPaths:\n  - packages/\n');
  writeFileSync(
    join(root, 'fasrun/specs/search/spec.md'),
    [
      '# search',
      '',
      'Search capability.',
      '',
      '## Requirements',
      '',
      '### Requirement: R-search-001 关键词搜索',
      '系统必须支持关键词搜索。',
      '#### Scenario: R-search-001.S1 基本搜索',
      '- GIVEN 文档',
      '- WHEN 搜索',
      '- THEN 返回结果',
      '',
      '### Requirement: R-search-002 旧过滤',
      '系统必须支持旧过滤。',
      '#### Scenario: R-search-002.S1 过滤',
      '- GIVEN 文档',
      '- WHEN 过滤',
      '- THEN 返回结果',
      '',
      '### Requirement: R-search-003 旧排序',
      '系统必须支持排序。',
      '#### Scenario: R-search-003.S1 排序',
      '- GIVEN 文档',
      '- WHEN 排序',
      '- THEN 返回结果',
      '',
    ].join('\n'),
  );
  writeFileSync(
    join(root, `fasrun/changes/${changeName}/requirements.md`),
    [
      `# ${changeName}`,
      '',
      '## 用户场景',
      '',
      '### US-1 搜索变更（P1）',
      '实现它的需求条目：R-search-001',
      '',
      '## 待澄清',
      '',
    ].join('\n'),
  );
  writeFileSync(join(root, `fasrun/changes/${changeName}/specs/search/spec.md`), changeSpec);
  return root;
}

describe('fasrun spec archive CLI (R-spec-004)', () => {
  it('TC-SPEC-013 merges ADDED/MODIFIED/REMOVED/RENAMED into specs/, archives dir, and passes spec validate', async () => {
    const root = setupWorkspace(
      [
        '## ADDED Requirements',
        '',
        '### Requirement: R-search-004 模糊搜索',
        '系统必须支持模糊搜索。',
        '#### Scenario: R-search-004.S1 模糊命中',
        '- GIVEN 文档',
        '- WHEN 模糊查询',
        '- THEN 命中',
        '',
        '## MODIFIED Requirements',
        '',
        '### Requirement: R-search-001 关键词搜索',
        '系统必须支持多关键词搜索。',
        '#### Scenario: R-search-001.S1 多词',
        '- GIVEN 文档',
        '- WHEN 多词搜索',
        '- THEN 命中',
        '',
        '## REMOVED Requirements',
        '',
        '### Requirement: R-search-002 旧过滤',
        '原因：已替代。',
        '迁移：改用 R-search-004。',
        '',
        '## RENAMED Requirements',
        '',
        '- FROM: R-search-003 旧排序',
        '- TO: R-search-003 结果排序',
        '',
      ].join('\n'),
      'SF-20-search',
    );

    const run = await cli(['spec', 'archive', 'fasrun/changes/SF-20-search', '--date', '2026-11-18', '--json'], root);
    expect(run.code).toBe(0);
    expect(JSON.parse(run.stdout)).toMatchObject({
      ok: true,
      command: 'spec:archive',
      result: { archivedTo: 'changes/archive/2026-11-18-SF-20-search' },
    });

    const current = readFileSync(join(root, 'fasrun/specs/search/spec.md'), 'utf8');
    expect(current).toContain('### Requirement: R-search-004 模糊搜索');
    expect(current).toContain('系统必须支持多关键词搜索。');
    expect(current).not.toContain('R-search-002');
    expect(current).toContain('### Requirement: R-search-003 结果排序');
    expect(existsSync(join(root, 'fasrun/changes/SF-20-search'))).toBe(false);
    expect(existsSync(join(root, 'fasrun/changes/archive/2026-11-18-SF-20-search/requirements.md'))).toBe(true);

    const validated = await cli(['spec', 'validate', 'fasrun/'], root);
    expect(validated.code).toBe(0);
  });

  it('TC-SPEC-014 exits non-zero on conflict and leaves specs/ and changes/ untouched', async () => {
    const root = setupWorkspace(
      [
        '## ADDED Requirements',
        '',
        '### Requirement: R-search-001 冲突新增',
        '系统必须报错。',
        '#### Scenario: R-search-001.S1 冲突',
        '- GIVEN 已存在',
        '- WHEN 归档',
        '- THEN 失败',
        '',
      ].join('\n'),
      'SF-21-conflict',
    );
    const specBefore = readFileSync(join(root, 'fasrun/specs/search/spec.md'), 'utf8');

    const run = await cli(['spec', 'archive', 'fasrun/changes/SF-21-conflict', '--date', '2026-11-18'], root);
    expect(run.code).toBe(1);
    expect(readFileSync(join(root, 'fasrun/specs/search/spec.md'), 'utf8')).toBe(specBefore);
    expect(existsSync(join(root, 'fasrun/changes/SF-21-conflict'))).toBe(true);
    expect(existsSync(join(root, 'fasrun/changes/archive/2026-11-18-SF-21-conflict'))).toBe(false);
  });
});
