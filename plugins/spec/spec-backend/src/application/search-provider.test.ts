// Unit test for spec SearchProvider (SF-7 T005, D-5, R-entry-005).
import { describe, expect, it } from 'vitest';
import { createSpecSearchProvider } from './search-provider.js';

describe('spec SearchProvider (R-entry-005)', () => {
  it('matches spec requirement codes and Chinese titles while skipping excluded specs', async () => {
    const provider = createSpecSearchProvider({
      listSpecs: () => [
        { id: 'spc_1', code: 'R-entry-005', title: '跨领域统一搜索规格', status: 'approved' },
        { id: 'spc_2', code: 'R-sec-099', title: '受排除机密规格', status: 'approved', contentExcluded: true },
      ],
    });
    const hits = await provider.search({ orgId: 'org_1', principalId: 'mem_1', query: 'R-entry', limit: 10 });
    expect(hits.map((h) => h.code)).toEqual(['R-entry-005']);
    expect(await provider.search({ orgId: 'org_1', principalId: 'mem_1', query: '机密', limit: 10 })).toEqual([]);
    expect(await provider.search({ orgId: 'org_1', principalId: 'mem_1', query: '', limit: 10 })).toEqual([]);
  });
});
