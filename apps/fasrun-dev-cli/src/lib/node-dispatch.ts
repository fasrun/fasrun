import { execFile } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import {
  createNodeExecutionRunner,
  executeSandboxedAdapter,
  redactNodeText,
  type NodeExecutionRuntimeContext,
  type NodeGrpcClient,
} from '@fasrun/plugin-environment-backend';
import { createCodexAdapter } from '@fasrun/plugin-environment-backend-module-codex';
import { createClaudeCodeAdapter } from '@fasrun/plugin-environment-backend-module-claude-code';
import { createAgyAdapter } from '@fasrun/plugin-environment-backend-module-agy';
import {
  ExecutorKeySchema,
  CallModeSchema,
  type NodeStreamFrame,
  type ExecutionUsageSummary,
} from '@fasrun/plugin-environment-common';
import { executable } from './node-capabilities.js';

type Execute = (
  ctx: NodeExecutionRuntimeContext,
  log: (text: string) => void,
  ask: (id: string, prompt: string) => Promise<string>,
) => Promise<{ exitCode: number; summary?: string; tokens?: ExecutionUsageSummary }>;
export interface DispatchOptions {
  repositories?: Record<string, string>;
  root?: string;
  execute?: Execute;
}
const git = promisify(execFile);
const validPart = (text: unknown): text is string => typeof text === 'string' && /^[\w][\w.-]{0,150}$/.test(text);
export function createDispatchHandler(orgId: string, send: NodeGrpcClient['sendFrame'], options: DispatchOptions = {}) {
  const runner = createNodeExecutionRunner();
  const jobs = new Map<string, { abort: AbortController; answer?: (text: string) => void; done: Promise<void> }>();
  const root = options.root ?? join(homedir(), '.fasrun');
  async function receive(frame: NodeStreamFrame) {
    const { runId, payload: p } = frame;
    if (!validPart(runId)) return;
    const active = jobs.get(runId);
    if (frame.kind === 'cancel') {
      active?.abort.abort();
      return;
    }
    if (frame.kind === 'input_answer') {
      active?.answer?.(redactNodeText(p['answer']));
      return;
    }
    if (frame.kind !== 'dispatch' || active) return;
    const ids = { traceId: p['traceId'], parentSpanId: p['parentSpanId'] };
    const emit = (kind: 'status' | 'question' | 'log' | 'telemetry', data: Record<string, unknown>) =>
      send({ kind, runId, payload: { ...data, ...ids } });
    const abort = new AbortController();
    const job: { abort: AbortController; answer?: (text: string) => void; done: Promise<void> } = {
      abort,
      done: Promise.resolve(),
    };
    jobs.set(runId, job);
    const perform = async () => {
      emit('status', { status: 'running' });
      const workId = p['workId'],
        repo = p['repo'],
        attemptNumber = Number(p['attemptNumber']);
      const branch = p['baseBranch'] ?? 'main';
      if (
        !validPart(workId) ||
        typeof repo !== 'string' ||
        repo.split('/').length !== 2 ||
        !repo.split('/').every(validPart) ||
        typeof branch !== 'string' ||
        !branch.split('/').every(validPart) ||
        !Number.isSafeInteger(attemptNumber) ||
        attemptNumber < 1
      )
        throw new Error('invalid dispatch');
      const executorKey = ExecutorKeySchema.parse(p['executorKey']),
        callMode = CallModeSchema.parse(p['callMode']);
      const repoDir = options.repositories?.[repo] ?? join(root, 'repos', repo);
      if (!existsSync(repoDir) && p['github'] === true && !options.repositories?.[repo]) {
        mkdirSync(join(root, 'repos', repo.split('/')[0]!), { recursive: true, mode: 0o700 });
        await git(
          'git',
          ['clone', '--single-branch', '--branch', branch, 'https://github.com/' + repo + '.git', repoDir],
          { signal: abort.signal, timeout: 60000, env: { PATH: process.env.PATH, GIT_TERMINAL_PROMPT: '0' } },
        );
      }
      if (!existsSync(join(repoDir, '.git'))) throw new Error('missing checkout');
      const prompt = [p['title'], p['goal'], p['answer'], '在当前隔离分支完成变更、运行检查并提交，禁止推送。']
        .map((x) => redactNodeText(x))
        .filter(Boolean)
        .join('\n');
      const fasfileConstraintsSummary = redactNodeText(p['fasfileSummary'], 8192);
      const domains = p['allowedDomains'];
      const tools = p['allowedTools'];
      const log = (text: string, stream = 'stdout') => emit('log', { text: redactNodeText(text), stream });
      let tokens: ExecutionUsageSummary | undefined,
        summary = '',
        exitCode = 1;
      const handle = runner.start({
        orgId,
        runId,
        workId,
        attemptNumber,
        executorKey,
        repoDir,
        baseBranch: branch,
        runRootDir: join(root, 'worktrees', workId),
        useAttemptDirectory: true,
        prompt,
        fasfileConstraintsSummary,
        timeoutSeconds: Math.max(1, Math.ceil((Number(p['timeoutMs']) || 3600000) / 1000)),
        onQuestion: ({ questionId, prompt }) =>
          emit('question', { questionId: redactNodeText(questionId, 100), prompt: redactNodeText(prompt) }),
        async execute(ctx) {
          if (ctx.signal.aborted) return { exitCode: 1 };
          const ask = async (id: string, text: string) => {
            const next = Promise.withResolvers<string>();
            job.answer = next.resolve;
            ctx.signal.addEventListener('abort', () => next.reject(new Error('cancelled')), { once: true });
            ctx.enterWaitingInput(id, text);
            try {
              return await next.promise;
            } finally {
              delete job.answer;
              ctx.exitWaitingInput();
            }
          };
          if (options.execute) {
            const result = await options.execute(ctx, log, ask);
            exitCode = result.exitCode;
            summary = redactNodeText(result.summary);
            tokens = result.tokens;
          } else {
            const command = executable(executorKey === 'claude-code' ? 'claude' : executorKey);
            if (!command) throw new Error('executor unavailable');
            const adapter = {
              codex: createCodexAdapter,
              'claude-code': createClaudeCodeAdapter,
              agy: createAgyAdapter,
            }[executorKey]({ executable: command });
            let input = prompt;
            for (;;) {
              let question: { id: string; text: string } | undefined;
              const result = await executeSandboxedAdapter({
                adapter,
                requireIsolation: true,
                ctx: {
                  ...ctx,
                  executorKey,
                  callMode,
                  prompt: input,
                  fasfileConstraintsSummary,
                  mcpEndpointUrl: '',
                  agentToken: '',
                  allowedTools: Array.isArray(tools) ? tools.filter((x): x is string => typeof x === 'string') : [],
                  allowedDomains: Array.isArray(domains)
                    ? domains.filter((x): x is string => typeof x === 'string')
                    : [],
                },
                deniedReadPaths: [join(root, 'certs')],
                onChildProcess: ctx.registerChildProcess,
                onEvent: (event) => {
                  if (event.type === 'log') log(event.text, event.stream);
                  if (event.type === 'question') question = { id: event.questionId, text: event.prompt };
                },
              });
              tokens = result.usage;
              exitCode = result.exitCode;
              if (!question || ctx.signal.aborted) break;
              input += '\n' + redactNodeText(question.text) + '\n' + (await ask(question.id, question.text));
            }
          }
          return { exitCode };
        },
      });
      abort.signal.addEventListener(
        'abort',
        () => {
          void handle.cancel('cancelled');
        },
        { once: true },
      );
      const result = await handle.result;
      emit('telemetry', { activeElapsedMs: result.activeElapsedMs, tokens });
      emit('status', {
        status: result.status,
        exitCode: result.status === 'completed' ? 0 : exitCode || 1,
        commitSha: result.headCommitSha,
        activeElapsedMs: result.activeElapsedMs,
        tokens,
        summary: summary || result.failureKind || '已提交变更',
      });
    };
    job.done = perform()
      .catch(() => {
        emit('status', {
          status: abort.signal.aborted ? 'cancelled' : 'failed',
          exitCode: 1,
          summary: '无法准备仓库或执行器，请检查本地仓库映射、分支和执行器配置。',
        });
      })
      .finally(() => jobs.delete(runId));
    await job.done;
  }
  return {
    receive,
    async stop() {
      await Promise.all(
        [...jobs.values()].map((job) => {
          job.abort.abort();
          return job.done;
        }),
      );
    },
  };
}
