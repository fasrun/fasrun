import { requiresPrApproval, nextRepair, type RepairTarget } from './work-delivery.js';
import { createDataRefService } from '@fasrun/backend-defaults';
import { expect, it, vi } from 'vitest';
import {
  gateProgress,
  attemptDelivery,
  readSpecBodies,
  referencedContext,
  reviewContext,
  runDelivery,
  sandboxLabel,
} from './work-context.js';

it('only recovers audited immutable spec content for the same work after restart', async () => {
  const actor = { orgId: 'org', actorId: 'viewer', requestId: 'req', authorizationRecordId: 'auth' };
  const key = 'objects/ab/cd/' + 'a'.repeat(64);
  const bytes = Buffer.from(
    '规格\npassword=never-show\n<untrusted_data source="chat" trust="untrusted">\nprivate conversation\n</untrusted_data>\n' +
      'x'.repeat(66000),
  );
  const storage = {
    get: vi.fn(() => Promise.resolve(bytes)),
    put: () => Promise.resolve(),
    putImmutable: () => Promise.resolve({ key, sha256: 'a'.repeat(64), sizeBytes: bytes.byteLength }),
  };
  const audit = { record: vi.fn(() => Promise.resolve()) };
  const refs = createDataRefService({ fileStorage: storage, audit });
  const data = await refs.write!({
    orgId: 'org',
    plugin: 'spec',
    kind: 'design',
    labels: { trust: 'untrusted', source: 'work' },
    content: bytes,
    createdBy: 'author',
  });
  const layer = { orgId: 'org', workId: 'work', id: 'design', layer: 'design' as const, contentDataRef: data.ref };
  const step = { orgId: 'org', workId: 'work', metadata: { specKeys: { [data.ref]: key } } };
  const fresh = createDataRefService({ fileStorage: storage, audit });
  const read = (service: typeof refs) => readSpecBodies('work', [layer], [step], actor, service, storage, audit);
  const live = await read(refs);
  expect(live.get('design')).toHaveLength(65536);
  expect(live.get('design')).not.toMatch(/never-show|private conversation/);
  expect(await read(fresh)).toEqual(live);
  expect(audit.record).toHaveBeenCalledTimes(2);
  expect(audit.record).toHaveBeenLastCalledWith(actor, 'data_ref.read', {
    authorizationRecordId: 'auth',
    ref: data.ref,
    trust: 'untrusted',
  });
  expect((await readSpecBodies('other', [layer], [step], actor, fresh, storage, audit)).size).toBe(0);
  expect(
    (await readSpecBodies('work', [layer], [step], { ...actor, orgId: 'foreign' }, fresh, storage, audit)).size,
  ).toBe(0);
  storage.get.mockResolvedValueOnce(Buffer.from('changed'));
  expect((await read(fresh)).size).toBe(0);
  expect(audit.record).toHaveBeenCalledTimes(2);
});

it('restricts display metadata to the referenced IDs, policy labels and safe run fields', () => {
  const context = referencedContext(
    [{ referencedSpecs: ['R-test-001', 'untrusted'], referencedGuidelines: ['g'] }],
    [
      { id: 'g', title: '命名规范' },
      { id: 'other', title: '不相关' },
    ],
    'version: 1\nspec_first: true\nprotected_paths:\n  - src/**\n',
  );
  expect(context).toEqual({
    referencedGuidelines: ['命名规范'],
    referencedSpecs: ['R-test-001'],
    fasfileConstraints: ['Spec-First', 'Protected Paths Guard'],
  });
  expect(sandboxLabel('linux_bubblewrap')).toBe('Linux Bubblewrap');
  expect(sandboxLabel('secret')).toBeUndefined();
  const delivery = { commitSha: '1234567', diffStat: '1 insertion(+)', changedFiles: ['src/index.ts'] };
  expect(runDelivery({ ...delivery, bundleRef: 'hidden', token: 'hidden' })).toEqual(delivery);
});

