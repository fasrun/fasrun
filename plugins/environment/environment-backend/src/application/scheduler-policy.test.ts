// Comprehensive unit tests for scheduler policy, personal subscription isolation, quota fallback, ranking, and 3-tier concurrency (SF-6 T003, D-3, R-environment-003).
// TC-SEC-006 — R-environment-003.S1: other member never uses owner personal subscription; shared node strictly uses team_api; local credential paths/fields rejected.
// TC-DSP-003 — personal quota cooldown falls back to team_api when allowApiFallback=true, or queues with quota_exhausted when disabled.
// TC-ENVIRONMENT-004 — R-environment-003.S2: node/team/org concurrency limits, fair cross-team round-robin, and priority+FIFO within team.
import { ErrorCodes } from '@fasrun/contracts-core';
import type { ExecutionEnvTemplateInput, ExecutionNodeRecord } from '@fasrun/plugin-environment-common';
import { describe, expect, it } from 'vitest';
import {
  assertNoLocalCredentialFields,
  orderQueuedRequestsRoundRobin,
  resolveCallModeForNode,
  selectNodeForExecution,
  type ExecutionDispatchRequest,
} from './scheduler-policy.js';

const NOW = new Date('2026-12-08T12:00:00.000Z');
const FUTURE = new Date('2026-12-08T13:00:00.000Z').toISOString();
const PAST = new Date('2026-12-08T11:00:00.000Z').toISOString();

function makeTemplate(overrides: Partial<ExecutionEnvTemplateInput> = {}): ExecutionEnvTemplateInput {
  return {
    name: 'default',
    templateVersion: '1.0.0',
    executorChain: [
      { executor: 'claude-code', maxAttempts: 2 },
      { executor: 'codex', maxAttempts: 2 },
      { executor: 'agy', maxAttempts: 2 },
    ],
    callModePreference: 'personal_first',
    allowApiFallback: true,
    requiredLabels: { os: 'macos' },
    allowedDomains: [],
    allowedTools: [],
    allowedModels: [],
    preHooks: [],
    postHooks: [],
    timeoutSeconds: 3600,
    ...overrides,
  };
}

function makeNode(overrides: Partial<ExecutionNodeRecord> = {}): ExecutionNodeRecord {
  return {
    id: 'nod_01J00000000000000000000001',
    orgId: 'org_01J00000000000000000000001',
    ownerMemberId: 'mem_01J0000000000000000000000A',
    teamIds: ['tea_01J00000000000000000000001'],
    name: 'alice-mac',
    nodeVersion: '0.5.0',
    status: 'online',
    executors: [
      { executor: 'claude-code', version: '2.1.327', personalSubscriptionLoggedIn: true },
      { executor: 'codex', version: '0.174.0', personalSubscriptionLoggedIn: true },
      { executor: 'agy', version: '1.5.26', personalSubscriptionLoggedIn: true },
    ],
    enabledCallModes: ['personal_subscription', 'team_api'],
    personalQuotaCooldownUntil: null,
    labels: { os: 'macos', runtime: 'node24' },
    cachedRepos: ['acme/web'],
    maxConcurrency: 2,
    activeRuns: 0,
    certFingerprint: 'sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    certRevokedAt: null,
    lastSeenAt: NOW.toISOString(),
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    createdBy: 'mem_01J0000000000000000000000A',
    version: 1,
    ...overrides,
  };
}

function makeRequest(overrides: Partial<ExecutionDispatchRequest> = {}): ExecutionDispatchRequest {
  return {
    orgId: 'org_01J00000000000000000000001',
    workId: 'wrk_01J00000000000000000000001',
    stepRunId: 'stp_01J00000000000000000000001',
    teamId: 'tea_01J00000000000000000000001',
    triggerMemberId: 'mem_01J0000000000000000000000A',
    executorKey: 'claude-code',
    template: makeTemplate(),
    ...overrides,
  };
}

