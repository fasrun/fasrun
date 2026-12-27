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
      const outer = ctx.outerSandbox || ctx.outerSeatbelt;
      const review = ctx.stageRole === 'ai_review';
      const args: string[] = [
        ...extraPrefixArgs,
        '-p',
        composePrompt(ctx),
        '--output-format',
        'stream-json',
        ...(outer
          ? ['--no-server', '--log-file', ctx.agentToken ? '/dev/null' : join(ctx.tmpDir, 'agy.log')]
          : ['--sandbox']),
        '--mode',
        review ? 'plan' : outer ? 'auto' : (options.mode ?? (ctx.stageRole ? 'auto' : 'accept-edits')),
        ...(outer && !review ? ['--dangerously-skip-permissions'] : []),
        ...(ctx.reasoningEffort ? ['--effort', ctx.reasoningEffort] : []),
      ];

      if (ctx.model) {
        args.push('--model', ctx.model);
      }

      return {
        command: executable,
        args,
        env: {},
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

      const kind = parsed['event'] ?? parsed['type'];
      const type = typeof kind === 'string' ? kind : '';
      const nested = parsed['event'] ? parsed[type] : undefined;
      const frame = nested && typeof nested === 'object' ? (nested as Record<string, unknown>) : parsed;
      const events: ExecutorStreamEvent[] = [];
      const emitUsage = (value: unknown, cumulative = false) => {
        if (!value || typeof value !== 'object') return;
        const stats = value as Record<string, unknown>;
        const tokens = (v: unknown) => (typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : 0);
        const promptTokens = tokens(stats['input_tokens'] ?? stats['prompt_tokens'] ?? stats['promptTokens']);
        const completionTokens = tokens(
          stats['output_tokens'] ?? stats['completion_tokens'] ?? stats['completionTokens'],
        );
        const totalTokens = tokens(stats['total_tokens']) || promptTokens + completionTokens;
        if (totalTokens)
          events.push({
            type: 'usage',
            usage: { promptTokens, completionTokens, totalTokens },
            ...(cumulative ? { cumulative: true } : {}),
          });
      };
      if (type === 'init' || type === 'result') {
        const model = frame['model'] ?? (frame['payload'] as Record<string, unknown> | undefined)?.['model'];
        if (typeof model === 'string' && model !== 'unknown' && /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(model))
          events.push({ type: 'model', model });
      }
      if (type === 'step_update') {
        const text = frame['text_delta'];
        if (typeof text === 'string' && text)
          events.push({
            type: 'log',
            stream: 'stdout',
            text,
            ...(frame['step_type'] === 'agent_response' ? {} : { toolOutput: true }),
          });
        emitUsage(frame['usage']);
        return events;
      }

      if (type === 'init' || type === 'status') {
        const status = typeof frame['status'] === 'string' ? frame['status'] : type;
        const message = typeof frame['message'] === 'string' ? frame['message'] : undefined;
        events.push({ type: 'status', status, ...(message !== undefined ? { message } : {}) });
        return events;
      }

      if (type === 'message' || type === 'assistant' || type === 'tool_use' || type === 'tool_result') {
        const text =
          typeof frame['content'] === 'string'
            ? frame['content']
            : typeof frame['text'] === 'string'
              ? frame['text']
              : JSON.stringify(parsed);
        events.push({
          type: 'log',
          stream: 'stdout',
          text,
          ...(type.startsWith('tool_') || frame['role'] === 'user' ? { toolOutput: true } : {}),
        });
        return events;
      }

      if (type === 'question' || type === 'input_required') {
        const prompt =
          typeof frame['prompt'] === 'string'
            ? frame['prompt']
            : typeof frame['question'] === 'string'
              ? frame['question']
              : JSON.stringify(parsed);
        events.push({
          type: 'question',
          questionId: typeof frame['questionId'] === 'string' ? frame['questionId'] : 'q-agy',
          prompt,
        });
        return events;
      }

      if (type === 'usage') {
        emitUsage(frame);
        return events;
      }

      if (type === 'quota_exhausted' || type === 'error') {
        const msg =
          typeof frame['message'] === 'string'
            ? frame['message']
            : typeof frame['error'] === 'string'
              ? frame['error']
              : 'Agy execution error';
        if (type === 'quota_exhausted' || /quota|rate.?limit|429/i.test(msg)) {
          const retryAfter = typeof frame['retryAfterSeconds'] === 'number' ? frame['retryAfterSeconds'] : undefined;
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
        const response = frame['response'];
        if (typeof response === 'string' && response) events.push({ type: 'log', stream: 'stdout', text: response });
        // The final invocation total replaces any partial step usage in the runner.
        emitUsage(frame['usage'] ?? frame['stats'], true);
        const isError =
          parsed['event'] === 'result'
            ? frame['status'] !== 'SUCCESS'
            : frame['status'] === 'error' || frame['is_error'] === true;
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
