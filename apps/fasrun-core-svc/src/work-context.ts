import type { DataRefService, FileStorageService, ReadDataRefOptions, AuditService } from '@fasrun/backend-plugin-api';
import { computeDataRefVersion, FasrunError } from '@fasrun/contracts-core';
import type { GithubPrSnapshot } from '@fasrun/plugin-connect-backend';
import type { UnifiedWorkItem } from '@fasrun/plugin-connect-common';
import type { ExecutionRunRecord } from '@fasrun/plugin-environment-common';
import type { ControlFlowVersion, StepRunRecord } from '@fasrun/plugin-orchestration-common';
import type { SpecLayerRecord } from '@fasrun/plugin-spec-common';
import { redactNodeText } from '@fasrun/plugin-environment-backend';
import { roleLabelZh } from '@fasrun/plugin-identity-common';
import { policyFor, deliveryContext, type ReviewPr, type Review, type Delivery } from './work-delivery.js';

const layerLabels: Record<string, string> = { requirements: '需求', design: '设计', tasks: '任务' };
const titles: Record<string, string> = {
  'orchestration.triage_confidence': '澄清与分级',
  'spec.draft': '起草规格',
  'spec.validate': '校验规格',
  'gate.spec_review': '人工确认规格',
  'execution.run': '实现工作并提交',
};
const roles: Record<string, string> = { independent_reviewer: '独立评审人', trigger: '触发人' };

const gateKinds = ['waiting_input', 'spec_review', 'merge_approval', 'acceptance', 'needs_human'] as const;
export function gateProgress(
  work: { status: string; phase: string; currentCfvId?: string | null },
  steps: readonly Pick<StepRunRecord, 'cfvId' | 'stepId' | 'catalogKey' | 'status' | 'metadata'>[],
  pendingKind?: string,
) {
  if (work.status === 'needs_human') return { gateKind: 'needs_human' };
  if (work.status !== 'waiting_human_gate' && work.status !== 'waiting_input') return {};
  const current = steps.filter((s) => s.cfvId === work.currentCfvId);
  const nextTaskId = current.find((s) => s.stepId === 'archive_spec')?.metadata['nextTaskId'];
  if (typeof nextTaskId === 'string') return { nextTaskId };
  const gate = current.findLast((s) => s.status === 'waiting_gate');
  const front = work.phase === 'front';
  const pr = current.find((s) => s.stepId === (front ? 'front_draft_spec' : 'open_code_pr'))?.metadata['pr'] as
    (Partial<GithubPrSnapshot> & { status?: string }) | undefined;
  if (
    pr &&
    !pr.merged &&
    pr.state !== 'closed' &&
    pr.status !== 'merged' &&
    pr.status !== 'closed' &&
    (pr.mergeQueued || pr.status === 'merge_queued')
  ) {
    return {
      gateKind: front ? 'spec_review' : 'merge_approval',
      mergeQueued: true,
      mergeQueuePosition: pr.mergeQueuePosition ?? null,
    };
  }
  const raw = gate?.metadata['gateKind'];
  const gateKind =
    gateKinds.find((k) => k === raw) ??
    gateKinds.find((k) => k === pendingKind) ??
    (raw === 'awaiting_spec_pr_merge' || gate?.stepId === 'front_spec_review_gate'
      ? 'spec_review'
      : gate?.catalogKey === 'gate.acceptance'
        ? 'acceptance'
        : gate?.catalogKey === 'gate.merge_approval'
          ? 'merge_approval'
          : gate?.metadata['questionId'] || work.status === 'waiting_input'
            ? 'waiting_input'
            : 'needs_human');
  return { gateKind };
}

