import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import type {
  ParsedRequirement,
  TestTraceEntry,
  SpecChangeView,
  SpecChange,
  SpecTestReport,
  SpecLifecycle,
} from '@fasrun/plugin-spec-common';
import { sql, type SQL } from 'drizzle-orm';
import { changeProposal, currentSpecIndex, specLayer } from './schema/index.js';
export function lifecycleStore(db: OrgScopedDatabaseService, orgId: string) {
  return {
    read(repo: string, revision: string, works: SQL): Promise<SpecLifecycle> {
      return db.withOrg(orgId, async (tx) => {
        const changes = await tx.execute<SpecChangeView & Record<string, unknown>>(sql`
      select p.id,p.work_id as "workId",w.work_key as "workKey",w.title,p.change_dir as "changeDir",
        case when w.status in ('failed','cancelled') and p.status in ('draft','in_review') then 'rejected' else p.status end as status,p.updated_at as "updatedAt",
        p.requested_delta as request,coalesce(l.items,'[]'::jsonb) layers
      from ${changeProposal} p join (${works}) w on w.id=p.work_id
      left join lateral (select jsonb_agg(jsonb_build_object('layer',layer,'layerVersion',layer_version,
        'prUrl',pr_url,'prNumber',pr_number,'status',status,'updatedAt',updated_at) order by created_at) items
        from ${specLayer} where org_id=${orgId} and work_id=p.work_id) l on true
      where p.org_id=${orgId} order by p.updated_at desc,p.id`);
        const reports = await tx.execute<{ report: SpecTestReport }>(sql`
      select test_report as report from ${currentSpecIndex}
      where org_id=${orgId} and repo=${repo} and spec_version=${revision} and test_report->>'revision'=${revision}`);
        return { revision, changes: changes.rows, reports: reports.rows.map((r) => r.report) };
      });
    },
    saveDelta(id: string, delta: SpecChange) {
      return db.withOrg(orgId, async (tx) => {
        await tx.execute(
          sql`update ${changeProposal} set requested_delta=${JSON.stringify(delta)}::jsonb where org_id=${orgId} and id=${id}`,
        );
      });
    },
    report(report: SpecTestReport) {
      return db.withOrg(
        orgId,
        async (tx) =>
          (
            await tx.execute(sql`
      update ${currentSpecIndex} set test_report=${JSON.stringify(report)}::jsonb
      where org_id=${orgId} and repo=${report.repo} and capability=${report.capability} and spec_version=${report.revision}
      and (test_report is null or test_report->>'revision'<>${report.revision} or
        (test_report->>'runAt')::timestamptz < ${report.runAt}::timestamptz) returning id`)
          ).rows.length === 1,
      );
    },
  };
}

// Approval alone is not evidence that the requested change landed on the default branch.
export function matchesApprovedChange(
  delta: SpecChange,
  requirements: readonly ParsedRequirement[],
  traces?: readonly TestTraceEntry[],
): boolean {
  const current = requirements.find((r) => r.id === delta.requirementId);
  if (delta.operation === 'delete') return !current;
  if (!current) return false;
  if ('scenarioId' in delta) {
    if (!traces || !current.scenarios.some((s) => s.id === delta.scenarioId)) return false;
    const bindings = traces.filter(
      (t) => t.scenarioIds.includes(delta.scenarioId) && t.testCaseIds.includes(delta.testCaseId),
    );
    return delta.operation === 'unbind' ? bindings.length === 0 : bindings.some((t) => t.file === delta.testFile);
  }
  return (
    current.title === delta.title &&
    current.body.trim() === delta.body &&
    current.scenarios.length === delta.scenarios.length &&
    delta.scenarios.every(
      (s) =>
        current.scenarios.some((sc) => sc.id === s.id && sc.title === s.title && sc.body.trim() === s.body) &&
        (!s.testFile || traces?.some((t) => t.file === s.testFile && t.scenarioIds.includes(s.id))),
    )
  );
}