describe('Scheduler policy: personal subscription isolation, quota fallback, and 3-tier concurrency (R-environment-003)', () => {
  it('applies automatic pool preferences inside the permitted pool, falling back only for soft preferences', () => {
    const owned = makeNode({ id: 'mine', maxConcurrency: 2, activeRuns: 1 });
    const shared = makeNode({ id: 'shared', ownerMemberId: 'other' });
    const dispatch = (poolScope: 'team' | 'personal' | 'all', nodes = [owned, shared]) =>
      selectNodeForExecution({
        request: makeRequest({ poolScope, requestedCallMode: 'team_api' }),
        nodes,
        concurrency: { orgActiveRuns: 0, activeRunsByTeam: {} },
        now: NOW,
      });
    expect(dispatch('all')).toMatchObject({ dispatched: true, node: { id: 'shared' } });
    expect(dispatch('personal')).toMatchObject({ dispatched: true, node: { id: 'mine' } });
    expect(dispatch('personal', [{ ...owned, activeRuns: 2 }, shared])).toMatchObject({
      dispatched: true,
      node: { id: 'shared' },
    });
    expect(dispatch('team')).toMatchObject({ dispatched: true, node: { id: 'shared' }, callMode: 'team_api' });
    expect(dispatch('team', [owned, { ...shared, teamIds: ['other-team'] }])).toMatchObject({
      dispatched: false,
      queueReason: 'no_online_node',
    });
    expect(dispatch('team', [owned, { ...shared, activeRuns: shared.maxConcurrency }])).toMatchObject({
      dispatched: false,
      queueReason: 'concurrency_full',
    });
  });

  it('honors pinned login mode and never falls back to a different node or credential', () => {
    const dispatch = (node: ExecutionNodeRecord, callMode: 'personal_subscription' | 'team_api') =>
      selectNodeForExecution({
        request: makeRequest(),
        nodes: [node],
        placement: { nodeId: makeNode().id, callMode },
        concurrency: { orgActiveRuns: 0, activeRunsByTeam: {} },
        now: NOW,
      });
    const loggedOut = makeNode({
      executors: [{ executor: 'claude-code', version: '2.1.327', personalSubscriptionLoggedIn: false }],
    });
    expect(dispatch(makeNode(), 'personal_subscription')).toMatchObject({
      dispatched: true,
      callMode: 'personal_subscription',
    });
    expect(dispatch(loggedOut, 'personal_subscription').dispatched).toBe(false);
    expect(dispatch(loggedOut, 'team_api')).toMatchObject({ dispatched: true, callMode: 'team_api' });
    expect(dispatch(makeNode({ id: 'other' }), 'team_api').dispatched).toBe(false);
    expect(dispatch(makeNode({ teamIds: [] }), 'personal_subscription').dispatched).toBe(false);
    expect(dispatch(makeNode({ teamIds: [], enabledCallModes: ['team_api'] }), 'team_api').dispatched).toBe(true);
  });

  it('does not dispatch to a stale or invalid heartbeat even if status is online', () => {
    for (const lastSeenAt of [PAST, 'invalid']) {
      const result = selectNodeForExecution({
        request: makeRequest(),
        nodes: [makeNode({ lastSeenAt })],
        concurrency: { orgActiveRuns: 0, activeRunsByTeam: {} },
        now: NOW,
      });
      expect(result).toMatchObject({ dispatched: false, queueReason: 'no_online_node' });
    }
  });
  it('keeps a paused online node out of new dispatches', () => {
    const input = {
      request: makeRequest(),
      nodes: [makeNode()],
      concurrency: { orgActiveRuns: 0, activeRunsByTeam: {} },
      now: NOW,
    };
    expect(selectNodeForExecution(input).dispatched).toBe(true);
    expect(
      selectNodeForExecution({
        ...input,
        nodes: [makeNode({ labels: { ...input.nodes[0]!.labels, 'fasrun.paused': 'true' } })],
      }),
    ).toMatchObject({ dispatched: false, queueReason: 'no_online_node' });
  });
  it('TC-SEC-006 strictly restricts personal_subscription to the node owner, forces team_api on shared nodes, and blocks local credential fields/paths', () => {
    const aliceNode = makeNode({
      id: 'nod_01J0000000000000000000000A',
      ownerMemberId: 'mem_ALICE',
      teamIds: ['tea_ALPHA'],
      enabledCallModes: ['personal_subscription', 'team_api'],
    });

    // Alice's own work -> personal_subscription permitted
    const aliceRes = resolveCallModeForNode(
      aliceNode,
      makeRequest({ triggerMemberId: 'mem_ALICE', teamId: 'tea_ALPHA' }),
      NOW,
    );
    expect(aliceRes).toEqual({ eligible: true, callMode: 'personal_subscription' });

    // Bob's work on Alice's team-shared node -> STRICTLY team_api (NEVER personal_subscription!)
    const bobRes = resolveCallModeForNode(
      aliceNode,
      makeRequest({ triggerMemberId: 'mem_BOB', teamId: 'tea_ALPHA' }),
      NOW,
    );
    expect(bobRes).toEqual({ eligible: true, callMode: 'team_api' });

    // Alice's personal-only node (no team_api) -> Bob's work MUST be rejected completely
    const alicePersonalOnly = makeNode({
      id: 'nod_01J0000000000000000000000P',
      ownerMemberId: 'mem_ALICE',
      teamIds: ['tea_ALPHA'],
      enabledCallModes: ['personal_subscription'],
    });
    expect(resolveCallModeForNode(alicePersonalOnly, makeRequest({ triggerMemberId: 'mem_BOB' }), NOW)).toEqual({
      eligible: false,
      reason: 'no_personal_access',
    });

    const bobSelection = selectNodeForExecution({
      request: makeRequest({ triggerMemberId: 'mem_BOB', teamId: 'tea_ALPHA' }),
      nodes: [alicePersonalOnly],
      concurrency: { orgActiveRuns: 0, activeRunsByTeam: {} },
      now: NOW,
    });
    expect(bobSelection).toMatchObject({ dispatched: false, queueReason: 'no_online_node' });

    // api_only template forces team_api even for Alice's own node
    expect(
      resolveCallModeForNode(
        aliceNode,
        makeRequest({ triggerMemberId: 'mem_ALICE', template: makeTemplate({ callModePreference: 'api_only' }) }),
        NOW,
      ),
    ).toEqual({ eligible: true, callMode: 'team_api' });

    // Org-shared API-only runner serves any member with team_api
    const orgRunner = makeNode({
      id: 'nod_01J0000000000000000000000R',
      ownerMemberId: 'mem_ADMIN',
      teamIds: [],
      enabledCallModes: ['team_api'],
    });
    const charlieSel = selectNodeForExecution({
      request: makeRequest({ triggerMemberId: 'mem_CHARLIE', teamId: 'tea_BETA' }),
      nodes: [orgRunner],
      concurrency: { orgActiveRuns: 0, activeRunsByTeam: {} },
      now: NOW,
    });
    expect(charlieSel).toMatchObject({ dispatched: true, callMode: 'team_api', node: { id: orgRunner.id } });

    // Credential isolation guard rejects forbidden keys and host credential paths
    expect(() => assertNoLocalCredentialFields({ name: 'alice-mac', executors: [{ executor: 'agy' }] })).not.toThrow();
    expect(() => assertNoLocalCredentialFields({ claudeCredentials: 'secret' })).toThrowError(
      expect.objectContaining({ code: ErrorCodes.FORBIDDEN }),
    );
    expect(() => assertNoLocalCredentialFields({ args: ['--creds', '~/.claude/credentials.json'] })).toThrowError(
      expect.objectContaining({ code: ErrorCodes.FORBIDDEN }),
    );
    expect(() => assertNoLocalCredentialFields({ env: { PATH_REF: '/Users/alice/.codex/auth.json' } })).toThrowError(
      expect.objectContaining({ code: ErrorCodes.FORBIDDEN }),
    );
    expect(() => assertNoLocalCredentialFields({ nested: { path: '~/.gemini/oauth_creds.json' } })).toThrowError(
      expect.objectContaining({ code: ErrorCodes.FORBIDDEN }),
    );
  });

  it('TC-DSP-003 falls back to team_api when personal quota is in cooldown and allowApiFallback=true, or queues quota_exhausted when disabled', () => {
    const cooledNode = makeNode({
      ownerMemberId: 'mem_ALICE',
      personalQuotaCooldownUntil: FUTURE,
      enabledCallModes: ['personal_subscription', 'team_api'],
    });

    // allowApiFallback=true -> automatic downgrade to team_api
    const fallbackSel = selectNodeForExecution({
      request: makeRequest({
        triggerMemberId: 'mem_ALICE',
        template: makeTemplate({ callModePreference: 'personal_first', allowApiFallback: true }),
      }),
      nodes: [cooledNode],
      concurrency: { orgActiveRuns: 0, activeRunsByTeam: {} },
      now: NOW,
    });
    expect(fallbackSel).toMatchObject({ dispatched: true, callMode: 'team_api' });

    // allowApiFallback=false -> queued with quota_exhausted
    const blockedSel = selectNodeForExecution({
      request: makeRequest({
        triggerMemberId: 'mem_ALICE',
        template: makeTemplate({ callModePreference: 'personal_first', allowApiFallback: false }),
      }),
      nodes: [cooledNode],
      concurrency: { orgActiveRuns: 0, activeRunsByTeam: {} },
      now: NOW,
    });
    expect(blockedSel).toMatchObject({ dispatched: false, queueReason: 'quota_exhausted' });

    // Once cooldown expires (PAST), personal_subscription resumes automatically
    const recoveredNode = makeNode({
      ownerMemberId: 'mem_ALICE',
      personalQuotaCooldownUntil: PAST,
    });
    const recoveredSel = selectNodeForExecution({
      request: makeRequest({
        triggerMemberId: 'mem_ALICE',
        template: makeTemplate({ callModePreference: 'personal_first', allowApiFallback: false }),
      }),
      nodes: [recoveredNode],
      concurrency: { orgActiveRuns: 0, activeRunsByTeam: {} },
      now: NOW,
    });
    expect(recoveredSel).toMatchObject({ dispatched: true, callMode: 'personal_subscription' });

    // Missing executor or owner node without team_api when not logged in
    const missingExecNode = makeNode({
      ownerMemberId: 'mem_ALICE',
      executors: [{ executor: 'codex', version: '0.174.0', personalSubscriptionLoggedIn: false }],
      enabledCallModes: ['personal_subscription'],
    });
    expect(resolveCallModeForNode(missingExecNode, makeRequest({ executorKey: 'agy' }), NOW)).toEqual({
      eligible: false,
      reason: 'missing_executor',
    });
    expect(
      resolveCallModeForNode(missingExecNode, makeRequest({ executorKey: 'codex', triggerMemberId: 'mem_ALICE' }), NOW),
    ).toEqual({
      eligible: false,
      reason: 'no_team_api',
    });
  });

  it('TC-ENVIRONMENT-004 enforces node/team/org concurrency limits, diagnostics, ranking, and fair cross-team round-robin', () => {
    const ownerNode = makeNode({
      id: 'nod_01J00000000000000000000001',
      ownerMemberId: 'mem_ALICE',
      teamIds: ['tea_ALPHA'],
      maxConcurrency: 2,
      activeRuns: 1,
      cachedRepos: [],
    });
    const sharedCachedNode = makeNode({
      id: 'nod_01J00000000000000000000002',
      ownerMemberId: 'mem_LEAD',
      teamIds: ['tea_ALPHA'],
      maxConcurrency: 4,
      activeRuns: 0,
      cachedRepos: ['acme/web'],
    });
    const sharedUncachedNode = makeNode({
      id: 'nod_01J00000000000000000000003',
      ownerMemberId: 'mem_LEAD2',
      teamIds: ['tea_ALPHA'],
      maxConcurrency: 4,
      activeRuns: 0,
      cachedRepos: [],
    });

    // Ranking: owner's own machine beats team-shared machine
    const selOwner = selectNodeForExecution({
      request: makeRequest({ triggerMemberId: 'mem_ALICE', teamId: 'tea_ALPHA', repoFullName: 'acme/web' }),
      nodes: [sharedUncachedNode, sharedCachedNode, ownerNode],
      concurrency: { orgActiveRuns: 1, activeRunsByTeam: { tea_ALPHA: 1 } },
      now: NOW,
    });
    expect(selOwner).toMatchObject({ dispatched: true, node: { id: ownerNode.id }, callMode: 'personal_subscription' });

    // Ranking for Bob: team-shared cached repo beats uncached repo
    const selBob = selectNodeForExecution({
      request: makeRequest({ triggerMemberId: 'mem_BOB', teamId: 'tea_ALPHA', repoFullName: 'acme/web' }),
      nodes: [sharedUncachedNode, sharedCachedNode],
      concurrency: { orgActiveRuns: 0, activeRunsByTeam: {} },
      now: NOW,
    });
    expect(selBob).toMatchObject({ dispatched: true, node: { id: sharedCachedNode.id }, callMode: 'team_api' });

    // Ranking tie-break by load ratio when cache status is equal
    const busyShared = makeNode({
      id: 'nod_01J00000000000000000000004',
      ownerMemberId: 'mem_LEAD3',
      teamIds: ['tea_ALPHA'],
      maxConcurrency: 4,
      activeRuns: 3,
      cachedRepos: ['acme/web'],
    });
    const idleShared = makeNode({
      id: 'nod_01J00000000000000000000005',
      ownerMemberId: 'mem_LEAD4',
      teamIds: ['tea_ALPHA'],
      maxConcurrency: 4,
      activeRuns: 1,
      cachedRepos: ['acme/web'],
    });
    const selLeastBusy = selectNodeForExecution({
      request: makeRequest({ triggerMemberId: 'mem_BOB', teamId: 'tea_ALPHA', repoFullName: 'acme/web' }),
      nodes: [busyShared, idleShared],
      concurrency: { orgActiveRuns: 4, activeRunsByTeam: { tea_ALPHA: 4 } },
      limits: { teamMaxConcurrency: 10, orgMaxConcurrency: 20 },
      now: NOW,
    });
    expect(selLeastBusy).toMatchObject({ dispatched: true, node: { id: idleShared.id } });

    // Queue reasons: budget_hold, no_matching_labels, org concurrency_full, team concurrency_full, node concurrency_full
    expect(
      selectNodeForExecution({
        request: makeRequest({ budgetHold: true }),
        nodes: [ownerNode],
        concurrency: { orgActiveRuns: 0, activeRunsByTeam: {} },
        now: NOW,
      }),
    ).toMatchObject({ dispatched: false, queueReason: 'budget_hold' });

    expect(
      selectNodeForExecution({
        request: makeRequest({
          triggerMemberId: 'mem_ALICE',
          template: makeTemplate({ requiredLabels: { gpu: 'h100' } }),
        }),
        nodes: [ownerNode],
        concurrency: { orgActiveRuns: 0, activeRunsByTeam: {} },
        now: NOW,
      }),
    ).toMatchObject({ dispatched: false, queueReason: 'no_matching_labels' });

    expect(
      selectNodeForExecution({
        request: makeRequest({ triggerMemberId: 'mem_ALICE', teamId: 'tea_ALPHA' }),
        nodes: [ownerNode],
        concurrency: { orgActiveRuns: 16, activeRunsByTeam: { tea_ALPHA: 1 } },
        limits: { teamMaxConcurrency: 4, orgMaxConcurrency: 16 },
        now: NOW,
      }),
    ).toMatchObject({ dispatched: false, queueReason: 'concurrency_full' });

    expect(
      selectNodeForExecution({
        request: makeRequest({ triggerMemberId: 'mem_ALICE', teamId: 'tea_ALPHA' }),
        nodes: [ownerNode],
        concurrency: { orgActiveRuns: 4, activeRunsByTeam: { tea_ALPHA: 4 } },
        limits: { teamMaxConcurrency: 4, orgMaxConcurrency: 16 },
        now: NOW,
      }),
    ).toMatchObject({ dispatched: false, queueReason: 'concurrency_full' });

    const fullNode = makeNode({ ownerMemberId: 'mem_ALICE', maxConcurrency: 2, activeRuns: 2 });
    expect(
      selectNodeForExecution({
        request: makeRequest({ triggerMemberId: 'mem_ALICE', teamId: 'tea_ALPHA' }),
        nodes: [fullNode],
        concurrency: { orgActiveRuns: 2, activeRunsByTeam: { tea_ALPHA: 2 } },
        limits: { teamMaxConcurrency: 4, orgMaxConcurrency: 16 },
        now: NOW,
      }),
    ).toMatchObject({ dispatched: false, queueReason: 'concurrency_full' });

    // Fair cross-team round-robin + (priority DESC, createdAt ASC) within each team
    expect(orderQueuedRequestsRoundRobin([])).toEqual({ ordered: [], nextTeamCursor: undefined });

    const queued = [
      makeRequest({ workId: 'wrk_A_low', teamId: 'tea_A', priority: 1, createdAt: '2026-12-08T10:00:00Z' }),
      makeRequest({ workId: 'wrk_A_high_2', teamId: 'tea_A', priority: 10, createdAt: '2026-12-08T10:05:00Z' }),
      makeRequest({ workId: 'wrk_A_high_1', teamId: 'tea_A', priority: 10, createdAt: '2026-12-08T10:01:00Z' }),
      makeRequest({ workId: 'wrk_B_1', teamId: 'tea_B', priority: 5, createdAt: '2026-12-08T10:02:00Z' }),
      makeRequest({ workId: 'wrk_B_2', teamId: 'tea_B', priority: 2, createdAt: '2026-12-08T10:03:00Z' }),
    ];

    const round1 = orderQueuedRequestsRoundRobin(queued);
    expect(round1.ordered.map((r) => r.workId)).toEqual([
      'wrk_A_high_1',
      'wrk_B_1',
      'wrk_A_high_2',
      'wrk_B_2',
      'wrk_A_low',
    ]);

    // Rotating cursor starting after tea_A serves tea_B first
    const round2 = orderQueuedRequestsRoundRobin(queued, 'tea_A');
    expect(round2.ordered.map((r) => r.workId)).toEqual([
      'wrk_B_1',
      'wrk_A_high_1',
      'wrk_B_2',
      'wrk_A_high_2',
      'wrk_A_low',
    ]);
  });
});

