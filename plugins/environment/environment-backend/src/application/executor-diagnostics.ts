import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { ExecutorStreamEvent } from '@fasrun/plugin-environment-node';
import { observeActivity, type ExecutorActivity } from './stall-watchdog.js';
import { redactNodeText } from './node-output.js';

export type ExecutorFailureKind =
  | 'network_blocked'
  | 'auth_required'
  | 'quota_exhausted'
  | 'startup_unreachable'
  | 'sandbox_violation'
  | 'baseline_rewritten'
  | 'executor_error';

export interface ExecutorFailureContext {
  failureKind: ExecutorFailureKind;
  summary: string;
  lastActivity: string;
  toolCalls: number;
  workspaceChanged: boolean;
  commitCreated: boolean;
  retryable: boolean;
  resetAt?: string;
  retryAfterSeconds?: number;
}

const region =
  /blocked before it reached .*API|network this request came from isn.t allowed|supported-countries|not eligible for Antigravity.*(?:region|country|location)|(?:vpn|proxy|egress ip).{0,40}(?:blocked|not allowed|restricted)|unsupported_country_region_territory|(?:country|region|territory|location).{0,60}(?:not supported|unsupported|not available|blocked|restricted)|(?:not available|not supported|unavailable).{0,45}(?:country|region|location)|(?:地区|区域|国家|VPN).{0,24}(?:不支持|限制|封禁|不可用|拦截)|不支持.{0,10}(?:地区|区域|国家)/i;
const transport =
  /\b(?:ENOTFOUND|EAI_AGAIN|ECONNRESET|ECONNREFUSED|ETIMEDOUT|connection_failed)\b|can['’]t reach the API server/i;
const eligibility = /^Eligibility check failed: (?:Get|Post) "https:\/\/[^"\s]+": EOF$/;
const toolError = /\bmcp\b|mcp[_:]|\btool(?:s|_call|_result|_use)?\b|工具调用/i;
const gatewayError =
  /(?:^|\b(?:http|error|status|gateway)[ :]+)5\d\d\b|bad gateway|gateway timeout|service unavailable/im;
const quota =
  /resets? +\d{1,2}:\d{2}|try again at (?:[a-z]{3,9} +)?\d|\b(?:402|429)\b|quota|rate[ _-]?limit|usage limit|limit reached|too many requests|resource[_ ]exhausted|insufficient credits|credit balance is too low|hit your .*limit|(?:额度|配额|用量|次数).{0,18}(?:耗尽|上限|不足|用完|超限)|明天\s*\d+\s*点恢复/i;
const auth =
  /authentication_error|unauthenticated|not authenticated|login required|please run \/login|oauth (?:token|session) (?:has )?expired|not eligible for Antigravity|\b401\b|token_expired|invalid[_ ](?:api[_ ]?key|token)|unauthorized|authentication (?:failed|required|error)|not (?:logged|signed) in|please (?:run .{0,18})?(?:log ?in|sign in)|未登录|登录已过期/i;

// Interpret a provider's wall clock in its advertised zone. Re-evaluate the
// offset at the target instant (the host and the account can be in different zones).
function wallClock(text: string, now: number) {
  const match =
    /(?:(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})[,]?\s+(?:at\s+)?|(?:resets?|try again at)\s+)(\d{1,2}):(\d{2})\s*(am|pm)?(?:\s*\(([\w+./-]+)\))?/i.exec(
      text,
    );
  const tomorrow = /明天\s*(\d{1,2})\s*点(?:\s*(\d+)\s*分)?\s*恢复/.exec(text);
  if (!match && !tomorrow) return;
  let hour = Number(match?.[4] ?? tomorrow?.[1]);
  const minute = Number(match?.[5] ?? tomorrow?.[2] ?? 0);
  if (hour > 23 || minute > 59) return;
  if (match?.[6]) hour = (hour % 12) + (match[6].toLowerCase() === 'pm' ? 12 : 0);
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: match?.[7],
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      hourCycle: 'h23',
    });
    const local = (ms: number) => {
      const parts = Object.fromEntries(fmt.formatToParts(ms).map((p) => [p.type, Number(p.value)]));
      return Date.UTC(
        parts['year']!,
        parts['month']! - 1,
        parts['day'],
        parts['hour'],
        parts['minute'],
        parts['second'],
      );
    };
    const day = 86400000;
    const here = local(now);
    let target = match?.[1]
      ? Date.UTC(
          Number(match[3]),
          'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(match[1].toLowerCase()) / 3,
          Number(match[2]),
        )
      : Math.floor(here / day) * day;
    target += (hour * 60 + minute) * 60000;
    if (!match?.[1] && (tomorrow || target <= here)) target += day;
    let instant = target;
    for (let i = 0; i < 3; i++) instant += target - local(instant);
    if (local(instant) === target) return instant;
  } catch {
    /* Unknown time zone: do not invent a reset time. */
  }
}

