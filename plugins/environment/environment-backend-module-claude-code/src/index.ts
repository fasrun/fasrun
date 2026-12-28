// Claude Code executor adapter module for FASRUN-NODE-SVC (SF-6 T005, D-5, R-environment-005, TC-DSP-006).
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { coreServices, createBackendModule } from '@fasrun/backend-plugin-api';
import {
  executorAdapterExtensionPoint,
  type ExecutorAdapter,
  type ExecutorInvocationContext,
  type ExecutorStreamEvent,
} from '@fasrun/plugin-environment-node';

export interface ClaudeCodeAdapterOptions {
  readonly executable?: string;
  readonly extraPrefixArgs?: readonly string[];
  readonly disallowedTools?: readonly string[];
}

function composePrompt(ctx: ExecutorInvocationContext): string {
  if (!ctx.fasfileConstraintsSummary.trim()) return ctx.prompt;
  return `${ctx.fasfileConstraintsSummary.trim()}\n\n---\n\n${ctx.prompt}`;
}

export function createClaudeCodeAdapter(options: ClaudeCodeAdapterOptions = {}): ExecutorAdapter {
  const executable = options.executable ?? 'claude';
  const extraPrefixArgs = options.extraPrefixArgs ?? [];
  const disallowedTools = options.disallowedTools ?? ['Bash(rm -rf /:*)'];

  return {
    executorKey: 'claude-code',
    displayName: 'Claude Code',

    buildCommand(ctx) {
      const mcpConfigPath = join(ctx.tmpDir, `claude-mcp-${ctx.runId}.json`);
      const mcpContent = JSON.stringify(
        {
          mcpServers: {
            fasrun: {
              type: 'http',
              url: ctx.mcpEndpointUrl,
              headers: {
                Authorization: `Bearer ${ctx.agentToken}`,
              },
            },
          },
        },
        null,
        2,
      );

      const args: string[] = [
        ...extraPrefixArgs,
        '-p',
        '--input-format',
        'stream-json',
        '--settings',
        JSON.stringify({ attribution: { commit: '', pr: '' }, includeCoAuthoredBy: false }),
        '--output-format',
        'stream-json',
        '--verbose',
        ...(ctx.mcpEndpointUrl && ctx.agentToken ? ['--mcp-config', mcpConfigPath] : []),
      ];

      if (ctx.reasoningEffort) args.push('--effort', ctx.reasoningEffort);
      if (ctx.model) {
        args.push('--model', ctx.model);
      }
      if (ctx.allowedTools.length > 0) {
        args.push('--allowedTools', ctx.allowedTools.join(','));
      }
      if (disallowedTools.length > 0) {
        args.push('--disallowedTools', disallowedTools.join(','));
      }

      return {
        command: executable,
        args,
        env: {},
        stdin:
          JSON.stringify({
            type: 'user',
            uuid: randomUUID(),
            parent_tool_use_id: null,
            message: { role: 'user', content: composePrompt(ctx) },
          }) + '\n',
        tempFiles: ctx.mcpEndpointUrl && ctx.agentToken ? [{ path: mcpConfigPath, content: mcpContent }] : [],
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
      if (['system', 'assistant'].includes(type) && (type !== 'system' || parsed['subtype'] === 'init')) {
        const model = parsed['model'] ?? (parsed['message'] as Record<string, unknown> | undefined)?.['model'];
        if (typeof model === 'string' && model !== 'unknown' && /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(model))
          events.push({ type: 'model', model });
      }

      if (type === 'system') {
        const subtype = typeof parsed['subtype'] === 'string' ? parsed['subtype'] : 'init';
        events.push({ type: 'status', status: subtype });
        return events;
      }

      if (type === 'assistant') {
        const message = parsed['message'] as Record<string, unknown> | undefined;
        const content = Array.isArray(message?.['content']) ? (message['content'] as Record<string, unknown>[]) : [];
        for (const block of content) {
          if (block['type'] === 'text' && typeof block['text'] === 'string') {
            events.push({ type: 'log', stream: 'stdout', text: block['text'] });
          } else if (block['type'] === 'tool_use') {
            const name = typeof block['name'] === 'string' ? block['name'] : '';
            const toolInput = (block['input'] ?? {}) as Record<string, unknown>;
            if (name === 'AskUserQuestion' || name === 'ask_user') {
              const prompt =
                typeof toolInput['question'] === 'string'
                  ? toolInput['question']
                  : typeof toolInput['prompt'] === 'string'
                    ? toolInput['prompt']
                    : JSON.stringify(toolInput);
              events.push({
                type: 'question',
                questionId: typeof block['id'] === 'string' ? block['id'] : 'q-claude',
                prompt,
              });
            } else {
              events.push({ type: 'log', stream: 'stdout', text: `[tool_use:${name}]` });
            }
          }
        }
        const usage = message?.['usage'] as Record<string, unknown> | undefined;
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
        return events;
      }

      if (type === 'error') {
        const msg =
          typeof parsed['message'] === 'string'
            ? parsed['message']
            : typeof parsed['error'] === 'string'
              ? parsed['error']
              : 'Claude Code error';
        if (/quota|rate.?limit|429/i.test(msg) || parsed['code'] === 'quota_exceeded') {
          const retryAfter =
            typeof parsed['retry_after_seconds'] === 'number' ? parsed['retry_after_seconds'] : undefined;
          events.push({
            type: 'quota_exhausted',
            ...(retryAfter !== undefined ? { retryAfterSeconds: retryAfter } : {}),
            message: msg,
          });
          return events;
        }
        events.push({ type: 'result', exitCode: 1, output: parsed });
        return events;
      }

      if (type === 'result') {
        const usage = parsed['usage'] as Record<string, unknown> | undefined;
        if (usage && typeof usage['input_tokens'] === 'number' && typeof usage['output_tokens'] === 'number') {
          const costUsd = typeof parsed['total_cost_usd'] === 'number' ? parsed['total_cost_usd'] : undefined;
          events.push({
            type: 'usage',
            cumulative: true,
            usage: {
              promptTokens: usage['input_tokens'],
              completionTokens: usage['output_tokens'],
              totalTokens: usage['input_tokens'] + usage['output_tokens'],
              ...(costUsd !== undefined ? { estimatedCostCents: Math.round(costUsd * 100) } : {}),
            },
          });
        }
        const isError = parsed['is_error'] === true || parsed['subtype'] === 'error';
        events.push({ type: 'result', exitCode: isError ? 1 : 0, output: parsed });
        return events;
      }

      return [...events, { type: 'log', stream: 'stdout', text: line }];
    },
  };
}

/** Module claude-code of the environment plugin (assembled in FASRUN-NODE-SVC). */
export const environmentClaudeCodeModule = createBackendModule({
  pluginId: 'environment',
  moduleId: 'claude-code',
  register(env) {
    env.registerInit({
      deps: {
        logger: coreServices.logger,
        adapters: executorAdapterExtensionPoint,
      },
      init({ logger, adapters }) {
        adapters.registerExecutorAdapter(createClaudeCodeAdapter());
        logger.info('environment module claude-code registered');
      },
    });
  },
});

export default environmentClaudeCodeModule;
