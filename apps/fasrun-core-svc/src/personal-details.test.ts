import { describe, it, expect, vi } from 'vitest';
import { personalDetails } from './personal-details.js';
const date = '2026-12-13T12:00:00Z';
const scope = { mode: 'member' as const, memberId: 'me', teamIds: ['a'], fromDate: '2026-12-13', toDate: '2026-12-15' };
type Args = Parameters<typeof personalDetails>;
function fixtures(permissions: string[]) {
  const work = {
    id: 'w',
    processTemplateId: 'p1',
    teamId: 'a',
    triggerMemberId: 'me',
    createdAt: date,
    updatedAt: date,
    title: 'Allowed',
  };
  const run = {
    id: 'api',
    teamId: 'a',
    workId: 'w',
    callMode: 'team_api',
    startedAt: date,
    finishedAt: date,
    usageSummary: { promptTokens: 3, completionTokens: 4, estimatedCostCents: 700 },
  };
  const call = {
    executionRunId: 'api',
    workId: 'w',
    callMode: 'team_api',
    status: 'completed',
    promptTokens: 3,
    completionTokens: 4,
    estimatedCostCents: 157,
    model: 'model',
    createdAt: date,
  };
  const task = {
    id: 'task',
    gateId: 'intake:w',
    kind: 'waiting_input',
    status: 'pending',
    createdAt: date,
    workId: 'w',
    teamId: 'a',
    assigneeMemberIds: ['me'],
    title: 'private',
    decisionCard: {
      blockingReason: 'reason',
      options: [{ id: 'o', value: 'approve', label: 'yes', danger: true, secret: 'hidden' }],
    },
  };
  const repo = {
    listProcesses: () => [
      { id: 'p1', name: '标准流程', templateVersion: 2 },
      { id: 'p2', name: 'hidden', templateVersion: 1 },
    ],
    canManageBudget: () => Promise.resolve(permissions.includes('budget.manage')),
    auth: {
      authorize: ({ permission }: { permission: string }) => ({ allowed: permissions.includes(permission) }),
    },
    identityDirectoryRepo: {
      listTeams: () => [
        { id: 'a', name: 'A' },
        { id: 'b', name: 'Hidden' },
      ],
      listMembers: () => [{ id: 'me', name: 'm' }],
    },
    orchestrationRepository: {
      listWorks: () => [work, { ...work, id: 'other', teamId: 'b', title: 'hidden' }],
      listStepRunsByWork: vi.fn(() => []),
    },
    environmentRepository: {
      runLabels: vi.fn(() => Promise.resolve(new Map())),
      listRunsByWork: vi.fn(() => [
        run,
        { ...run, id: 'sub', callMode: 'personal_subscription' },
        { ...run, id: 'hidden', teamId: 'b' },
      ]),
    },
    todoNotificationService: {
      listTodos: () => [task, { ...task, id: 'other', assigneeMemberIds: ['them'], title: 'hidden' }],
    },
    governanceBudgetService: {
      listBudgetUsageSummaries: () =>
        ['a', 'b'].map((id) => ({
          policy: { scopeType: 'team', scopeRefId: id, monthlyLimit: 100 },
          teamApiSpendUsd: 2,
        })),
    },
    modelCallRepo: {
      listRecords: vi.fn(() => [
        call,
        { ...call, workId: 'other' },
        { ...call, createdAt: '2026-12-12' },
        { ...call, status: 'pending' },
      ]),
    },
  };
  const read = (page: Args[1]) =>
    personalDetails(
      { fasrunPrincipal: { orgId: 'org', memberId: 'me' } } as Args[0],
      page,
      scope,
      repo as unknown as Args[3],
    );
  return { read, repo };
}
describe('permission filtered insight details', () => {
  it('projects only the process versions of readable works for analytics', async () => {
    const result = await fixtures(['work.view']).read('analytics');
    expect(result.works.map((w) => w.processName)).toEqual(['标准流程 v2']);
    expect(JSON.stringify(result)).not.toContain('hidden');
  });
  it('keeps team, run, date and budget boundaries, with no subscription charges', async () => {
    const { read, repo } = fixtures(['cost.view', 'work.view']);
    const result = await read('costs');
    expect(result.teams).toEqual([{ id: 'a', name: 'A' }]);
    expect(result.budgets).toMatchObject([{ editable: false, spend: 2 }]);
    expect(repo.environmentRepository.listRunsByWork).toHaveBeenCalledWith('org', ['w']);
    expect(result.works).toMatchObject([
      {
        mine: true,
        runs: [{ calls: [{ usd: 1.57, model: 'model' }] }, { subscription: true, calls: [{ usd: null }] }],
      },
    ]);
    expect(JSON.stringify(result)).not.toContain('hidden');
    expect((await fixtures(['cost.view', 'work.view', 'budget.manage']).read('costs')).budgets[0]?.editable).toBe(true);
  });
  it('requires work.view and never sends task payloads or options of other users', async () => {
    expect((await fixtures([]).read('activity')).works).toEqual([]);
    const { read, repo } = fixtures(['work.view', 'work.answer']);
    const result = await read('activity');
    expect(result.works[0]?.tasks[0]?.activityType).toBe('评审');
    expect(result.works[0]?.runs[0]?.finished).toBe(date);
    expect(result.works[0]?.tasks[0]?.action?.options[0]).toMatchObject({ danger: true, id: 'o' });
    expect(result.works[0]?.tasks[1]?.action).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain('hidden');
    expect((await read('analytics')).works[0]?.tasks[0]?.action).toBeUndefined();
    expect((await read('costs')).works).toEqual([]);
    expect(repo.modelCallRepo.listRecords).not.toHaveBeenCalled();
    expect((await fixtures(['work.view']).read('activity')).works[0]?.tasks[0]?.action).toBeUndefined();
  });
});