export function classifyExecutorFailure(
  message: string,
  now = Date.now(),
  retryAfterSeconds?: number,
  resetAt?: string | number,
): Pick<ExecutorFailureContext, 'failureKind' | 'resetAt' | 'retryAfterSeconds'> {
  const lines = message.split(/\r?\n/).filter((line) => !toolError.test(line));
  const provider = lines.join('\n');
  const kind = (failureKind: ExecutorFailureKind) => ({ failureKind });
  if (/沙箱拒绝|sandbox violation/i.test(message)) return kind('sandbox_violation');
  if (message.includes('提交历史已改写基线提交')) return kind('baseline_rewritten');
  if (region.test(provider)) return kind('network_blocked');
  const limit = !gatewayError.test(provider) && quota.test(provider);
  if (limit) {
    const delay =
      /(?:retry[_ -]?after(?:[_ -]?seconds)?|try again in)[: ="]+(\d+)\s*(minutes?|mins?|hours?|h\b|m\b)?/i.exec(
        provider,
      );
    const seconds =
      retryAfterSeconds ??
      (delay
        ? Number(delay[1]) * (/^h/i.test(delay[2] ?? '') ? 3600 : /^m/i.test(delay[2] ?? '') ? 60 : 1)
        : undefined);
    const explicit =
      typeof resetAt === 'number' ? resetAt * (resetAt < 1e12 ? 1000 : 1) : resetAt ? Date.parse(resetAt) : undefined;
    const at = explicit ?? (seconds !== undefined ? now + seconds * 1000 : wallClock(provider, now));
    if (at !== undefined && at > now && at < 8.64e15)
      return {
        failureKind: 'quota_exhausted' as const,
        resetAt: new Date(at).toISOString(),
        retryAfterSeconds: Math.ceil((at - now) / 1000),
      };
    return kind('quota_exhausted');
  }
  if (auth.test(provider)) return kind('auth_required');
  if (transport.test(provider) || lines.some((line) => eligibility.test(line.trim())))
    return kind('startup_unreachable');
  return kind('executor_error');
}

type Json = Record<string, unknown>;
function record(value: unknown): Json {
  return value && typeof value === 'object' ? (value as Json) : {};
}