const refs = (...items: unknown[]) => [
  ...new Set(items.flat().filter((x): x is string => typeof x === 'string' && /^ref:\/\/[^\s]+$/.test(x))),
];
export function flowContext(
  versions: readonly ControlFlowVersion[],
  rows: readonly StepRunRecord[],
  layers: readonly SpecLayerRecord[],
  runs: readonly ExecutionRunRecord[],
) {
  const history = [...versions].sort((a, b) => a.versionNumber - b.versionNumber);
  const current = history.at(-1);
  if (!current) return null;
  const codeId = rows.find((s) => s.stepId === 'execute_work' && s.cfvId === current.id)?.metadata['runId'];
  const code = runs.find((r) => r.id === codeId);
  const latestFront = history.findLast((v) => v.phase === 'front');
  const selected = latestFront && current.phase === 'execution' ? [latestFront, current] : [current];
  const layerRefs = layers.map((l) => l.contentDataRef);
  const outputs = new Map<string, string[]>();
  const steps = selected.flatMap((v) =>
    v.planDocument.steps.map((s) => {
      const row = rows.find((r) => r.cfvId === v.id && r.stepId === s.id);
      const meta = row?.metadata ?? {};
      const run = runs.find((r) => r.id === meta['runId']);
      const pr = meta['pr'] as { prNumber: number; prUrl: string } | undefined;
      const outputRefs = refs(
        Object.values(row?.outputRefs ?? {}),
        meta['specRefs'],
        meta['scopeRef'],
        meta['reviewRef'],
        meta['prRef'],
        meta['archiveDataRef'],
        meta['approvalRef'],
        run?.outputDataRef,
      );
      outputs.set(s.id, outputRefs);
      const gateRoles =
        meta['gateKind'] === 'acceptance'
          ? ['触发人']
          : s.gate?.requiredRoles.map((role) => roles[role] ?? roleLabelZh(role));
      const branch = code?.branchName ?? run?.branchName;
      const scope = layers
        .filter((l) => l.status === 'approved')
        .map((l) => (layerLabels[l.layer] ?? l.layer) + '规格 v' + l.layerVersion + '（只读）');
      if (branch && v.phase === 'execution')
        scope.push('工作分支 ' + branch + (s.id === 'execute_work' ? '（读写）' : '（只读）'));
      return {
        stageRole: meta['stageRole'],
        executor: meta['executor'],
        modelId: meta['modelId'],
        modelSource: meta['modelSource'],
        stepId: s.id,
        phase: v.phase,
        title: meta['title'] ?? titles[s.catalogKey] ?? s.catalogKey,
        kind: s.kind,
        catalogKey: s.catalogKey,
        status: row?.status ?? null,
        dependsOn: s.dependsOn,
        gateRoleLabel: s.kind === 'human_gate' && gateRoles?.length ? '等待' + gateRoles.join('、') : undefined,
        inputRefs: refs(
          Object.values(row?.inputRefs ?? {}),
          s.id === 'execute_work' || s.id === 'ai_review' || s.catalogKey === 'gate.spec_review' ? layerRefs : [],
          s.id === 'ai_review' ? code?.outputDataRef : null,
        ),
        outputRefs,
        dataScope: s.kind === 'agent' ? scope.join('；') : undefined,
        artifacts: [
          ...(run ? [{ kind: 'execution', code: run.executionCode }] : []),
          ...(pr ? [{ kind: 'pr', number: pr.prNumber, url: pr.prUrl }] : []),
        ],
        startedAt: meta['startedAt'],
        updatedAt: row?.updatedAt,
        summary: meta['summary'],
      };
    }),
  );
  for (const step of steps)
    step.inputRefs = refs(
      step.inputRefs,
      step.dependsOn.flatMap((id) => outputs.get(id) ?? []),
    );
  const metadata = current.planDocument.metadata;
  return {
    versionNumber: current.versionNumber,
    createdAt: current.createdAt,
    changeReason: current.changeReason,
    source: current.source,
    cacheSummary: current.source === 'cache' ? (metadata?.['cacheName'] ?? '已复用缓存控制流') : '未复用缓存的控制流',
    history: history.map((v) => ({
      versionNumber: v.versionNumber,
      phase: v.phase,
      createdAt: v.createdAt,
      stepCount: v.planDocument.steps.length,
      changeReason: v.changeReason,
      source: v.source,
    })),
    validation: {
      phase: current.phase,
      ok: current.validationOk,
      issues: current.validationIssues,
      checks: metadata?.['validationChecks'] ?? [],
    },
    steps,
  };
}

