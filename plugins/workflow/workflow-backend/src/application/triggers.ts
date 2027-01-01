import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { newId, evaluateFilterAst, validateFilterAst, ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  WorkflowTriggerSchema,
  CreateWorkflowTriggerSchema,
  PatchWorkflowTriggerSchema,
  matchesCronAt,
  type WorkflowTrigger,
} from '@fasrun/plugin-workflow-common';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { AuditService } from '@fasrun/backend-plugin-api';
import type { GraphRunner } from './graph-runner.js';
import { createMemoryTriggerStore, type TriggerStore, type StoredTrigger } from '../infrastructure/triggers.js';
import { conflict, invalid, missing } from '../infrastructure/repository.js';
import { vault, type WorkflowKey } from './sealed.js';
export interface TriggerOptions {
  triggerStore?: TriggerStore;
  activeOrg?: (org: string) => Promise<boolean>;
  warnWorkflow?: (reason: string, id: string) => void;
  masterKey?: WorkflowKey | undefined;
  now?: () => number;
}
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const denied = () => new FasrunError(ErrorCodes.FORBIDDEN, 'Workflow trigger forbidden');
const fields = [
  'teamId',
  'status',
  'workId',
  'action',
  'source',
  'type',
  'priority',
  'repo',
  'workType',
  'eventType',
  'severity',
  'actorId',
  'kind',
  'topic',
  'id',
];
function check(trigger: WorkflowTrigger) {
  if (trigger.kind === 'event' && trigger.config.filterAst) {
    try {
      validateFilterAst(trigger.config.filterAst, fields);
    } catch {
      throw invalid();
    }
  }
}
export function createAutomation(runner: GraphRunner, options: TriggerOptions) {
  const store = options.triggerStore ?? createMemoryTriggerStore();
  const now = options.now ?? Date.now;
  const key = options.masterKey ?? (store.persistent ? '' : randomBytes(32).toString('hex'));
  const buckets = new Map<string, { count: number; until: number }>();
  function permitted(ip: string) {
    const time = now();
    const bucket = buckets.get(ip);
    if (bucket && bucket.until > time) return ++bucket.count <= 60;
    if (buckets.size >= 4096) {
      for (const [k, b] of buckets) if (b.until <= time) buckets.delete(k);
      if (buckets.size >= 4096) return false;
    }
    buckets.set(ip, { count: 1, until: time + 60000 });
    return true;
  }
  async function published(org: string, t: WorkflowTrigger) {
    const row = await runner.repository.definition(org, t.definitionId);
    if (!row?.published || row.status === 'archived' || row.teamId !== t.teamId || row.published.teamId !== t.teamId)
      throw missing();
    return row.published;
  }
  async function launch(row: StoredTrigger, inputs: Record<string, unknown>, receipt: string, ttl: number) {
    const { orgId, trigger: t } = row;
    const definition = await published(orgId, t);
    const time = now(),
      id = hash(receipt);
    if ((row.receipts[id] ?? 0) > time) throw conflict();
    return runner.start(
      {
        definition,
        orgId,
        actorId: row.createdBy,
        triggerKind: t.kind,
        inputs,
        labels: Object.fromEntries(
          Object.keys(inputs).map((k) => [k, { source: 'external', trust: 'untrusted' as const }]),
        ),
      },
      undefined,
      (run) =>
        store.change(
          orgId,
          t.id,
          row.version,
          (current) => {
            if (!current.trigger.enabled || (current.receipts[id] ?? 0) > time) throw conflict();
            const receipts = Object.fromEntries(
              Object.entries(current.receipts).filter(([, expires]) => expires > time),
            );
            if (Object.keys(receipts).length >= 16384) {
              options.warnWorkflow?.('receipt_limit', t.id);
              throw new FasrunError(ErrorCodes.UPSTREAM_UNAVAILABLE, 'Trigger capacity exceeded');
            }
            receipts[id] = time + ttl;
            return { ...current, lastTriggeredAt: new Date(time), receipts };
          },
          { run, create: (r) => runner.repository.create(r) },
        ),
    );
  }
  async function dispatch(org: string, event?: { topic: string; eventId: string; payload: unknown }) {
    const date = new Date(now());
    const errors: unknown[] = [];
    for (const row of await store.list(org)) {
      const t = row.trigger;
      if (!t.enabled) continue;
      let inputs: Record<string, unknown> = {},
        receipt: string;
      if (event) {
        if (t.kind !== 'event' || t.config.topic !== event.topic) continue;
        const body = event.payload;
        if (!body || typeof body !== 'object' || Array.isArray(body)) continue;
        inputs = { ...body, topic: event.topic };
        if (inputs.teamId !== t.teamId || (t.config.filterAst && !evaluateFilterAst(t.config.filterAst, inputs)))
          continue;
        receipt = event.eventId;
      } else {
        if (t.kind !== 'cron' || !matchesCronAt(t.config.cronExpr, date, t.config.timezone)) continue;
        receipt = String(Math.floor(date.getTime() / 60000));
      }
      try {
        const job = await launch(row, inputs, receipt, event ? 3600000 : 120000);
        void job.completion.catch(() => undefined);
      } catch (err) {
        if (!(err instanceof FasrunError && err.platformCode === ErrorCodes.CONFLICT)) errors.push(err);
      }
    }
    if (errors.length) throw new AggregateError(errors, 'Workflow dispatch failed');
  }
  async function webhook(id: string, stamp: string, signature: string, bytes: Buffer) {
    if (
      !/^wft_[0-9A-HJKMNP-TV-Z]{26}$/.test(id) ||
      !/^\d{10}$/.test(stamp) ||
      Math.abs(now() - Number(stamp) * 1000) > 300000 ||
      !/^(sha256=)?[0-9a-f]{64}$/i.test(signature)
    )
      throw denied();
    const org = await store.route(id);
    if (org && (!options.activeOrg || (await options.activeOrg(org)))) {
      const [row] = await store.list(org, id);
      if (!row || !row.trigger.enabled || row.trigger.kind !== 'webhook' || !row.webhookSecretEnvelope) throw denied();
      let secret: string;
      try {
        secret = vault(key, org + ':' + id, 'webhook').open(row.webhookSecretEnvelope);
      } catch {
        options.warnWorkflow?.('webhook_unseal_failed', id);
        throw denied();
      }
      const mac = createHmac('sha256', secret)
        .update(stamp + '.')
        .update(bytes)
        .digest();
      if (!timingSafeEqual(mac, Buffer.from(signature.replace(/^sha256=/i, ''), 'hex'))) throw denied();
      let body: unknown;
      try {
        body = JSON.parse(bytes.toString());
      } catch {
        throw invalid();
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid();
      const checkKeys = (obj: object, depth: number) => {
        if (depth > 24) throw invalid();
        for (const [name, value] of Object.entries(obj)) {
          if (
            !Array.isArray(obj) &&
            (!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(name) || ['constructor', 'prototype', '__proto__'].includes(name))
          )
            throw invalid();
          if (value && typeof value === 'object') checkKeys(value as object, depth + 1);
        }
      };
      checkKeys(body, 0);
      try {
        const job = await launch(row, { ...body }, mac.toString('hex'), 601000);
        if (row.trigger.config.mode === 'async_ack') {
          void job.completion.catch(() => undefined);
          return { code: 202, body: { runId: job.run.id, status: job.run.status } };
        }
        const controller = new AbortController();
        const timeout = delay(15000, { run: job.run }, { ref: false, signal: controller.signal });
        const { run } = await Promise.race([job.completion, timeout]).finally(() => controller.abort());
        return { code: 200, body: { runId: run.id, status: run.status, summary: { steps: run.summary.steps } } };
      } catch (err) {
        if (err instanceof FasrunError && err.platformCode === ErrorCodes.CONFLICT) throw denied();
        throw err;
      }
    }
    throw denied();
  }
  function register(
    app: FastifyInstance,
    audit: AuditService,
    auth: (req: FastifyRequest) => { orgId: string; actorId: string; requestId: string },
    visible: (req: FastifyRequest, team: string, permission?: string) => Promise<boolean>,
  ) {
    const route = (readOnly: boolean) => ({
      config: {
        fasrunAuth: { permission: 'automation.manage', risk: { readOnly, destructive: false, idempotent: readOnly } },
      },
    });
    async function allow(req: FastifyRequest, t: WorkflowTrigger) {
      const { orgId } = auth(req);
      if (!(await visible(req, t.teamId)) || req.fasrunPrincipal?.scopes) throw denied();
      check(t);
      const def = await published(orgId, t);
      for (const p of (await runner.inspect(orgId, def)).permissions)
        if (!(await visible(req, t.teamId, p))) throw denied();
    }
    app.get('/triggers', route(true), async (req) => {
      const items: WorkflowTrigger[] = [];
      for (const r of await store.list(auth(req).orgId))
        if (await visible(req, r.trigger.teamId)) items.push(r.trigger);
      return { items };
    });
    app.post('/triggers', route(false), async (req, reply) => {
      const ctx = auth(req),
        t = WorkflowTriggerSchema.parse({ ...CreateWorkflowTriggerSchema.parse(req.body), id: newId('wft') });
      await allow(req, t);
      if (t.kind === 'webhook' && !key)
        throw new FasrunError(ErrorCodes.UPSTREAM_UNAVAILABLE, 'Webhook key not configured');
      const secret = t.kind === 'webhook' ? randomBytes(32).toString('hex') : undefined;
      if (t.kind === 'webhook' && secret) t.config.secretFingerprint = hash(secret);
      await store.insert({
        orgId: ctx.orgId,
        trigger: t,
        createdBy: ctx.actorId,
        version: 1,
        receipts: {},
        lastTriggeredAt: null,
        webhookSecretEnvelope: secret ? vault(key, ctx.orgId + ':' + t.id, 'webhook').seal(secret) : null,
      });

      await audit.record(ctx, 'workflow.trigger_created', { triggerId: t.id, teamId: t.teamId });
      return reply.code(201).send({ ...t, ...(secret ? { secret } : {}) });
    });
    for (const method of ['PATCH', 'DELETE'] as const)
      app.route({
        ...route(false),
        method,
        url: '/triggers/:id',
        async handler(req) {
          const ctx = auth(req),
            id = (req.params as { id: string }).id;
          if (req.fasrunPrincipal?.scopes) throw denied();
          const [row] = await store.list(ctx.orgId, id);
          if (!row || !(await visible(req, row.trigger.teamId))) throw missing();
          let trigger: WorkflowTrigger | undefined;
          if (method === 'PATCH') {
            const patch = PatchWorkflowTriggerSchema.parse(req.body);
            trigger = WorkflowTriggerSchema.parse({ ...row.trigger, ...patch });
            if (trigger.kind === 'webhook' && row.trigger.kind === 'webhook')
              trigger.config.secretFingerprint = row.trigger.config.secretFingerprint;
            if (patch.enabled !== false || patch.config !== undefined) await allow(req, trigger);
          }
          await store.change(ctx.orgId, id, row.version, (r) =>
            trigger ? { ...r, trigger, createdBy: ctx.actorId, version: r.version + 1 } : null,
          );
          await audit.record(ctx, trigger ? 'workflow.trigger_updated' : 'workflow.trigger_deleted', {
            triggerId: id,
            teamId: row.trigger.teamId,
          });
          return trigger ?? { deleted: true };
        },
      });
    // Encapsulate raw JSON parsing so the signature covers the exact bytes sent.
    void app.register((hooks, _options, done) => {
      hooks.removeContentTypeParser('application/json');
      hooks.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_req, data, done) => done(null, data));
      hooks.post(
        '/webhooks/:triggerId',
        {
          bodyLimit: 262144,
          config: {
            fasrunAuth: { permission: 'public', risk: { readOnly: false, destructive: false, idempotent: false } },
          },
        },
        async (req, reply) => {
          if (!permitted(req.ip)) return reply.code(429).send({ code: 'workflow.rate_limit' });
          if (!Buffer.isBuffer(req.body)) throw denied();
          const result = await webhook(
            (req.params as { triggerId: string }).triggerId,
            String(req.headers['x-fasrun-webhook-timestamp']),
            String(req.headers['x-fasrun-webhook-signature']),
            req.body,
          );
          return reply.code(result.code).send(result.body);
        },
      );
      done();
    });
  }
  return { register, dispatch, runner };
}
