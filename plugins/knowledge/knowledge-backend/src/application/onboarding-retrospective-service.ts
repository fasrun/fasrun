// Legacy project onboarding, archive retrospective summaries, untrusted knowledge change proposals (human-approved only), and weekly retrospective reports (SF-9 T006, D-6, R-knowledge-003, TC-KNW-002).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  CreateRetrospectiveInputSchema,
  LEGACY_ONBOARDING_GATE_TIMEOUT_HOURS,
  MarkEvalCandidateInputSchema,
  MISSING_TEST_LABEL,
  ReviewChangeProposalInputSchema,
  RunLegacyOnboardingInputSchema,
  RunWeeklyRetrospectiveInputSchema,
  type CreateRetrospectiveInput,
  type KnowledgeChangeProposalRecord,
  type KnowledgeChangeProposalStatus,
  type KnowledgeWorkType,
  type LegacyOnboardingCapabilityDraft,
  type LegacyRepoOnboardingResult,
  type RepoCodeMapDocument,
  type RetrospectiveRecord,
  type ReviewChangeProposalInput,
  type RunLegacyOnboardingInput,
  type RunWeeklyRetrospectiveInput,
  type WeeklyRetrospectiveReport,
} from '@fasrun/plugin-knowledge-common';
import type { M5KnowledgeRepository } from '../infrastructure/m5-knowledge-repository.js';
import { buildOrUpdateCodeMapDocument } from './code-map-engine.js';
import type { KnowledgeGovernanceService } from './knowledge-service.js';

/**
 * Determines delta spec section mode for a repository prior to or during legacy onboarding (R-knowledge-003.S1):
 * A repo can ALWAYS accept normal works before onboarding completes; capabilities lacking current specs use `ADDED`.
 */
export function resolveLegacyOnboardingDeltaCompatibility(input: {
  readonly onboardedCapabilities: readonly string[];
  readonly targetCapability: string;
}): {
  readonly acceptsWork: true;
  readonly capabilityHasCurrentSpec: boolean;
  readonly defaultDeltaSection: 'ADDED' | 'MODIFIED';
} {
  const hasSpec = input.onboardedCapabilities.includes(input.targetCapability);
  return {
    acceptsWork: true,
    capabilityHasCurrentSpec: hasSpec,
    defaultDeltaSection: hasSpec ? 'MODIFIED' : 'ADDED',
  };
}

function inferCapabilityName(modulePath: string): string {
  const parts = modulePath.split('/').filter(Boolean);
  const raw = parts[parts.length - 1] ?? 'core';
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'core';
}