export function evidenceFiles(run: ExecutionRunRecord) {
  return run.evidenceRefs.flatMap((ref) => {
    const prefix = 'ref://environment/evidence/' + run.id + '-';
    if (!ref.startsWith(prefix)) return [];
    const m = /^([^/\\]+\.(png|webp|webm|mp4))@sha256:([a-f0-9]{64})$/i.exec(ref.slice(prefix.length));
    if (!m) return [];
    const hash = m[3]!;
    return [{ ref, name: m[1]!, hash, type: m[2]!.toLowerCase(), video: /^(mp4|webm)$/i.test(m[2]!) }];
  });
}
const checkKind = (name: string) =>
  /scorecard|评分卡/i.test(name)
    ? 'external_scorecard'
    : /lint/i.test(name)
      ? 'lint'
      : /^(unit[-_ ]?)?tests?$|单元测试/i.test(name)
        ? 'unit_test'
        : 'ci';
export function reviewContext(
  rows: readonly StepRunRecord[],
  layers: readonly SpecLayerRecord[],
  run: ExecutionRunRecord | undefined,
  names: Map<string, string>,
  manifest?: { status: string; testAccountMask: string | null; captured: Record<string, string> },
  specItems: readonly UnifiedWorkItem[] = [],
  history: readonly StepRunRecord[] = [],
) {
  const context = deliveryContext(rows);
  const by = (id: string) => rows.find((s) => s.stepId === id);
  const delivery = by('execute_work')?.metadata['delivery'] as Delivery | undefined;
  const ai = by('ai_review')?.metadata['review'] as (Review & { reviewModel?: string }) | undefined;
  const code = context.reviewPrs[0];
  const approver = by('merge_review_gate')?.metadata['approvedBy'];
  if (code && typeof approver === 'string')
    code.mergeApprover = approver === 'platform' ? '平台账号' : (names.get(approver) ?? approver);

  const sorted = [...layers].sort(
    (a, b) => Object.keys(layerLabels).indexOf(a.layer) - Object.keys(layerLabels).indexOf(b.layer),
  );
  const shared = [...history.filter((s) => s.stepId === 'archive_spec'), by('archive_spec')].flatMap(
    (step) =>
      (step?.metadata['sharedPrs'] as
        | (Pick<
            ReviewPr,
            'prNumber' | 'prUrl' | 'headBranch' | 'baseBranch' | 'title' | 'mergedAt' | 'kind' | 'status'
          > & { taskId: string; layerLabel: string; reviewers: never[] })[]
        | undefined) ?? [],
  );
  const sharedPrs = [...new Map(shared.map((pr) => [pr.prNumber, pr])).values()];
  const specPrs = sorted
    .filter(
      (l) =>
        l.prNumber &&
        l.prUrl &&
        !sharedPrs.some((pr) => pr.prNumber === l.prNumber) &&
        l.prNumber !== code?.prNumber &&
        !history.some((step) => (step.metadata['pr'] as ReviewPr | undefined)?.prNumber === l.prNumber),
    )
    .map((l) => {
      const synced = specItems.find((item) => item.externalNumber === l.prNumber);
      return {
        kind: 'spec',
        layerLabel: layerLabels[l.layer],
        prNumber: l.prNumber,
        prUrl: l.prUrl,
        title: synced?.title ?? layerLabels[l.layer] + '规格 v' + l.layerVersion,
        status:
          synced?.state === 'merged'
            ? 'merged'
            : synced?.state === 'closed'
              ? 'closed'
              : l.status === 'approved'
                ? 'approved'
                : l.status === 'changes_requested'
                  ? 'changes_requested'
                  : 'pending_review',
        ciSummary: null,
        headBranch: synced?.headBranch ?? null,
        baseBranch: synced?.baseBranch ?? null,
        mergedAt: null,
        generatedByExecutionCode: null,
        reviewers: [...new Set([...l.requiredApprovers, ...l.approvedBy])].map((id) => ({
          name: names.get(id) ?? id,
          role: layerLabels[l.layer] + '评审人',
          status: l.approvedBy.includes(id) ? '已批准' : l.status === 'changes_requested' ? '待修改' : '待评审',
        })),
      };
    });
  const risk = by('open_code_pr')?.metadata['riskAssessment'] as Record<string, unknown> | undefined;
  const released = risk?.['ruleReleased'] === true;
  const draft = by('front_draft_spec');
  const spec = draft?.metadata['pr'] as GithubPrSnapshot | undefined;
  const archivePr = by('archive_spec')?.metadata['archivePr'] as GithubPrSnapshot | undefined;
  const chain = [
    ...(spec
      ? [
          {
            ...spec,
            approvalChecks: draft?.metadata['approvalChecks'],
            ...(draft?.metadata['assignment'] as object),
            kind: 'spec',
            layerLabel: '规格',
            status: spec.merged
              ? 'merged'
              : spec.mergeQueued
                ? 'merge_queued'
                : spec.state === 'closed'
                  ? 'closed'
                  : spec.reviewers.some((r) => r.state === 'CHANGES_REQUESTED')
                    ? 'changes_requested'
                    : 'pending_review',
            reviewers: spec.reviewers.map((r) => ({
              name: r.login,
              role: '规格评审人',
              status: r.state === 'APPROVED' ? '已批准' : r.state === 'CHANGES_REQUESTED' ? '待修改' : '待评审',
            })),
            ciSummary: {
              passed: spec.checks.filter((c) => c.status === 'passed').length,
              failed: spec.checks.filter((c) => c.status === 'failed').length,
              total: spec.checks.length,
            },
          },
        ]
      : specPrs),
    ...history
      .filter((s) => s.stepId === 'open_code_pr')
      .map((step) => {
        const pr = step.metadata['pr'] as ReviewPr;
        return {
          ...pr,
          taskId: step.metadata['taskId'],
          layerLabel: '代码',
          reviewers: pr.reviewers.map((r) => ({
            name: r.login,
            role: '代码评审人',
            status: r.state === 'APPROVED' ? '已批准' : '已评审',
          })),
        };
      }),
    ...context.reviewPrs.map((pr) => ({
      ...pr,
      taskId: by('open_code_pr')?.metadata['taskId'],
      ...(by('execute_work')?.metadata['assignment'] as object),
      layerLabel: '代码',
      reviewers: [
        ...pr.reviewers.map((r) => ({
          name: r.login,
          role: pr.independentReviewers.includes(r.login) ? '独立评审人' : '评审人',
          status: r.state === 'APPROVED' ? '已批准' : r.state === 'CHANGES_REQUESTED' ? '待修改' : '待评审',
        })),
        ...(released ? [{ name: '平台账号', role: '自动合并规则', status: '规则放行' }] : []),
      ],
    })),
    ...sharedPrs,
    ...(archivePr
      ? [
          {
            ...archivePr,
            kind: 'archive',
            reviewers: archivePr.reviewers.map((r) => ({
              name: r.login,
              role: '归档评审人',
              status: r.state === 'APPROVED' ? '已批准' : '已评审',
            })),
            status: archivePr.merged ? 'merged' : archivePr.state === 'closed' ? 'closed' : 'pending_review',
            layerLabel: '规格归档',
          },
        ]
      : []),
  ];
  const prChain = chain.map((p, i) => ({ ...p, order: i + 1, dependsOnPrNumber: chain[i - 1]?.prNumber ?? undefined }));
  const scope = by('check_execution_scope');
  const items = [
    ...(delivery?.checks ?? []).map((c) => ({
      ...c,
      kind: checkKind(c.name),
      summary: c.status === 'passed' ? '通过' : '失败',
    })),
    ...(scope
      ? [
          {
            name: '执行范围核对',
            kind: 'scope_check',
            status: scope.status === 'completed' ? 'passed' : scope.status === 'failed' ? 'failed' : 'pending',
            summary: scope.metadata['summary'] ?? '等待检查',
          },
        ]
      : []),
    ...(code?.externalChecks ?? []).map((c) => ({
      name: c.name,
      kind: checkKind(c.name),
      status: c.status === 'running' ? 'pending' : c.status,
      summary: c.status === 'passed' ? '通过' : c.status === 'failed' ? '未通过' : '等待检查',
      url: 'detailsUrl' in c ? c.detailsUrl : undefined,
    })),
  ];
  const files = run ? evidenceFiles(run) : [];
  const screenshots = files.filter((f) => !f.video);
  const independent = !!code?.independentReviewers.length;
  const conditions = [
    ...sorted.map((l) => ({
      text: layerLabels[l.layer] + '规格 v' + l.layerVersion + ' 已确认',
      met: l.status === 'approved',
      failed: l.status === 'changes_requested',
    })),
    {
      text: '代码执行与范围核对通过',
      met: run?.status === 'completed' && scope?.status === 'completed',
      failed: scope?.status === 'failed' || run?.status === 'failed',
    },
    {
      text: 'AI 评审无严重问题（不计为批准）',
      met: ai?.aiBlockingIssuesCount === 0,
      failed: !!ai?.aiBlockingIssuesCount,
    },
    ...(code
      ? [
          {
            text: code.soloSelfHosting ? '单人自举 · 仅组织管理员可确认' : '职责分离 · 触发人不能单独批准',
            met:
              code.soloSelfHosting ||
              independent ||
              released ||
              !!code.mergeQueued ||
              context.deliverySummary?.accepted === true,
          },
          {
            text: '代码 PR 的 CI 全部通过',
            met: code.ciSummary.total > 0 && code.ciSummary.total === code.ciSummary.passed,
            failed: code.ciSummary.failed > 0,
          },
          {
            text: released ? 'L3 规则放行（平台账号批准，不来自 agent）' : '人工评审/合并确认',
            met: released || !!(code.ready && context.deliverySummary?.accepted),
          },
        ]
      : [{ text: '人工验收确认', met: context.deliverySummary?.accepted === true }]),
  ];
  return {
    ...context,
    prChain,
    delivery: {
      prs: prChain.map((pr) => ({
        ...pr,
        branch: pr.headBranch,
        state: pr.status === 'merged' ? 'merged' : pr.status === 'closed' ? 'closed' : 'open',
      })),
    },
    deliveryStage:
      spec && !spec.merged && by('front_spec_review_gate')?.status === 'waiting_gate'
        ? 'awaiting_spec_pr_merge'
        : undefined,
    repairAttempts: (spec && !spec.merged ? draft : by('execute_work'))?.metadata['repairAttempts'] ?? 0,
    repairing: rows.some((s) => s.metadata['stageRole'] === 'ci_repair' && ['pending', 'running'].includes(s.status)),
    riskAssessment: risk ?? null,
    mergeConditions: conditions,
    aiReview: ai
      ? {
          counts: ai.counts,
          reviewModel: ai.reviewModel ?? run?.actualModel ?? run?.resolvedModel ?? null,
          prNumber: code?.prNumber,
          matchedRules: ai.fasfileReviewRulesApplied,
          unmatchedRuleHint: ai.fasfileReviewRulesApplied.length ? undefined : '未命中 Fasfile 专项评审规则',
          findings: ai.findings,
          countsAsHumanApproval: false,
        }
      : null,
    executionChecks: run
      ? {
          executionCode: run.executionCode,
          total: items.length,
          passed: items.filter((c) => c.status === 'passed').length,
          failed: items.filter((c) => c.status === 'failed').length,
          items,
        }
      : null,
    e2eEvidence: files.length
      ? {
          status: manifest?.status ?? '未记录',
          stepCount: screenshots.length,
          testAccountMask: manifest?.testAccountMask ?? null,
          steps: screenshots.map((f, i) => ({
            index: i + 1,
            title: f.name,
            timestamp: manifest?.captured[f.ref] ?? null,
            screenshotRef: f.ref,
          })),
          videoRef: files.find((f) => f.video)?.ref,
          prNumber: code?.prNumber,
        }
      : null,
  };
}

