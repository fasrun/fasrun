// `fasrun todo answer` — answer/resolve a pending todo with MCP-aligned output (SF-8 T008, D-8, R-entry-007.S2, TC-MCP-003).
import type { McpTodoAnswerResult } from '@fasrun/plugin-entry-common';
import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../base.js';
import { runTodoAnswerCommand } from '../lib/work.js';

export default class TodoAnswer extends BaseCommand {
  static override summary = 'Answer or resolve a pending Fasrun todo';
  static override description =
    'Submits a resolution via POST /api/entry/v1/todos/:id/resolve. Output under --json matches the MCP `entry.answer_todo` contract.';

  static override args = {
    todoId: Args.string({ description: 'Todo ID (tod_...)', required: true }),
  };

  static override flags = {
    option: Flags.string({ description: 'Selected decision option ID' }),
    answer: Flags.string({ description: 'Clarification answer text' }),
    decision: Flags.string({
      description: 'Explicit resolution decision',
      options: ['approve', 'reject', 'adopt_recommendation', 'answer'],
    }),
    'adopt-recommended': Flags.boolean({
      description: 'Adopt the Agent recommended option',
      default: false,
    }),
    endpoint: Flags.string({ description: 'Control plane URL (defaults to FASRUN_ENDPOINT or saved login)' }),
    org: Flags.string({ description: 'Organization ID scope header' }),
    team: Flags.string({ description: 'Team ID scope header' }),
    token: Flags.string({ description: 'Bearer token or PAT (defaults to FASRUN_API_KEY / saved login)' }),
  };

  async run(): Promise<McpTodoAnswerResult> {
    const { args, flags } = await this.parse(TodoAnswer);
    const result = await runTodoAnswerCommand({
      todoId: args.todoId,
      ...(flags.option !== undefined ? { optionId: flags.option } : {}),
      ...(flags.answer !== undefined ? { answer: flags.answer } : {}),
      ...(flags.decision !== undefined
        ? { decision: flags.decision as 'approve' | 'reject' | 'adopt_recommendation' | 'answer' }
        : {}),
      adoptRecommended: flags['adopt-recommended'],
      ...(flags.endpoint !== undefined ? { endpoint: flags.endpoint } : {}),
      ...(flags.org !== undefined ? { orgId: flags.org } : {}),
      ...(flags.team !== undefined ? { teamId: flags.team } : {}),
      ...(flags.token !== undefined ? { token: flags.token } : {}),
    });

    if (!this.jsonEnabled()) {
      this.log(
        `Answered todo ${result.todoId} [${result.status}] via ${result.resolvedChannel ?? 'cli'}: ${result.title}`,
      );
    }
    return result;
  }
}
