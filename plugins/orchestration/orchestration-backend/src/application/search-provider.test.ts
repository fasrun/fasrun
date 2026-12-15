// Unit test for orchestration SearchProvider (SF-7 T005, D-5, R-entry-005).
import { describe, expect, it } from 'vitest';
import { createOrchestrationSearchProvider } from './search-provider.js';

describe('orchestration SearchProvider (R-entry-005)', () => {
  it('matches work & execution codes and Chinese titles while skipping contentExcluded entries', async () => {
    const provider = createOrchestrationSearchProvider({
      listWorks: () => [
        { id: 'wrk_1', code: 'SF-7', title: '支付对账幂等改造', status: 'executing', teamId: 'tem_1' },
        { id: 'wrk_2', code: 'SF-8', title: '受排除敏感工单', status: 'executing', contentExcluded: true },
      ],
      listExecutions: () => [
        { id: 'run_1', code: 'RUN-701', title: '支付对账步骤执行', status: 'running', teamId: 'tem_1' },
      ],
    });

    const hits = await provider.search({ orgId: 'org_1', principalId: 'mem_1', query: '支付对账', limit: 10 });
    expect(hits.map((h) => h.entityId)).toEqual(['wrk_1', 'run_1']);

    const byCode = await provider.search({
      orgId: 'org_1',
      principalId: 'mem_1',
      query: 'SF-7',
      entityTypes: ['work'],
      limit: 10,
    });
    expect(byCode.map((h) => h.code)).toEqual(['SF-7']);
    expect(await provider.search({ orgId: 'org_1', principalId: 'mem_1', query: '   ', limit: 10 })).toEqual([]);
  });
});
