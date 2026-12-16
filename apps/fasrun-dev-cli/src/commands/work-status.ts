// `fasrun work status` — poll work and MCP long-running task handle status (SF-8 T008, D-8, R-entry-007.S2, TC-MCP-003).
import type { McpWorkStatusResult } from '@fasrun/plugin-entry-common';
import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../base.js';
import { runWorkStatusCommand } from '../lib/work.js';

export default class WorkStatus extends BaseCommand {
  static override summary = 'Show work status and long-running task handle';
  static override description =
    'Fetches GET /api/orchestration/v1/works/:id. Output under --json matches the MCP `orchestration.get_work` contract.';

  static override args = {
    workId: Args.string({ description: 'Work / task ID (wrk_...)', required: true }),
  };

  static override flags = {
    endpoint: Flags.string({ description: 'Control plane URL (defaults to FASRUN_ENDPOINT or saved login)' }),
    org: Flags.string({ description: 'Organization ID scope header' }),
    team: Flags.string({ description: 'Team ID scope header' }),
    token: Flags.string({ description: 'Bearer token or PAT (defaults to FASRUN_API_KEY / saved login)' }),
  };

  async run(): Promise<McpWorkStatusResult> {
    const { args, flags } = await this.parse(WorkStatus);
    const result = await runWorkStatusCommand({
      workId: args.workId,
      ...(flags.endpoint !== undefined ? { endpoint: flags.endpoint } : {}),
      ...(flags.org !== undefined ? { orgId: flags.org } : {}),
      ...(flags.team !== undefined ? { teamId: flags.team } : {}),
      ...(flags.token !== undefined ? { token: flags.token } : {}),
    });

    if (!this.jsonEnabled()) {
      const urlNote = result.task.workbenchUrl ? ` (${result.task.workbenchUrl})` : '';
      this.log(`Work ${result.id} [${result.task.status}/${result.status}] ${result.title}${urlNote}`);
    }
    return result;
  }
}
