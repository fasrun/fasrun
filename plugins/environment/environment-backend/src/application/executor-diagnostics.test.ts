import { describe, it, expect } from 'vitest';
import { classifyExecutorFailure, stripImages } from './executor-diagnostics.js';

describe('executor provider diagnostics', () => {
  it.each([
    ['401 unsupported_country_region_territory', 'network_blocked'],
    ['not eligible for Antigravity because of your region', 'network_blocked'],
    ['The network this request came from isn’t allowed', 'network_blocked'],
    ['VPN blocked by provider, 429', 'network_blocked'],
    ['API Error: 401 token_expired', 'auth_required'],
    ['authentication required', 'auth_required'],
    ['MCP server 401 token_expired', 'executor_error'],
    ['tool_result: HTTP 401 Unauthorized', 'executor_error'],
    ['MCP 401\nAPI Error: 401', 'auth_required'],
    ['HTTP 503 try again in a moment', 'executor_error'],
    ['502 rate limit, try again in a few seconds', 'executor_error'],
    ['HTTP 503\nrate limit, try again in a moment', 'executor_error'],
    ['MCP: quota exceeded (429)', 'executor_error'],
    ['429 too many requests', 'quota_exhausted'],
    ['提交历史已改写基线提交', 'baseline_rewritten'],
    ['文件系统沙箱拒绝了执行器操作', 'sandbox_violation'],
    ...[
      'ENOTFOUND',
      'EAI_AGAIN',
      'ECONNREFUSED',
      'ETIMEDOUT',
      'ECONNRESET',
      'connection_failed',
      "Can't reach the API server",
    ].map((e) => [e, 'startup_unreachable'] as const),
  ] as const)('%s is %s', (text, kind) => expect(classifyExecutorFailure(text).failureKind).toBe(kind));

  it('parses only explicit reset times including a provider time zone, a calendar day or local midnight', () => {
    const now = Date.parse('2026-12-09T11:30:00Z');
    expect(classifyExecutorFailure("You've hit your limit · resets 7:20pm (Asia/Singapore)", now)).toMatchObject({
      failureKind: 'quota_exhausted',
      resetAt: '2026-12-10T11:20:00.000Z',
      retryAfterSeconds: 85800,
    });
    expect(classifyExecutorFailure('usage limit reached, try again at Dec 10th, 2026 3:38 PM', now).resetAt).toBe(
      new Date(2026, 11, 10, 15, 38).toISOString(),
    );
    expect(classifyExecutorFailure('配额已用完，明天 0 点恢复', new Date(2026, 11, 31, 23, 40).getTime()).resetAt).toBe(
      new Date(2027, 0, 1).toISOString(),
    );
    expect(classifyExecutorFailure('HTTP 429', now, 600)).toMatchObject({
      resetAt: '2026-12-09T11:40:00.000Z',
      retryAfterSeconds: 600,
    });
    expect(classifyExecutorFailure('quota exceeded', now, undefined, '2026-12-09T13:30:00Z')).toMatchObject({
      retryAfterSeconds: 7200,
    });
    expect(classifyExecutorFailure('503 try again in seconds', now, 15)).not.toHaveProperty('resetAt');
  });
  it('removes both Claude image copies and data URLs while retaining tool details', () => {
    const line = JSON.stringify({
      content: [{ source: { type: 'base64', media_type: 'image/png', data: 'YWJjZA==' } }],
      image: { type: 'image/png', base64: 'YWJjZA==' },
      url: 'data:image/png;base64,YWJjZA==',
      text: '读取成功',
    });
    const stripped = stripImages(line);
    expect(stripped.match(/image\/png, 4 bytes omitted/g)).toHaveLength(3);
    expect(stripped).not.toContain('YWJjZA==');
    expect(JSON.parse(stripped)).toMatchObject({ text: '读取成功' });
  });
});
