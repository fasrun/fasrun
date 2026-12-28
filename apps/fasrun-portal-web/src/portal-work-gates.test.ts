import { expect, it } from 'vitest';
import { WORK_STATUS_META } from '@fasrun/ui';
import { gateStatus, statusOf } from './web/TenantHome.js';
import type { Work } from './web/api/portal-api.js';

it('shows approval status to observers without a personal pending todo', () => {
  const work = { status: 'waiting_human_gate', progress: { gateKind: 'merge_approval' } } as Work;
  expect(WORK_STATUS_META[gateStatus(work)!].label).toBe('待合并');
  expect(gateStatus({ ...work, progress: { ...work.progress!, mergeQueued: true } }, 'waiting_input')).toBe(
    'merge_queued',
  );
  expect(gateStatus({ ...work, progress: { ...work.progress!, gateKind: 'spec_review' } })).toBe('spec_review');
  expect(gateStatus({ ...work, progress: { ...work.progress!, gateKind: 'acceptance' } })).toBe('pending_acceptance');
  expect(statusOf('waiting_human_gate')).not.toBe('waiting_input');
});
