import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';

type Counts = { pending: number; dead: number; open: number };
export function registerMetrics(
  app: FastifyInstance,
  options: {
    token?: string | undefined;
    platform: (credential: string) => Promise<boolean>;
    pool: { totalCount: number; idleCount: number; waitingCount: number };
    collect: () => Promise<Counts>;
  },
) {
  const digest = (token: string) => createHash('sha256').update(token).digest();
  const expected = options.token ? digest(options.token) : undefined;
  const http = { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 };
  const runs = { resolved: 0, failed: 0, aborted: 0 };
  app.addHook('onResponse', (_req, reply, next) => {
    const s = reply.statusCode;
    if (s >= 500) http['5xx']++;
    else if (s >= 400) http['4xx']++;
    else if (s >= 300) http['3xx']++;
    else if (s >= 200) http['2xx']++;
    next();
  });
  let snapshot: Promise<Counts> | undefined;
  let expires = 0;
  app.get(
    '/metrics',
    {
      config: {
        fasrunAuth: {
          permission: 'public',
          summary: 'Protected operations scrape',
          risk: { readOnly: true, destructive: false, idempotent: true },
        },
      },
    },
    async (req, reply) => {
      const token = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization ?? '')?.[1];
      if (!token) return reply.code(401).send();
      const matches = expected !== undefined && timingSafeEqual(expected, digest(token));
      if (!matches && !(await options.platform(token).catch(() => false))) return reply.code(403).send();
      if (!snapshot || Date.now() > expires) {
        expires = Date.now() + 15000;
        snapshot = options.collect().catch((error: unknown) => {
          snapshot = undefined;
          throw error;
        });
      }
      const counts = await snapshot;
      const pool = options.pool;
      const lines: string[] = [];
      function metric(name: string, value: number | Record<string, number>, label?: string) {
        const key = 'fasrun_' + name;
        lines.push('# TYPE ' + key + ' ' + (name.endsWith('_total') ? 'counter' : 'gauge'));
        if (typeof value === 'number') lines.push(key + ' ' + value);
        else for (const [state, n] of Object.entries(value)) lines.push(key + '{' + label + '="' + state + '"} ' + n);
      }
      metric('process_uptime_seconds', process.uptime());
      metric('process_resident_memory_bytes', process.memoryUsage().rss);
      metric('http_requests_total', http, 'status_class');
      metric('workflow_runs_total', runs, 'status');
      metric('domain_event_outbox_pending', counts.pending);
      metric('domain_event_outbox_dead', counts.dead);
      metric('plugin_circuit_open', counts.open);
      metric(
        'db_pool_connections',
        { total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount },
        'state',
      );
      return reply
        .header('cache-control', 'no-store')
        .type('text/plain; version=0.0.4; charset=utf-8')
        .send(lines.join('\n') + '\n');
    },
  );
  return (status: keyof typeof runs) => {
    runs[status]++;
  };
}
