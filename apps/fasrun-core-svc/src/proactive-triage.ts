import type { CreateProactiveWorkServiceOptions } from '@fasrun/plugin-orchestration-backend';
import type { ProactiveTriageDiagnosis } from '@fasrun/plugin-orchestration-common';
import type { ExternalContextSourceService } from '@fasrun/plugin-knowledge-backend';
import type { ExternalContextQueryResult } from '@fasrun/plugin-knowledge-common';

type Input = Parameters<NonNullable<CreateProactiveWorkServiceOptions['diagnose']>>[0];
type Historical = ProactiveTriageDiagnosis['duplicateCandidates'][number] & { sameFingerprint: boolean };
const normalize = (text: string) =>
  text
    .slice(0, 500)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
// Preserve issue numbers and error codes even when most of the title is common boilerplate.
const numbers = (title: string) =>
  (
    title
      .slice(0, 500)
      .normalize('NFKC')
      .match(/[0-9]+/g) ?? []
  ).join(',');
function bigrams(text: string) {
  const pairs = new Set<string>();
  for (let i = 1; i < text.length; i++) pairs.add(text.slice(i - 1, i + 1));
  return pairs;
}
const inactive = (status: string) => ['completed', 'cancelled', 'failed'].includes(status);
function candidates(title: string, history: Historical[]) {
  const identifiers = numbers(title);
  const target = normalize(title),
    pairs = bigrams(target);
  return history
    .flatMap((row) => {
      if (!row.sameFingerprint && identifiers !== numbers(row.title)) return [];
      const name = normalize(row.title);
      let score = row.sameFingerprint ? 2 : name && name === target ? 1 : 0;
      if (!score && Math.min(name.length, target.length) >= 10) {
        const other = bigrams(name);
        let common = 0;
        for (const item of other) if (pairs.has(item)) common++;
        score = (2 * common) / (other.size + pairs.size);
      }
      return score >= 0.85 ? [{ row, score }] : [];
    })
    .sort((a, b) => Number(inactive(a.row.status)) - Number(inactive(b.row.status)) || b.score - a.score)
    .slice(0, 3);
}

// Prefer explicit workflow estimates. Without pricing use a planning estimate of $0.50 per AI stage.
function estimate(template: Readonly<Record<string, unknown>> | undefined) {
  const steps = template?.steps;
  if (Array.isArray(steps)) {
    const cents = steps.flatMap((step: unknown) => {
      const v = step && typeof step === 'object' && 'estimatedCostCents' in step ? step.estimatedCostCents : undefined;
      return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? [v] : [];
    });
    if (cents.length) return cents.reduce((a, b) => a + b, 0) / 100;
  }
  const count =
    template?.stepExecutors && typeof template.stepExecutors === 'object'
      ? Object.keys(template.stepExecutors).length
      : 0;
  return (count || (template?.specFirst === true ? 4 : 2)) * 0.5;
}

async function context(input: Input, service: ExternalContextSourceService) {
  const { orgId, repo, teamId, signal, requestId } = input;
  const sources = (await service.listSources(orgId))
    .filter((s) => {
      if (!s.enabled || !s.readOnly || s.orgId !== orgId) return false;
      const config = s.config;
      const matchesRepo = typeof config.repo === 'string' && config.repo.toLowerCase() === repo.toLowerCase();
      return (
        (config.teamId === undefined || config.teamId === teamId) &&
        (config.repo === undefined || matchesRepo) &&
        (config.teamId === teamId || matchesRepo)
      );
    })
    .slice(0, 3);
  signal.throwIfAborted();
  // Only send repository identifiers and controlled categories. Never forward issue bodies or log content.
  const eventType = typeof input.fields?.eventType === 'string' ? input.fields.eventType : '';
  const query =
    repo +
    ' ' +
    (['workflow_run', 'check_run', 'dependabot_alert', 'code_scanning_alert'].includes(eventType)
      ? eventType
      : 'errors');
  const results = await Promise.allSettled(
    sources.map((source) =>
      service.queryContext({
        orgId,
        requestId,
        actorId: 'system:proactive',
        signal,
        payload: { sourceId: source.id, operation: 'read', query, bypassCache: false },
      }),
    ),
  );
  signal.throwIfAborted();
  const contexts: ExternalContextQueryResult[] = results.flatMap((r) =>
    r.status === 'fulfilled' && r.value.readOnly
      ? [
          {
            ...r.value,
            items: r.value.items.filter((i) => !i.repo || i.repo.toLowerCase() === repo.toLowerCase()).slice(0, 10),
          },
        ]
      : [],
  );
  return { contexts, partial: contexts.length < sources.length };
}

