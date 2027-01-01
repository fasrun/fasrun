import type { FastifyInstance, FastifyRequest } from 'fastify';
import { applyFieldRedaction } from '@fasrun/backend-defaults';
import { FasrunError, ErrorCodes } from '@fasrun/contracts-core';
import {
  VerificationPreviewRequestSchema,
  StartExperimentSchema,
  ExperimentQuerySchema,
  ExperimentBlobQuerySchema,
  ExperimentCommandSchema,
  GuidanceSchema,
  PromoteExperimentSchema,
  RecordAttemptSchema,
} from '@fasrun/plugin-workflow-common';
import type { AutopilotPreviewProvider } from '@fasrun/plugin-workflow-node';
import type { GraphRunner } from './graph-runner.js';
import type { ExperimentService } from './experiment-service.js';
import { invalid, missing, conflict } from '../infrastructure/repository.js';

export interface ExperimentOptions {
  experiments?: ExperimentService;
  previewProvider?: AutopilotPreviewProvider;
  workById?: (
    orgId: string,
    id: string,
  ) => Promise<
    { teamId?: string | null; workKey: string; triggerMemberId: string; repo?: string | null } | undefined | null
  >;
}
type Visible = (
  req: FastifyRequest,
  team: string,
  permission: string,
  resource?: { triggerMemberId: string },
) => Promise<boolean>;
const route = (readOnly: boolean) =>
  ({
    config: {
      fasrunAuth: { permission: 'authenticated', risk: { readOnly, destructive: false, idempotent: readOnly } },
    },
  }) as const;
const read = route(true),
  write = route(false);
