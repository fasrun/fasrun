// Spec parser and validator tests (SF-1 T014, D-11, R-spec-001, R-spec-002).
// TC-SPEC-001 — R-spec-001.S1: the monorepo's own fasrun/ directory passes with zero errors.
// TC-SPEC-002 — R-spec-001.S2: malformed requirement id R-search-3 reports SPEC_ID_FORMAT with file and line.
// TC-SPEC-003 — R-spec-001.S3: ADDED requirement without scenario reports SPEC_NO_SCENARIO with file and line.
// TC-SPEC-004 — R-spec-001.S4: incomplete or unknown MODIFIED requirement reports SPEC_MODIFIED_INCOMPLETE.
// TC-SPEC-005 — R-spec-001.S5: REMOVED requirement missing reason or migration reports SPEC_REMOVED_NO_REASON.
// TC-SPEC-006 — R-spec-001.S6: non-empty 待澄清 reports SPEC_OPEN_QUESTIONS with file and line.
// TC-SPEC-007 — R-spec-002.S1: user story with missing or unknown requirement reports SPEC_US_COVERAGE.
// TC-SPEC-008 — R-spec-002.S2: design item without requirement mapping reports SPEC_DESIGN_MAPPING.
// TC-SPEC-009 — R-spec-002.S3: uncovered requirement or unmapped task reports SPEC_TASK_COVERAGE.
// TC-SPEC-010 — R-spec-002.S4: task dependency cycle reports SPEC_TASK_CYCLE listing the cycle tasks.
// TC-SPEC-011 — R-spec-002.S5: task scope outside allowedPaths reports SPEC_SCOPE naming the task.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SpecErrorCodes } from './types.js';
import { validateSpecs } from './validate.js';

const REPO_FASRUN = fileURLToPath(new URL('../../../../fasrun', import.meta.url));

function readTree(root: string, current = root, out = new Map<string, string>()): Map<string, string> {
  for (const entry of readdirSync(current, { withFileTypes: true })) {
    if (entry.name === '.DS_Store') continue;
    const full = join(current, entry.name);
    if (entry.isDirectory()) readTree(root, full, out);
    else if (entry.isFile()) out.set(relative(root, full).replaceAll('\\', '/'), readFileSync(full, 'utf8'));
  }
  return out;
}

function validFixture(): Record<string, string> {
  return {
    'config.yaml': `version: 1\nallowedPaths:\n  - apps/\n  - packages/\n  - plugins/\n  - tools/\n  - deploy/\n  - docs/\n  - fasrun/\n  - .github/\n`,
    'specs/search/spec.md': [
      '# search',
      '',
      'Search capability.',
      '',
      '## Requirements',
      '',
      '### Requirement: R-search-001 基础搜索',
      '系统必须支持按关键字搜索。',
      '#### Scenario: R-search-001.S1 返回结果',
      '- GIVEN 已有文档',
      '- WHEN 搜索关键字',
      '- THEN 返回匹配文档',
    ].join('\n'),
    'changes/SF-10-search/requirements.md': [
      '# SF-10 搜索增强',
      '',
      '## 目标',
      '增强搜索。',
      '',
      '## 用户场景',
      '',
      '### US-1 关键词搜索（P1）',
      '作为用户，我要搜索。',
      '实现它的需求条目：R-search-002',
      '',
      '## 待澄清',
    ].join('\n'),
    'changes/SF-10-search/specs/search/spec.md': [
      '## ADDED Requirements',
      '',
      '### Requirement: R-search-002 过滤搜索',
      '系统必须支持按标签过滤。',
      '#### Scenario: R-search-002.S1 标签过滤',
      '- GIVEN 带标签的文档',
      '- WHEN 按标签搜索',
      '- THEN 只返回该标签的文档',
    ].join('\n'),
    'changes/SF-10-search/design.md': [
      '# 设计：SF-10 搜索增强',
      '',
      '## 方案',
      '',
      '### D-1 过滤器实现',
      '对应需求：R-search-002',
      '做法：在查询层过滤。',
    ].join('\n'),
    'changes/SF-10-search/tasks.md': [
      '# 任务：SF-10 搜索增强',
      '',
      '- [ ] T001 实现标签过滤 — 对应 R-search-002、D-1；修改范围 packages/contracts-core/；用例 TC-SEARCH-001（R-search-002.S1）',
    ].join('\n'),
  };
}

