import { timingSafeEqual } from 'node:crypto';
import Fastify from 'fastify';
import { it, expect, vi } from 'vitest';
import { registerMetrics } from './metrics.js';

vi.mock(import('node:crypto'), async (original) => {
  const crypto = await original();
  return { ...crypto, timingSafeEqual: vi.fn(crypto.timingSafeEqual) };
});

it.each(['scrape-control', undefined])(
  'requires a scrape token or authenticated operator with setting %s',
  async (token) => {
    const app = Fastify();
    const collect = vi.fn(() => Promise.resolve({ pending: 7, dead: 1, open: 2 }));
    const finish = registerMetrics(app, {
      token,
      platform: (t) => Promise.resolve(t === 'operator-session'),
      pool: { totalCount: 4, idleCount: 3, waitingCount: 0 },
      collect,
    });
    app.get('/redirect', (_req, reply) => reply.redirect('/target'));
    await app.inject('/redirect');
    vi.mocked(timingSafeEqual).mockClear();
    const scrape = (credential: string) =>
      app.inject({ url: '/metrics', headers: { authorization: 'Bearer ' + credential } });
    expect((await app.inject('/metrics')).statusCode).toBe(401);
    expect((await scrape('org_private')).statusCode).toBe(403);
    expect((await scrape('x')).statusCode).toBe(403);
    if (token) {
      expect(timingSafeEqual).toHaveBeenCalledTimes(2);
      for (const [left, right] of vi.mocked(timingSafeEqual).mock.calls) {
        expect(left.byteLength).toBe(32);
        expect(right.byteLength).toBe(32);
      }
    }
    expect(collect).not.toHaveBeenCalled();
    finish('resolved');
    const res = await scrape('scrape-control');
    expect(res.statusCode).toBe(token ? 200 : 403);
    const operator = await scrape('operator-session');
    expect(operator.statusCode).toBe(200);
    expect(operator.headers['content-type']).toContain('text/plain; version=0.0.4');
    expect(operator.body).toContain('fasrun_workflow_runs_total{status="resolved"} 1');
    expect(operator.body).toContain('fasrun_domain_event_outbox_pending 7');
    expect(operator.body).toContain('fasrun_http_requests_total{status_class="4xx"}');
    expect(operator.body).toContain('fasrun_http_requests_total{status_class="3xx"} 1');
    expect(operator.body).toContain('# TYPE fasrun_plugin_circuit_open gauge\nfasrun_plugin_circuit_open 2');
    expect(operator.body).not.toMatch(/_total gauge|plugin_circuit_open_total/);
    expect(operator.body).not.toMatch(/org_|teamId|memberId|url=|scrape-control|operator-session/);
    await app.close();
  },
);
