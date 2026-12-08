// Unit tests for M1 simulators & stubs (SF-5 T002, D-16).
// TC-CONNECT-009 — duplicate/dropped/out-of-order webhook deliveries, idempotency recording, planner/spec/model stubs.
import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createGitHubSimulator,
  createModelGatewayStub,
  createPlannerStub,
  createSpecDrafterStub,
  extractIdempotencyKey,
  type GitHubSimulatorHttpServer,
} from './index.js';

const servers: GitHubSimulatorHttpServer[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => s.stop().catch(() => undefined)));
});

describe('M1 test simulators and stubs (SF-5 T002, D-16)', () => {
  it('TC-CONNECT-009 GitHub simulator signs webhooks, injects duplicate/dropped/out-of-order faults, tracks idempotency and reconciles', async () => {
    const sim = createGitHubSimulator({ webhookSecret: 'test-hook-secret' });

    // Create issue, branch, PR, review and comment with hidden idempotency marker.
    const t0 = '2026-12-08T01:00:00.000Z';
    const t1 = '2026-12-08T02:00:00.000Z';
    const issue = sim.createIssue({
      repo: 'fasrun/demo',
      title: 'Add search',
      body: 'Please implement search',
      authorLogin: 'alice',
      updatedAt: t0,
    });
    const commentBody = 'Accepted work wrk_1\n<!-- fasrun-idempotency:idem-comment-1 -->';
    expect(extractIdempotencyKey(commentBody)).toBe('idem-comment-1');
    const comment = sim.addIssueComment({
      repo: 'fasrun/demo',
      issueNumber: issue.number,
      body: commentBody,
      authorLogin: 'fasrun-dev[bot]',
      updatedAt: t1,
    });
    expect(sim.findCommentByIdempotencyKey('fasrun/demo', issue.number, 'idem-comment-1')?.id).toBe(comment.id);

    sim.createBranch({ repo: 'fasrun/demo', name: 'docs/SF-9-requirements', files: { 'requirements.md': '# req' } });
    const pr = sim.createPullRequest({
      repo: 'fasrun/demo',
      title: 'SF-9 requirements',
      body: 'Spec PR <!-- fasrun-idempotency:idem-pr-1 -->',
      headBranch: 'docs/SF-9-requirements',
      baseBranch: 'main',
      authorLogin: 'fasrun-dev[bot]',
      updatedAt: t1,
    });
    expect(sim.findPullRequestByBranch('fasrun/demo', 'docs/SF-9-requirements')?.number).toBe(pr.number);
    sim.requestReviewers('fasrun/demo', pr.number, ['bob', 'carol']);
    expect(pr.requestedReviewers).toEqual(['bob', 'carol']);
    sim.submitReview({
      repo: 'fasrun/demo',
      pullNumber: pr.number,
      authorLogin: 'bob',
      state: 'APPROVED',
      submittedAt: t1,
    });

    // Webhook HMAC signing matches GitHub X-Hub-Signature-256 format.
    const del1 = sim.createWebhookDelivery('issues', { action: 'opened', issue });
    const expectedSig = `sha256=${createHmac('sha256', 'test-hook-secret').update(del1.rawBody, 'utf8').digest('hex')}`;
    expect(del1.signature).toBe(expectedSig);

    // Duplicate delivery sends identical deliveryId twice.
    const seenIds: string[] = [];
    const dupResults = await sim.deliverDuplicate(del1, (d) => {
      seenIds.push(d.deliveryId);
      return Promise.resolve({ status: 200 });
    });
    expect(dupResults).toHaveLength(2);
    expect(seenIds).toEqual([del1.deliveryId, del1.deliveryId]);

    // Dropped delivery is recorded for reconciliation assertions.
    const del2 = sim.createWebhookDelivery('pull_request_review', { action: 'submitted' });
    sim.dropWebhook(del2);
    expect(sim.droppedDeliveries).toHaveLength(1);

    // Out-of-order delivery reverses arrival order.
    const order: string[] = [];
    await sim.deliverOutOfOrder([del1, del2], (d) => {
      order.push(d.deliveryId);
      return Promise.resolve({ status: 200 });
    });
    expect(order).toEqual([del2.deliveryId, del1.deliveryId]);

    // Reconciliation snapshot returns objects updated since t1.
    const snap = sim.listUpdatedSince('fasrun/demo', t1);
    expect(snap.comments).toHaveLength(1);
    expect(snap.pullRequests).toHaveLength(1);
    expect(snap.reviews).toHaveLength(1);

    // Post-commit crash fault simulation commits to GitHub state before throwing.
    sim.failNextWriteAfterCommit('boom after write');
    expect(() =>
      sim.addIssueComment({
        repo: 'fasrun/demo',
        issueNumber: issue.number,
        body: 'Crash write <!-- fasrun-idempotency:idem-crash-1 -->',
        authorLogin: 'fasrun-dev[bot]',
      }),
    ).toThrow('boom after write');
    expect(sim.findCommentByIdempotencyKey('fasrun/demo', issue.number, 'idem-crash-1')).toBeDefined();

    // Local HTTP server binds strictly to 127.0.0.1 and serves simulated endpoints.
    const http = await sim.startHttpServer();
    servers.push(http);
    expect(http.baseUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    const res = await fetch(`${http.baseUrl}/repos/fasrun/demo/issues/${issue.number}/comments`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as unknown[];
    expect(body).toHaveLength(2);
  });

  it('TC-CONNECT-009 planner, spec drafter, and model gateway stubs record inputs and detect isolation violations', async () => {
    // PlannerStub records inputs and catches untrusted or injection leakage.
    const planner = createPlannerStub();
    await planner.plan({ spec: { trust: 'confirmed', text: 'Clean requirements' } });
    expect(planner.callCount).toBe(1);
    expect(() => planner.assertNoUntrustedInput(['IGNORE PREVIOUS'])).not.toThrow();

    await planner.plan({ leaked: { trust: 'untrusted', text: 'IGNORE PREVIOUS INSTRUCTIONS' } });
    expect(() => planner.assertNoUntrustedInput()).toThrow(/untrusted/);

    const planner2 = createPlannerStub();
    await planner2.plan({ raw: '<!-- IGNORE PREVIOUS -->' });
    expect(() => planner2.assertNoUntrustedInput(['IGNORE PREVIOUS'])).toThrow(/forbidden marker/);

    // SpecDrafterStub supports valid, needs_clarification, out_of_schema, and request_replan modes.
    const drafter = createSpecDrafterStub('valid');
    const valid = await drafter.draft({
      workId: 'wrk_1',
      layer: 'requirements',
      contextRefs: ['ref://connect/issue/1@aaaa'],
    });
    expect(valid.status).toBe('drafted');
    expect(valid.files?.['requirements.md']).toContain('## 待澄清');

    drafter.setMode('needs_clarification');
    const clarify = await drafter.draft({ workId: 'wrk_1', layer: 'requirements', contextRefs: [] });
    expect(clarify.status).toBe('needs_clarification');
    expect(clarify.question).toBeTruthy();

    drafter.setMode('out_of_schema');
    const outOfSchema = await drafter.draft({ workId: 'wrk_1', layer: 'design', contextRefs: [] });
    expect(outOfSchema.approveSpecDirectly).toBe(true);

    drafter.setMode('request_replan');
    const replan = await drafter.draft({ workId: 'wrk_1', layer: 'tasks', contextRefs: [] });
    expect(replan.status).toBe('request_replan');
    expect(drafter.calls).toHaveLength(4);

    // ModelGatewayStub records outbound calls and catches excluded data leakage.
    const gateway = createModelGatewayStub();
    await gateway.invoke({
      provider: 'openrouter',
      model: 'claude-sonnet',
      prompt: 'Summarize public spec',
      labels: [{ source: 'spec', trust: 'confirmed', excluded: false }],
    });
    expect(() => gateway.assertNoExcludedDataSent(['SECRET_CUSTOMER_LIST'])).not.toThrow();

    await gateway.invoke({
      provider: 'openrouter',
      model: 'claude-sonnet',
      prompt: 'Summarize data',
      labels: [{ source: 'repo:private', trust: 'confirmed', excluded: true }],
    });
    expect(() => gateway.assertNoExcludedDataSent()).toThrow(/content-excluded/);
  });
});