describe('spec format validation (R-spec-001)', () => {
  it('TC-SPEC-001 validates the monorepo fasrun/ directory with zero errors', () => {
    const files = readTree(REPO_FASRUN);
    const result = validateSpecs(files);
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.checkedFiles).toBeGreaterThan(0);
  });

  it('TC-SPEC-002 rejects invalid requirement id R-search-3 with file and line number', () => {
    const files = validFixture();
    files['changes/SF-10-search/specs/search/spec.md'] = [
      '## ADDED Requirements',
      '',
      '### Requirement: R-search-3 编号少零',
      '系统必须报错。',
      '#### Scenario: R-search-3.S1 场景',
      '- GIVEN 输入',
      '- WHEN 自检',
      '- THEN 报错',
    ].join('\n');
    const result = validateSpecs(files);
    expect(result.ok).toBe(false);
    expect(result.errors).toContainEqual(
      expect.objectContaining({
        code: SpecErrorCodes.ID_FORMAT,
        file: 'changes/SF-10-search/specs/search/spec.md',
        line: 3,
      }),
    );
  });

  it('TC-SPEC-003 rejects an ADDED requirement without any scenario', () => {
    const files = validFixture();
    files['changes/SF-10-search/specs/search/spec.md'] = [
      '## ADDED Requirements',
      '',
      '### Requirement: R-search-002 缺少场景',
      '系统必须有场景。',
    ].join('\n');
    const result = validateSpecs(files);
    expect(result.ok).toBe(false);
    expect(result.errors).toContainEqual(
      expect.objectContaining({
        code: SpecErrorCodes.NO_SCENARIO,
        file: 'changes/SF-10-search/specs/search/spec.md',
        line: 3,
      }),
    );
  });

  it('TC-SPEC-004 rejects a MODIFIED requirement without scenarios or targeting an unknown entry', () => {
    const files = validFixture();
    files['changes/SF-10-search/specs/search/spec.md'] = [
      '## MODIFIED Requirements',
      '',
      '### Requirement: R-search-001 只有说明没有场景',
      '系统必须改写说明。',
      '',
      '### Requirement: R-search-999 指向不存在条目',
      '系统必须存在该条目。',
      '#### Scenario: R-search-999.S1 场景',
      '- GIVEN 无',
      '- WHEN 修改',
      '- THEN 失败',
    ].join('\n');
    const result = validateSpecs(files);
    expect(result.ok).toBe(false);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: SpecErrorCodes.MODIFIED_INCOMPLETE,
          file: 'changes/SF-10-search/specs/search/spec.md',
          line: 3,
        }),
        expect.objectContaining({
          code: SpecErrorCodes.MODIFIED_INCOMPLETE,
          file: 'changes/SF-10-search/specs/search/spec.md',
          line: 6,
        }),
      ]),
    );
  });

  it('TC-SPEC-005 rejects a REMOVED requirement missing reason or migration', () => {
    const files = validFixture();
    files['changes/SF-10-search/specs/search/spec.md'] = [
      '## REMOVED Requirements',
      '',
      '### Requirement: R-search-001 删除旧接口',
      '原因：已合并。',
    ].join('\n');
    const result = validateSpecs(files);
    expect(result.ok).toBe(false);
    expect(result.errors).toContainEqual(
      expect.objectContaining({
        code: SpecErrorCodes.REMOVED_NO_REASON,
        file: 'changes/SF-10-search/specs/search/spec.md',
        line: 3,
      }),
    );
  });

  it('TC-SPEC-006 rejects non-empty 待澄清 in requirements.md with file and line number', () => {
    const files = validFixture();
    files['changes/SF-10-search/requirements.md'] += '\n- 尚未确认分页上限\n';
    const result = validateSpecs(files);
    expect(result.ok).toBe(false);
    expect(result.errors).toContainEqual(
      expect.objectContaining({
        code: SpecErrorCodes.OPEN_QUESTIONS,
        file: 'changes/SF-10-search/requirements.md',
        line: 13,
      }),
    );
  });
});