function detectRepoLinterAndCi(files: Readonly<Record<string, string>>): {
  readonly lintCommands: readonly string[];
  readonly formatCommands: readonly string[];
  readonly ciWorkflows: readonly string[];
} {
  const lintCommands = new Set<string>();
  const formatCommands = new Set<string>();
  const ciWorkflows: string[] = [];

  for (const [path, content] of Object.entries(files)) {
    const norm = path.replaceAll('\\', '/').replace(/^\.\//, '');
    if (norm.startsWith('.github/workflows/') && (norm.endsWith('.yml') || norm.endsWith('.yaml'))) {
      ciWorkflows.push(norm);
    }
    if (norm === 'package.json') {
      try {
        const pkg = JSON.parse(content) as { scripts?: Record<string, string> };
        if (pkg.scripts?.['lint']) lintCommands.add('pnpm lint');
        if (pkg.scripts?.['format']) formatCommands.add('pnpm format');
      } catch {
        // ignore invalid json
      }
    }
    if (/eslint/i.test(norm)) lintCommands.add('eslint .');
    if (/prettier/i.test(norm)) formatCommands.add('prettier --check .');
    if (norm === 'pyproject.toml' && /ruff/i.test(content)) lintCommands.add('ruff check .');
  }

  return {
    lintCommands: [...lintCommands].sort(),
    formatCommands: [...formatCommands].sort(),
    ciWorkflows: ciWorkflows.sort(),
  };
}

function renderRetrospectiveMarkdown(input: {
  readonly workId: string;
  readonly repo: string;
  readonly workTitle: string;
  readonly repairReasons: readonly string[];
  readonly clarificationQuestions: readonly string[];
  readonly rejectionReasons: readonly string[];
  readonly stageDurationsMs: Readonly<Record<string, number>>;
  readonly evalCandidate: boolean;
}): string {
  const lines = [
    `# 归档复盘摘要：${input.workTitle}`,
    '',
    `- 工作 ID：\`${input.workId}\``,
    `- 仓库：\`${input.repo}\``,
    `- 评测任务集候选：${input.evalCandidate ? '是' : '否'}`,
    '',
    '## 续修原因',
    ...(input.repairReasons.length > 0 ? input.repairReasons.map((r) => `- ${r}`) : ['- 无']),
    '',
    '## 澄清问题',
    ...(input.clarificationQuestions.length > 0 ? input.clarificationQuestions.map((q) => `- ${q}`) : ['- 无']),
    '',
    '## 打回原因',
    ...(input.rejectionReasons.length > 0 ? input.rejectionReasons.map((r) => `- ${r}`) : ['- 无']),
    '',
    '## 各阶段耗时（ms）',
    ...(Object.keys(input.stageDurationsMs).length > 0
      ? Object.entries(input.stageDurationsMs).map(([k, v]) => `- ${k}: ${String(v)}`)
      : ['- 未记录']),
  ];
  return lines.join('\n');
}

export interface OnboardingAndRetrospectiveService {
  runLegacyOnboarding(input: {
    readonly orgId: string;
    readonly payload: RunLegacyOnboardingInput;
    readonly trunkMap?: RepoCodeMapDocument;
    readonly gateTimeoutHours?: number;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<LegacyRepoOnboardingResult>;

  createArchiveRetrospective(input: {
    readonly orgId: string;
    readonly payload: CreateRetrospectiveInput;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<{
    readonly retrospective: RetrospectiveRecord;
    readonly proposals: readonly KnowledgeChangeProposalRecord[];
  }>;

  listRetrospectives(
    orgId: string,
    filter?: {
      readonly periodStart?: Date | undefined;
      readonly periodEnd?: Date | undefined;
      readonly evalCandidateOnly?: boolean | undefined;
    },
  ): Promise<readonly RetrospectiveRecord[]>;

  markEvalCandidate(input: {
    readonly orgId: string;
    readonly retrospectiveId: string;
    readonly evalCandidate: boolean;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<RetrospectiveRecord>;

  listChangeProposals(
    orgId: string,
    status?: KnowledgeChangeProposalStatus,
  ): Promise<readonly KnowledgeChangeProposalRecord[]>;

  approveChangeProposal(input: {
    readonly orgId: string;
    readonly proposalId: string;
    readonly payload?: ReviewChangeProposalInput | undefined;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<KnowledgeChangeProposalRecord>;

  rejectChangeProposal(input: {
    readonly orgId: string;
    readonly proposalId: string;
    readonly payload?: ReviewChangeProposalInput | undefined;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<KnowledgeChangeProposalRecord>;

  runWeeklyRetrospective(input: {
    visibleWorkIds?: ((ids: readonly string[]) => Promise<ReadonlySet<string>>) | undefined;
    readonly orgId: string;
    readonly payload?: RunWeeklyRetrospectiveInput | undefined;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<WeeklyRetrospectiveReport>;
}

export interface CreateOnboardingAndRetrospectiveServiceOptions {
  readonly repository: M5KnowledgeRepository;
  readonly knowledgeGovernanceService: KnowledgeGovernanceService;
  readonly audit: AuditService;
  readonly clock?: (() => Date) | undefined;
}

export function createOnboardingAndRetrospectiveService(
  options: CreateOnboardingAndRetrospectiveServiceOptions,
): OnboardingAndRetrospectiveService {
  const clock = options.clock ?? (() => new Date());

  return {
    async runLegacyOnboarding(input): Promise<LegacyRepoOnboardingResult> {
      const parsed = RunLegacyOnboardingInputSchema.parse(input.payload);
      const codeMap =
        input.trunkMap ??
        buildOrUpdateCodeMapDocument({
          repo: parsed.repo,
          branch: 'main',
          commitSha: parsed.commitSha,
          files: parsed.files,
          excludedPatterns: parsed.excludedPatterns,
          generatedAt: clock().toISOString(),
        });
      const repoMeta = detectRepoLinterAndCi(parsed.files);

      const fasfileLines = [
        'version: 1',
        `repo: ${parsed.repo}`,
        'autonomy_level: L1',
        'commands:',
        `  build: [${codeMap.buildCommands.map((c) => JSON.stringify(c)).join(', ')}]`,
        `  test: [${codeMap.testCommands.map((c) => JSON.stringify(c)).join(', ')}]`,
        `  lint: [${repoMeta.lintCommands.map((c) => JSON.stringify(c)).join(', ')}]`,
        `  format: [${repoMeta.formatCommands.map((c) => JSON.stringify(c)).join(', ')}]`,
        'ci_workflows:',
        ...(repoMeta.ciWorkflows.length > 0
          ? repoMeta.ciWorkflows.map((w) => `  - ${w}`)
          : ['  - .github/workflows/ci.yml']),
        'review_rules: []',
        'high_risk_paths:',
        '  - .github/workflows/**',
      ];

      const fasrunYaml = ['version: 1', 'spec_root: fasrun', 'shared_files: []'].join('\n');

      // Group modules by inferred capability domain and draft per-capability current specs
      const capGroups = new Map<
        string,
        {
          files: string[];
          symbols: string[];
          testFiles: string[];
          specRefs: string[];
        }
      >();
      for (const mod of codeMap.modules) {
        if (mod.files.length === 0 && mod.testFiles.length === 0) continue;
        // Skip root config-only files when grouping source capabilities
        const sourceFiles = mod.files.filter((f) => !/\.(?:md|json|ya?ml|toml)$/i.test(f));
        if (sourceFiles.length === 0 && mod.testFiles.length === 0) continue;
        const cap = inferCapabilityName(mod.modulePath);
        const bucket = capGroups.get(cap) ?? { files: [], symbols: [], testFiles: [], specRefs: [] };
        bucket.files.push(...sourceFiles);
        bucket.symbols.push(...mod.exportedSymbols.map((s) => s.name));
        bucket.testFiles.push(...mod.testFiles);
        bucket.specRefs.push(...mod.specReferences);
        capGroups.set(cap, bucket);
      }

      const capabilitySpecPrs: LegacyOnboardingCapabilityDraft[] = [];
      for (const [capability, bucket] of [...capGroups.entries()].sort(([a], [b]) => a.localeCompare(b))) {
        const linkedTests = [...new Set(bucket.testFiles)].sort();
        const hasTests = linkedTests.length > 0;
        const scenarioId = `R-${capability}-001.S1`;
        const scenariosMissingTests = hasTests ? [] : [scenarioId];
        const testStatusNote = hasTests
          ? `已关联测试：${linkedTests.map((t) => `\`${t}\``).join('、')}`
          : `测试状态：【${MISSING_TEST_LABEL}】`;

        const markdown = [
          `# ${capability}`,
          '',
          '## Requirements',
          '',
          `### Requirement: R-${capability}-001 ${capability} 存量核心能力`,
          `从存量仓库 \`${parsed.repo}\` 代码地图提取的能力草案，覆盖文件 ${bucket.files.map((f) => `\`${f}\``).join('、')}，导出符号 ${
            bucket.symbols
              .slice(0, 10)
              .map((s) => `\`${s}\``)
              .join('、') || '（待补充）'
          }。${testStatusNote}`,
          `#### Scenario: ${scenarioId} ${capability} 基础行为验证${hasTests ? '' : `（${MISSING_TEST_LABEL}）`}`,
          `- GIVEN 仓库 \`${parsed.repo}\` 的 \`${capability}\` 模块已部署`,
          `- WHEN 调用方触发 \`${capability}\` 对外接口`,
          `- THEN 系统按现有实现返回预期结果（${testStatusNote}）`,
          '',
        ].join('\n');

        capabilitySpecPrs.push({
          capability,
          specPath: `fasrun/specs/${capability}/spec.md`,
          prTitle: `[存量接入] 提取 ${capability} 能力现行规格草案`,
          prBranch: `onboarding/spec-${capability}`,
          markdown,
          linkedTests,
          scenariosMissingTests,
          requiresApprovalRole: 'design_reviewer',
        });
      }

      const result: LegacyRepoOnboardingResult = {
        repo: parsed.repo,
        processTemplateKey: 'legacy-repo-onboarding',
        gateTimeoutHours: input.gateTimeoutHours ?? LEGACY_ONBOARDING_GATE_TIMEOUT_HOURS,
        fasfileDraftPr: {
          prTitle: `[存量接入] 初始化 ${parsed.repo} Fasfile 与 fasrun.yaml 草案`,
          prBranch: 'onboarding/fasfile-and-config',
          fasfileYaml: `${fasfileLines.join('\n')}\n`,
          fasrunYaml: `${fasrunYaml}\n`,
          detectedBuildCommands: codeMap.buildCommands,
          detectedTestCommands: codeMap.testCommands,
          requiresApprovalRole: 'team_lead',
        },
        capabilitySpecPrs,
        acceptsWorkBeforeCompletion: true,
      };

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'knowledge.legacy_onboarding.drafted',
        {
          repo: parsed.repo,
          gateTimeoutHours: result.gateTimeoutHours,
          capabilityCount: capabilitySpecPrs.length,
          missingTestCapabilities: capabilitySpecPrs
            .filter((c) => c.scenariosMissingTests.length > 0)
            .map((c) => c.capability),
        },
      );

      return result;
    },

    async createArchiveRetrospective(input) {
      const parsed = CreateRetrospectiveInputSchema.parse(input.payload);
      const summaryMarkdown = renderRetrospectiveMarkdown({
        workId: parsed.workId,
        repo: parsed.repo,
        workTitle: parsed.workTitle,
        repairReasons: parsed.repairReasons,
        clarificationQuestions: parsed.clarificationQuestions,
        rejectionReasons: parsed.rejectionReasons,
        stageDurationsMs: parsed.stageDurationsMs,
        evalCandidate: parsed.evalCandidate,
      });

      const retro = await options.repository.upsertRetrospective({
        orgId: input.orgId,
        workId: parsed.workId,
        repo: parsed.repo,
        workTitle: parsed.workTitle,
        repairReasons: parsed.repairReasons,
        clarificationQuestions: parsed.clarificationQuestions,
        rejectionReasons: parsed.rejectionReasons,
        stageDurationsMs: parsed.stageDurationsMs,
        feedbackSummary: parsed.feedbackSummary,
        summaryMarkdown,
        evalCandidate: parsed.evalCandidate,
        createdBy: input.actorId,
      });

      // Agent-proposed knowledge changes stay strictly `proposed` & `untrusted` — NEVER auto-applied (R-knowledge-003.S2).
      const createdProposals: KnowledgeChangeProposalRecord[] = [];
      for (const prop of parsed.proposals) {
        const saved = await options.repository.insertChangeProposal({
          orgId: input.orgId,
          retrospectiveId: retro.id,
          workId: parsed.workId,
          targetKind: prop.targetKind,
          targetRef: prop.targetRef,
          title: prop.title,
          rationale: prop.rationale,
          proposedPayload: prop.proposedPayload,
          createdBy: input.actorId,
        });
        createdProposals.push(saved);
      }

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'knowledge.retrospective.created',
        {
          retrospectiveId: retro.id,
          workId: retro.workId,
          repo: retro.repo,
          evalCandidate: retro.evalCandidate,
          proposalCount: createdProposals.length,
        },
      );

      return { retrospective: retro, proposals: createdProposals };
    },

    listRetrospectives(orgId, filter) {
      return options.repository.listRetrospectives(orgId, filter);
    },

    async markEvalCandidate(input): Promise<RetrospectiveRecord> {
      const parsed = MarkEvalCandidateInputSchema.parse({ evalCandidate: input.evalCandidate });
      const updated = await options.repository.setRetrospectiveEvalCandidate(
        input.orgId,
        input.retrospectiveId,
        parsed.evalCandidate,
      );
      if (!updated) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Retrospective "${input.retrospectiveId}" not found`, {
          retrospectiveId: input.retrospectiveId,
          problemCode: 'knowledge.retrospective_not_found',
        });
      }
      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'knowledge.retrospective.eval_candidate_updated',
        {
          retrospectiveId: updated.id,
          workId: updated.workId,
          evalCandidate: updated.evalCandidate,
        },
      );
      return updated;
    },

    listChangeProposals(orgId, status) {
      return options.repository.listChangeProposals(orgId, status);
    },

    async approveChangeProposal(input): Promise<KnowledgeChangeProposalRecord> {
      const parsedReview = ReviewChangeProposalInputSchema.parse(input.payload ?? {});
      const proposal = await options.repository.getChangeProposalById(input.orgId, input.proposalId);
      if (!proposal) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Knowledge change proposal "${input.proposalId}" not found`, {
          proposalId: input.proposalId,
          problemCode: 'knowledge.change_proposal_not_found',
        });
      }
      if (proposal.status !== 'proposed') {
        throw new FasrunError(
          ErrorCodes.CONFLICT,
          `Knowledge change proposal "${proposal.id}" is already "${proposal.status}"`,
          { proposalId: proposal.id, status: proposal.status, problemCode: 'knowledge.change_proposal_not_pending' },
        );
      }

      let appliedResult: Record<string, unknown>;
      if (proposal.targetKind === 'process_template') {
        const payload = proposal.proposedPayload;
        const base = (await options.knowledgeGovernanceService.listProcessTemplates(input.orgId))
          .filter((t) => t.templateKey === proposal.targetRef)
          .sort((l, r) => r.templateVersion - l.templateVersion)[0];
        const name =
          typeof payload['name'] === 'string' && payload['name'].trim().length > 0
            ? payload['name'].trim()
            : (base?.name ?? proposal.title);
        const workTypes = Array.isArray(payload['applicableWorkTypes'])
          ? (payload['applicableWorkTypes'] as KnowledgeWorkType[])
          : base
            ? [...base.applicableWorkTypes]
            : (['feature'] as KnowledgeWorkType[]);
        const gateTimeoutHours =
          typeof payload['gateTimeoutHours'] === 'number'
            ? payload['gateTimeoutHours']
            : (base?.gateTimeoutHours ?? 24);
        const maxReplans = typeof payload['maxReplans'] === 'number' ? payload['maxReplans'] : (base?.maxReplans ?? 2);
        const frontPhaseDefinition =
          payload['frontPhaseDefinition'] &&
          typeof payload['frontPhaseDefinition'] === 'object' &&
          !Array.isArray(payload['frontPhaseDefinition'])
            ? (payload['frontPhaseDefinition'] as Record<string, unknown>)
            : {};

        const newVersion = await options.knowledgeGovernanceService.createProcessTemplate({
          orgId: input.orgId,
          payload: {
            expectedVersion: base?.templateVersion ?? 0,
            templateKey: proposal.targetRef,
            name,
            description: proposal.rationale.slice(0, 500),
            applicableWorkTypes: workTypes,
            frontPhaseDefinition: { ...base?.frontPhaseDefinition, ...frontPhaseDefinition },
            gateTimeoutHours,
            maxReplans,
          },
          actorId: input.actorId,
          requestId: input.requestId,
        });

        appliedResult = {
          appliedKind: 'process_template_new_version',
          processTemplateId: newVersion.id,
          templateKey: newVersion.templateKey,
          templateVersion: newVersion.templateVersion,
        };
      } else {
        // Fasfile proposals NEVER mutate main branch directly — only emit a pending PR draft for team lead approval!
        const patch =
          typeof proposal.proposedPayload['fasfilePatch'] === 'string'
            ? proposal.proposedPayload['fasfilePatch']
            : JSON.stringify(proposal.proposedPayload, null, 2);
        appliedResult = {
          appliedKind: 'fasfile_pending_pr_draft',
          repo: proposal.targetRef,
          prTitle: `[知识提案] 更新 Fasfile：${proposal.title}`,
          prBranch: `knowledge/fasfile-${proposal.id.slice(-8).toLowerCase()}`,
          fasfilePatch: patch,
          directlyModifiedMainBranch: false,
          requiresTeamLeadPrApproval: true,
        };
      }

      const updated =
        (await options.repository.updateChangeProposalDecision({
          orgId: input.orgId,
          proposalId: proposal.id,
          status: 'approved',
          reviewedBy: input.actorId,
          reviewedAt: clock(),
          reviewNote: parsedReview.reviewNote ?? null,
          appliedResult,
        })) ?? proposal;

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'knowledge.change_proposal.approved',
        {
          proposalId: updated.id,
          targetKind: updated.targetKind,
          targetRef: updated.targetRef,
          appliedResult,
        },
      );

      return updated;
    },

    async rejectChangeProposal(input): Promise<KnowledgeChangeProposalRecord> {
      const parsedReview = ReviewChangeProposalInputSchema.parse(input.payload ?? {});
      const proposal = await options.repository.getChangeProposalById(input.orgId, input.proposalId);
      if (!proposal) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Knowledge change proposal "${input.proposalId}" not found`, {
          proposalId: input.proposalId,
          problemCode: 'knowledge.change_proposal_not_found',
        });
      }
      if (proposal.status !== 'proposed') {
        throw new FasrunError(
          ErrorCodes.CONFLICT,
          `Knowledge change proposal "${proposal.id}" is already "${proposal.status}"`,
          { proposalId: proposal.id, status: proposal.status, problemCode: 'knowledge.change_proposal_not_pending' },
        );
      }

      const updated =
        (await options.repository.updateChangeProposalDecision({
          orgId: input.orgId,
          proposalId: proposal.id,
          status: 'rejected',
          reviewedBy: input.actorId,
          reviewedAt: clock(),
          reviewNote: parsedReview.reviewNote ?? null,
          appliedResult: null,
        })) ?? proposal;

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'knowledge.change_proposal.rejected',
        {
          proposalId: updated.id,
          targetKind: updated.targetKind,
          targetRef: updated.targetRef,
          reviewNote: parsedReview.reviewNote ?? null,
        },
      );

      return updated;
    },

    async runWeeklyRetrospective(input): Promise<WeeklyRetrospectiveReport> {
      const parsed = RunWeeklyRetrospectiveInputSchema.parse(input.payload ?? {});
      const now = clock();
      const endDate = parsed.periodEnd ? new Date(parsed.periodEnd) : now;
      const startDate = parsed.periodStart
        ? new Date(parsed.periodStart)
        : new Date(endDate.getTime() - 7 * 24 * 60 * 60 * 1000);

      const allRetros = await options.repository.listRetrospectives(input.orgId, {
        periodStart: startDate,
        periodEnd: endDate,
      });
      const proposals = await options.repository.listChangeProposals(input.orgId, 'proposed');
      const visible = await input.visibleWorkIds?.([
        ...new Set([...allRetros.map((r) => r.workId), ...proposals.flatMap((p) => (p.workId ? [p.workId] : []))]),
      ]);
      const retros = visible ? allRetros.filter((r) => visible.has(r.workId)) : allRetros;
      const pendingProposals = visible ? proposals.filter((p) => p.workId && visible.has(p.workId)) : proposals;

      const reasonCounts = new Map<string, number>();
      let evalCandidateCount = 0;
      for (const r of retros) {
        if (r.evalCandidate) evalCandidateCount += 1;
        for (const reason of r.repairReasons) {
          reasonCounts.set(reason, (reasonCounts.get(reason) ?? 0) + 1);
        }
      }
      const topRepairReasons = [...reasonCounts.entries()]
        .map(([reason, count]) => ({ reason, count }))
        .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason))
        .slice(0, 5);

      const adoptionRecommendations: string[] = [];
      if (topRepairReasons.length > 0) {
        adoptionRecommendations.push(
          `高频续修原因「${topRepairReasons[0]!.reason}」出现 ${String(topRepairReasons[0]!.count)} 次，建议沉淀至 Fasfile review_rules 或组织指南。`,
        );
      }
      if (pendingProposals.length > 0) {
        adoptionRecommendations.push(
          `当前有 ${String(pendingProposals.length)} 条待审知识变更提案，建议团队负责人评审确认。`,
        );
      }
      if (evalCandidateCount > 0) {
        adoptionRecommendations.push(
          `周期内有 ${String(evalCandidateCount)} 项工作已标记为评测任务集候选，可导出补充回归评测集。`,
        );
      }
      if (adoptionRecommendations.length === 0) {
        adoptionRecommendations.push('本周期内工作交付平稳，保持当前工作流与代码地图增量同步。');
      }

      const periodStart = startDate.toISOString();
      const periodEnd = endDate.toISOString();
      const reportMarkdown = [
        `# 周复盘周报（${periodStart.slice(0, 10)} ~ ${periodEnd.slice(0, 10)}）`,
        '',
        `- 汇总归档工作数：${String(retros.length)}`,
        `- 评测任务集候选数：${String(evalCandidateCount)}`,
        `- 待审知识变更提案数：${String(pendingProposals.length)}`,
        '- 代码 PR 创建数：0（周复盘仅产出汇总周报与采纳建议，不修改代码、不开代码 PR）',
        '',
        '## 高频续修原因',
        ...(topRepairReasons.length > 0
          ? topRepairReasons.map((r) => `- ${r.reason}（${String(r.count)} 次）`)
          : ['- 本周期无续修记录']),
        '',
        '## 采纳建议',
        ...adoptionRecommendations.map((rec) => `- ${rec}`),
      ].join('\n');

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'knowledge.weekly_retrospective.generated',
        {
          periodStart,
          periodEnd,
          totalRetrospectives: retros.length,
          evalCandidateCount,
          pendingProposalCount: pendingProposals.length,
          opensCodePr: false,
          codePrsCreated: 0,
        },
      );

      return {
        orgId: input.orgId,
        processTemplateKey: 'weekly-retrospective',
        periodStart,
        periodEnd,
        totalRetrospectives: retros.length,
        evalCandidateCount,
        pendingProposalCount: pendingProposals.length,
        topRepairReasons,
        adoptionRecommendations,
        reportMarkdown,
        opensCodePr: false,
        codePrsCreated: 0,
        generatedAt: now.toISOString(),
      };
    },
  };
}