it.each(['auth_required', 'cooldown'] as const)('skips %s only for the affected owner and executor', (availability) => {
  const node = makeNode();
  const blocked = makeNode({
    executors: node.executors.map((e) =>
      e.executor === 'claude-code' ? { ...e, availability, cooldownUntil: FUTURE } : e,
    ),
  });
  const dispatch = (
    nodes: ExecutionNodeRecord[],
    request = makeRequest({ requestedCallMode: 'personal_subscription' }),
  ) => selectNodeForExecution({ nodes, request, now: NOW, concurrency: { orgActiveRuns: 0, activeRunsByTeam: {} } });
  expect(dispatch([blocked])).toMatchObject({
    dispatched: false,
    queueReason: availability === 'cooldown' ? 'quota_exhausted' : 'no_online_node',
  });
  expect(dispatch([blocked, makeNode({ id: 'other', ownerMemberId: 'bob' })])).toMatchObject({ dispatched: false });
  expect(dispatch([blocked, makeNode({ id: 'mine' })])).toMatchObject({
    dispatched: true,
    node: { id: 'mine' },
    callMode: 'personal_subscription',
  });
  expect(
    dispatch([blocked], makeRequest({ executorKey: 'codex', requestedCallMode: 'personal_subscription' })),
  ).toMatchObject({ dispatched: true });
  expect(dispatch([blocked], makeRequest({ requestedCallMode: 'team_api' }))).toMatchObject({
    dispatched: true,
    callMode: 'team_api',
  });
  if (availability === 'cooldown')
    expect(
      dispatch([{ ...blocked, executors: blocked.executors.map((e) => ({ ...e, cooldownUntil: PAST })) }]),
    ).toMatchObject({ dispatched: true });
});

