// Codex executor adapter module for FASRUN-NODE-SVC (SF-6 T005, D-5, R-environment-005, TC-DSP-006).
import { redactExecutorOutput } from '@fasrun/plugin-environment-common';
import { coreServices, createBackendModule } from '@fasrun/backend-plugin-api';
import {
  executorAdapterExtensionPoint,
  type ExecutorAdapter,
  type ExecutorInvocationContext,
  type ExecutorStreamEvent,
} from '@fasrun/plugin-environment-node';

function preview(input: unknown) {
  const text = redactExecutorOutput(typeof input === 'string' ? input : '', 2048);
  return Buffer.from(text)
    .subarray(0, 2048)
    .toString()
    .replace(/\uFFFD$/, '');
}

export interface CodexAdapterOptions {
  readonly executable?: string;
  readonly extraPrefixArgs?: readonly string[];
}

// Neutralize skill mentions in generated instructions only. Never rewrite the user's source text.
function unmentionSkills(prefix: string) {
  return prefix.replace(/\$+(?=[a-z][a-z0-9_-]*)/g, '');
}

function composePrompt(ctx: ExecutorInvocationContext): string {
  if (!ctx.fasfileConstraintsSummary.trim()) return ctx.prompt;
  return `${unmentionSkills(ctx.fasfileConstraintsSummary.trim())}\n\n---\n\n${ctx.prompt}`;
}

export function createCodexAdapter(options: CodexAdapterOptions = {}): ExecutorAdapter {
  const executable = options.executable ?? 'codex';
  const extraPrefixArgs = options.extraPrefixArgs ?? [];

  return {
    executorKey: 'codex',
    displayName: 'Codex',

    buildCommand(ctx) {
      const args: string[] = [
        ...extraPrefixArgs,
        'exec',
        '--json',
        '--sandbox',
        ...(ctx.outerSeatbelt ? ['danger-full-access', '--ephemeral'] : ['workspace-write']),
        '-C',
        ctx.worktreeDir,
        '-c',
        'approval_policy="never"',
        ...(ctx.mcpEndpointUrl && ctx.agentToken
          ? [
              '-c',
              `mcp_servers.fasrun.url=${JSON.stringify(ctx.mcpEndpointUrl)}`,
              '-c',
              'mcp_servers.fasrun.bearer_token_env_var="FASRUN_AGENT_TOKEN"',
            ]
          : []),
      ];

      if (ctx.reasoningEffort) args.push('--effort', ctx.reasoningEffort);
      if (ctx.model) {
        args.push('-m', ctx.model);
      }
      if (ctx.allowedDomains.length > 0) {
        args.push('-c', `sandbox_workspace_write.network_access=true`);
      }

      args.push('-');

      return {
        command: executable,
        args,
        env: {},
        stdin: composePrompt(ctx),
      };
    },

    parseStreamLine(line) {
      let parsed: Record<string, unknown>;
      try {
        const raw: unknown = JSON.parse(line);
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
          return [{ type: 'log', stream: 'stdout', text: line }];
        }
        parsed = raw as Record<string, unknown>;
      } catch {
        return [{ type: 'log', stream: 'stdout', text: line }];
      }

      const type = typeof parsed['type'] === 'string' ? parsed['type'] : '';
      const events: ExecutorStreamEvent[] = [];
      if (
        ['session_meta', 'thread.started', 'turn.started', 'turn.completed'].includes(type) &&
        (type !== 'system' || parsed['subtype'] === 'init')
      ) {
        const model = parsed['model'] ?? (parsed['payload'] as Record<string, unknown> | undefined)?.['model'];
        if (typeof model === 'string' && model !== 'unknown' && /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(model))
          events.push({ type: 'model', model });
      }

      if (type === 'thread.started' || type === 'turn.started') {
        events.push({ type: 'status', status: type });
        return events;
      }

      if (type === 'item.completed' || type === 'item.updated') {
        const item = (parsed['item'] ?? {}) as Record<string, unknown>;
        const itemType = typeof item['type'] === 'string' ? item['type'] : '';
        if (itemType === 'question' || itemType === 'ask_user') {
          events.push({
            type: 'question',
            questionId: typeof item['id'] === 'string' ? item['id'] : 'q-codex',
            prompt: typeof item['text'] === 'string' ? item['text'] : JSON.stringify(item),
          });
        } else if (itemType === 'command_execution') {
          const exit = item['exit_code'];
          const command = preview(item['command']).replace(/[\r\n]+/g, ' ');
          const output = preview(item['aggregated_output']);
          events.push({
            type: 'log',
            stream: 'stdout',
            text:
              '$ ' + command + (typeof exit === 'number' ? ' (exit ' + exit + ')' : '') + (output ? '\n' + output : ''),
            toolOutput: true,
          });
        } else if (itemType === 'file_change') {
          const files = Array.isArray(item['changes'])
            ? item['changes'].flatMap((row: unknown) => {
                if (!row || typeof row !== 'object' || !('path' in row) || typeof row.path !== 'string') return [];
                return [row.path + ('kind' in row && typeof row.kind === 'string' ? ' (' + row.kind + ')' : '')];
              })
            : [];
          events.push({
            type: 'log',
            stream: 'stdout',
            text: '修改文件: ' + preview(files.join(', ')),
            toolOutput: true,
          });
        } else if (typeof item['text'] === 'string') {
          events.push({
            type: 'log',
            stream: 'stdout',
            text: item['text'],
            ...(itemType === 'reasoning' ? { toolOutput: true } : {}),
          });
        } else {
          events.push({ type: 'log', stream: 'stdout', text: `[${itemType || 'item'}]` });
        }
        return events;
      }

      if (type === 'turn.completed') {
        const usage = parsed['usage'] as Record<string, unknown> | undefined;
        if (usage && typeof usage['input_tokens'] === 'number' && typeof usage['output_tokens'] === 'number') {
          events.push({
            type: 'usage',
            usage: {
              promptTokens: usage['input_tokens'],
              completionTokens: usage['output_tokens'],
              totalTokens: usage['input_tokens'] + usage['output_tokens'],
            },
          });
        }
        events.push({ type: 'result', exitCode: 0, output: parsed });
        return events;
      }

      if (type === 'turn.failed' || type === 'error') {
        const errObj = parsed['error'] as Record<string, unknown> | string | undefined;
        const msg =
          typeof errObj === 'string'
            ? errObj
            : typeof errObj?.['message'] === 'string'
              ? errObj['message']
              : typeof parsed['message'] === 'string'
                ? parsed['message']
                : 'Codex turn failed';
        if (/quota|rate.?limit|429/i.test(msg)) {
          events.push({ type: 'quota_exhausted', message: msg });
          return events;
        }
        events.push({ type: 'result', exitCode: 1, output: parsed });
        return events;
      }

      return [...events, { type: 'log', stream: 'stdout', text: line }];
    },
  };
}

/** Module codex of the environment plugin (assembled in FASRUN-NODE-SVC). */
export const environmentCodexModule = createBackendModule({
  pluginId: 'environment',
  moduleId: 'codex',
  register(env) {
    env.registerInit({
      deps: {
        logger: coreServices.logger,
        adapters: executorAdapterExtensionPoint,
      },
      init({ logger, adapters }) {
        adapters.registerExecutorAdapter(createCodexAdapter());
        logger.info('environment module codex registered');
      },
    });
  },
});

export default environmentCodexModule;
