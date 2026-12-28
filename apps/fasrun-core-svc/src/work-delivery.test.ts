import { expect, it } from 'vitest';
import { approvalAssignees, queueOutcome } from './work-delivery.js';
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
