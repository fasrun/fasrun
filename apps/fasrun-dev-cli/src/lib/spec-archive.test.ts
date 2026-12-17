// CLI file-side test for `fasrun spec archive` archived design.md capability indexing (SF-9 T006, R-spec-010, TC-KNW-003).
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ARCHIVED_DESIGN_INDEX_FILENAME, type ArchivedDesignIndexFile } from '@fasrun/plugin-spec-common';
import { describe, expect, it } from 'vitest';
import { runSpecArchive } from './spec-archive.js';

describe('fasrun spec archive capability design index (TC-KNW-003)', () => {
  it('TC-KNW-003 persists changes/archive/design-index.json linked to all affected capabilities on archive', () => {
    const specRoot = mkdtempSync(join(tmpdir(), 'fasrun-spec-archive-cli-'));
    try {
      const files: Record<string, string> = {
        'config.yaml': 'version: 1\nallowedPaths:\n  - apps/\n',
        'changes/SF-77-cli-idx/requirements.md': [
          '# 需求：CLI 归档索引测试',
          '## 目标',
          '验证 CLI 归档写盘。',
          '## 范围',
          'connect 与 orchestration。',
          '## 用户场景',
          '',
          '### US-1 归档索引（P1）',
          '作为开发者，我要在本地 CLI 归档时建立设计索引。',
          '实现它的需求条目：R-connect-077、R-orchestration-077',
          '',
          '## 成功标准',
          '- 写入 design-index.json',
          '## 待澄清',
        ].join('\n'),
        'changes/SF-77-cli-idx/design.md': [
          '# 设计：CLI 归档索引测试',
          '## 背景与约束',
          '本地 CLI 写盘索引。',
          '## 方案',
          '### D-1 连接层设计决策',
          '对应需求：R-connect-077',
          '做法：连接网关独立运行。',
          '### D-2 编排层设计决策',
          '对应需求：R-orchestration-077',
          '做法：编排规划读取历史设计参考。',
          '## 接口与数据的变化',
          '无',
          '## 影响范围',
          'connect、orchestration',
          '## 风险与回退',
          '低风险',
          '## 项目长期约束检查',
          '通过',
        ].join('\n'),
        'changes/SF-77-cli-idx/tasks.md': [
          '# 任务：CLI 归档索引测试',
          '- [x] T001 实现测试 — 对应 R-connect-077、R-orchestration-077、D-1、D-2；修改范围 apps/fasrun-dev-cli/；用例 TC-KNW-003',
        ].join('\n'),
        'changes/SF-77-cli-idx/specs/connect/spec.md': [
          '## ADDED Requirements',
          '',
          '### Requirement: R-connect-077 连接测试',
          '连接测试需求。',
          '#### Scenario: R-connect-077.S1 场景一',
          '- GIVEN 前置',
          '- WHEN 触发',
          '- THEN 结果',
        ].join('\n'),
        'changes/SF-77-cli-idx/specs/orchestration/spec.md': [
          '## ADDED Requirements',
          '',
          '### Requirement: R-orchestration-077 编排测试',
          '编排测试需求。',
          '#### Scenario: R-orchestration-077.S1 场景一',
          '- GIVEN 前置',
          '- WHEN 触发',
          '- THEN 结果',
        ].join('\n'),
      };

      for (const [rel, content] of Object.entries(files)) {
        const full = join(specRoot, rel);
        mkdirSync(join(full, '..'), { recursive: true });
        writeFileSync(full, content, 'utf8');
      }

      const out = runSpecArchive(join(specRoot, 'changes/SF-77-cli-idx'), '2026-12-17');
      expect(out.designIndexPath).toBe(ARCHIVED_DESIGN_INDEX_FILENAME);
      expect(out.indexedCapabilities).toEqual(['connect', 'orchestration']);

      const indexDoc = JSON.parse(
        readFileSync(join(specRoot, ARCHIVED_DESIGN_INDEX_FILENAME), 'utf8'),
      ) as ArchivedDesignIndexFile;
      expect(indexDoc.schemaVersion).toBe(1);
      expect(indexDoc.entries).toHaveLength(1);
      expect(indexDoc.entries[0]?.changeId).toBe('SF-77');
      expect(indexDoc.entries[0]?.capabilities).toEqual(['connect', 'orchestration']);
      expect(indexDoc.entries[0]?.designItems.map((d) => d.designId)).toEqual(['D-1', 'D-2']);
    } finally {
      rmSync(specRoot, { recursive: true, force: true });
    }
  });
});