it('shows legacy commits only for the matching attempt and respects retry resets', () => {
  const old = { runId: 'first', commitSha: 'abc1234' };
  expect(attemptDelivery(old, 'first')).toEqual({ commitSha: 'abc1234', changedFiles: [], diffStat: '' });
  expect(attemptDelivery(old, 'other')).toBeUndefined();
  expect(attemptDelivery({ ...old, delivery: null, runId: 'second' }, 'second')).toBeUndefined();
  expect(attemptDelivery({ ...old, commitSha: 'invalid' }, 'first')).toBeUndefined();
});

it('retries a blocked review against the same PR head with bounded, untrusted diagnostics', () => {
  const original: RepairTarget = {
    prNumber: 17,
    targetBranch: 'fasrun/WRK-17',
    headSha: 'a'.repeat(40),
    attempt: 1,
    taint: 'untrusted',
    diagnostics: Array.from({ length: 12 }, (_, i) => 'previous ' + i),
  };
  const retry = nextRepair(original, 2, '缺少回归测试 password=never-show')!;
  expect(retry).toMatchObject({ ...original, attempt: 2, diagnostics: retry.diagnostics });
  expect(retry.diagnostics).toHaveLength(12);
  expect(retry.diagnostics[0]).toContain('缺少回归测试');
  expect(retry.diagnostics[0]).not.toContain('never-show');
  expect(retry.diagnostics[1]).toBe('previous 0');
  expect(original.attempt).toBe(1);
  expect(nextRepair(retry, 2)).toBeUndefined();
});

it('applies assistant approval restrictions to code PRs and only the matching active spec PR gate', () => {
  const todo = { kind: 'spec_review', gateId: 'spec_review:work:run' };
  const step = {
    status: 'waiting_gate' as const,
    metadata: { gateId: todo.gateId, gateKind: 'awaiting_spec_pr_merge' },
  };
  expect(requiresPrApproval({ kind: 'merge_approval', gateId: 'merge_approval:work:run' }, [])).toBe(true);
  expect(requiresPrApproval(todo, [step])).toBe(true);
  expect(requiresPrApproval(todo, [])).toBe(false);
  expect(requiresPrApproval({ ...todo, gateId: 'spec_review:other:run' }, [step])).toBe(false);
  expect(requiresPrApproval(todo, [{ ...step, status: 'completed' }])).toBe(false);
});

it('resolves the active approval without a personal todo and ignores earlier queued PRs', () => {
  const work = { status: 'waiting_human_gate', phase: 'execution', currentCfvId: 'current' };
  const steps = [
    {
      cfvId: 'previous',
      stepId: 'open_code_pr',
      catalogKey: 'connect.open_code_pr',
      status: 'completed' as const,
      metadata: { pr: { status: 'merge_queued' } },
    },
    {
      cfvId: 'current',
      stepId: 'merge_review_gate',
      catalogKey: 'gate.merge_approval',
      status: 'waiting_gate' as const,
      metadata: {},
    },
  ];
  expect(gateProgress(work, steps)).toEqual({ gateKind: 'merge_approval' });
  expect(gateProgress(work, [], 'waiting_input')).toEqual({ gateKind: 'waiting_input' });
  expect(gateProgress(work, [])).toEqual({ gateKind: 'needs_human' });
  expect(gateProgress({ ...work, status: 'completed' }, steps)).toEqual({});
});

it('keeps sibling PRs from older task rounds exactly once and does not label them as spec layers', () => {
  const pr = {
    kind: 'code',
    taskId: 'T002',
    prNumber: 222,
    prUrl: 'https://github.com/example/app/pull/222',
    status: 'merged',
    reviewers: [],
  };
  const prior = { stepId: 'archive_spec', metadata: { sharedPrs: [pr] } } as unknown as Parameters<
    typeof reviewContext
  >[0][number];
  const layers = [{ layer: 'tasks', prNumber: pr.prNumber, prUrl: pr.prUrl }] as unknown as Parameters<
    typeof reviewContext
  >[1];
  for (const current of [[], [prior]]) {
    const detail = reviewContext(current, layers, undefined, new Map(), undefined, [], [prior]);
    expect(detail.prChain).toMatchObject([{ kind: 'code', taskId: 'T002', prNumber: 222 }]);
  }
});
