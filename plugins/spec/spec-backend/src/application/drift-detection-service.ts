// Current-spec catalog traceability, three-source drift detection engine, and read-only `spec.drift_check@1.0.0` agent step (SF-8 T006, D-6, R-spec-009, TC-SPC-001).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type { StepCatalogEntry } from '@fasrun/plugin-orchestration-node';
import {
  CreateDriftFixWorkInputSchema,
  matchesCoveredPath,
  parseSpecFile,
  RunDriftScanInputSchema,
  scanTestFileTraceability,
  type DriftSourceKind,
  type ParsedSpecFile,
  type PeriodicAuditMismatch,
  type ScenarioTraceStatus,
  type SpecCatalogCapability,
  type SpecCatalogResponse,
  type SpecDriftFinding,
  type TestTraceEntry,
} from '@fasrun/plugin-spec-common';
import {
  SPEC_DRIFT_CHECK_STEP_KEY,
  SPEC_DRIFT_CHECK_STEP_VERSION,
  type SpecDriftDetectionService,
} from '@fasrun/plugin-spec-node';
import type { DriftFindingRepository } from '../infrastructure/drift-repository.js';

export type PeriodicDriftAuditRunner = (input: {
  readonly orgId: string;
  readonly repo: string;
  readonly capabilities: readonly ParsedSpecFile[];
}) => Promise<readonly PeriodicAuditMismatch[]>;

export type CreateDriftFixWorkHook = (input: {
  readonly orgId: string;
  readonly finding: SpecDriftFinding;
  readonly teamId: string;
  readonly projectId: string;
  readonly callMode: 'personal_subscription' | 'team_api';
  readonly processTemplateId?: string;
  readonly title?: string;
  readonly direction?: 'code' | 'spec' | 'audit';
  readonly notes?: string;
  readonly actorId: string;
  readonly requestId: string;
}) => Promise<{ readonly workId: string }>;

export interface CreateSpecDriftDetectionServiceOptions {
  readonly repository: DriftFindingRepository;
  readonly audit: AuditService;
  /** Optional read-only weekly agent audit runner (`spec.drift_check@1.0.0`); never modifies spec or code files. */
  readonly periodicAuditRunner?: PeriodicDriftAuditRunner;
  /** Cross-plugin hook creating a confirmed fix work in `orchestration`. */
  readonly onCreateFixWork?: CreateDriftFixWorkHook;
  readonly clock?: () => Date;
}

