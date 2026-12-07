// Spec archive unit tests (SF-1 T016, D-13, R-spec-004) + empty ten-capability skeleton check (TC-SPEC-012).
// TC-SPEC-012 — R-spec-003.S1: ten capability spec.md files with only title and description pass validateSpecs.
// TC-SPEC-013 — R-spec-004.S1: archive applies ADDED, MODIFIED, REMOVED and RENAMED cleanly and re-validates.
// TC-SPEC-014 — R-spec-004.S2: archive aborts on duplicate ADDED id (or missing target) without output changes.
import { describe, expect, it } from 'vitest';
import { archiveSpecs } from './archive.js';
import { validateSpecs } from './validate.js';

function baseSpecTree(): Record<string, string> {
  return {
    'config.yaml': 'version: 1\nallowedPaths:\n  - packages/\n',
    'specs/search/spec.md': [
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
      '### Requirement: R-search-002 旧版过滤',
      '系统必须支持旧版过滤。',
      '#### Scenario: R-search-002.S1 旧过滤',
      '- GIVEN 文档',
      '- WHEN 过滤',
      '- THEN 返回结果',
      '',
      '### Requirement: R-search-003 旧名称排序',
      '系统必须支持排序。',
      '#### Scenario: R-search-003.S1 排序',
      '- GIVEN 文档',
      '- WHEN 排序',
      '- THEN 按时间排序',
    ].join('\n'),
  };
}

describe('current spec skeletons (R-spec-003)', () => {
  it('TC-SPEC-012 accepts all ten capability specs with only title, description and empty Requirements', () => {
    const capabilities = [
      'entry',
      'identity',
      'spec',
      'knowledge',
      'orchestration',
      'environment',
      'governance',
      'insight',
      'connect',
      'platform',
    ];
    const files: Record<string, string> = {};
    for (const cap of capabilities) {
      files[`specs/${cap}/spec.md`] = `# ${cap}\n\n${cap} capability description.\n\n## Requirements\n`;
    }
    const result = validateSpecs(files);
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.checkedFiles).toBe(10);
  });
});

describe('spec archive (R-spec-004)', () => {
  it('TC-SPEC-013 merges ADDED, MODIFIED, REMOVED and RENAMED deltas into current specs and validates', () => {
    const files: Record<string, string> = {
      ...baseSpecTree(),
      'changes/SF-20-search-v2/requirements.md': [
        '# SF-20 搜索升级',
        '',
        '## 用户场景',
        '',
        '### US-1 全面升级（P1）',
        '作为用户，我要升级搜索。',
        '实现它的需求条目：R-search-001、R-search-002、R-search-003、R-search-004',
        '',
        '## 待澄清',
      ].join('\n'),
      'changes/SF-20-search-v2/specs/search/spec.md': [
        '## ADDED Requirements',
        '',
        '### Requirement: R-search-004 模糊搜索',
        '系统必须支持模糊搜索。',
        '#### Scenario: R-search-004.S1 模糊命中',
        '- GIVEN 文档',
        '- WHEN 模糊查询',
        '- THEN 命中相近词条',
        '',
        '## MODIFIED Requirements',
        '',
        '### Requirement: R-search-001 关键词搜索',
        '系统必须支持多关键词布尔搜索。',
        '#### Scenario: R-search-001.S1 多关键词搜索',
        '- GIVEN 文档',
        '- WHEN 输入多关键词',
        '- THEN 返回交集结果',
        '',
        '## REMOVED Requirements',
        '',
        '### Requirement: R-search-002 旧版过滤',
        '原因：由标签查询取代。',
        '迁移：改用 R-search-004。',
        '',
        '## RENAMED Requirements',
        '',
        '- FROM: R-search-003 旧名称排序',
        '- TO: R-search-003 结果排序',
      ].join('\n'),
    };

    const result = archiveSpecs({ files, changeDir: 'SF-20-search-v2', date: '2026-11-18' });
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.archivePrefix).toBe('changes/archive/2026-11-18-SF-20-search-v2');

    const merged = result.updatedSpecs['specs/search/spec.md'];
    expect(merged).toContain('### Requirement: R-search-004 模糊搜索');
    expect(merged).toContain('系统必须支持多关键词布尔搜索。');
    expect(merged).not.toContain('R-search-002');
    expect(merged).toContain('### Requirement: R-search-003 结果排序');
    expect(merged).not.toContain('旧名称排序');
    expect(merged).toContain('#### Scenario: R-search-003.S1 排序');
  });

  it('TC-SPEC-014 aborts with conflict when ADDED requirement already exists in current specs', () => {
    const files: Record<string, string> = {
      ...baseSpecTree(),
      'changes/SF-21-dup/requirements.md': [
        '# SF-21 重复条目',
        '',
        '## 用户场景',
        '',
        '### US-1 冲突样例（P1）',
        '实现它的需求条目：R-search-001',
        '',
        '## 待澄清',
      ].join('\n'),
      'changes/SF-21-dup/specs/search/spec.md': [
        '## ADDED Requirements',
        '',
        '### Requirement: R-search-001 重复新增',
        '系统必须报错。',
        '#### Scenario: R-search-001.S1 重复',
        '- GIVEN 已存在',
        '- WHEN 归档',
        '- THEN 失败',
      ].join('\n'),
    };

    const result = archiveSpecs({ files, changeDir: 'SF-21-dup', date: '2026-11-18' });
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('R-search-001');
    expect(result.updatedSpecs).toEqual({});
  });
});