export function referencedContext(
  metadata: readonly (Record<string, unknown> | undefined)[],
  guidelines: readonly { id: string; title: string }[],
  raw: string,
) {
  const ids = (key: string) =>
    new Set(
      metadata.flatMap((m) => {
        const values = m?.[key];
        return Array.isArray(values) ? values.filter((v): v is string => typeof v === 'string') : [];
      }),
    );
  const selected = ids('referencedGuidelines');
  const policy = policyFor(raw);
  return {
    referencedSpecs: [...ids('referencedSpecs')].filter((id) => /^R-[\w-]{1,128}$/.test(id)),
    referencedGuidelines: guidelines.filter((g) => selected.has(g.id)).map((g) => redactNodeText(g.title, 160)),
    fasfileConstraints: [
      ...(policy.specFirst ? ['Spec-First'] : []),
      ...(policy.commitPolicy.requireDco ? ['DCO Signed-off-by'] : []),
      ...(policy.commitPolicy.requireConventionalCommit ? ['Conventional Commits'] : []),
      ...(policy.commitPolicy.requireChangesetForPackages ? ['Changesets'] : []),
      ...(policy.risk.length ? ['Protected Paths Guard'] : []),
      ...(policy.specValidate ? ['规格校验'] : []),
    ],
  };
}
export function specTasks(content: string) {
  return Array.from(content.matchAll(/^[ \t]*[-*+][ \t]+(\[[ xX]\][ \t]+[^\r\n]+)/gm), (m) =>
    m[1]!.slice(0, 500),
  ).slice(0, 100);
}

