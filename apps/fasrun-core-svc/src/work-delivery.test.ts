import { expect, it } from 'vitest';
import { parseSpecTaskChecklist, approvalAssignees, queueOutcome } from './work-delivery.js';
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
