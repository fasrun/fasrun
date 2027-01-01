import { expect, it } from 'vitest';
import { chunkMarkdownDocument, rankKnowledgeChunks } from './retrieval.js';
it('ranks mixed-language paragraphs with their section path and bounds each document', () => {
  const doc = {
    id: 'guide',
    title: '故障手册',
    url: '/knowledge',
    contentMarkdown: '# 发布\n' + '正常流程'.repeat(300) + '\n## Gateway 排障\n网关超时需要检查 upstream 和 retry。',
  };
  const chunks = chunkMarkdownDocument(doc);
  expect(rankKnowledgeChunks('Gateway 网关超时', chunks)[0]).toMatchObject({
    heading: '故障手册 › 发布 › Gateway 排障',
    snippet: expect.stringContaining('upstream') as unknown,
  });
  expect(rankKnowledgeChunks('missing', chunks)).toEqual([]);
  const large = chunkMarkdownDocument({ ...doc, contentMarkdown: 'a'.repeat(100000) });
  expect(large).toHaveLength(64);
  expect(large.every((c) => c.snippet.length <= 700)).toBe(true);
});
