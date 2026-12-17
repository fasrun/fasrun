// Unit tests for archived design.md capability-domain index extraction & CLI file-side index merging (SF-9 T006, R-spec-010, TC-KNW-003).
import { describe, expect, it } from 'vitest';
import { archiveSpecs } from './archive.js';
import { ARCHIVED_DESIGN_INDEX_FILENAME, mergeArchivedDesignIndexFile } from './archived-design-index.js';

describe('SF-9 T006 archived design capability index (R-spec-010, TC-KNW-003)', () => {
  it('TC-KNW-003 extracts design.md D-* decisions linked to multiple capability domains during archiveSpecs', () => {
    const files: Record<string, string> = {
      'config.yaml': 'version: 1\nallowedPaths:\n  - plugins/\n',
      'specs/connect/spec.md': [
        '# connect',
        '',
        '## Requirements',
        '',
        '### Requirement: R-connect-001 基础连接',
        '支持连接外部系统。',
        '#### Scenario: R-connect-001.S1 基础场景',
        '- GIVEN 外部系统已配置',
        '- WHEN 触发同步',
        '- THEN 同步成功',
        '',
      ].join('\n'),
      'changes/SF-99-multi-cap/requirements.md': [
        '# 需求：多能力域归档测试',
        '## 目标',
        '验证归档索引。',
        '## 范围',
        'connect 与 orchestration。',
        '## 用户场景',
        '',
        '### US-1 验证归档索引（P1）',
        '作为研发，我要在归档时建立设计索引。',
        '实现它的需求条目：R-connect-099、R-orchestration-099',
        '',
        '## 成功标准',
        '- 通过索引校验',
        '## 待澄清',
      ].join('\n'),
      'changes/SF-99-multi-cap/design.md': [
        '# 设计：多能力域归档测试',
        '## 背景与约束',
        '只读参考。',
        '## 方案',
        '### D-1 外部检查网关契约',
        '对应需求：R-connect-099',
        '做法：通过接入网关解密凭据并标准化返回 pass/warn/fail。',
        '### D-2 检查流水线串联',
        '对应需求：R-orchestration-099',
        '做法：在编排检查阶段聚合外部检查结果并阻断合并。',
        '## 接口与数据的变化',
        '无',
        '## 影响范围',
        'connect 与 orchestration',
        '## 风险与回退',
        '低风险',
        '## 项目长期约束检查',
        '通过',
      ].join('\n'),
      'changes/SF-99-multi-cap/tasks.md': [
        '# 任务：多能力域归档测试',
        '- [x] T001 实现验证 — 对应 R-connect-099、R-orchestration-099、D-1、D-2；修改范围 plugins/connect/、plugins/orchestration/；用例 TC-KNW-003',
      ].join('\n'),
      'changes/SF-99-multi-cap/specs/connect/spec.md': [
        '## ADDED Requirements',
        '',
        '### Requirement: R-connect-099 外部检查',
        '支持外部检查。',
        '#### Scenario: R-connect-099.S1 外部检查阻断',
        '- GIVEN 模拟器返回失败',
        '- WHEN 执行检查',
        '- THEN 阻断合并',
      ].join('\n'),
      'changes/SF-99-multi-cap/specs/orchestration/spec.md': [
        '## ADDED Requirements',
        '',
        '### Requirement: R-orchestration-099 流水线聚合',
        '支持流水线聚合外部检查。',
        '#### Scenario: R-orchestration-099.S1 聚合结果',
        '- GIVEN 外部检查已配置',
        '- WHEN 流水线运行',
        '- THEN 写入摘要',
      ].join('\n'),
    };

    const result = archiveSpecs({
      files,
      changeDir: 'SF-99-multi-cap',
      date: '2026-12-17',
    });

    expect(result.ok).toBe(true);
    expect(result.archivedDesignIndexEntry).toBeDefined();
    expect(result.archivedDesignIndexEntry?.changeId).toBe('SF-99');
    expect(result.archivedDesignIndexEntry?.archivedDate).toBe('2026-12-17');
    expect(result.archivedDesignIndexEntry?.capabilities).toEqual(['connect', 'orchestration']);
    expect(result.archivedDesignIndexEntry?.designItems.map((d) => d.designId)).toEqual(['D-1', 'D-2']);

    const merged = mergeArchivedDesignIndexFile(undefined, result.archivedDesignIndexEntry!, '2026-12-17T12:00:00Z');
    expect(ARCHIVED_DESIGN_INDEX_FILENAME).toBe('changes/archive/design-index.json');
    expect(merged.entries).toHaveLength(1);
    expect(merged.entries[0]?.capabilities).toEqual(['connect', 'orchestration']);
  });
});
