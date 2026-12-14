// Unit tests for deterministic `spec.archive@1.0.0` system step (SF-6 T011/T012, D-11, R-orchestration-009.S2).
import { createInMemoryAuditService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import { describe, expect, it } from 'vitest';
import { createSpecArchiveStepEntry, runSpecArchive } from './spec-archive-step.js';

const VALID_SPEC_FILES: Readonly<Record<string, string>> = {
  'specs/demo/spec.md': [
    '# demo',
    '',
    'Demo capability.',
    '',
    '## Requirements',
    '',
    '### Requirement: R-demo-001 既有需求',
    '系统必须保持向后兼容。',
    '#### Scenario: R-demo-001.S1 既有行为',
    '- GIVEN 既有状态',
    '- WHEN 调用既有接口',
    '- THEN 必须返回成功',
  ].join('\n'),
  'changes/SF-99-demo/requirements.md': ['# 需求：SF-99 示例', '', '## 变更', '新增扩展能力。'].join('\n'),
  'changes/SF-99-demo/specs/demo/spec.md': [
    '## ADDED Requirements',
    '',
    '### Requirement: R-demo-002 新增需求',
    '系统必须支持归档验证。',
    '#### Scenario: R-demo-002.S1 归档成功',
    '- GIVEN 变更已审批',
    '- WHEN 执行归档',
    '- THEN 规格必须合并进现状规格',
  ].join('\n'),
};

describe('spec.archive@1.0.0 system step', () => {
  it('merges deltas into current specs, archives the change directory, and records an audit event', async () => {
    const audit = createInMemoryAuditService();
    const orgId = newId('org');
    const workId = newId('wrk');

    const step = createSpecArchiveStepEntry(() => audit);
    expect(step.key).toBe('spec.archive');
    expect(step.version).toBe('1.0.0');
    expect(step.kind).toBe('system');
    expect(step.deterministic).toBe(true);

    const res = await step.execute({
      orgId,
      workId,
      stepId: 'archive',
      inputs: {
        changeDir: 'SF-99-demo',
        date: '2026-12-14',
        files: { ...VALID_SPEC_FILES, ignoredNonString: 123 },
      },
      inputLabels: {},
      actorId: 'usr_reviewer',
      requestId: 'req_arch_1',
    });

    expect(res.outputs['ok']).toBe(true);
    expect(res.outputs['sourcePrefix']).toBe('changes/SF-99-demo');
    expect(res.outputs['archivePrefix']).toBe('changes/archive/2026-12-14-SF-99-demo');
    const updatedSpecs = res.outputs['updatedSpecs'] as Record<string, string>;
    expect(updatedSpecs['specs/demo/spec.md']).toContain('R-demo-002');
    const audits = (await audit.list?.(orgId)) ?? [];
    expect(audits.some((e) => e.action === 'spec.change_archived')).toBe(true);
  });

  it('throws spec.archive_failed on invalid archive tree and works without optional audit/date', async () => {
    const orgId = newId('org');
    const workId = newId('wrk');

    const okWithoutAudit = await runSpecArchive({
      orgId,
      workId,
      changeDir: 'SF-99-demo',
      files: VALID_SPEC_FILES,
      actorId: 'svc_core',
      requestId: 'req_arch_2',
    });
    expect(okWithoutAudit.ok).toBe(true);

    const step = createSpecArchiveStepEntry();
    await expect(
      step.execute({
        orgId,
        workId,
        stepId: 'archive_bad',
        inputs: {
          files: 'not-a-record',
        },
        inputLabels: {},
        actorId: 'svc_core',
        requestId: 'req_arch_3',
      }),
    ).rejects.toThrow(/spec\.archive failed/);
  });
});