export async function diagnoseProactive(
  input: Input,
  history: Historical[],
  template?: Readonly<Record<string, unknown>>,
  service?: ExternalContextSourceService,
): Promise<ProactiveTriageDiagnosis> {
  input.signal.throwIfAborted();
  const matches = candidates(input.title, history);
  const duplicateCandidates = matches.map(({ row: { workId, workKey, status, title } }) => ({
    workId,
    workKey,
    status,
    title,
  }));
  const active = duplicateCandidates.some((w) => !inactive(w.status));
  const evidence: string[] = [
    matches.length
      ? matches.some((m) => m.row.sameFingerprint)
        ? '同仓库近 30 天存在相同指纹'
        : '同仓库近 30 天存在相似标题'
      : '同仓库近 30 天未发现相似工作',
  ];
  const body = input.bodyText ?? '';
  const steps = /复现步骤|重现步骤|steps to reproduce|reproduction steps/i.test(body);
  const trace = /traceback|stack trace|\bat .{1,150}:\d+:\d+|异常堆栈/i.test(body);
  if (steps) evidence.push('正文包含复现步骤');
  if (trace) evidence.push('正文包含错误堆栈');
  const severity = [input.fields?.severity, input.fields?.priority].map((x) =>
    typeof x === 'string' ? x.toLowerCase() : '',
  );
  const severe = severity.some((x) => ['critical', 'high', 'highest', 'error', 'fatal'].includes(x));
  const minor = !severe && severity.some((x) => ['low', 'note', 'info'].includes(x));
  if (severe) evidence.push('来源标记为高严重度');
  let contexts: ExternalContextQueryResult[] = [];
  if (service) {
    try {
      // Reserve part of the overall deadline for duplicate warnings and the observation.
      const signal = AbortSignal.any([input.signal, AbortSignal.timeout(2200)]);
      signal.throwIfAborted();
      let onAbort: () => void;
      const timeout = new Promise<never>((_, reject) => {
        onAbort = () => reject(new Error('context timeout'));
        signal.addEventListener('abort', onAbort, { once: true });
      });
      const result = await Promise.race([context({ ...input, signal }, service), timeout]).finally(() =>
        signal.removeEventListener('abort', onAbort),
      );
      contexts = result.contexts;
      if (result.partial) evidence.push('部分只读上下文源不可用');
    } catch {
      evidence.push('只读上下文暂不可用');
    }
  }
  input.signal.throwIfAborted();
  const clues = contexts.reduce((n, c) => n + c.items.length, 0);
  const confidence =
    active || minor || input.confidence === 'low'
      ? 'low'
      : input.confidence === 'high' || (severe && (steps || trace) && clues > 0)
        ? 'high'
        : 'medium';
  const summary = active
    ? '发现进行中的相似工作，请核对后再转单'
    : confidence === 'low'
      ? '信号较弱，建议人工确认影响范围'
      : confidence === 'high'
        ? '事件置信度高，未发现进行中的重复工作'
        : steps || trace || clues
          ? '已有诊断依据，建议核实影响范围'
          : '缺少复现步骤或异常线索，建议补充信息';
  if (service && contexts.length) {
    try {
      const report = await service.buildReadOnlyTriageReport({
        orgId: input.orgId,
        actorId: 'system:proactive',
        requestId: input.requestId,
        workId: 'proactive:' + input.requestId,
        repo: input.repo,
        confidence,
        confidenceReason: summary,
        contextResults: contexts,
      });
      // External findings are untrusted. Store only counts and controlled categories.
      evidence.push(
        '只读调查检索了 ' + report.contextDataRefs.length + ' 个来源，获得 ' + report.findings.length + ' 条线索',
      );
    } catch {
      evidence.push('只读调查报告暂不可用');
    }
  }
  return {
    confidence,
    summary,
    evidence,
    duplicateCandidates,
    estimatedCostUsd: estimate(template),
    readOnly: true,
    codeModified: false,
  };
}
