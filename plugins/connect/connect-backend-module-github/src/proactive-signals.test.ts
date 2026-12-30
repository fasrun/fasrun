import { it, expect } from 'vitest';
import { normalizeGitHubWebhookPayload as parse } from './webhook.js';
const repository = { full_name: 'org/api', default_branch: 'main' };
it.each([
  ['dependabot_alert', 'reintroduced', 'dependabot'],
  ['code_scanning_alert', 'reopened_by_user', 'code_scanning'],
])('normalizes %s without synthesizing an issue', (type, action, key) => {
  const result = parse(type, {
    repository,
    action,
    alert: { number: 3, rule: { security_severity_level: 'high' }, security_advisory: { severity: 'high' } },
  });
  expect(result.workItem).toBeUndefined();
  expect(result.payloadSummary).toMatchObject({
    proactiveSignal: true,
    severity: 'high',
    fingerprint: key + ':org/api:3',
  });
});
it.each(['workflow_run', 'check_run'])('accepts only failed default branch %s', (type) => {
  const run = (branch: string, conclusion = 'failure') =>
    parse(type, {
      action: 'completed',
      repository,
      [type]: {
        head_branch: branch,
        name: 'build',
        conclusion,
        event: 'push',
        head_repository: repository,
        pull_requests: [],
        check_suite: { pull_requests: [] },
      },
    }).payloadSummary;
  expect(run('main')).toMatchObject({ fingerprint: 'ci:org/api:main:build', proactiveSignal: true });
  expect(run('fasrun/WRK-12').proactiveSignal).toBeUndefined();
  expect(run('main', 'success').proactiveSignal).toBeUndefined();
});

it.each([
  ['check_run', { pull_requests: [{ number: 1 }] }],
  ['check_run', { check_suite: { pull_requests: [{ number: 1 }] } }],
  ['workflow_run', { event: 'pull_request' }],
  ['workflow_run', { event: 'push', pull_requests: [{ number: 1 }] }],
  ['workflow_run', { head_repository: { full_name: 'fork/api' } }],
  ['workflow_run', { head_repository: undefined }],
])('rejects PR or unverified default branch %s', (type, patch) => {
  const run = {
    head_branch: 'main',
    conclusion: 'failure',
    event: 'push',
    head_repository: repository,
    pull_requests: [],
    ...patch,
  };
  expect(parse(type, { action: 'completed', repository, [type]: run }).payloadSummary.proactiveSignal).toBeUndefined();
});
