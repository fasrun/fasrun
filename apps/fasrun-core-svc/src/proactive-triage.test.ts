import { expect, it } from 'vitest';
import { diagnoseProactive } from './proactive-triage.js';

const input: Parameters<typeof diagnoseProactive>[0] = {
  orgId: 'org',
  teamId: 'team',
  repo: 'app/api',
  title: 'Payment worker timed out',
  sourceSystem: 'alert',
  requestId: 'req',
  signal: new AbortController().signal,
  fingerprint: 'new',
  confidence: 'high',
  processTemplateId: null,
};
const completed = {
  workId: '1',
  workKey: 'WRK-1',
  title: 'Payment worker times out',
  sameFingerprint: false,
  status: 'completed',
};

it('keeps completed similar work as context and uses the predicted workflow price', async () => {
  const result = await diagnoseProactive(input, [completed], {
    steps: [{ estimatedCostCents: 80 }, { estimatedCostCents: 45 }],
  });
  expect(result).toMatchObject({
    confidence: 'high',
    estimatedCostUsd: 1.25,
    readOnly: true,
    codeModified: false,
    duplicateCandidates: [{ workId: '1', status: 'completed' }],
  });
});
it('puts active fingerprint matches first and limits candidate disclosure to three', async () => {
  const history = [1, 2, 3, 4].map((id) => ({ ...completed, workId: String(id) }));
  history.push({ ...completed, workId: '5', title: 'Other title', sameFingerprint: true, status: 'executing' });
  const result = await diagnoseProactive(input, history);
  expect(result.confidence).toBe('low');
  expect(result.duplicateCandidates.map((c) => c.workId)).toEqual(['5', '1', '2']);
});

it('does not collapse distinct issue numbers in similar redacted titles unless fingerprints agree', async () => {
  const other = { ...completed, title: '入站 503 token=[redacted]', status: 'executing' };
  const event = { ...input, title: '入站 504 token=[redacted]' };
  expect((await diagnoseProactive(event, [other])).duplicateCandidates).toEqual([]);
  expect((await diagnoseProactive(event, [{ ...other, sameFingerprint: true }])).confidence).toBe('low');
});

it.each(['cancelled', 'failed'])('does not lower confidence for a %s match', async (status) => {
  const result = await diagnoseProactive(input, [{ ...completed, sameFingerprint: true, status }]);
  expect(result.confidence).toBe('high');
});
it('rejects an already cancelled diagnosis before any source lookup', async () => {
  const signal = AbortSignal.abort(new Error('cancelled'));
  await expect(diagnoseProactive({ ...input, signal }, [])).rejects.toThrow('cancelled');
});
