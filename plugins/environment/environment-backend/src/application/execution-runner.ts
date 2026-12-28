// Node-side isolated git worktree, attempt branch, pre/post hooks, active-elapsed timeout, zero-commit check, cancel & takeover lifecycle manager (SF-6 T004, D-4, R-environment-004).
import { execFile as execFileCb, spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, statSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { StallWatchdog, type ActivitySnapshot, type ExecutorActivity } from './stall-watchdog.js';
import { ActiveExecutionTimer, formatAttemptBranchName, type ExecutionFailureKind } from './execution-chain.js';
import { runE2eVerificationStep, type E2eTestAccountClient, type RunE2eVerificationResult } from './e2e-evidence.js';
import type { AuditService, FileStorageService } from '@fasrun/backend-plugin-api';
import type {
  E2eVerificationConfig,
  ExecutionHookConfig,
  ExecutionRunStatus,
  ExecutorKey,
} from '@fasrun/plugin-environment-common';
import type { ExecutionHook } from '@fasrun/plugin-environment-node';

const execFile = promisify(execFileCb);

export interface HookExecutionResult {
  readonly name: string;
  readonly phase: 'pre' | 'post';
  readonly exitCode: number;
  readonly timedOut: boolean;
  readonly output: string;
}

export interface NodeExecutorOutcome {
  readonly exitCode: number;
  readonly summary?: Record<string, unknown>;
  readonly errorMessage?: string;
}

export interface TakeoverMetadata {
  readonly workId: string;
  readonly runId: string;
  readonly branchName: string;
  readonly headCommitSha: string;
  readonly worktreeDir: string;
  readonly takenOverBy: string;
  readonly takenOverAt: string;
  readonly reason?: string;
  readonly autoRetryLocked: true;
}

export const BASELINE_COMMIT_INSTRUCTION =
  '必须基于当前基线 HEAD 新增独立提交，严禁 git commit --amend、git rebase 或 git reset 改写基线提交历史。' +
  '若对应代码此前已合入主干，仅需补充验证、补测或勾选 tasks.md，也必须新增一笔提交，严禁 amend 基线提交。';

export interface NodeExecutionRuntimeContext {
  readonly prompt: string;
  readonly runId: string;
  readonly workId: string;
  readonly orgId: string;
  readonly worktreeDir: string;
  readonly tmpDir: string;
  readonly branchName: string;
  readonly baseCommitSha: string;
  readonly signal: AbortSignal;
  readonly enterWaitingInput: (questionId: string, prompt: string) => void;
  readonly exitWaitingInput: () => void;
  readonly activity: (event: ExecutorActivity) => void;
  readonly registerChildProcess: (child: ChildProcess) => void;
}

export interface CommitPolicy {
  requireDco?: boolean | undefined;
  requireConventionalCommit?: boolean | undefined;
  requireChangesetForPackages?: boolean | string[] | undefined;
  signOffName?: string | undefined;
  signOffEmail?: string | undefined;
  coAuthor?: string | undefined;
}
export interface NodeExecutionJob {
  readonly commitPolicy?: CommitPolicy;
  readonly reviewBundle?: { base: string; head: string; data: string };
  readonly expectedBase?: string;
  readonly prepare?: (tree: string, tmp: string, signal: AbortSignal) => Promise<void>;
  readonly validateSpec?: (tree: string, tmp: string, signal: AbortSignal) => Promise<string>;

  readonly reviewCommit?: (
    artifact: CommitArtifact & {
      commitSha: string;
      baseCommitSha: string;
      newCommitCount: number;
      checksPassed: boolean;
    },
  ) => Promise<void>;

  readonly runId: string;
  readonly workId: string;
  readonly orgId: string;
  readonly attemptNumber: number;
  readonly executorKey: ExecutorKey;
  readonly repoDir: string;
  readonly runRootDir: string;
  readonly useAttemptDirectory?: boolean;
  readonly baseBranch?: string;
  readonly resumeFromBranch?: string;
  readonly prompt: string;
  readonly fasfileConstraintsSummary?: string;
  readonly requireCommits?: boolean;
  readonly stallTimeoutMs?: number;
  readonly tickMs?: number;
  readonly onCheckpoint?: (text: string) => void;
  readonly onActivity?: (activity: ActivitySnapshot) => void;
  readonly timeoutSeconds?: number;
  readonly killGraceMs?: number;
  readonly preHooks?: readonly ExecutionHookConfig[];
  readonly postHooks?: readonly ExecutionHookConfig[];
  readonly extensionHooks?: readonly ExecutionHook[];
  readonly e2eVerification?: {
    readonly stepId: string;
    readonly config: E2eVerificationConfig;
    readonly fileStorage: FileStorageService;
    readonly testAccountClient?: E2eTestAccountClient;
    readonly audit?: AuditService;
    readonly actorId: string;
    readonly requestId: string;
    readonly onEvidencePersisted?: (evidenceRefs: readonly string[]) => Promise<void>;
  };
  readonly env?: Readonly<Record<string, string>>;
  readonly execute: (ctx: NodeExecutionRuntimeContext) => Promise<NodeExecutorOutcome>;
  readonly onStatusChange?: (status: ExecutionRunStatus, detail?: string) => void | Promise<void>;
  readonly onQuestion?: (question: { readonly questionId: string; readonly prompt: string }) => void;
  readonly onUploadOutput?: (payload: {
    readonly runId: string;
    readonly summary: Record<string, unknown>;
  }) => Promise<string>;
  readonly onRevokeCredentials?: (runId: string) => Promise<void>;
  readonly clock?: () => number;
}

interface CommitArtifact {
  linesChanged: number;
  changedFiles: string[];
  diffStat: string;
  commitSubject: string;
  bundleBase64?: string;
  bundleTruncated?: boolean;
}
function commitIdentity(policy?: CommitPolicy) {
  const name = policy?.signOffName ?? 'fasrun-dev[bot]';
  const email = policy?.signOffEmail ?? '352286648+fasrun-dev[bot]@users.noreply.github.com';
  if (!/^[^<>\r\n]{1,120}$/.test(name) || !/^[^<>\s]+@[^<>\s]+$/.test(email)) throw Error('Invalid commit identity');
  return { name, email };
}
const validSignoff = /^[^<>\r\n]+ <[^<>\s]+@[^<>\s]+>$/m;
async function baselineDiagnostic(cwd: string, base: string) {
  try {
    await git(cwd, ['merge-base', '--is-ancestor', base, 'HEAD']);
    return '';
  } catch (error) {
    return (error as { code?: number }).code === 1
      ? '提交历史已改写基线提交，请基于基线 HEAD 新增提交，严禁 amend 或改写基线历史。'
      : '无法校验基线提交与 HEAD 的祖先关系，请检查 Git 仓库和提交历史。';
  }
}

export async function signOffRange(cwd: string, base: string, policy: CommitPolicy) {
  const range = base + '..HEAD';
  await git(cwd, ['merge-base', '--is-ancestor', base, 'HEAD']);
  const commits = (await git(cwd, ['rev-list', range])).split('\n');
  let missing = -1;
  for (const [index, id] of commits.entries()) {
    if (!id) continue;
    const trailers = await git(cwd, ['log', '-1', '--pretty=%(trailers:key=Signed-off-by,valueonly)', id]);
    if (!validSignoff.test(trailers)) {
      missing = index;
      if (index > 0) break;
    }
  }
  if (missing === -1) return;
  const identity: Record<string, string> = {};
  const { name, email } = commitIdentity(policy);

  for (const [key, value] of [
    ['name', name],
    ['email', email],
  ] as const) {
    if (!(await git(cwd, ['config', '--local', '--get', 'user.' + key]).catch(() => ''))) {
      identity['GIT_AUTHOR_' + key.toUpperCase()] = value;
      identity['GIT_COMMITTER_' + key.toUpperCase()] = value;
    }
  }
  if (missing > 0) {
    if (await git(cwd, ['rev-list', '--merges', range])) throw Error('无法自动补签包含合并提交的交付范围');
    const tree = await git(cwd, ['rev-parse', 'HEAD^{tree}']);
    try {
      await git(cwd, ['rebase', '--signoff', '--no-gpg-sign', '--keep-empty', '--empty=keep', base], true, identity);
      if (
        (await git(cwd, ['rev-parse', 'HEAD^{tree}'])) !== tree ||
        Number(await git(cwd, ['rev-list', '--count', range])) !== commits.length
      )
        throw Error('Rebase changed delivery');
    } catch (err) {
      await git(cwd, ['rebase', '--abort']).catch(() => undefined);
      throw err;
    }
    return;
  } else {
    await git(
      cwd,
      ['commit', '--amend', '--only', '--no-edit', '--allow-empty', '--signoff', '--no-gpg-sign'],
      true,
      identity,
    );
  }
}
async function checkCommits(cwd: string, range: string, policy: CommitPolicy) {
  const hashes = await git(cwd, ['rev-list', range]);
  for (const id of hashes.split('\n')) {
    const title = await git(cwd, ['log', '-1', '--pretty=%s', id]);
    if (policy.requireConventionalCommit && !/^[a-z][a-z0-9-]*(?:\([^\r\n()]+\))?!?: \S/.test(title))
      return '提交标题不符合 Conventional Commits 规范';
    if (policy.requireDco) {
      const trailers = await git(cwd, ['log', '-1', '--pretty=%(trailers:key=Signed-off-by,valueonly)', id]);
      if (!validSignoff.test(trailers)) return 'DCO 校验失败，提交缺少有效 Signed-off-by';
    }
  }
  const required = policy.requireChangesetForPackages;
  if (required) {
    const paths = (await git(cwd, ['diff', '--no-renames', '--name-only', '-z', range], false)).split('\0');
    const roots = Array.isArray(required) ? required : ['packages/', 'plugins/'];
    if (paths.some((file) => roots.some((root) => file.startsWith(root.replace(/\/?\*+$/, '').replace(/\/?$/, '/'))))) {
      const added = (await git(cwd, ['diff', '--diff-filter=A', '--name-only', '-z', range], false)).split('\0');
      if (!added.some((p) => /^\.changeset\/(?!README\.md$)[^/]+\.md$/.test(p)))
        return '包变更必须新增 .changeset/*.md';
    }
  }
  return '';
}
async function collectArtifact(cwd: string, tmp: string, base: string, head: string): Promise<CommitArtifact> {
  if (![base, head].every((s) => /^[0-9a-f]{40}$/.test(s)) || base === head) throw Error('Invalid commit range');
  await git(cwd, ['merge-base', '--is-ancestor', base, head]);
  const range = base + '..HEAD';
  const paths = await git(
    cwd,
    ['diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--name-only', '-z', range],
    false,
  );
  if (Buffer.byteLength(paths) > 128 * 1024) throw Error('File list too large');
  const changedFiles = paths.split('\0').filter(Boolean);
  const diffStat = (await git(cwd, ['diff', '--no-ext-diff', '--no-textconv', '--stat', range])).slice(-16384);
  const commitSubject = (await git(cwd, ['log', '-1', '--pretty=%s'])).slice(0, 512);
  const counts = await git(
    cwd,
    ['diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--numstat', '-z', range],
    false,
  );
  const linesChanged = counts.split('\0').reduce((total, row) => {
    const match = /^(\d+)\t(\d+)\t/.exec(row);
    return total + (match ? Number(match[1]) + Number(match[2]) : 0);
  }, 0);
  const meta = { linesChanged, changedFiles, diffStat, commitSubject };
  const dir = mkdtempSync(join(tmp, 'delivery-'));
  try {
    const output = join(dir, 'attempt.bundle');
    await git(cwd, ['bundle', 'create', '--version=2', output, range]);
    if ((await git(cwd, ['rev-parse', 'HEAD'])) !== head) throw Error('HEAD changed');
    if (statSync(output).size > 8 * 1024 * 1024) return { ...meta, bundleTruncated: true };
    return { ...meta, bundleBase64: readFileSync(output).toString('base64') };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
export interface NodeExecutionResult extends Partial<CommitArtifact> {
  readonly runId: string;
  readonly workId: string;
  readonly attemptNumber: number;
  readonly branchName: string;
  readonly baseCommitSha: string;
  readonly headCommitSha: string;
  readonly newCommitCount: number;
  readonly status: 'completed' | 'failed' | 'cancelled' | 'taken_over';
  readonly failureKind?: ExecutionFailureKind;
  readonly failureDetail?: string;
  readonly activeElapsedMs: number;
  readonly hookResults: readonly HookExecutionResult[];
  readonly e2eVerificationResult?: RunE2eVerificationResult;
  readonly outputDataRef?: string;
  readonly credentialsRevoked: boolean;
  readonly tmpCleaned: boolean;
  readonly takeover?: TakeoverMetadata;
}

export interface NodeExecutionHandle {
  readonly runId: string;
  readonly branchName: string;
  readonly result: Promise<NodeExecutionResult>;
  getStatus(): ExecutionRunStatus;
  cancel(reason?: string): Promise<void>;
  takeover(input: { readonly actorId: string; readonly reason?: string }): Promise<TakeoverMetadata>;
  answerQuestion(questionId: string, answer: string): void;
}

export interface NodeExecutionRunner {
  start(job: NodeExecutionJob): NodeExecutionHandle;
  getActiveRunIds(): readonly string[];
}

async function git(
  cwd: string,
  args: readonly string[],
  trim = true,
  identity: Record<string, string> = {},
): Promise<string> {
  const { stdout } = await execFile(
    'git',
    ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-c', 'credential.helper=', ...args],
    {
      timeout: 90000,
      cwd,
      env: {
        PATH: process.env['PATH'] ?? '/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin',
        GIT_TERMINAL_PROMPT: '0',
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_CONFIG_GLOBAL: '/dev/null',
        GIT_NO_REPLACE_OBJECTS: '1',
        GIT_ALLOW_PROTOCOL: 'file',
        ...identity,
      },
    },
  );
  return trim ? stdout.trim() : stdout;
}

async function terminateProcessTree(child: ChildProcess, graceMs: number): Promise<void> {
  if (child.exitCode !== null || child.killed) return;
  try {
    child.kill('SIGTERM');
  } catch {
    return;
  }
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      if (child.exitCode === null) {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
      }
      resolve();
    }, graceMs);
    timer.unref();
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

async function runShellHook(
  hook: ExecutionHookConfig,
  phase: 'pre' | 'post',
  cwd: string,
  tmpDir: string,
  extraEnv: Readonly<Record<string, string>>,
  signal: AbortSignal,
  killGraceMs: number,
): Promise<HookExecutionResult> {
  return new Promise<HookExecutionResult>((resolve) => {
    const child = spawn('/bin/sh', ['-c', hook.command], {
      cwd,
      env: {
        PATH: process.env['PATH'] ?? '/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin',
        TMPDIR: tmpDir,
        ...extraEnv,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let output = '';
    let timedOut = false;
    let settled = false;

    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      output += chunk.toString('utf8');
    });

    const onAbort = () => {
      void terminateProcessTree(child, killGraceMs);
    };
    signal.addEventListener('abort', onAbort, { once: true });

    const timeoutTimer = setTimeout(() => {
      timedOut = true;
      void terminateProcessTree(child, killGraceMs);
    }, hook.timeoutSeconds * 1000);
    timeoutTimer.unref();

    const finish = (code: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutTimer);
      signal.removeEventListener('abort', onAbort);
      resolve({
        name: hook.name,
        phase,
        exitCode: timedOut ? 124 : (code ?? 1),
        timedOut,
        output: output.trim(),
      });
    };

    child.once('error', (err) => {
      output += err.message;
      finish(1);
    });
    child.once('close', (code) => {
      finish(code);
    });
  });
}

export function createNodeExecutionRunner(): NodeExecutionRunner {
  const activeHandles = new Map<string, NodeExecutionHandle>();

  return {
    getActiveRunIds() {
      return [...activeHandles.keys()];
    },

    start(job) {
      const branchName = formatAttemptBranchName(job.workId, job.attemptNumber);
      const runDir = join(job.runRootDir, job.useAttemptDirectory ? 'attempt-' + job.attemptNumber : job.runId);
      const worktreeDir = join(runDir, 'worktree');
      const tmpDir = join(runDir, 'tmp');
      const requireCommits = job.requireCommits ?? true;
      const executionPrompt =
        requireCommits && !job.reviewBundle && !job.prompt.includes(BASELINE_COMMIT_INSTRUCTION)
          ? BASELINE_COMMIT_INSTRUCTION + '\n' + job.prompt
          : job.prompt;
      const timeoutMs = (job.timeoutSeconds ?? 3600) * 1000;
      const killGraceMs = job.killGraceMs ?? 250;
      const clock = job.clock ?? (() => Date.now());

      const abortController = new AbortController();
      const childProcesses = new Set<ChildProcess>();
      const hookResults: HookExecutionResult[] = [];

      let currentStatus: ExecutionRunStatus = 'preparing';
      let cancelRequested = false;
      let cancelReason: string | undefined;
      let takeoverInfo: { readonly actorId: string; readonly reason?: string; readonly at: string } | undefined;
      let timedOut = false;
      let baseCommitSha = '';
      let worktreeCreated = false;

      const setStatus = async (next: ExecutionRunStatus, detail?: string): Promise<void> => {
        currentStatus = next;
        if (job.onStatusChange) {
          await job.onStatusChange(next, detail);
        }
      };

      const killAllChildren = async (): Promise<void> => {
        await Promise.all([...childProcesses].map((child) => terminateProcessTree(child, killGraceMs)));
      };

      let timeoutDetail = '';
      const checkpoint =
        requireCommits && !job.reviewBundle && timeoutMs >= 1800000
          ? '执行时限仅剩约 10 分钟，请先落盘并新增提交保存已验证的阶段进展，记录未完成项，不得跳过测试或审批。'
          : '';
      let reminded = false;
      const watchdog = new StallWatchdog({
        clock,
        tickMs: Math.max(1, job.tickMs ?? 30000),
        timeoutMs: Math.max(1, job.stallTimeoutMs ?? 900000),
        publish(activity) {
          job.onActivity?.(activity);
          if (
            checkpoint &&
            !reminded &&
            !abortController.signal.aborted &&
            activity.state !== 'stalled' &&
            activity.state !== 'timed_out' &&
            timer.getActiveElapsedMs() >= timeoutMs - 600000
          ) {
            reminded = true;
            job.onCheckpoint?.(checkpoint);
          }
        },
        onStall(summary) {
          timedOut = true;
          timeoutDetail = summary;
          abortController.abort(new Error(summary));
          void killAllChildren();
        },
      });
      const timer = new ActiveExecutionTimer({
        timeoutMs,
        clock: watchdog.now,
        onTimeout: () => {
          watchdog.stallCheck(true);
        },
      });

      const runHooksForPhase = async (phase: 'pre' | 'post'): Promise<boolean> => {
        const shellHooks = phase === 'pre' ? (job.preHooks ?? []) : (job.postHooks ?? []);
        for (const hook of shellHooks) {
          const res = await runShellHook(
            hook,
            phase,
            worktreeDir,
            tmpDir,
            job.env ?? {},
            abortController.signal,
            killGraceMs,
          );
          hookResults.push(res);
          if (res.exitCode !== 0) {
            return false;
          }
        }

        const extHooks = (job.extensionHooks ?? []).filter((h) => h.phase === phase);
        for (const hook of extHooks) {
          const res = await hook.run({
            runId: job.runId,
            workId: job.workId,
            orgId: job.orgId,
            phase,
            worktreeDir,
            tmpDir,
            env: { TMPDIR: tmpDir, ...(job.env ?? {}) },
            signal: abortController.signal,
          });
          hookResults.push({
            name: hook.name,
            phase,
            exitCode: res.exitCode,
            timedOut: false,
            output: res.output ?? '',
          });
          if (res.exitCode !== 0) {
            return false;
          }
        }

        return true;
      };

      const executeLifecycle = async (): Promise<NodeExecutionResult> => {
        let finalStatus: 'completed' | 'failed' | 'cancelled' | 'taken_over' = 'failed';
        let failureKind: ExecutionFailureKind | undefined;
        let failureDetail: string | undefined;
        let artifact: CommitArtifact | undefined;
        let headCommitSha: string | undefined;
        let newCommitCount = 0;
        let outputDataRef: string | undefined;
        let credentialsRevoked = false;
        let tmpCleaned: boolean;
        let takeoverResult: TakeoverMetadata | undefined;
        let e2eVerificationResult: RunE2eVerificationResult | undefined;
        let executorSummary: Record<string, unknown> = {};

        try {
          await setStatus('preparing');
          mkdirSync(tmpDir, { recursive: true });
          mkdirSync(runDir, { recursive: true });

          // Create isolated git worktree checked out on fasrun/<workId>/attempt-<n>
          // Resumes from prior attempt branch HEAD when repairing or retrying.
          const startRef = job.resumeFromBranch ?? job.baseBranch ?? 'HEAD';
          if (job.useAttemptDirectory) {
            // A linked worktree needs writes to host refs. Give this sandbox a private .git instead.
            mkdirSync(worktreeDir, { mode: 0o700 });
            worktreeCreated = true;
            await git(worktreeDir, ['init', '--quiet']);
            const { name, email } = commitIdentity(job.commitPolicy);
            await git(worktreeDir, ['config', 'user.name', name]);
            await git(worktreeDir, ['config', 'user.email', email]);
            await git(worktreeDir, ['fetch', '--no-tags', '--', job.repoDir, startRef]);
            let target = 'FETCH_HEAD';
            if (job.reviewBundle) {
              const { base, head, data } = job.reviewBundle;
              if (![base, head].every((v) => /^[0-9a-f]{40}$/.test(v)) || data.length > 11184812)
                throw Error('Invalid review bundle');
              const path = join(tmpDir, 'review.bundle');
              writeFileSync(path, Buffer.from(data, 'base64'), { flag: 'wx', mode: 0o600 });
              await git(worktreeDir, ['merge-base', '--is-ancestor', base, 'FETCH_HEAD']);
              await git(worktreeDir, ['bundle', 'verify', path]);
              await git(worktreeDir, ['bundle', 'unbundle', path]);
              await git(worktreeDir, ['merge-base', '--is-ancestor', base, head]);
              target = head;
            }
            await git(worktreeDir, ['checkout', '-b', branchName, target]);
          } else {
            await git(job.repoDir, ['worktree', 'add', '-B', branchName, worktreeDir, startRef]);
            worktreeCreated = true;
          }
          baseCommitSha = await git(worktreeDir, ['rev-parse', 'HEAD']);
          headCommitSha = baseCommitSha;
          if (job.expectedBase && baseCommitSha !== job.expectedBase) throw Error('Stale delivery branch');
          if (job.prepare) await job.prepare(worktreeDir, tmpDir, abortController.signal);

          // Write ephemeral context & Fasfile constraints into runTmp (never dirtying the git worktree).
          writeFileSync(
            join(tmpDir, 'execution-context.json'),
            JSON.stringify(
              {
                runId: job.runId,
                workId: job.workId,
                attemptNumber: job.attemptNumber,
                executorKey: job.executorKey,
                branchName,
                fasfileConstraintsSummary: job.fasfileConstraintsSummary ?? '',
              },
              null,
              2,
            ),
            { encoding: 'utf8', mode: 0o600, flag: 'wx' },
          );

          // Pre-execution hooks
          const preOk = await runHooksForPhase('pre');
          if (!preOk) {
            finalStatus = cancelRequested ? 'cancelled' : takeoverInfo ? 'taken_over' : 'failed';
            failureKind = 'hook_failed';
            failureDetail = 'Pre-execution hook exited with non-zero status or timed out';
          } else if (cancelRequested) {
            finalStatus = 'cancelled';
            failureDetail = cancelReason ?? 'Cancelled before executor start';
          } else if (takeoverInfo) {
            finalStatus = 'taken_over';
          } else {
            await setStatus('running');
            watchdog.start();
            timer.start();

            const runtimeCtx: NodeExecutionRuntimeContext = {
              prompt: checkpoint
                ? executionPrompt +
                  '\n总时限 ' +
                  Math.floor(timeoutMs / 60000) +
                  ' 分钟，请预留最后 10 分钟提交已验证的阶段进展。'
                : executionPrompt,
              runId: job.runId,
              workId: job.workId,
              orgId: job.orgId,
              worktreeDir,
              tmpDir,
              branchName,
              baseCommitSha,
              signal: abortController.signal,
              enterWaitingInput: (questionId, prompt) => {
                watchdog.pause();
                timer.pauseForInput();
                void setStatus('waiting_input', prompt);
                job.onQuestion?.({ questionId, prompt });
              },
              exitWaitingInput: () => {
                watchdog.resume();
                timer.resumeFromInput();
                void setStatus('running');
              },
              activity: watchdog.activity,
              registerChildProcess: (child) => {
                childProcesses.add(child);
                child.once('exit', () => {
                  childProcesses.delete(child);
                });
              },
            };

            let outcome: NodeExecutorOutcome;
            try {
              outcome = await job.execute(runtimeCtx);
            } catch (err) {
              outcome = {
                exitCode: 1,
                errorMessage: err instanceof Error ? err.message : String(err),
              };
            }

            if (!job.reviewCommit) {
              timer.stop();
              watchdog.stop();
            }
            headCommitSha = await git(worktreeDir, ['rev-parse', 'HEAD']);
            newCommitCount = Number(await git(worktreeDir, ['rev-list', '--count', `${baseCommitSha}..HEAD`]));
            executorSummary = outcome.summary ?? {};
            // A reset to an earlier commit also yields zero commits in base..HEAD.
            const baselineError =
              headCommitSha && headCommitSha !== baseCommitSha
                ? await baselineDiagnostic(worktreeDir, baseCommitSha)
                : '';

            if (takeoverInfo) {
              finalStatus = 'taken_over';
            } else if (cancelRequested) {
              finalStatus = 'cancelled';
              failureDetail = cancelReason ?? 'Execution cancelled';
            } else if (timedOut) {
              finalStatus = 'failed';
              failureKind = 'timeout';
              failureDetail = timeoutDetail;
            } else if (baselineError) {
              finalStatus = 'failed';
              failureKind = 'hook_failed';
              failureDetail = baselineError;
            } else if (outcome.exitCode !== 0) {
              finalStatus = 'failed';
              failureKind = 'executor_error';
              failureDetail = outcome.errorMessage ?? `Executor exited with code ${outcome.exitCode}`;
            } else {
              const postOk = await runHooksForPhase('post');
              const postHead = await git(worktreeDir, ['rev-parse', 'HEAD']);
              let postError = '';
              if (postHead !== headCommitSha) {
                headCommitSha = postHead;
                postError = await baselineDiagnostic(worktreeDir, baseCommitSha);
                newCommitCount = Number(await git(worktreeDir, ['rev-list', '--count', `${baseCommitSha}..HEAD`]));
              }
              if (postError) {
                finalStatus = 'failed';
                failureKind = 'hook_failed';
                failureDetail = postError;
              } else if (!postOk) {
                finalStatus = 'failed';
                failureKind = 'hook_failed';
                failureDetail = 'Post-execution hook exited with non-zero status or timed out';
              } else if (requireCommits && newCommitCount === 0) {
                // D-4 / R-environment-004.S2: coding steps with zero new commits MUST be marked failed.
                finalStatus = 'failed';
                failureKind = 'zero_commits';
                failureDetail = `Coding step produced zero new commits on branch "${branchName}"`;
              } else if (job.e2eVerification) {
                // D-6 / R-environment-006: run E2E verification with ephemeral test account & collect immutable evidence BEFORE tmpDir cleanup.
                try {
                  e2eVerificationResult = await runE2eVerificationStep({
                    orgId: job.orgId,
                    workId: job.workId,
                    runId: job.runId,
                    stepId: job.e2eVerification.stepId,
                    attemptNumber: job.attemptNumber,
                    worktreeDir,
                    tmpDir,
                    baseCommitSha,
                    e2eConfig: job.e2eVerification.config,
                    fileStorage: job.e2eVerification.fileStorage,
                    ...(job.e2eVerification.testAccountClient
                      ? { testAccountClient: job.e2eVerification.testAccountClient }
                      : {}),
                    ...(job.e2eVerification.audit ? { audit: job.e2eVerification.audit } : {}),
                    actorId: job.e2eVerification.actorId,
                    requestId: job.e2eVerification.requestId,
                    ...(job.env ? { extraEnv: job.env } : {}),
                    signal: abortController.signal,
                    now: () => new Date(clock()),
                    ...(job.e2eVerification.onEvidencePersisted
                      ? { onEvidencePersisted: job.e2eVerification.onEvidencePersisted }
                      : {}),
                  });
                  if (e2eVerificationResult.exitCode !== 0) {
                    finalStatus = 'failed';
                    failureKind = 'check_failed';
                    failureDetail = e2eVerificationResult.timedOut
                      ? `E2E verification timed out after ${String(job.e2eVerification.config.timeoutSeconds)}s`
                      : `E2E verification exited with code ${String(e2eVerificationResult.exitCode)}`;
                  } else {
                    finalStatus = 'completed';
                  }
                } catch (e2eErr) {
                  finalStatus = 'failed';
                  failureKind = 'check_failed';
                  failureDetail = e2eErr instanceof Error ? e2eErr.message : String(e2eErr);
                }
              } else {
                finalStatus = 'completed';
              }
            }
          }

          if (takeoverInfo) {
            takeoverResult = {
              workId: job.workId,
              runId: job.runId,
              branchName,
              headCommitSha: headCommitSha ?? baseCommitSha,
              worktreeDir,
              takenOverBy: takeoverInfo.actorId,
              takenOverAt: takeoverInfo.at,
              ...(takeoverInfo.reason !== undefined ? { reason: takeoverInfo.reason } : {}),
              autoRetryLocked: true,
            };
          }

          if (finalStatus === 'completed' && job.reviewBundle && headCommitSha !== job.reviewBundle.head) {
            finalStatus = 'failed';
            failureKind = 'hook_failed';
            failureDetail = '评审不得修改提交';
          }
          if (finalStatus === 'completed' && newCommitCount > 0) {
            let diagnostic;
            if (job.commitPolicy?.requireDco && !job.reviewBundle) {
              try {
                await signOffRange(worktreeDir, baseCommitSha, job.commitPolicy);
                headCommitSha = await git(worktreeDir, ['rev-parse', 'HEAD']);
              } catch {
                diagnostic = 'DCO 自动补签失败，请检查提交历史、工作区及 Git 身份。';
              }
            }
            diagnostic ||=
              (await checkCommits(worktreeDir, baseCommitSha + '..HEAD', job.commitPolicy ?? {})) ||
              (await job.validateSpec?.(worktreeDir, tmpDir, abortController.signal));
            if (diagnostic) {
              finalStatus = 'failed';
              failureKind = 'hook_failed';
              failureDetail = diagnostic;
            }
          }
          if (finalStatus === 'completed' && newCommitCount > 0 && headCommitSha) {
            artifact = await collectArtifact(worktreeDir, tmpDir, baseCommitSha, headCommitSha);
            if (job.reviewCommit) {
              watchdog.activity({ text: '校验交付并执行评审' });
              try {
                await job.reviewCommit({
                  ...artifact,
                  commitSha: headCommitSha,
                  baseCommitSha,
                  newCommitCount,
                  checksPassed: hookResults.every((h) => h.exitCode === 0),
                });
              } catch (error) {
                if (!timedOut) throw error;
              }
              timer.stop();
              watchdog.stop();
              if (timedOut) {
                finalStatus = 'failed';
                failureKind = 'timeout';
                failureDetail = timeoutDetail;
              } else if (
                abortController.signal.aborted ||
                (await git(worktreeDir, ['rev-parse', 'HEAD'])) !== headCommitSha
              )
                throw Error('Review cancelled or commit changed');
            }
          }
          if (job.useAttemptDirectory && finalStatus === 'completed' && !job.reviewBundle) {
            // Export only the resulting commit to a local attempt ref.
            await git(job.repoDir, [
              '-c',
              'core.hooksPath=/dev/null',
              'fetch',
              '--no-write-fetch-head',
              '--no-tags',
              '--',
              worktreeDir,
              'HEAD:refs/heads/' + branchName,
            ]);
          }
          if (job.onUploadOutput) {
            outputDataRef = await job.onUploadOutput({
              runId: job.runId,
              summary: {
                status: finalStatus,
                branchName,
                baseCommitSha,
                headCommitSha,
                newCommitCount,
                activeElapsedMs: timer.getActiveElapsedMs(),
                hookResults,
                executorSummary,
                ...(failureKind ? { failureKind } : {}),
                ...(failureDetail ? { failureDetail } : {}),
              },
            });
          }
        } finally {
          watchdog.stop();
          timer.stop();
          await killAllChildren();

          // Always revoke short-lived tokens/keys on exit or cancellation.
          if (job.onRevokeCredentials) {
            await job.onRevokeCredentials(job.runId);
            credentialsRevoked = true;
          }

          // Always destroy temporary run directory (<runTmp>).
          if (existsSync(tmpDir)) {
            rmSync(tmpDir, { recursive: true, force: true });
          }
          tmpCleaned = !existsSync(tmpDir);

          // Remove temporary worktree checkout while PRESERVING the git branch (keep worktree on takeover for human handoff).
          if (worktreeCreated && !takeoverInfo && job.useAttemptDirectory) {
            rmSync(worktreeDir, { recursive: true, force: true });
          } else if (worktreeCreated && !takeoverInfo) {
            try {
              await git(job.repoDir, ['worktree', 'remove', '--force', worktreeDir]);
            } catch {
              rmSync(worktreeDir, { recursive: true, force: true });
              await git(job.repoDir, ['worktree', 'prune']).catch(() => undefined);
            }
          }

          await setStatus(finalStatus, failureDetail);
          activeHandles.delete(job.runId);
        }

        return {
          runId: job.runId,
          workId: job.workId,
          attemptNumber: job.attemptNumber,
          branchName,
          baseCommitSha,
          ...artifact,
          headCommitSha: headCommitSha ?? baseCommitSha,
          newCommitCount,
          status: finalStatus,
          ...(failureKind !== undefined ? { failureKind } : {}),
          ...(failureDetail !== undefined ? { failureDetail } : {}),
          activeElapsedMs: timer.getActiveElapsedMs(),
          hookResults,
          ...(e2eVerificationResult !== undefined ? { e2eVerificationResult } : {}),
          ...(outputDataRef !== undefined ? { outputDataRef } : {}),
          credentialsRevoked,
          tmpCleaned,
          ...(takeoverResult !== undefined ? { takeover: takeoverResult } : {}),
        };
      };

      const resultPromise = executeLifecycle();

      const handle: NodeExecutionHandle = {
        runId: job.runId,
        branchName,
        result: resultPromise,
        getStatus: () => currentStatus,
        async cancel(reason) {
          cancelRequested = true;
          cancelReason = reason;
          abortController.abort(new Error(reason ?? 'Cancelled'));
          await killAllChildren();
          await resultPromise.catch(() => undefined);
        },
        async takeover(input) {
          takeoverInfo = {
            actorId: input.actorId,
            ...(input.reason !== undefined ? { reason: input.reason } : {}),
            at: new Date(clock()).toISOString(),
          };
          abortController.abort(new Error(input.reason ?? 'Taken over by human'));
          await killAllChildren();
          const res = await resultPromise;
          if (!res.takeover) {
            throw new Error('Takeover metadata missing after run termination');
          }
          return res.takeover;
        },
        answerQuestion() {
          watchdog.resume();
          timer.resumeFromInput();
          void setStatus('running');
        },
      };

      activeHandles.set(job.runId, handle);
      return handle;
    },
  };
}
