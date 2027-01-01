import type { RuntimeVariableResolver } from '@fasrun/plugin-workflow-node';
import { registerExperimentRoutes, type ExperimentOptions } from './experiment-routes.js';
import { createExperimentService } from './experiment-service.js';
import { createMemoryExperimentRepository } from '../infrastructure/experiments.js';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { newId, FasrunError, ErrorCodes } from '@fasrun/contracts-core';
import {
  CreateDefinitionSchema,
  DraftPatchSchema,
  StartRunSchema,
  ResumeInputSchema,
  SingleNodeDebugInputSchema,
  WorkflowCommandSchema,
  WorkflowDefinitionSchema,
  type WorkflowDefinition,
  type WorkflowGraphEvent,
} from '@fasrun/plugin-workflow-common';
import { createGraphRunner, type GraphRunner, type AutomationOptions } from './graph-runner.js';
import type { Catalogs } from './validate.js';
import { digest, invalid, missing, type WorkflowRepository, type Run } from '../infrastructure/repository.js';

import { createAutomation, type TriggerOptions } from './triggers.js';
export interface RouteOptions extends ExperimentOptions, AutomationOptions, TriggerOptions {
  automation?: ReturnType<typeof createAutomation>;
  resolveVariables?: RuntimeVariableResolver | undefined;
  repository?: WorkflowRepository;
  audit?: AuditService;
  canAccess?: (
    request: FastifyRequest,
    team: string,
    permission: string,
    resource?: { triggerMemberId: string },
  ) => Promise<boolean>;
}
const read = {
  config: {
    fasrunAuth: { permission: 'automation.manage', risk: { readOnly: true, destructive: false, idempotent: true } },
  },
} as const;
const write = {
  config: {
    fasrunAuth: { permission: 'automation.manage', risk: { readOnly: false, destructive: false, idempotent: false } },
  },
} as const;
function auth(request: FastifyRequest) {
  const p = request.fasrunPrincipal;
  if (!p || p.serviceScope) throw new FasrunError(ErrorCodes.FORBIDDEN, 'Forbidden');
  return { orgId: p.orgId, actorId: p.memberId ?? p.principalId, requestId: request.id };
}
function id(request: FastifyRequest) {
  return (request.params as { id: string }).id;
}
function response({ run, waitTokens }: { run: Run; waitTokens: string[] }) {
  return { ...run, ...(waitTokens.length ? { waitTokens } : {}) };
}
function events(runner: GraphRunner, run: Run, reply: FastifyReply) {
  const { orgId, id: runId } = run;
  reply.hijack();
  const stream = reply.raw;
  stream.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no',
  });
  const writeEvent = (e: WorkflowGraphEvent) => stream.write('data: ' + JSON.stringify(e) + '\n\n');
  const stop = runner.subscribeEvents((e) => {
    if (stream.destroyed || stream.writableEnded || e.orgId !== orgId || e.runId !== runId) return;
    writeEvent(e);
    if (e.type === 'run_finished') stream.end();
  });
  // An abort or resume can be handled by another host. Never leave the subscriber hanging.
  const sync = async () => {
    const current = await runner.repository.run(orgId, runId);
    if (!current || stream.writableEnded || stream.destroyed) return;
    const { status } = current;
    if (status === 'failed' || status === 'aborted' || status === 'resolved') {
      writeEvent({ type: 'run_finished', orgId, runId, status, at: new Date().toISOString() });
      stream.end();
    } else stream.write(': ping\n\n');
  };
  const timer = setInterval(() => {
    void sync().catch(() => stream.end());
  }, 5000);
  timer.unref();
  stream.once('close', () => {
    clearInterval(timer);
    stop();
  });
  stream.write(': connected\n\n');
  if (run.status === 'resolved' || run.status === 'failed' || run.status === 'aborted') {
    writeEvent({ type: 'run_finished', orgId, runId, status: run.status, at: new Date().toISOString() });
    stream.end();
  }
}
export function registerWorkflowRoutes(
  app: FastifyInstance,
  catalogs: Catalogs,
  opts: RouteOptions & { audit: AuditService },
): GraphRunner {
  const runner = opts.automation?.runner ?? createGraphRunner({ ...opts, ...catalogs });
  const repo = runner.repository;
  const visible = async (
    req: FastifyRequest,
    team: string,
    permission = 'automation.manage',
    resource?: { triggerMemberId: string },
  ) => {
    const selected =
      (req as FastifyRequest & { fasrunScope?: { teamId?: string | null } }).fasrunScope?.teamId ??
      req.headers['x-fasrun-team-id'];
    if (selected && selected !== team) return false;
    return opts.canAccess ? opts.canAccess(req, team, permission, resource) : permission === 'automation.manage';
  };
  async function permissions(req: FastifyRequest, definition: WorkflowDefinition) {
    for (const permission of (await runner.inspect(auth(req).orgId, definition)).permissions)
      if (!(await visible(req, definition.teamId, permission)))
        throw new FasrunError(ErrorCodes.FORBIDDEN, 'Forbidden');
  }
  async function definition(req: FastifyRequest, key = id(req)) {
    const row = await repo.definition(auth(req).orgId, key);
    if (!row || !(await visible(req, row.teamId))) throw missing();
    return row;
  }
  async function requireResume(req: FastifyRequest, row: Run) {
    for (const permission of row.summary.permissions)
      if (!(await visible(req, row.teamId, permission))) throw new FasrunError(ErrorCodes.FORBIDDEN, 'Forbidden');
  }
  async function run(req: FastifyRequest, token?: string) {
    const { orgId } = auth(req);
    const row = token ? await repo.lookup(orgId, digest(orgId, token)) : await repo.run(orgId, id(req));
    if (!row || !(await visible(req, row.teamId))) throw missing();
    return row;
  }
  app.setErrorHandler((error, _request, reply) => {
    const code = error instanceof FasrunError ? error.platformCode : undefined;
    const status =
      code === ErrorCodes.UPSTREAM_UNAVAILABLE
        ? 503
        : code === ErrorCodes.UNAUTHORIZED
          ? 401
          : code === ErrorCodes.FORBIDDEN
            ? 403
            : code === ErrorCodes.NOT_FOUND
              ? 404
              : code === ErrorCodes.CONFLICT
                ? 409
                : code === ErrorCodes.VALIDATION_FAILED || (error instanceof Error && error.name === 'ZodError')
                  ? 422
                  : 500;
    return reply.code(status).send({
      ...(error instanceof FasrunError && error.details['problemCode'] === 'workflow.preview_required'
        ? { message: error.message }
        : {}),
      code: code ?? (status === 422 ? 'INVALID_WORKFLOW' : 'WORKFLOW_FAILED'),
    });
  });
  (opts.automation ?? createAutomation(runner, opts)).register(app, opts.audit, auth, visible);
  registerExperimentRoutes(
    app,
    opts.experiments ??
      createExperimentService({
        repository: createMemoryExperimentRepository(),
        audit: opts.audit,
        ...(opts.previewProvider ? { previewProvider: opts.previewProvider } : {}),
      }),
    opts,
    runner,
    opts.canAccess ? visible : () => Promise.resolve(false),
  );
  app.get('/definitions', read, async (req) => {
    const items = await repo.definitions(auth(req).orgId);
    const allowed = [];
    for (const d of items) if (await visible(req, d.teamId)) allowed.push(d);
    return { items: allowed };
  });
  app.post('/definitions', write, async (req, reply) => {
    const ctx = auth(req),
      data = CreateDefinitionSchema.parse(req.body);
    if (!(await visible(req, data.teamId))) throw missing();
    const row = await repo.saveDefinition({
      ...data,
      id: newId('wfd'),
      orgId: ctx.orgId,
      createdBy: ctx.actorId,
      revision: 0,
      version: 0,
      status: 'draft',
      published: null,
    });
    return reply.code(201).send(row);
  });
  app.patch('/definitions/:id', write, async (req) => {
    const d = await definition(req);
    if (d.status === 'archived') throw invalid();
    return repo.saveDefinition({ ...d, status: 'draft', graph: DraftPatchSchema.parse(req.body).graph });
  });
  app.post('/definitions/:id/publish', write, async (req) => {
    const d = await definition(req);
    if (d.status !== 'draft') throw invalid();
    const published = WorkflowDefinitionSchema.parse({
      id: d.id,
      teamId: d.teamId,
      name: d.name,
      version: d.version + 1,
      status: 'published',
      graph: d.graph,
      limits: d.limits,
      webhookMode: d.webhookMode,
    });
    runner.validate(published);
    await permissions(req, published);
    const row = await repo.saveDefinition({ ...d, ...published, published });
    await opts.audit.record(auth(req), 'workflow.definition_published', {
      definitionId: d.id,
      teamId: d.teamId,
      version: published.version,
    });
    return row;
  });
  app.post('/definitions/:id/debug-node', read, async (req) => {
    const d = await definition(req);
    const ctx = auth(req);
    const input = SingleNodeDebugInputSchema.parse(req.body);
    const selected = d.graph.nodes.find((n) => n.id === input.nodeId);
    if (!selected) throw missing();
    if (selected.kind === 'step') {
      const required =
        catalogs.stepCatalog.getStep(selected.catalogKey, selected.catalogVersion)?.requiredPermissions ?? [];
      for (const permission of required)
        if (!(await visible(req, d.teamId, permission))) throw new FasrunError(ErrorCodes.FORBIDDEN, 'Forbidden');
    }
    return runner.debugSingleNode(ctx.orgId, input, d, ctx.actorId);
  });
  app.post('/runs', write, async (req, reply) => {
    const { definitionId, inputs } = StartRunSchema.parse(req.body);
    const d = await definition(req, definitionId);
    if (!d.published || d.status === 'archived') throw invalid();
    await permissions(req, d.published);
    const job = await runner.start({
      ...auth(req),
      definition: d.published,
      authorize: (p) => visible(req, d.teamId, p),
      inputs,
    });
    if (d.published.webhookMode === 'async_ack') {
      void job.completion.catch(() => req.log.error({ runId: job.run.id }, 'Workflow persistence failed'));
      return reply.code(202).send(job.run);
    }
    return response(await job.completion);
  });
  app.get('/runs', read, async (req) => {
    const items: Run[] = [];
    for (const r of await repo.runs(auth(req).orgId)) if (await visible(req, r.teamId)) items.push(r);
    return { items };
  });
  app.get('/runs/:id', read, async (req) => {
    const row = await run(req);
    return { ...row, nodes: await repo.nodes(row.orgId, row.id) };
  });
  app.get('/runs/:id/events', read, async (req, reply) => events(runner, await run(req), reply));
  app.post('/runs/:id/command', write, async (req) => {
    const row = await run(req),
      command = WorkflowCommandSchema.parse(req.body),
      ctx = auth(req);
    if (command.type === 'resume') await requireResume(req, row);
    const result = await runner.sendCommand(ctx.orgId, row.id, command, ctx.actorId);
    await opts.audit.record(ctx, 'workflow.run_commanded', {
      runId: row.id,
      teamId: row.teamId,
      command: command.type,
    });
    return response(result);
  });
  app.post('/waits/:waitToken/resume', write, async (req) => {
    const token = (req.params as { waitToken: string }).waitToken;
    const row = await run(req, token),
      ctx = auth(req);
    await requireResume(req, row);
    const result = await runner.resumeWait(
      ctx.orgId,
      token,
      ResumeInputSchema.parse(req.body ?? {}).payload,
      ctx.actorId,
    );
    await opts.audit.record(ctx, 'workflow.wait_resumed', { runId: row.id, teamId: row.teamId });
    return response(result);
  });
  return runner;
}
