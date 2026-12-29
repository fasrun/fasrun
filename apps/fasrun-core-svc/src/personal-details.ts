import type { AuthService } from '@fasrun/backend-plugin-api';
import type { createModelCallRepository } from '@fasrun/plugin-connect-backend';
import type { createIdentityDirectoryRepository } from '@fasrun/plugin-identity-backend';
import {
  activityTypeForKind,
  type PersonalDetails,
  type PersonalInsightScopeSummary,
  type InsightWork,
} from '@fasrun/plugin-insight-common';
import type { FastifyRequest } from 'fastify';
import type { CoreHost } from './host.js';

type Sources = Pick<
  CoreHost,
  'orchestrationRepository' | 'environmentRepository' | 'todoNotificationService' | 'governanceBudgetService'
> & {
  listProcesses: CoreHost['knowledgeService']['listProcessTemplates'];
  canManageBudget: (teamId?: string) => Promise<boolean>;
  auth: AuthService | undefined;
  identityDirectoryRepo: ReturnType<typeof createIdentityDirectoryRepository>;
  modelCallRepo: ReturnType<typeof createModelCallRepository>;
};

// The report scope has already been intersected with the active team by the insight service.
// Recheck each permission before projecting identifiable rows. Never return raw task payloads.
export async function personalDetails(
  request: FastifyRequest,
  page: 'analytics' | 'costs' | 'activity',
  scope: PersonalInsightScopeSummary,
  src: Sources,
): Promise<PersonalDetails> {
  const principal = request.fasrunPrincipal!;
  const { orgId } = principal;
  const { memberId } = scope;
  const cost = page === 'costs',
    activity = page === 'activity';
  const allowed = async (team: string, permission: string) =>
    (await src.auth?.authorize?.({ principal, permission, scopeType: 'team', scopeId: team }))?.allowed === true;
  const orgTeams = await src.identityDirectoryRepo.listTeams(orgId);
  const teams = orgTeams
    .filter((t) => scope.teamIds === null || scope.teamIds.includes(t.id))
    .map(({ id, name }) => ({ id, name }));
  const access = new Map(
    await Promise.all(
      teams.map(async (t) => {
        const [read, answer, spend, manage] = await Promise.all([
          allowed(t.id, 'work.view'),
          activity && allowed(t.id, 'work.answer'),
          cost && allowed(t.id, 'cost.view'),
          cost && src.canManageBudget(t.id),
        ]);
        return [t.id, { read, answer, spend, manage }] as const;
      }),
    ),
  );
  const details: PersonalDetails = { teams, works: [], budgets: [] };
  const hasCost = [...access.values()].some((a) => a.spend);
  if (hasCost) {
    for (const { policy, teamApiSpendUsd } of await src.governanceBudgetService.listBudgetUsageSummaries(orgId)) {
      const {
        scopeType,
        scopeRefId,
        currency,
        monthlyLimit,
        mode,
        warnThresholdPct,
        hardThresholdPct,
        parentPolicyId,
        downgradeModelProfile,
      } = policy;
      if (scopeType !== 'team' && scopeType !== 'member') continue;
      if (scopeType === 'team' ? !access.get(scopeRefId)?.spend : scopeRefId !== memberId) continue;
      const editable = scopeType === 'team' ? !!access.get(scopeRefId)?.manage : await src.canManageBudget();
      details.budgets.push({
        policy: {
          scopeType,
          scopeRefId,
          currency,
          monthlyLimit,
          mode,
          warnThresholdPct,
          hardThresholdPct,
          parentPolicyId,
          downgradeModelProfile,
        },
        spend: teamApiSpendUsd,
        editable,
      });
    }
  }
  const from = scope.fromDate ?? '',
    to = scope.toDate ?? '9999-12-31';
  const inPeriod = (date: string) => date.slice(0, 10) >= from && date.slice(0, 10) <= to;
  const works = (await src.orchestrationRepository.listWorks(orgId)).filter(
    (w) =>
      w.teamId &&
      access.get(w.teamId)?.read &&
      (!cost || access.get(w.teamId)?.spend) &&
      w.createdAt.slice(0, 10) <= to,
  );
  if (!works.length) return details;
  const ids = works.map((w) => w.id);
  const [people, steps, runs, todos, calls, processes] = await Promise.all([
    src.identityDirectoryRepo.listMembers(orgId),
    cost ? [] : src.orchestrationRepository.listStepRunsByWork(orgId, ids),
    src.environmentRepository.listRunsByWork(orgId, ids),
    cost ? [] : src.todoNotificationService.listTodos({ orgId }),
    hasCost ? src.modelCallRepo.listRecords(orgId) : [],
    page === 'analytics' && works.some((w) => w.processTemplateId) ? src.listProcesses(orgId) : [],
  ]);
  const labels = await src.environmentRepository.runLabels(
    orgId,
    runs.map((r) => r.id),
  );
  const names = new Map(people.map((m) => [m.id, m.name]));
  const processNames = new Map(processes.map((p) => [p.id, p.name + ' v' + p.templateVersion]));
  if (cost) {
    const leads = new Map(orgTeams.map((t) => [t.id, t.leadMemberId]));
    for (const t of details.teams) {
      const name = names.get(leads.get(t.id) ?? '');
      if (name && access.get(t.id)?.spend && access.get(t.id)?.read) t.leadName = name;
    }
  }
  const byWork = new Map<string, InsightWork>();
  for (const w of works) {
    const processName = processNames.get(w.processTemplateId ?? '');
    byWork.set(w.id, {
      ...(processName ? { processName } : {}),
      workKey: w.workKey,
      id: w.id,
      title: w.title,
      repo: w.repo ?? '',
      team: w.teamId!,
      actor: names.get(w.triggerMemberId) ?? '—',
      mine: w.triggerMemberId === memberId,
      status: w.status,
      created: w.createdAt,
      updated: w.updatedAt,
      steps: [],
      runs: [],
      tasks: [],
    });
  }
  for (const s of steps)
    byWork.get(s.workId)?.steps.push({
      ...(activity ? { activityType: activityTypeForKind(s.catalogKey) } : {}),
      key: s.catalogKey,
      status: s.status,
      start: s.createdAt,
      end: s.updatedAt,
    });
  for (const t of todos) {
    const w = byWork.get(t.workId);
    if (!w || w.team !== t.teamId) continue;
    const assigned = t.assigneeMemberIds.includes(memberId);
    const card = t.decisionCard;
    const intake = t.gateId === 'intake:' + w.id;
    w.tasks.push({
      todoCode: t.todoCode,
      id: t.id,
      time: t.createdAt,
      end: t.resolvedAt,
      kind: t.kind,
      ...(activity ? { activityType: intake ? ('评审' as const) : activityTypeForKind(t.kind) } : {}),
      status: t.status,
      title: assigned ? t.title : '',
      ...(assigned && t.status === 'pending' && access.get(t.teamId)?.answer
        ? {
            action: {
              reason: card.blockingReason,
              freeText: !!card.allowFreeTextAnswer,
              options: card.options.map(({ id, value, label, danger, requireNote }) => ({
                id,
                value,
                label,
                danger: !!danger,
                requireNote: !!requireNote,
              })),
            },
          }
        : {}),
    });
  }
  const byRun = new Map<string, (typeof calls)[number][]>();
  for (const c of calls) {
    if (c.callMode !== 'team_api' || !['completed', 'revoked'].includes(c.status)) continue;
    const list = byRun.get(c.executionRunId) ?? [];
    list.push(c);
    byRun.set(c.executionRunId, list);
  }
  for (const r of runs) {
    const w = byWork.get(r.workId);
    if (!w || w.team !== r.teamId) continue;
    const started = r.startedAt ?? r.createdAt;
    const subscription = r.callMode === 'personal_subscription';
    const usage = cost && !subscription ? (byRun.get(r.id) ?? []).filter((c) => c.workId === w.id) : [];
    const billed: InsightWork['runs'][number]['calls'] = usage
      .filter((c) => inPeriod(c.createdAt))
      .map((c) => ({
        model: r.actualModel ?? (c.model === 'unknown' ? (r.resolvedModel ?? 'cli-default') : c.model),
        date: c.createdAt,
        input: c.promptTokens,
        output: c.completionTokens,
        usd: c.estimatedCostCents / 100,
      }));
    const u = r.usageSummary;
    if (cost && !usage.length && u && inPeriod(started))
      billed.push({
        model: r.actualModel ?? r.resolvedModel ?? 'cli-default',
        date: started,
        input: u.promptTokens,
        output: u.completionTokens,
        usd: subscription || u.estimatedCostCents === undefined ? null : u.estimatedCostCents / 100,
      });
    if (
      !inPeriod(started) &&
      !billed.length &&
      page !== 'analytics' &&
      !(activity && r.finishedAt && inPeriod(r.finishedAt))
    )
      continue;
    w.runs.push({
      nodeCode: labels.get(r.id)?.nodeCode ?? null,
      executionCode: r.executionCode,
      id: r.id,
      attempt: r.attemptNumber,
      status: r.status,
      executor: r.executorKey,
      subscription,
      started,
      ...(activity && r.finishedAt ? { finished: r.finishedAt } : {}),
      ...(activity && !r.startedAt ? { queuedOnly: true } : {}),
      calls: billed,
    });
  }
  details.works = [...byWork.values()].filter((w) =>
    cost
      ? w.runs.length > 0
      : inPeriod(w.created) ||
        inPeriod(w.updated) ||
        w.tasks.some((t) => inPeriod(t.time) || !!t.action) ||
        w.steps.some((s) => inPeriod(s.end)) ||
        w.runs.some((r) => inPeriod(r.started) || (!!r.finished && inPeriod(r.finished))),
  );
  return details;
}
