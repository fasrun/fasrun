import { expect, it } from 'vitest';
import {
  mergeBlocker,
  mayContinueTask,
  parseSpecTaskChecklist,
  approvalAssignees,
  queueOutcome,
} from './work-delivery.js';
it('routes approval to independent members before a solo admin', () => {
  expect(approvalAssignees('author', { approvers: ['author', 'reviewer'], soloAdmin: undefined })).toEqual([
    'reviewer',
  ]);
  expect(approvalAssignees('author', { approvers: ['author'], soloAdmin: 'author' })).toEqual(['author']);
  expect(approvalAssignees('author', { approvers: ['author'], soloAdmin: undefined })).toEqual([]);
});

it('invalidates queued approval on ejection or head changes and handles older snapshots', () => {
  const pr = { commitSha: 'original', merged: false, state: 'open', checks: [] };
  expect(queueOutcome('original', pr)).toBe('waiting');
  expect(queueOutcome('original', { ...pr, mergeQueued: false })).toBe('dropped');
  expect(queueOutcome('original', { ...pr, checks: [{ name: 'CI', status: 'failed' }] })).toBe('dropped');
  expect(queueOutcome('original', { ...pr, merged: true, state: 'closed' })).toBe('merged');
  expect(queueOutcome('other', { ...pr, merged: true })).toBe('changed');
});

it('counts task IDs outside code samples and rejects ambiguous targets', () => {
  expect(parseSpecTaskChecklist('- [X] T001 编码\r\n~~~md\n- [ ] T999 示例\n~~~\n  - [ ] T002 发布')).toEqual({
    total: 2,
    completed: 1,
    remaining: [{ taskId: 'T002', text: '发布' }],
  });
  expect(() => parseSpecTaskChecklist('- [x] T001 A\n- [ ] T001 B')).toThrow('重复任务');
});

it('restricts delegation to scoped leads and admins without sharing personal subscriptions or self-approving', () => {
  const work = { orgId: 'org', teamId: 'team', triggerMemberId: 'author', callMode: 'team_api' };
  const lead = { scopeType: 'team', scopeRefId: 'team', roleCode: 'team_lead' };
  const admin = { scopeType: 'organization', scopeRefId: 'org', roleCode: 'org_admin' };
  expect(mayContinueTask(work, 'author', [])).toBe(true);
  expect(mayContinueTask(work, 'other', [])).toBe(false);
  expect(mayContinueTask(work, 'other', [{ ...lead, scopeRefId: 'other' }])).toBe(false);
  for (const role of [lead, admin]) {
    expect(mayContinueTask(work, 'delegate', [role])).toBe(true);
    expect(mayContinueTask({ ...work, callMode: 'personal_subscription' }, 'delegate', [role])).toBe(false);
  }
  expect(
    approvalAssignees('author', { approvers: ['author', 'delegate', 'approver'], soloAdmin: undefined }, 'delegate'),
  ).toEqual(['approver']);
});

it('separates CI, changes and required GitHub review from site approval', () => {
  const pr = { state: 'open', merged: false, reviewDecision: null };
  const ok = { changes: false, checks: [{ name: 'lint', status: 'passed' }], independentReviewers: [] };
  expect(mergeBlocker(pr, ok, false)).toBeNull();
  expect(mergeBlocker({ ...pr, state: 'closed' }, ok, false)).toContain('PR 已关闭');
  expect(mergeBlocker(pr, { ...ok, checks: [] }, false)).toContain('暂无检查结果');
  expect(mergeBlocker(pr, { ...ok, checks: [{ name: 'test', status: 'failed' }] }, false)).toBe(
    '存在失败的 CI 检查：test',
  );
  expect(mergeBlocker(pr, { ...ok, checks: [{ name: 'build', status: 'running' }] }, false)).toContain('进行中：build');
  expect(mergeBlocker(pr, { ...ok, changes: true }, false)).toContain('CHANGES_REQUESTED');
  const protectedPr = { ...pr, reviewDecision: 'REVIEW_REQUIRED' as const };
  expect(mergeBlocker(protectedPr, ok, false)).toContain('GitHub 分支保护');
  expect(mergeBlocker(protectedPr, { ...ok, independentReviewers: ['alice'] }, false)).toBeNull();
  expect(mergeBlocker(protectedPr, ok, true)).toBeNull();
});
