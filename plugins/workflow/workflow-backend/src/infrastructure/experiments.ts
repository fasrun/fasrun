import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import {
  ExperimentAttemptSchema,
  ExperimentRunSchema,
  type ExperimentAttempt,
  type ExperimentRun,
} from '@fasrun/plugin-workflow-common';
import { and, eq, desc, inArray, getTableColumns } from 'drizzle-orm';
import { workflowExperimentRun as r, workflowExperimentAttempt as a } from './schema/index.js';
import { conflict, missing } from './repository.js';

type Filter = { limit?: number; offset?: number; teamIds?: string[] } & Partial<
  Pick<ExperimentRun, 'workId' | 'teamId' | 'status'>
>;
type Mutation<T> = (
  run: ExperimentRun,
  lookup: (no: number) => Promise<ExperimentAttempt | undefined>,
) => Promise<{ result: T; attempt?: ExperimentAttempt }>;
export interface ExperimentRepository {
  create(run: ExperimentRun, baseline: ExperimentAttempt, actor: string): Promise<void>;
  get(org: string, id: string): Promise<ExperimentRun>;
  teams(org: string): Promise<string[]>;
  list(org: string, filter: Filter): Promise<ExperimentRun[]>;
  latest(org: string, ids: readonly string[]): Promise<ExperimentRun[]>;
  attempts(
    org: string,
    id: string,
    includeBlobs?: boolean,
  ): Promise<Omit<ExperimentAttempt, 'diffPatch' | 'verifyLog'>[]>;
  attempt(org: string, id: string, no: number): Promise<ExperimentAttempt>;
  mutate<T>(org: string, id: string, actor: string, change: Mutation<T>): Promise<T>;
}
export function createMemoryExperimentRepository(): ExperimentRepository {
  const rows = new Map<string, { run: ExperimentRun; attempts: ExperimentAttempt[] }>();
  let tail = Promise.resolve();
  function row(org: string, id: string) {
    const found = rows.get(id);
    if (found?.run.orgId !== org) throw missing();
    return found;
  }
  function list(org: string, filter: Filter) {
    return structuredClone(
      [...rows.values()]
        .map((v) => v.run)
        .reverse()
        .filter(
          (v) =>
            v.orgId === org &&
            (!filter.teamId || v.teamId === filter.teamId) &&
            (!filter.status || v.status === filter.status) &&
            (!filter.workId || v.workId === filter.workId),
        ),
    );
  }
  return {
    async create(run, baseline) {
      await tail;
      if (
        [...rows.values()].some(
          ({ run: r }) =>
            r.orgId === run.orgId &&
            r.workId === run.workId &&
            ['running', 'paused', 'waiting_human_merge'].includes(r.status),
        )
      )
        throw conflict();
      rows.set(run.id, structuredClone({ run, attempts: [baseline] }));
      return Promise.resolve();
    },
    get: (org, id) => Promise.resolve(structuredClone(row(org, id).run)),
    teams: (org) => Promise.resolve([...new Set(list(org, {}).map((row) => row.teamId))]),
    list: (org, filter) =>
      Promise.resolve(
        list(org, filter)
          .filter((r) => !filter.teamIds || filter.teamIds.includes(r.teamId))
          .slice(filter.offset ?? 0, (filter.offset ?? 0) + (filter.limit ?? 50)),
      ),
    latest(org, ids) {
      const wanted = new Set(ids);
      return Promise.resolve(list(org, {}).filter((v) => wanted.delete(v.workId)));
    },
    attempts: (org, id, includeBlobs = true) =>
      Promise.resolve(structuredClone(row(org, id).attempts.map((t) => (includeBlobs ? t : light.parse(t))))),
    attempt: (org, id, no) => {
      const item = row(org, id).attempts.find((t) => t.attemptNo === no);
      return item ? Promise.resolve(structuredClone(item)) : Promise.reject(missing());
    },
    mutate(org, id, _actor, change) {
      const next = tail.then(async () => {
        const copy = structuredClone(row(org, id));
        const { result, attempt } = await change(copy.run, (no) =>
          Promise.resolve(copy.attempts.find((t) => t.attemptNo === no)),
        );
        if (attempt) copy.attempts.push(attempt);
        rows.set(id, structuredClone(copy));
        return result;
      });
      tail = next.then(
        () => {},
        () => {},
      );
      return next;
    },
  };
}
const storedRun = ExperimentRunSchema.strip();
const storedAttempt = ExperimentAttemptSchema.strip();
const light = storedAttempt.omit({ diffPatch: true, verifyLog: true });
const lightColumns = getTableColumns(a);
const summaryColumns = Object.fromEntries(
  Object.entries(lightColumns).filter(([key]) => key !== 'diffPatch' && key !== 'verifyLog'),
) as Omit<typeof lightColumns, 'diffPatch' | 'verifyLog'>;
function runRow({ createdAt, updatedAt, ...data }: typeof r.$inferSelect) {
  return storedRun.parse({
    ...data,
    accumulatedCostUsd: Number(data.accumulatedCostUsd),
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  });
}
function attemptData({ createdAt, completedAt, ...data }: Omit<typeof a.$inferSelect, 'diffPatch' | 'verifyLog'>) {
  return {
    ...data,
    costUsd: Number(data.costUsd),
    createdAt: createdAt.toISOString(),
    completedAt: completedAt?.toISOString() ?? null,
  };
}
const attemptRow = (row: typeof a.$inferSelect) => storedAttempt.parse(attemptData(row));
const runValues = (run: ExperimentRun) => ({
  ...run,
  accumulatedCostUsd: String(run.accumulatedCostUsd),
  createdAt: new Date(run.createdAt),
  updatedAt: new Date(run.updatedAt),
});
const attemptValues = (run: ExperimentRun, t: ExperimentAttempt, createdBy: string) => ({
  ...t,
  costUsd: String(t.costUsd),
  orgId: run.orgId,
  teamId: run.teamId,
  createdBy,
  createdAt: new Date(t.createdAt),
  completedAt: t.completedAt ? new Date(t.completedAt) : null,
});
export function createPostgresExperimentRepository(db: OrgScopedDatabaseService): ExperimentRepository {
  const scope = (org: string, id: string) => and(eq(r.orgId, org), eq(r.id, id));
  const scopeA = (org: string, id: string) => and(eq(a.orgId, org), eq(a.experimentRunId, id));
  return {
    create: (run, baseline, actor) =>
      db.withOrg(run.orgId, async (tx) => {
        const [created] = await tx
          .insert(r)
          .values({ ...runValues(run), createdBy: actor })
          .onConflictDoNothing()
          .returning({ id: r.id });
        if (!created) throw conflict();
        await tx.insert(a).values(attemptValues(run, baseline, actor));
      }),
    get: (org, id) =>
      db.withOrg(org, async (tx) => {
        const [row] = await tx.select().from(r).where(scope(org, id));
        if (!row) throw missing();
        return runRow(row);
      }),
    teams: (org) =>
      db.withOrg(org, async (tx) =>
        (await tx.selectDistinct({ teamId: r.teamId }).from(r).where(eq(r.orgId, org))).map((row) => row.teamId),
      ),
    list: (org, f) =>
      db.withOrg(org, async (tx) =>
        (
          await tx
            .select()
            .from(r)
            .where(
              and(
                eq(r.orgId, org),
                f.workId ? eq(r.workId, f.workId) : undefined,
                f.teamIds ? inArray(r.teamId, f.teamIds) : undefined,
                f.teamId ? eq(r.teamId, f.teamId) : undefined,
                f.status ? eq(r.status, f.status) : undefined,
              ),
            )
            .orderBy(desc(r.createdAt), desc(r.id))
            .limit(f.limit ?? 50)
            .offset(f.offset ?? 0)
        ).map(runRow),
      ),
    latest: (org, ids) =>
      ids.length
        ? db.withOrg(org, async (tx) =>
            (
              await tx
                .selectDistinctOn([r.workId])
                .from(r)
                .where(and(eq(r.orgId, org), inArray(r.workId, [...ids])))
                .orderBy(r.workId, desc(r.createdAt), desc(r.id))
            ).map(runRow),
          )
        : Promise.resolve([]),
    attempts: (org, id, includeBlobs = true) =>
      db.withOrg(org, async (tx) => {
        if (includeBlobs)
          return (await tx.select().from(a).where(scopeA(org, id)).orderBy(a.attemptNo)).map(attemptRow);
        return (await tx.select(summaryColumns).from(a).where(scopeA(org, id)).orderBy(a.attemptNo)).map((row) =>
          light.parse(attemptData(row)),
        );
      }),
    attempt: (org, id, no) =>
      db.withOrg(org, async (tx) => {
        const [row] = await tx
          .select()
          .from(a)
          .where(and(scopeA(org, id), eq(a.attemptNo, no)));
        if (!row) throw missing();
        return attemptRow(row);
      }),
    // Serialize all branch settlements against the same best checkpoint and counters.
    mutate: (org, id, actor, change) =>
      db.withOrg(org, async (tx) => {
        const [row] = await tx.select().from(r).where(scope(org, id)).for('update');
        if (!row) throw missing();
        const run = runRow(row);
        const { result, attempt } = await change(run, async (no) => {
          const [t] = await tx
            .select()
            .from(a)
            .where(and(scopeA(org, id), eq(a.attemptNo, no)));
          return t && attemptRow(t);
        });
        if (attempt) await tx.insert(a).values(attemptValues(run, attempt, actor));
        await tx
          .update(r)
          .set({ ...runValues(run), version: row.version + 1 })
          .where(scope(org, id));
        return result;
      }),
  };
}
