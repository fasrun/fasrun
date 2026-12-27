// Antigravity CLI (Agy) executor adapter module for FASRUN-NODE-SVC (SF-6 T005, D-5, R-environment-005, TC-DSP-006).
import { join } from 'node:path';
import { coreServices, createBackendModule } from '@fasrun/backend-plugin-api';
import {
  executorAdapterExtensionPoint,
  type ExecutorAdapter,
  type ExecutorInvocationContext,
  type ExecutorStreamEvent,
} from '@fasrun/plugin-environment-node';

export interface AgyAdapterOptions {
  readonly executable?: string;
  readonly extraPrefixArgs?: readonly string[];
  readonly mode?: string;
}

function composePrompt(ctx: ExecutorInvocationContext): string {
  if (!ctx.fasfileConstraintsSummary.trim()) return ctx.prompt;
  return `${ctx.fasfileConstraintsSummary.trim()}\n\n---\n\n${ctx.prompt}`;
}

export function createAgyAdapter(options: AgyAdapterOptions = {}): ExecutorAdapter {
  const executable = options.executable ?? 'agy';
  const extraPrefixArgs = options.extraPrefixArgs ?? [];

  return {
    executorKey: 'agy',
    displayName: 'Antigravity CLI (Agy)',

    buildCommand(ctx) {
      // Per D-5: `--settings <ephemeralJson>` applies strictly to this run and never mutates user settings.
      const settingsPath = join(ctx.tmpDir, `agy-settings-${ctx.runId}.json`);
      const settingsContent = JSON.stringify(
        {
          mcpServers:
            ctx.mcpEndpointUrl && ctx.agentToken
              ? {
                  fasrun: {
                    httpUrl: ctx.mcpEndpointUrl,
                    headers: {
                      Authorization: `Bearer ${ctx.agentToken}`,
                    },
                  },
                }
              : {},
        },
        null,
        2,
      );

      const args: string[] = [
        ...extraPrefixArgs,
        '-p',
        composePrompt(ctx),
        '--output-format',
        'stream-json',
        ...(ctx.outerSandbox || ctx.outerSeatbelt
          ? ['--no-server', '--log-file', join(ctx.tmpDir, 'agy.log')]
          : ['--sandbox']),
        '--settings',
        settingsPath,
        '--mode',
        ctx.stageRole === 'ai_review' ? 'plan' : (options.mode ?? (ctx.stageRole ? 'auto' : 'accept-edits')),
        ...(ctx.reasoningEffort ? ['--effort', ctx.reasoningEffort] : []),
      ];

      if (ctx.model) {
        args.push('--model', ctx.model);
      }

      return {
        command: executable,
        args,
        env: {},
        tempFiles: [{ path: settingsPath, content: settingsContent }],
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
      if (['init', 'result'].includes(type) && (type !== 'system' || parsed['subtype'] === 'init')) {
        const model = parsed['model'] ?? (parsed['payload'] as Record<string, unknown> | undefined)?.['model'];
        if (typeof model === 'string' && model !== 'unknown' && /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(model))
          events.push({ type: 'model', model });
      }

      if (type === 'init' || type === 'status') {
        const status = typeof parsed['status'] === 'string' ? parsed['status'] : type;
        const message = typeof parsed['message'] === 'string' ? parsed['message'] : undefined;
        events.push({ type: 'status', status, ...(message !== undefined ? { message } : {}) });
        return events;
      }

      if (type === 'message' || type === 'assistant' || type === 'tool_use' || type === 'tool_result') {
        const text =
          typeof parsed['content'] === 'string'
            ? parsed['content']
            : typeof parsed['text'] === 'string'
              ? parsed['text']
              : JSON.stringify(parsed);
        events.push({
          type: 'log',
          stream: 'stdout',
          text,
          ...(type.startsWith('tool_') || parsed['role'] === 'user' ? { toolOutput: true } : {}),
        });
        return events;
      }

      if (type === 'question' || type === 'input_required') {
        const prompt =
          typeof parsed['prompt'] === 'string'
            ? parsed['prompt']
            : typeof parsed['question'] === 'string'
              ? parsed['question']
              : JSON.stringify(parsed);
        events.push({
          type: 'question',
          questionId: typeof parsed['questionId'] === 'string' ? parsed['questionId'] : 'q-agy',
          prompt,
        });
        return events;
      }

      if (type === 'usage') {
        const promptTokens =
          typeof parsed['input_tokens'] === 'number'
            ? parsed['input_tokens']
            : typeof parsed['promptTokens'] === 'number'
              ? parsed['promptTokens']
              : 0;
        const completionTokens =
          typeof parsed['output_tokens'] === 'number'
            ? parsed['output_tokens']
            : typeof parsed['completionTokens'] === 'number'
              ? parsed['completionTokens']
              : 0;
        const totalTokens =
          typeof parsed['total_tokens'] === 'number' ? parsed['total_tokens'] : promptTokens + completionTokens;
        events.push({
          type: 'usage',
          usage: { promptTokens, completionTokens, totalTokens },
        });
        return events;
      }

      if (type === 'quota_exhausted' || type === 'error') {
        const msg =
          typeof parsed['message'] === 'string'
            ? parsed['message']
            : typeof parsed['error'] === 'string'
              ? parsed['error']
              : 'Agy execution error';
        if (type === 'quota_exhausted' || /quota|rate.?limit|429/i.test(msg)) {
          const retryAfter = typeof parsed['retryAfterSeconds'] === 'number' ? parsed['retryAfterSeconds'] : undefined;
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
        const stats = (parsed['stats'] ?? parsed['usage']) as Record<string, unknown> | undefined;
        if (stats) {
          const promptTokens =
            typeof stats['input_tokens'] === 'number'
              ? stats['input_tokens']
              : typeof stats['prompt_tokens'] === 'number'
                ? stats['prompt_tokens']
                : 0;
          const completionTokens =
            typeof stats['output_tokens'] === 'number'
              ? stats['output_tokens']
              : typeof stats['completion_tokens'] === 'number'
                ? stats['completion_tokens']
                : 0;
          if (promptTokens > 0 || completionTokens > 0) {
            events.push({
              type: 'usage',
              usage: {
                promptTokens,
                completionTokens,
                totalTokens: promptTokens + completionTokens,
              },
            });
          }
        }
        const isError = parsed['status'] === 'error' || parsed['is_error'] === true;
        events.push({ type: 'result', exitCode: isError ? 1 : 0, output: parsed });
        return events;
      }

      return [...events, { type: 'log', stream: 'stdout', text: line }];
    },
  };
}

/** Module agy of the environment plugin (assembled in FASRUN-NODE-SVC). */
export const environmentAgyModule = createBackendModule({
  pluginId: 'environment',
  moduleId: 'agy',
  register(env) {
    env.registerInit({
      deps: {
        logger: coreServices.logger,
        adapters: executorAdapterExtensionPoint,
      },
      init({ logger, adapters }) {
        adapters.registerExecutorAdapter(createAgyAdapter());
        logger.info('environment module agy registered');
      },
    });
  },
});

export default environmentAgyModule;