export function runDelivery(data: unknown) {
  if (!data || typeof data !== 'object') return;
  const { commitSha, changedFiles, diffStat } = data as Partial<Delivery>;
  if (typeof commitSha !== 'string' || !/^[a-f0-9]{7,64}$/i.test(commitSha) || !Array.isArray(changedFiles)) return;
  return {
    commitSha,
    changedFiles: changedFiles.slice(0, 2000).map((path) => redactNodeText(path, 1024)),
    diffStat: redactNodeText(diffStat, 16384),
  };
}

export function attemptDelivery(meta: Record<string, unknown> | undefined, id: string) {
  if (!meta) return;
  const saved = meta['delivery:' + id];
  if (saved || meta['runId'] !== id) return runDelivery(saved);
  // Older nodes only returned a SHA. Explicit null clears the previous delivery on retry.
  return runDelivery(
    Object.hasOwn(meta, 'delivery') ? meta['delivery'] : { commitSha: meta['commitSha'], changedFiles: [] },
  );
}

export function sandboxLabel(mode: unknown) {
  return new Map<string, string>([
    ['macos_seatbelt', 'macOS Seatbelt'],
    ['linux_bubblewrap', 'Linux Bubblewrap'],
    ['node_permission', 'Node.js 权限隔离'],
    ['restricted_env', '受限环境'],
  ]).get(String(mode));
}

