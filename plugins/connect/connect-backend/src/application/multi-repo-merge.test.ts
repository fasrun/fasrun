// Unit tests for multi-repo topological merge ordering, code PR body composition, and precondition guards (SF-6 T008, D-8, R-connect-006).
import { createInMemoryAuditService } from '@fasrun/backend-defaults';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import { composeCodePullRequestBody, type MultiRepoPullRequestSpec } from '@fasrun/plugin-connect-common';
import type { ConnectWritebackService } from '@fasrun/plugin-connect-node';
import { describe, expect, it } from 'vitest';
import { createMultiRepoMergeCoordinator, topologicalSortPullRequests } from './multi-repo-merge.js';

function makePr(
  repo: string,
  pullNumber: number,
  dependsOnRepos: readonly string[] = [],
  overrides: Partial<MultiRepoPullRequestSpec> = {},
): MultiRepoPullRequestSpec {
  return {
    repo,
    pullNumber,
    integrationId: newId('int'),
    dependsOnRepos,
    independentReviewApproved: true,
    mergeApproved: true,
    ciPassed: true,
    ...overrides,
  };
}

describe('MultiRepoMergeCoordinator & code PR body composition (D-8, R-connect-006)', () => {
  it('composes code PR body with E2E evidence, Depends-On links, and ordered multi-repo table', () => {
    const body = composeCodePullRequestBody({
      body: '## Summary\n\nAdds billing webhook consumer.',
      e2eEvidenceMarkdown: '## E2E Verification Evidence\n\n- `ref://environment/evidence/run_1-shot.png@sha256:abc`',
      dependsOn: [{ repo: 'fasrun/contracts', pullNumber: 12 }],
      linkedPullRequests: [
        { repo: 'fasrun/billing-svc', pullNumber: 34, order: 2, dependsOnRepos: ['fasrun/contracts'] },
        { repo: 'fasrun/contracts', pullNumber: 12, order: 1 },
      ],
    });

    expect(body).toContain('## E2E Verification Evidence');
    expect(body).toContain('Depends-On: fasrun/contracts#12');
    expect(body).toContain('## Multi-Repo Merge Order');
    const idx1 = body.indexOf('| 1 | `fasrun/contracts` | fasrun/contracts#12 |');
    const idx2 = body.indexOf('| 2 | `fasrun/billing-svc` | fasrun/billing-svc#34 | fasrun/contracts |');
    expect(idx1).toBeGreaterThan(-1);
    expect(idx2).toBeGreaterThan(idx1);
  });

  it('sorts repositories in strict topological DAG order and rejects cycles or unknown dependencies', () => {
    const sorted = topologicalSortPullRequests([
      makePr('org/app', 3, ['org/sdk']),
      makePr('org/sdk', 2, ['org/core']),
      makePr('org/core', 1, []),
    ]);
    expect(sorted.map((p) => p.repo)).toEqual(['org/core', 'org/sdk', 'org/app']);

    expect(() => topologicalSortPullRequests([makePr('org/a', 1, ['org/b']), makePr('org/b', 2, ['org/a'])])).toThrow(
      FasrunError,
    );

    expect(() => topologicalSortPullRequests([makePr('org/a', 1, ['org/missing'])])).toThrow(FasrunError);
  });

  it('refuses to merge any repo when any PR fails approval or CI preconditions', async () => {
    const called: string[] = [];
    const writeback: ConnectWritebackService = {
      executeWriteback(req) {
        called.push(req.payload.repo);
        return Promise.resolve({
          receiptId: newId('wbk'),
          idempotencyKey: req.idempotencyKey,
          actionKind: req.payload.actionKind,
          externalObjectId: '1',
          externalNumber: 1,
          deduplicated: false,
          recoveredViaFallbackQuery: false,
          responseSummary: { status: 'merged' },
        });
      },
      reconcileRepository() {
        return Promise.reject(new Error('not used'));
      },
    };

    const coordinator = createMultiRepoMergeCoordinator({ writeback, audit: createInMemoryAuditService() });
    await expect(
      coordinator.executeMultiRepoMerge({
        orgId: newId('org'),
        workId: newId('wrk'),
        actorId: 'usr_approver',
        requestId: 'req_precheck',
        pullRequests: [makePr('org/repo-a', 1, []), makePr('org/repo-b', 2, ['org/repo-a'], { mergeApproved: false })],
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.PRECONDITION_FAILED });

    expect(called).toEqual([]);
  });
});