function parseCurrentSpecMap(specFiles: Readonly<Record<string, string>>): ParsedSpecFile[] {
  const parsed: ParsedSpecFile[] = [];
  for (const [rawPath, text] of Object.entries(specFiles).sort(([a], [b]) => a.localeCompare(b))) {
    const normalized = rawPath.replaceAll('\\', '/').replace(/^\.\//, '');
    const match = /^(?:[^/]+\/)?specs\/(.+)\/spec\.md$/.exec(normalized);
    if (!match?.[1]) continue;
    parsed.push(parseSpecFile(normalized, match[1], text));
  }
  return parsed;
}

function buildScenarioTraceMap(
  testFileSources?: Readonly<Record<string, string>>,
  explicitTraces?: readonly TestTraceEntry[],
): Map<string, { passed: boolean; testCaseIds: Set<string>; testFiles: Set<string> }> {
  const combined: TestTraceEntry[] = [
    ...(testFileSources ? scanTestFileTraceability(testFileSources) : []),
    ...(explicitTraces ?? []),
  ];
  const byScenario = new Map<string, { passed: boolean; testCaseIds: Set<string>; testFiles: Set<string> }>();
  for (const entry of combined) {
    for (const scenarioId of entry.scenarioIds) {
      let slot = byScenario.get(scenarioId);
      if (!slot) {
        slot = { passed: false, testCaseIds: new Set(), testFiles: new Set() };
        byScenario.set(scenarioId, slot);
      }
      if (entry.passed) slot.passed = true;
      for (const tc of entry.testCaseIds) slot.testCaseIds.add(tc);
      slot.testFiles.add(entry.file);
    }
  }
  return byScenario;
}

function isSpecOnlyFile(filePath: string): boolean {
  const normalized = filePath.replaceAll('\\', '/').replace(/^\.\//, '');
  return normalized.startsWith('fasrun/') || normalized.startsWith('specs/') || normalized.startsWith('changes/');
}

export function createSpecDriftDetectionService(
  options: CreateSpecDriftDetectionServiceOptions,
): SpecDriftDetectionService {
  const clock = options.clock ?? (() => new Date());

  return {
    async getSpecCatalog(input): Promise<SpecCatalogResponse> {
      const parsedSpecs = parseCurrentSpecMap(input.specFiles);
      const traceMap = buildScenarioTraceMap(input.testFileSources, input.testTraces);
      const openDrifts = await options.repository.listFindings(input.orgId, {
        repo: input.repo,
        status: 'open',
      });

      const driftsByCap = new Map<string, number>();
      for (const d of openDrifts) {
        driftsByCap.set(d.capability, (driftsByCap.get(d.capability) ?? 0) + 1);
      }

      let totalRequirements = 0;
      let totalScenarios = 0;
      let coveredScenarios = 0;

      const capabilities: SpecCatalogCapability[] = parsedSpecs.map((spec) => {
        let capCovered = 0;
        let capTotal = 0;
        const requirements = spec.requirements.map((req) => {
          totalRequirements += 1;
          const scenarios = req.scenarios.map((sc) => {
            totalScenarios += 1;
            capTotal += 1;
            const trace = traceMap.get(sc.id);
            let traceStatus: ScenarioTraceStatus = 'missing';
            if (trace) {
              traceStatus = trace.passed ? 'covered' : 'failing';
            }
            if (traceStatus === 'covered') {
              coveredScenarios += 1;
              capCovered += 1;
            }
            return {
              id: sc.id,
              title: sc.title,
              body: sc.body,
              traceStatus,
              testCaseIds: trace ? [...trace.testCaseIds].sort() : [],
              testFiles: trace ? [...trace.testFiles].sort() : [],
            };
          });
          return {
            id: req.id,
            title: req.title,
            body: req.body,
            scenarios,
          };
        });

        return {
          capability: spec.capability,
          specPath: spec.path,
          coveredPaths: [...spec.coveredPaths],
          requirements,
          coveredScenarioCount: capCovered,
          totalScenarioCount: capTotal,
          openDriftCount: driftsByCap.get(spec.capability) ?? 0,
        };
      });

      return {
        repo: input.repo,
        traceVerified: input.testFileSources !== undefined || input.testTraces !== undefined,
        capabilities,
        totalRequirements,
        totalScenarios,
        coveredScenarios,
        openDriftCount: openDrifts.length,
      };
    },

    async scanDrifts(input) {
      const parsed = RunDriftScanInputSchema.parse(input.payload);
      const parsedSpecs = parseCurrentSpecMap(parsed.specFiles);
      const traceMap = buildScenarioTraceMap(parsed.testFileSources, parsed.testTraces);
      const now = clock();

      const drafts: Parameters<DriftFindingRepository['insertFinding']>[0][] = [];
      const bySource: Record<DriftSourceKind, number> = {
        missing_test_trace: 0,
        untracked_spec_change: 0,
        periodic_agent_audit: 0,
      };

      const files = parsed.testFileSources
        ? Object.keys(parsed.testFileSources)
        : parsed.testTraces
          ? [...new Set(parsed.testTraces.map((t) => t.file))]
          : undefined;
      // Source 1: Missing or failing test traceability on current-spec scenarios (R-spec-009).
      for (const spec of parsedSpecs) {
        const suggestedTestFiles = files?.filter((file) => file.includes(spec.capability)).slice(0, 5);
        for (const req of spec.requirements) {
          for (const sc of req.scenarios) {
            const trace = traceMap.get(sc.id);
            if (!trace || !trace.passed) {
              const reason = !trace ? 'no_test_trace' : 'test_failing';
              drafts.push({
                orgId: input.orgId,
                repo: parsed.repo,
                capability: spec.capability,
                sourceKind: 'missing_test_trace',
                severity: 'high',
                requirementId: req.id,
                scenarioId: sc.id,
                title: `场景 ${sc.id} 缺少通过的测试追溯`,
                summary:
                  reason === 'no_test_trace'
                    ? `现行规格 ${spec.path} 中的场景 ${sc.id}（${sc.title}）在主干测试中未检出对应用例标注。`
                    : `现行规格 ${spec.path} 中的场景 ${sc.id}（${sc.title}）对应测试未通过。`,
                evidence: {
                  specPath: spec.path,
                  requirementId: req.id,
                  scenarioId: sc.id,
                  reason,
                  scannedTestFileCount: files?.length,
                  suggestedTestFiles,
                  matchedFiles: trace ? [...trace.testFiles] : [],
                },
                detectedAt: now,
                createdBy: input.actorId,
              });
              bySource.missing_test_trace += 1;
            }
          }
        }
      }

      // Source 2: Main-branch commits bypassing change directories inside capability coveredPaths (R-spec-009).
      for (const commit of parsed.mergedCommits ?? []) {
        if (commit.linkedChangeDir) continue;
        const codeFiles = commit.files.filter((f) => !isSpecOnlyFile(f));
        if (codeFiles.length === 0) continue;

        for (const spec of parsedSpecs) {
          if (spec.coveredPaths.length === 0) continue;
          const touched = codeFiles.filter((f) => matchesCoveredPath(f, spec.coveredPaths));
          if (touched.length === 0) continue;

          drafts.push({
            orgId: input.orgId,
            repo: parsed.repo,
            capability: spec.capability,
            sourceKind: 'untracked_spec_change',
            severity: 'high',
            requirementId: spec.requirements[0]?.id ?? null,
            scenarioId: null,
            title: `提交 ${commit.sha.slice(0, 8)} 绕过变更目录修改能力 ${spec.capability}`,
            summary: `合并提交 "${commit.message}" 未关联任何变更目录，却改动了能力 ${spec.capability} 声明覆盖路径内的 ${String(touched.length)} 个文件。`,
            evidence: {
              commitAuthor: commit.author,
              diffStats: { additions: commit.additions, deletions: commit.deletions },
              commitSha: commit.sha,
              commitMessage: commit.message,
              touchedFiles: touched,
              coveredPaths: spec.coveredPaths,
              specPath: spec.path,
            },
            detectedAt: now,
            createdBy: input.actorId,
          });
          bySource.untracked_spec_change += 1;
        }
      }

      // Source 3: Weekly read-only `spec.drift_check@1.0.0` periodic agent audit (never edits any spec or code file).
      if (parsed.runPeriodicAudit) {
        const runnerMismatches = options.periodicAuditRunner
          ? await options.periodicAuditRunner({
              orgId: input.orgId,
              repo: parsed.repo,
              capabilities: parsedSpecs,
            })
          : [];
        const allMismatches = [...(parsed.periodicAuditMismatches ?? []), ...runnerMismatches];
        for (const mismatch of allMismatches) {
          drafts.push({
            orgId: input.orgId,
            repo: parsed.repo,
            capability: mismatch.capability,
            sourceKind: 'periodic_agent_audit',
            severity: mismatch.severity,
            requirementId: mismatch.requirementId ?? null,
            scenarioId: mismatch.scenarioId ?? null,
            title: mismatch.title,
            summary: mismatch.summary,
            evidence: {
              ...mismatch.evidence,
              auditStep: `${SPEC_DRIFT_CHECK_STEP_KEY}@${SPEC_DRIFT_CHECK_STEP_VERSION}`,
              readOnlyAudit: true,
            },
            detectedAt: now,
            createdBy: input.actorId,
          });
          bySource.periodic_agent_audit += 1;
        }
      }

      const findings = options.repository.persistScan
        ? await options.repository.persistScan(
            input.orgId,
            parsed.repo,
            drafts,
            !!(parsed.testTraces || parsed.testFileSources),
          )
        : await Promise.all(drafts.map((draft) => options.repository.insertFinding(draft)));
      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'spec.drift_scan_completed',
        {
          repo: parsed.repo,
          findingCount: findings.length,
          bySource,
        },
      );

      return { findings, bySource };
    },

    listDrifts(orgId, filter) {
      return options.repository.listFindings(orgId, filter);
    },

    getDrift(orgId, driftId) {
      return options.repository.getFindingById(orgId, driftId);
    },

    async changeDismissal({ orgId, actorId, requestId, driftId, dismissal }) {
      const finding = await options.repository.changeDismissal(orgId, driftId, clock(), dismissal);
      if (!finding) throw new FasrunError(ErrorCodes.CONFLICT, '漂移状态已变化，请刷新后重试');
      await options.audit.record(
        { orgId, actorId, requestId },
        dismissal ? 'spec.drift_dismissed' : 'spec.drift_reopened',
        { repo: finding.repo, driftId, ...dismissal },
      );
      return finding;
    },
    async createFixWorkFromDrift(input) {
      const parsed = CreateDriftFixWorkInputSchema.parse(input.payload);
      if (!parsed.confirmed) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          'Drift findings require explicit human confirmation (confirmed: true) before creating a fix work',
          { driftId: input.driftId, problemCode: 'spec.drift_confirmation_required' },
        );
      }

      const finding = await options.repository.getFindingById(input.orgId, input.driftId);
      if (!finding) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Drift finding "${input.driftId}" not found`, {
          driftId: input.driftId,
          problemCode: 'spec.drift_not_found',
        });
      }
      if (finding.status === 'work_created' && finding.linkedWorkId) {
        throw new FasrunError(
          ErrorCodes.CONFLICT,
          `Drift finding "${finding.id}" already has linked fix work "${finding.linkedWorkId}"`,
          { driftId: finding.id, linkedWorkId: finding.linkedWorkId, problemCode: 'spec.drift_work_already_created' },
        );
      }
      if (finding.status !== 'open') throw new FasrunError(ErrorCodes.CONFLICT, '漂移已处理');
      if (!options.onCreateFixWork) {
        throw new FasrunError(ErrorCodes.SERVICE_NOT_IMPLEMENTED, 'Fix-work creation hook is not configured', {
          problemCode: 'spec.drift_work_hook_missing',
        });
      }

      const created = await options.onCreateFixWork({
        orgId: input.orgId,
        finding,
        teamId: parsed.teamId,
        projectId: parsed.projectId,
        callMode: parsed.callMode,
        ...(parsed.processTemplateId ? { processTemplateId: parsed.processTemplateId } : {}),
        ...(parsed.title ? { title: parsed.title } : {}),
        ...(parsed.direction ? { direction: parsed.direction } : {}),
        ...(parsed.notes ? { notes: parsed.notes } : {}),
        actorId: input.actorId,
        requestId: input.requestId,
      });

      const updated =
        (await options.repository.markWorkCreated({
          orgId: input.orgId,
          driftId: finding.id,
          linkedWorkId: created.workId,
          resolvedAt: clock(),
        })) ?? finding;

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'spec.drift_fix_work_created',
        {
          driftId: finding.id,
          workId: created.workId,
          capability: finding.capability,
          sourceKind: finding.sourceKind,
          requirementId: finding.requirementId,
          scenarioId: finding.scenarioId,
        },
      );

      return { finding: updated, workId: created.workId };
    },
  };
}

/**
 * Registers the weekly read-only agent step `spec.drift_check@1.0.0` (SF-8 T006, D-6, R-spec-009).
 * Strictly read-only: produces structured drift findings without ever modifying any spec or source file.
 */
export function createSpecDriftCheckStepEntry(
  resolveService: () => SpecDriftDetectionService | undefined,
): StepCatalogEntry {
  return {
    key: SPEC_DRIFT_CHECK_STEP_KEY,
    version: SPEC_DRIFT_CHECK_STEP_VERSION,
    kind: 'agent',
    description:
      'Weekly read-only drift audit comparing changed capabilities against current specs and emitting structured findings without modifying any files (R-spec-009).',
    deterministic: false,
    requiredPermissions: ['work.view'],
    async execute(ctx) {
      const svc = resolveService();
      if (!svc) {
        throw new FasrunError(ErrorCodes.SERVICE_NOT_IMPLEMENTED, 'SpecDriftDetectionService is not wired', {
          problemCode: 'spec.drift_service_unconfigured',
        });
      }
      const payload = RunDriftScanInputSchema.parse(ctx.inputs);
      const result = await svc.scanDrifts({
        orgId: ctx.orgId,
        payload,
        actorId: ctx.actorId,
        requestId: ctx.requestId,
      });
      return {
        outputs: {
          findingCount: result.findings.length,
          bySource: result.bySource,
          findingIds: result.findings.map((f) => f.id),
          modifiedFiles: [],
        },
        metadata: {
          readOnly: true,
          step: `${SPEC_DRIFT_CHECK_STEP_KEY}@${SPEC_DRIFT_CHECK_STEP_VERSION}`,
        },
      };
    },
  };
}