export function stripImages(line: string): string {
  if (!/base64|image\//i.test(line)) return line;
  const note = (data: string, media: unknown) =>
    '[' +
    (typeof media === 'string' && /^image\/[\w.+-]+$/i.test(media) ? media : 'image') +
    ', ' +
    Buffer.byteLength(data, 'base64') +
    ' bytes omitted]';
  const inline = (text: string) =>
    text.replace(/data:(image\/[\w.+-]+);base64,([A-Za-z0-9+/_=-]+)/gi, (_, media: string, data: string) =>
      note(data, media),
    );
  try {
    const value: unknown = JSON.parse(line, (_key: string, v: unknown) => {
      if (typeof v === 'string') return inline(v);
      const obj = record(v);
      const media = obj['media_type'] ?? obj['mimeType'] ?? obj['mime_type'] ?? obj['type'];
      if (
        typeof obj['data'] === 'string' &&
        (obj['type'] === 'base64' || (typeof media === 'string' && media.startsWith('image/')))
      )
        obj['data'] = note(obj['data'], media);
      if (typeof obj['base64'] === 'string') obj['base64'] = note(obj['base64'], media);
      return v;
    });
    return JSON.stringify(value);
  } catch {
    return inline(line);
  }
}

const git = promisify(execFile);
export async function worktreeState(cwd: string) {
  const run = async (...args: string[]) =>
    (
      await git('git', ['-c', 'core.fsmonitor=false', '--no-optional-locks', ...args], {
        cwd,
        env: {
          PATH: process.env['PATH'],
          GIT_CONFIG_NOSYSTEM: '1',
          GIT_CONFIG_GLOBAL: '/dev/null',
          GIT_TERMINAL_PROMPT: '0',
        },
        timeout: 5000,
        maxBuffer: 1024 * 1024,
      })
    ).stdout.trim();
  try {
    const [head, status] = await Promise.all([
      run('rev-parse', '--show-prefix', 'HEAD'),
      run('status', '--porcelain=v1', '--untracked-files=normal', '--ignored=matching', '--ignore-submodules=none'),
    ]);
    if (/^[0-9a-f]{40,64}$/.test(head)) return { head, dirty: !!status };
  } catch {
    /* Missing/unverifiable Git state must not authorize replay. */
  }
  return undefined;
}

export class ExecutionTrace {
  failed = false;
  toolCallCount = 0;
  visibleAssistantChars = 0;
  totalTokens = 0;
  lastActivity = '启动执行器';
  private frames = 0;
  private eligibilityEof = false;
  private uncertain = false;
  private tools = new Set<string>();
  private errors: string[] = [];
  private resetAt?: string | number;
  private delay?: number;

  constructor(
    private readonly executorKey: string,
    private readonly report?: (event: ExecutorActivity) => void,
  ) {}

  // Inspect the original protocol too: AGY deltas and tool starts may have no rendered log.
  observe(line: string, events: readonly ExecutorStreamEvent[]) {
    this.frames++;
    let frame: Json;
    for (const event of events) {
      if (event.type === 'usage')
        this.totalTokens = Math.max(
          this.totalTokens,
          event.usage.totalTokens,
          event.usage.promptTokens,
          event.usage.completionTokens,
        );
      if (event.type === 'question' || (event.type === 'log' && event.toolOutput)) this.uncertain = true;
    }
    try {
      frame = record(JSON.parse(line));
    } catch {
      if (events.some((event) => event.type === 'log' && event.toolOutput)) {
        this.toolCallCount++;
        this.lastActivity = '调用工具';
        return;
      }
      this.errors.push(line);
      if (!transport.test(line) || toolError.test(line)) this.uncertain = true;
      return;
    }
    if (this.report) observeActivity(frame, this.report);
    const kind = frame['event'] ?? frame['type'];
    const type = typeof kind === 'string' ? kind : '';
    const result = record(frame['result']);
    const step = record(frame['step_update']);
    const item = record(frame['item']);
    const message = record(frame['message']);
    const error = result['error'] ?? frame['error'];
    const detail = record(error);
    const failed =
      type === 'error' ||
      type === 'turn.failed' ||
      frame['is_error'] === true ||
      result['status'] === 'ERROR' ||
      events.some((e) => e.type === 'result' && e.exitCode !== 0);
    // A provider may exit 0 even when the final protocol frame reports a failure.
    if (failed || type === 'quota_exhausted') this.failed = true;
    else if (type === 'turn.completed' || type === 'result') this.failed = false;
    const errorText = typeof error === 'string' ? error : (detail['message'] ?? frame['message'] ?? frame['result']);
    if (failed && typeof errorText === 'string') this.errors.push(errorText);
    if (failed && Array.isArray(frame['errors']))
      for (const message of frame['errors']) if (typeof message === 'string') this.errors.push(message);
    if (type === 'quota_exhausted' && !toolError.test(line)) this.errors.push('quota exhausted');
    const errorCode = detail['code'] ?? frame['code'];
    const status = detail['status'] ?? frame['status'] ?? errorCode;
    if (failed && typeof status === 'number' && status >= 500 && status < 600) this.errors.push('HTTP ' + status);
    if (failed && typeof errorCode === 'string' && (typeof errorText !== 'string' || !toolError.test(errorText)))
      this.errors.push(errorCode);
    const usage = record(result['usage']);
    this.eligibilityEof =
      this.executorKey === 'agy' &&
      frame['event'] === 'result' &&
      result['status'] === 'ERROR' &&
      result['response'] === '' &&
      result['num_turns'] === 0 &&
      usage['total_tokens'] === 0 &&
      typeof error === 'string' &&
      eligibility.test(error);
    for (const obj of [frame, result, step, message, detail]) {
      const u = type === 'usage' && obj === frame && !obj['usage'] ? obj : record(obj['usage'] ?? obj['stats']);
      for (const key of [
        'cached_input_tokens',
        'prompt_tokens',
        'completion_tokens',
        'promptTokens',
        'completionTokens',
        'input_tokens',
        'output_tokens',
        'total_tokens',
        'cache_read_input_tokens',
        'cache_creation_input_tokens',
        'totalTokens',
      ]) {
        if (Number(u[key]) > 0) this.totalTokens = Math.max(this.totalTokens, Number(u[key]));
      }
      const delay = obj['retryAfterSeconds'] ?? obj['retry_after_seconds'];
      if (typeof delay === 'number') this.delay = delay;
      const reset = obj['resetAt'] ?? obj['reset_at'];
      if (typeof reset === 'string' || typeof reset === 'number') this.resetAt = reset;
    }
    const content = message['content'];
    const tool = (id: unknown) => {
      this.tools.add(typeof id === 'string' || typeof id === 'number' ? String(id) : 'frame:' + this.frames);
      this.toolCallCount = this.tools.size;
      this.lastActivity = '调用工具';
    };
    for (const obj of [frame, result, message]) {
      const calls = obj['tool_calls'];
      if (Array.isArray(calls)) for (const call of calls) tool(record(call)['id']);
      if (typeof obj['response'] === 'string') this.visibleAssistantChars += obj['response'].trim().length;
      if (obj['structured_output'] != null) this.uncertain = true;
    }
    if (Array.isArray(content))
      for (const block of content) {
        const b = record(block);
        if (/tool_use|tool_result/.test(String(b['type']))) tool(b['id'] ?? b['tool_use_id']);
        if (typeof b['text'] === 'string') this.visibleAssistantChars += b['text'].length;
      }
    if (/tool|command_execution|file_change|web_search/.test(String(item['type']))) tool(item['id']);
    if (/tool|command|subagent/.test(String(step['step_type']))) tool(step['step_index']);
    if (/tool/.test(type)) tool(frame['id']);
    if (typeof step['text_delta'] === 'string' && step['step_type'] === 'agent_response')
      this.visibleAssistantChars += step['text_delta'].length;
    if (!failed && typeof frame['result'] === 'string') this.visibleAssistantChars += frame['result'].trim().length;
    if (Number(result['num_turns']) > 0 || Number(frame['num_turns']) > 0) this.uncertain = true;
    for (const event of events) {
      if (event.type === 'quota_exhausted') {
        this.errors.push(event.message || 'quota exhausted');
        if (event.retryAfterSeconds !== undefined) this.delay = event.retryAfterSeconds;
      }
      if (event.type === 'log') {
        if (event.toolOutput) {
          if (!this.toolCallCount) tool(undefined);
        } else if (event.stream === 'stderr') this.errors.push(event.text);
        else if (event.text.trim() !== line) this.visibleAssistantChars += event.text.trim().length;
      }
    }
    if (this.visibleAssistantChars) this.lastActivity = '执行器已输出内容';
    if (
      ![
        'init',
        'system',
        'thread.started',
        'turn.started',
        'session_meta',
        'result',
        'turn.completed',
        'turn.failed',
        'error',
        'quota_exhausted',
        'usage',
        'status',
      ].includes(type)
    )
      this.uncertain = true;
  }

  diagnose(
    stderr: string,
    exitCode: number,
    sandboxViolation: boolean,
    before: Awaited<ReturnType<typeof worktreeState>>,
    after: Awaited<ReturnType<typeof worktreeState>>,
  ): ExecutorFailureContext {
    const diagnostic = [...new Set([...this.errors, stderr.trim()].filter(Boolean))].join('\n');
    const classified = classifyExecutorFailure(diagnostic, Date.now(), this.delay, this.resetAt);
    const strictEof = this.frames === 1 && this.eligibilityEof && !stderr.trim();
    const unreachable =
      classified.failureKind === 'startup_unreachable' && (!/Eligibility check failed/i.test(diagnostic) || strictEof);
    const failureKind = sandboxViolation
      ? 'sandbox_violation'
      : classified.failureKind === 'startup_unreachable' && !unreachable
        ? 'executor_error'
        : classified.failureKind;
    const workspaceChanged = !before || !after || before.dirty || after.dirty;
    const commitCreated = !!before && !!after && before.head !== after.head;
    const empty = exitCode === 0 && !diagnostic.trim();
    const retryable =
      (unreachable || empty) &&
      !sandboxViolation &&
      !this.uncertain &&
      !this.toolCallCount &&
      !this.totalTokens &&
      !this.visibleAssistantChars &&
      !workspaceChanged &&
      !commitCreated;
    const summary = sandboxViolation
      ? '文件系统沙箱拒绝了执行器操作，请检查工作目录和访问权限。'
      : redactNodeText(diagnostic, 600).trim() || (empty ? '执行器未返回有效响应。' : '执行器异常退出。');
    return {
      ...(failureKind === 'quota_exhausted' ? classified : {}),
      failureKind,
      summary,
      lastActivity: this.lastActivity,
      toolCalls: this.toolCallCount,
      workspaceChanged,
      commitCreated,
      retryable,
    };
  }
}