it('prefers matching labels without excluding fallback nodes and holds only team API calls', () => {
  const opts = {
    nodes: [
      makeNode({ id: 'a' }),
      makeNode({ id: 'b', labels: { os: 'macos', gpu: 'true' } }),
      makeNode({ id: '0', labels: { os: 'linux', gpu: 'true' } }),
    ],
    concurrency: { orgActiveRuns: 0, activeRunsByTeam: {} },
    now: NOW,
    preferredNodeLabels: ['gpu'],
  };
  const request = makeRequest({ requestedCallMode: 'team_api' });
  const mixed = {
    ...opts,
    nodes: [makeNode({ id: 'a', enabledCallModes: ['team_api'] }), makeNode({ id: 'b' })],
    request: makeRequest(),
  };
  expect(selectNodeForExecution(mixed)).toMatchObject({ node: { id: 'a' }, callMode: 'team_api' });
  expect(selectNodeForExecution({ ...mixed, teamApiBudgetHold: true })).toMatchObject({
    node: { id: 'b' },
    callMode: 'personal_subscription',
  });
  expect(selectNodeForExecution({ ...opts, request })).toMatchObject({ dispatched: true, node: { id: 'b' } });
  expect(selectNodeForExecution({ ...opts, request, preferredNodeLabels: ['missing'] })).toMatchObject({
    dispatched: true,
    node: { id: 'a' },
  });
  expect(selectNodeForExecution({ ...opts, request, teamApiBudgetHold: true })).toMatchObject({
    dispatched: false,
    queueReason: 'budget_hold',
  });
  expect(
    selectNodeForExecution({
      ...opts,
      request: makeRequest({ requestedCallMode: 'personal_subscription' }),
      teamApiBudgetHold: true,
    }),
  ).toMatchObject({ dispatched: true, callMode: 'personal_subscription' });
});