export async function readSpecBodies(
  workId: string,
  layers: readonly Pick<SpecLayerRecord, 'id' | 'orgId' | 'workId' | 'layer' | 'contentDataRef'>[],
  steps: readonly Pick<StepRunRecord, 'orgId' | 'workId' | 'metadata'>[],
  actor: ReadDataRefOptions,
  sourceRefs: DataRefService,
  lifecycleStorage: FileStorageService,
  audit: AuditService,
) {
  // Legacy generated drafts included the private prompt envelope verbatim.
  const displaySpec = (bytes: Uint8Array) => {
    const text = Buffer.from(bytes)
      .toString()
      .replace(/<untrusted_data source="chat" trust="untrusted">[\s\S]*?(?:<\/untrusted_data>|$)/g, '[私有对话已隐藏]');
    return redactNodeText(text, 65536);
  };
  const specBodies = new Map<string, string>();
  for (const layer of layers) {
    if (layer.orgId !== actor.orgId || layer.workId !== workId) continue;
    const ref = layer.contentDataRef;
    if (!ref.startsWith('ref://spec/' + layer.layer + '/')) continue;
    try {
      const result = await sourceRefs.readWithLabels!(ref, { ...actor, requiredScope: 'work.view' });
      if (!result.labels.excluded) specBodies.set(layer.id, displaySpec(result.content));
    } catch (error) {
      // After restart only the work-scoped immutable keys survive. Never retry a denied read.
      if (!(error instanceof FasrunError) || error.details['problemCode'] !== 'platform.data_ref_not_found') continue;
      const key = steps
        .filter((step) => step.orgId === actor.orgId && step.workId === workId)
        .map((s) => (s.metadata['specKeys'] as Record<string, unknown> | undefined)?.[ref])
        .find(Boolean);
      if (typeof key !== 'string' || !/^objects\/[a-f0-9]{2}\/[a-f0-9]{2}\/[a-f0-9]{64}$/.test(key)) continue;
      const bytes = await lifecycleStorage.get(key);
      if (
        !bytes ||
        !['work', 'node'].some((source) =>
          ref.endsWith('@' + computeDataRefVersion(bytes, { source, trust: 'untrusted' })),
        )
      )
        continue;
      await audit.record(actor, 'data_ref.read', {
        ref,
        trust: 'untrusted',
        authorizationRecordId: actor.authorizationRecordId,
      });
      specBodies.set(layer.id, displaySpec(bytes));
    }
  }
  return specBodies;
}
