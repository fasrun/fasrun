import Fastify from 'fastify';
import { it, expect, vi } from 'vitest';
import { registerMetrics } from './metrics.js';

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
    const scrape = (credential: string) =>
      app.inject({ url: '/metrics', headers: { authorization: 'Bearer ' + credential } });
    expect((await app.inject('/metrics')).statusCode).toBe(401);
    expect((await scrape('org_private')).statusCode).toBe(403);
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
    expect(operator.body).not.toMatch(/org_|teamId|memberId|url=|scrape-control|operator-session/);
    await app.close();
  },
);