const redactPolicies = ['cost_money'] as const;
const deny = () => new FasrunError(ErrorCodes.FORBIDDEN, '无权访问该团队实验');
function actor(req: FastifyRequest) {
  const p = req.fasrunPrincipal;
  if (!p || p.serviceScope || p.kind === 'service') throw deny();
  return {
    orgId: p.orgId,
    actorId: p.memberId ?? p.principalId,
    actorKind:
      p.memberId &&
      p.kind === 'member' &&
      !p.agentIdentityId &&
      !/^(agt_|ai_review)/i.test(p.principalId) &&
      (!p.credentialKind || p.credentialKind === 'oidc')
        ? 'human'
        : 'agent',
    requestId: req.id,
  };
}
function parse<T>(
  schema: { safeParse: (raw: unknown) => { success: true; data: T } | { success: false } },
  raw: unknown,
) {
  const r = schema.safeParse(raw);
  if (!r.success) throw invalid();
  return r.data;
}
export function registerExperimentRoutes(
  app: FastifyInstance,
  svc: ExperimentService,
  opts: ExperimentOptions,
  runner: GraphRunner,
  visible: Visible,
) {
  const repo = svc.repository;
  async function check(req: FastifyRequest, team: string, permission: string) {
    if (!(await visible(req, team, permission))) throw deny();
  }
  // The list can span multiple teams. Redact each team's payload under its own grant.
  async function project(req: FastifyRequest, team: string, data: unknown) {
    return (await visible(req, team, 'cost.view')) ? data : applyFieldRedaction(data, redactPolicies);
  }
  async function work(req: FastifyRequest, workId: string) {
    const item = await opts.workById?.(actor(req).orgId, workId);
    if (!item?.teamId) throw missing();
    return { workId, teamId: item.teamId, workKey: item.workKey, ...(item.repo ? { repoRef: item.repo } : {}) };
  }
  async function authorized(req: FastifyRequest, permission = 'work.intervene') {
    const ctx = actor(req),
      { id, branchSlot } = req.params as { id: string; branchSlot: string };
    const run = await repo.get(ctx.orgId, id);
    if (permission === 'work.intervene') {
      const item = await opts.workById?.(ctx.orgId, run.workId);
      if (
        !item?.triggerMemberId ||
        item.teamId !== run.teamId ||
        !(await visible(req, run.teamId, permission, { triggerMemberId: item.triggerMemberId }))
      )
        throw deny();
    } else await check(req, run.teamId, permission);
    return { ctx, id, run, branchSlot };
  }
  app.post('/experiments/preview-verification', read, async (req) => {
    const ctx = actor(req),
      input = parse(VerificationPreviewRequestSchema, req.body);
    const team = input.workId
      ? (await work(req, input.workId)).teamId
      : (input.teamId ??
        (req as FastifyRequest & { fasrunScope?: { teamId?: string | null } }).fasrunScope?.teamId ??
        req.headers['x-fasrun-team-id']);
    if (!team || typeof team !== 'string' || (input.teamId && input.teamId !== team)) throw deny();
    if (!(await visible(req, team, 'work.create'))) await check(req, team, 'automation.manage');
    return project(req, team, await svc.previewVerification(ctx.orgId, team, input));
  });
  app.get('/experiments', read, async (req) => {
    const ctx = actor(req),
      f = parse(ExperimentQuerySchema, req.query);
    if (f.workId) {
      const w = await work(req, f.workId);
      if (f.teamId && f.teamId !== w.teamId) throw deny();
      f.teamId = w.teamId;
    }
    if (f.teamId) await check(req, f.teamId, 'work.view');
    const access = new Map<string, boolean>();
    for (const team of f.teamId ? [f.teamId] : await repo.teams(ctx.orgId))
      if (await visible(req, team, 'work.view')) access.set(team, await visible(req, team, 'cost.view'));
    if (!access.size) return { items: [] };
    const rows = await repo.list(ctx.orgId, {
      teamIds: [...access.keys()],
      limit: f.limit,
      offset: f.offset,
      ...(f.teamId ? { teamId: f.teamId } : {}),
      ...(f.workId ? { workId: f.workId } : {}),
      ...(f.status ? { status: f.status } : {}),
    });
    return {
      items: rows
        .filter((r) => access.has(r.teamId))
        .map((r) => (access.get(r.teamId) ? r : applyFieldRedaction(r, redactPolicies))),
    };
  });
  app.get('/experiments/by-work/:workId', read, async (req) => {
    const { orgId } = actor(req),
      { workId } = req.params as { workId: string };
    const [run] = await repo.latest(orgId, [workId]);
    if (!run) throw missing();
    await check(req, run.teamId, 'work.view');
    return project(req, run.teamId, {
      run,
      attempts: await repo.attempts(orgId, run.id, parse(ExperimentBlobQuerySchema, req.query).includeBlobs === '1'),
    });
  });
  app.get('/experiments/:id', read, async (req) => {
    const { ctx, id, run } = await authorized(req, 'work.view');
    return project(req, run.teamId, {
      run,
      attempts: await repo.attempts(ctx.orgId, id, parse(ExperimentBlobQuerySchema, req.query).includeBlobs === '1'),
    });
  });
  app.get('/experiments/:id/attempts/:attemptNo', read, async (req) => {
    const { ctx, id, run } = await authorized(req, 'work.view');
    const { attemptNo } = req.params as { attemptNo: string };
    if (!/^(0|[1-9][0-9]{0,2})$/.test(attemptNo) || Number(attemptNo) > 200) throw invalid();
    const attempt = await repo.attempt(ctx.orgId, id, Number(attemptNo));
    if (!attempt) throw missing();
    return project(req, run.teamId, attempt);
  });
  app.post('/experiments', write, async (req) => {
    const ctx = actor(req),
      input = parse(StartExperimentSchema, req.body),
      w = await work(req, input.workId);
    await check(req, w.teamId, 'work.create');
    if (input.workflowRunId) {
      await check(req, w.teamId, 'automation.manage');
      const linked = await runner.repository.run(ctx.orgId, input.workflowRunId);
      if (linked?.teamId !== w.teamId) throw deny();
    }
    return project(req, w.teamId, await svc.startExperiment(ctx, w, input));
  });
  app.post('/experiments/:id/attempts', write, async (req) => {
    const { ctx, id, run } = await authorized(req);
    return project(req, run.teamId, await svc.recordAttempt(ctx, id, parse(RecordAttemptSchema, req.body)));
  });
  app.post('/experiments/:id/branches/:branchSlot/guidance', write, async (req) => {
    const { ctx, id, run, branchSlot } = await authorized(req);
    if (!/^[1-5]$/.test(branchSlot)) throw invalid();
    return project(
      req,
      run.teamId,
      await svc.injectBranchGuidance(ctx, id, Number(branchSlot), parse(GuidanceSchema, req.body).guidance),
    );
  });
  app.post('/experiments/:id/command', write, async (req) => {
    const { ctx, id, run } = await authorized(req);
    const { command } = parse(ExperimentCommandSchema, req.body);
    return project(
      req,
      run.teamId,
      await svc.sendExperimentCommand(ctx, id, command, async (linked) => {
        await check(req, run.teamId, 'automation.manage');
        const graph = await runner.repository.run(ctx.orgId, linked);
        if (graph?.teamId !== run.teamId) throw deny();
        if (command === 'resume')
          for (const permission of graph.summary.permissions) await check(req, run.teamId, permission);
        await runner.sendCommand(ctx.orgId, linked, { type: command }, ctx.actorId);
      }),
    );
  });
  app.post('/experiments/:id/promote-review', write, async (req) => {
    const { ctx, id, run } = await authorized(req);
    return project(
      req,
      run.teamId,
      await svc.promoteToHumanReview(ctx, id, parse(PromoteExperimentSchema, req.body ?? {}).note, async (linked) => {
        const graph = await runner.repository.run(ctx.orgId, linked);
        if (graph?.teamId !== run.teamId) throw deny();
        if (graph.commandState === 'running' && ['running', 'waiting'].includes(graph.status)) throw conflict();
      }),
    );
  });
}
