import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import type { SpecRepoSummary, SpecSearchHit } from '@fasrun/plugin-spec-common';
import { sql, type SQL } from 'drizzle-orm';
import { currentSpecIndex, driftFinding } from './schema/index.js';

export interface CatalogScope {
  orgId: string;
  teams?: readonly string[] | undefined;
}
export interface CatalogQuery extends CatalogScope {
  q: string;
  repo?: string | undefined;
  limit: number;
  offset: number;
}

export function createCatalogReader(
  database: OrgScopedDatabaseService,
  snapshots: (orgId: string, teams?: readonly string[], repo?: string) => SQL,
) {
  return {
    summary({ orgId, teams }: CatalogScope) {
      return database.withOrg(orgId, async (tx) => {
        // Pre-0006 rows use only their own cached markdown until the next sync rebuilds the index.
        const result = await tx.execute<SpecRepoSummary & Record<string, unknown>>(sql`
       select r.repo,r.team_id as "teamId",r.synced_at as "lastSyncedAt",
          s.passing as "passingScenarios",s.failing as "failingScenarios",s.caps as "capabilityCount",s.reqs as "requirementCount",s.scenarios as "scenarioCount",
          s.covered as "coveredScenarioCount",coalesce(s.verified,r.parsed_summary ? 'testTraces',false) as "traceVerified",
          d.high as "highDriftCount",
          (coalesce(s.failed,false) or coalesce((r.parsed_summary#>>'{mainline,revision}')=r.commit_sha
            and (r.parsed_summary#>>'{mainline,status}')='failure',false)) as "mainlineFailed",
          d.pending as "openDriftCount",d.created as "workCreatedDriftCount"
       from (${snapshots(orgId, teams)}) r
       cross join lateral (
         select count(*)::int caps,
          coalesce(sum(jsonb_array_length(jsonb_path_query_array(i.test_report,'$.results[*] ? (@.passed == true)'))) filter(where i.test_report->>'revision'=r.commit_sha),0)::int passing,
          coalesce(sum(jsonb_array_length(jsonb_path_query_array(i.test_report,'$.results[*] ? (@.passed == false)'))) filter(where i.test_report->>'revision'=r.commit_sha),0)::int failing,
          bool_or(i.test_report->>'revision'=r.commit_sha and i.test_report->'results' @> '[{"passed":false}]'::jsonb) failed,
          bool_and(i.covered_scenario_count is not null) verified,
          coalesce(sum(i.covered_scenario_count),0)::int covered,
          coalesce(sum(coalesce(i.requirement_count,regexp_count(r.parsed_summary->'specFiles'->>i.spec_path,'^[[:blank:]]*###[[:blank:]]+Requirement:',1,'n'))),0)::int reqs,
          coalesce(sum(coalesce(i.scenario_count,regexp_count(r.parsed_summary->'specFiles'->>i.spec_path,'^[[:blank:]]*####[[:blank:]]+Scenario:',1,'n'))),0)::int scenarios
         from ${currentSpecIndex} i where i.org_id=${orgId} and i.repo=r.repo and i.spec_version=r.commit_sha
       ) s
       cross join lateral (
         select (count(*) filter(where status='open'))::int pending,(count(*) filter(where status='open' and severity='high'))::int high,
          (count(*) filter(where status='work_created'))::int created
         from ${driftFinding} where org_id=${orgId} and repo=r.repo
       ) d order by r.repo`);
        return { items: result.rows, totalRepos: result.rows.length };
      });
    },
    search({ orgId, teams, repo, q, limit, offset }: CatalogQuery) {
      return database.withOrg(orgId, async (tx) => {
        const result = await tx.execute<{ items: SpecSearchHit[]; total: number }>(sql`
        with documents as (
          select r.repo,i.capability,i.spec_path as "specPath",e->>'id' as "requirementId",e->>'title' as title,
             concat_ws(' ',i.capability,e->>'id',e->>'title',e->>'content') as doc
          from (${snapshots(orgId, teams, repo)}) r
          join ${currentSpecIndex} i on i.org_id=${orgId} and i.repo=r.repo and i.spec_version=r.commit_sha
          cross join lateral jsonb_array_elements(coalesce(i.search_entries,(
            select jsonb_agg(jsonb_build_object('id',split_part(block,' ',1),'title',split_part(substr(block,length(split_part(block,' ',1))+2),chr(10),1),'content',block))
            from regexp_split_to_table(r.parsed_summary->'specFiles'->>i.spec_path,'(?n)^[[:blank:]]*###[[:blank:]]+Requirement:[[:blank:]]*') with ordinality as chunks(block,n) where n>1
          ))) as e
        ), hits as materialized (
          select repo,capability,"specPath","requirementId",title,substr(doc,greatest(1,pos-48),180) as snippet
          from documents cross join lateral (select strpos(lower(doc),lower(${q})) as pos) m where pos>0
        )
        select (select count(*)::int from hits) total,coalesce(jsonb_agg(p),'[]'::jsonb) items from
          (select * from hits order by repo,capability,"requirementId" limit ${limit} offset ${offset}) p`);
        return result.rows[0]!;
      });
    },
  };
}
