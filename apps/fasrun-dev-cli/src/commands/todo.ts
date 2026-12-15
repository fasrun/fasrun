// `fasrun todo` — list and resolve personal workbench todos via /api/entry/v1/todos (SF-7 T010, D-4, D-9, TC-PLATFORM-067).
import { Flags } from '@oclif/core';
import { BaseCommand } from '../base.js';
import { formatTodoTable, runTodoCommand, type TodoCommandResult } from '../lib/todo.js';

export default class Todo extends BaseCommand {
  static override summary = 'List or resolve pending Fasrun todos';
  static override description =
    'Queries GET /api/entry/v1/todos or resolves a todo via POST /api/entry/v1/todos/:id/resolve. Prints a table by default or a single JSON envelope with --json.';

  static override flags = {
    endpoint: Flags.string({ description: 'Control plane URL (defaults to FASRUN_ENDPOINT or saved login)' }),
    org: Flags.string({ description: 'Organization ID scope header' }),
    team: Flags.string({ description: 'Team ID scope filter' }),
    status: Flags.string({
      description: 'Todo status filter',
      options: ['pending', 'completed', 'invalidated'],
      default: 'pending',
    }),
    resolve: Flags.string({ description: 'Todo ID to resolve via POST /api/entry/v1/todos/:id/resolve' }),
    option: Flags.string({ description: 'Selected decision option ID when resolving' }),
    answer: Flags.string({ description: 'Free-text clarification answer when resolving' }),
    'adopt-recommended': Flags.boolean({
      description: 'Adopt the Agent recommended decision option when resolving',
      default: false,
    }),
  };

  async run(): Promise<TodoCommandResult> {
    const { flags } = await this.parse(Todo);
    const result = await runTodoCommand({
      ...(flags.endpoint !== undefined ? { endpoint: flags.endpoint } : {}),
      ...(flags.org !== undefined ? { orgId: flags.org } : {}),
      ...(flags.team !== undefined ? { teamId: flags.team } : {}),
      status: flags.status as 'pending' | 'completed' | 'invalidated',
      ...(flags.resolve !== undefined ? { resolveId: flags.resolve } : {}),
      ...(flags.option !== undefined ? { optionId: flags.option } : {}),
      ...(flags.answer !== undefined ? { answer: flags.answer } : {}),
      adoptRecommended: flags['adopt-recommended'],
    });

    if (!this.jsonEnabled()) {
      if (result.mode === 'list') {
        this.log(formatTodoTable(result.items).trimEnd());
      } else {
        this.log(`Resolved todo ${result.todo.id} (${result.todo.status}): ${result.todo.title}`);
      }
    }
    return result;
  }
}