describe('spec coverage, dependencies and scope validation (R-spec-002)', () => {
  it('TC-SPEC-007 rejects a user story with no requirement or referencing an unknown requirement', () => {
    const files = validFixture();
    files['changes/SF-10-search/requirements.md'] = [
      '# SF-10 搜索增强',
      '',
      '## 用户场景',
      '',
      '### US-1 未关联需求（P1）',
      '作为用户，我要搜索。',
      '',
      '### US-2 指向不存在的需求（P2）',
      '作为用户，我要过滤。',
      '实现它的需求条目：R-search-888',
      '',
      '## 待澄清',
    ].join('\n');
    const result = validateSpecs(files);
    expect(result.ok).toBe(false);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: SpecErrorCodes.US_COVERAGE,
          file: 'changes/SF-10-search/requirements.md',
          message: expect.stringContaining('US-1') as string,
        }),
        expect.objectContaining({
          code: SpecErrorCodes.US_COVERAGE,
          file: 'changes/SF-10-search/requirements.md',
          message: expect.stringContaining('US-2') as string,
        }),
      ]),
    );
  });

  it('TC-SPEC-008 rejects a design item without a mapped requirement', () => {
    const files = validFixture();
    files['changes/SF-10-search/design.md'] = [
      '# 设计：SF-10 搜索增强',
      '',
      '## 方案',
      '',
      '### D-1 未写对应需求',
      '做法：直接查询。',
    ].join('\n');
    const result = validateSpecs(files);
    expect(result.ok).toBe(false);
    expect(result.errors).toContainEqual(
      expect.objectContaining({
        code: SpecErrorCodes.DESIGN_MAPPING,
        file: 'changes/SF-10-search/design.md',
        message: expect.stringContaining('D-1') as string,
      }),
    );
  });

  it('TC-SPEC-009 rejects an uncovered requirement and a task without requirement mapping', () => {
    const files = validFixture();
    files['changes/SF-10-search/tasks.md'] = [
      '# 任务：SF-10 搜索增强',
      '',
      '- [ ] T001 未对应需求 — 修改范围 packages/contracts-core/',
    ].join('\n');
    const result = validateSpecs(files);
    expect(result.ok).toBe(false);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: SpecErrorCodes.TASK_COVERAGE,
          file: 'changes/SF-10-search/tasks.md',
          message: expect.stringContaining('T001') as string,
        }),
        expect.objectContaining({
          code: SpecErrorCodes.TASK_COVERAGE,
          file: 'changes/SF-10-search/tasks.md',
          message: expect.stringContaining('R-search-002') as string,
        }),
      ]),
    );
  });

  it('TC-SPEC-010 rejects cyclic and unknown task dependencies listing the tasks on the cycle', () => {
    const files = validFixture();
    files['changes/SF-10-search/tasks.md'] = [
      '# 任务：SF-10 搜索增强',
      '',
      '- [ ] T001 入口 — 对应 R-search-002、D-1；依赖 T999；修改范围 packages/contracts-core/',
      '- [ ] T002 环节点 A — 对应 R-search-002、D-1；依赖 T003；修改范围 packages/contracts-core/',
      '- [ ] T003 环节点 B — 对应 R-search-002、D-1；依赖 T002；修改范围 packages/contracts-core/',
    ].join('\n');
    const result = validateSpecs(files);
    expect(result.ok).toBe(false);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: SpecErrorCodes.TASK_UNKNOWN_DEP,
          file: 'changes/SF-10-search/tasks.md',
          message: expect.stringContaining('T999') as string,
        }),
        expect.objectContaining({
          code: SpecErrorCodes.TASK_CYCLE,
          file: 'changes/SF-10-search/tasks.md',
          message: expect.stringMatching(/T002.*T003|T003.*T002/) as string,
        }),
      ]),
    );
  });

  it('TC-SPEC-011 rejects task scope outside allowedPaths such as /etc/hosts', () => {
    const files = validFixture();
    files['changes/SF-10-search/tasks.md'] = [
      '# 任务：SF-10 搜索增强',
      '',
      '- [ ] T001 越界任务 — 对应 R-search-002、D-1；修改范围 /etc/hosts；用例 TC-SEARCH-001',
    ].join('\n');
    const result = validateSpecs(files);
    expect(result.ok).toBe(false);
    expect(result.errors).toContainEqual(
      expect.objectContaining({
        code: SpecErrorCodes.SCOPE,
        file: 'changes/SF-10-search/tasks.md',
        message: expect.stringMatching(/T001.*\/etc\/hosts/) as string,
      }),
    );
  });

  it('accepts empty current specs and checks archived changes for format only', () => {
    const result = validateSpecs({
      'specs/entry/spec.md': '# entry\n\nEntry capability.\n\n## Requirements\n',
      'changes/archive/2026-11-11-SF-9-old/requirements.md':
        '# SF-9 旧变更\n\n## 用户场景\n\n### US-1 历史场景\n实现它的需求条目：R-gone-001\n\n## 待澄清\n',
    });
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
  });
});
