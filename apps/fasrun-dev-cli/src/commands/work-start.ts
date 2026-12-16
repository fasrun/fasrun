// `fasrun work start` — start a new work with MCP-aligned long-running task handle output (SF-8 T008, D-8, R-entry-007.S2, TC-MCP-003).
import type { McpWorkStartResult } from '@fasrun/plugin-entry-common';
import { Flags } from '@oclif/core';
import { BaseCommand } from '../base.js';
import { runWorkStartCommand } from '../lib/work.js';

export default class WorkStart extends BaseCommand {
  static override summary = 'Start a new Fasrun work and return its long-running task handle';
  static override description =
    'Creates a work via POST /api/orchestration/v1/works. Output under --json matches the MCP `orchestration.start_work` contract.';

  static override flags = {
    project: Flags.string({ description: 'Target project ID', required: true }),
    title: Flags.string({ description: 'Work title', required: true }),
    team: Flags.string({ description: 'Target team ID' }),
    repo: Flags.string({ description: 'Target repository (owner/repo)' }),
    'work-type': Flags.string({
      description: 'Work category',
      options: ['feature', 'bug', 'maintenance', 'exploration'],
      default: 'feature',
    }),
    goal: Flags.string({ description: 'Work goal description' }),
    'call-mode': Flags.string({
      description: 'Model invocation mode',
      options: ['personal_subscription', 'team_api'],
      default: 'personal_subscription',
    }),
    'process-template': Flags.string({ description: 'Optional process template ID' }),
    endpoint: Flags.string({ description: 'Control plane URL (defaults to FASRUN_ENDPOINT or saved login)' }),
    org: Flags.string({ description: 'Organization ID scope header' }),
    token: Flags.string({ description: 'Bearer token or PAT (defaults to FASRUN_API_KEY / saved login)' }),
  };

  async run(): Promise<McpWorkStartResult> {
    const { flags } = await this.parse(WorkStart);
    const result = await runWorkStartCommand({
      projectId: flags.project,
      title: flags.title,
      ...(flags.team !== undefined ? { teamId: flags.team } : {}),
      ...(flags.repo !== undefined ? { repo: flags.repo } : {}),
      workType: flags['work-type'] as 'feature' | 'bug' | 'maintenance' | 'exploration',
      ...(flags.goal !== undefined ? { goal: flags.goal } : {}),
      callMode: flags['call-mode'] as 'personal_subscription' | 'team_api',
      ...(flags['process-template'] !== undefined ? { processTemplateId: flags['process-template'] } : {}),
      ...(flags.endpoint !== undefined ? { endpoint: flags.endpoint } : {}),
      ...(flags.org !== undefined ? { orgId: flags.org } : {}),
      ...(flags.token !== undefined ? { token: flags.token } : {}),
    });

    if (!this.jsonEnabled()) {
      this.log(`Started work ${result.work.id} [${result.task.status}/${result.work.status}]: ${result.work.title}`);
    }
    return result;
  }
}
