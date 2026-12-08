// Controllable SpecDrafter stub validating clarification/drafting/out-of-schema/replan paths (SF-5 T002, D-16, R-spec-005).
export type SpecDrafterStubMode = 'valid' | 'needs_clarification' | 'out_of_schema' | 'request_replan';

export interface SpecDrafterStubInput {
  readonly workId: string;
  readonly layer: 'requirements' | 'design' | 'tasks';
  readonly contextRefs: readonly string[];
  readonly clarifications?: readonly string[];
}

export interface SpecDrafterStubOutput {
  readonly status: 'drafted' | 'needs_clarification' | 'request_replan';
  readonly question?: string;
  readonly reason?: string;
  readonly files?: Readonly<Record<string, string>>;
  /** Extra arbitrary fields injected in `out_of_schema` mode to verify strict Zod stripping & auditing. */
  readonly [extra: string]: unknown;
}

export interface SpecDrafterStub {
  readonly calls: readonly SpecDrafterStubInput[];
  setMode(mode: SpecDrafterStubMode): void;
  enqueueOutput(output: SpecDrafterStubOutput): void;
  draft(input: SpecDrafterStubInput): Promise<SpecDrafterStubOutput>;
  reset(): void;
}

function buildValidFiles(input: SpecDrafterStubInput): Record<string, string> {
  if (input.layer === 'requirements') {
    return {
      'requirements.md': [
        `# 需求：${input.workId}`,
        '',
        '## 用户场景',
        '',
        '### US-1 自动起草验收场景',
        '实现它的需求条目：R-demo-001',
        '',
        '## 待澄清',
        '<!-- 无 -->',
      ].join('\n'),
      'specs/demo/spec.md': [
        '# demo',
        '',
        '## ADDED Requirements',
        '',
        '### Requirement: R-demo-001 示例能力',
        '系统必须支持可控桩起草规格并自检通过。',
        '#### Scenario: R-demo-001.S1 正常起草',
        '- GIVEN 一张工单',
        '- WHEN 规格起草完成',
        '- THEN 自检通过',
      ].join('\n'),
    };
  }
  if (input.layer === 'design') {
    return {
      'design.md': [
        `# 设计：${input.workId}`,
        '',
        '## 方案',
        '',
        '### D-1 示例设计条目',
        '对应需求：R-demo-001',
        '做法：按契约实现。',
      ].join('\n'),
    };
  }
  return {
    'tasks.md': [
      `# 任务：${input.workId}`,
      '',
      '- [ ] T001 实现示例能力 — 对应 R-demo-001、D-1；修改范围 packages/contracts-core/；用例 TC-DEMO-001（R-demo-001.S1）',
    ].join('\n'),
  };
}

export function createSpecDrafterStub(initialMode: SpecDrafterStubMode = 'valid'): SpecDrafterStub {
  let mode: SpecDrafterStubMode = initialMode;
  const calls: SpecDrafterStubInput[] = [];
  const queue: SpecDrafterStubOutput[] = [];

  return {
    calls,

    setMode(next) {
      mode = next;
    },

    enqueueOutput(output) {
      queue.push(output);
    },

    draft(input): Promise<SpecDrafterStubOutput> {
      calls.push(structuredClone(input));
      if (queue.length > 0) {
        return Promise.resolve(queue.shift()!);
      }

      if (mode === 'needs_clarification') {
        return Promise.resolve({
          status: 'needs_clarification',
          question: '请确认该功能是否需要同步支持只读模式？',
          files: {
            'requirements.md': `# 需求：${input.workId}\n\n## 待澄清\n- 请确认该功能是否需要同步支持只读模式？\n`,
          },
        });
      }

      if (mode === 'request_replan') {
        return Promise.resolve({
          status: 'request_replan',
          reason: '工单范围超出单一能力域，建议请求重新规划',
        });
      }

      if (mode === 'out_of_schema') {
        return Promise.resolve({
          status: 'drafted',
          files: buildValidFiles(input),
          // Undeclared privileged fields that must be stripped and audited by orchestration.
          overridePlan: { steps: [] },
          approveSpecDirectly: true,
        });
      }

      return Promise.resolve({
        status: 'drafted',
        files: buildValidFiles(input),
      });
    },

    reset() {
      calls.length = 0;
      queue.length = 0;
    },
  };
}
