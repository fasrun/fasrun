import { redactNodeText } from './node-output.js';
export type ExecutorActivity = {
  text: string;
  toolId?: string;
  phase?: 'start' | 'end';
  kind?: 'tool' | 'subagent' | 'test';
};
export interface ActivitySnapshot {
  state: 'running' | 'running_tool' | 'running_subagent' | 'quiet_warning' | 'stalled' | 'timed_out';
  lastActivity: string;
  quietSeconds: number;
  inFlightTools: string[];
}

// The logical clock is shared with the active timeout. A delayed tick consumes
// at most one tick of budget after the laptop resumes.
export class StallWatchdog {
  private wall: number;
  private logical: number;
  private last: number;
  private detail = '启动执行器';
  private tools = new Map<string, ExecutorActivity>();
  private paused = false;
  private handle?: ReturnType<typeof setInterval>;
  private sent = '';
  private lastSent = -Infinity;
  private ended = false;
  constructor(
    private readonly options: {
      clock: () => number;
      tickMs: number;
      timeoutMs: number;
      publish?: (activity: ActivitySnapshot) => void;
      onStall: (summary: string) => void;
    },
  ) {
    this.wall = this.logical = this.last = options.clock();
  }
  now = () => {
    const current = this.options.clock();
    const gap = current - this.wall;
    this.wall = current;
    this.logical += gap > this.options.tickMs * 3 ? this.options.tickMs : Math.max(0, gap);
    return this.logical;
  };
  start() {
    this.last = this.now();
    this.handle = setInterval(() => this.stallCheck(), this.options.tickMs);
    this.handle.unref();
    this.stallCheck();
  }
  stop() {
    clearInterval(this.handle);
    this.ended = true;
  }
  pause() {
    this.paused = true;
  }
  resume() {
    this.paused = false;
    this.last = this.now();
  }
  activity = (update: ExecutorActivity) => {
    if (this.ended || this.paused) return;
    this.last = this.now();
    const text = redactNodeText(update.text, 160).replace(/\s+/g, ' ').trim();
    if (text) this.detail = text;
    if (update.toolId) {
      if (update.phase === 'end') this.tools.delete(update.toolId);
      else if (update.phase === 'start') this.tools.set(update.toolId, { ...update, text });
    }
    this.stallCheck();
  };
  stallCheck(timeout = false) {
    const now = this.now();
    if (this.paused || this.ended) return;
    const tools = [...this.tools.values()];
    const agent = tools.some((t) => t.kind === 'subagent');
    const limit = this.options.timeoutMs * (agent || tools.some((t) => t.kind === 'test') ? 3 : 1);
    const quiet = now - this.last;
    const lastActivity = tools.at(-1)?.text || this.detail;
    const state = timeout
      ? 'timed_out'
      : quiet >= limit
        ? 'stalled'
        : quiet >= limit * 0.75
          ? 'quiet_warning'
          : agent
            ? 'running_subagent'
            : tools.length
              ? 'running_tool'
              : 'running';
    const snapshot: ActivitySnapshot = {
      state,
      lastActivity,
      quietSeconds: Math.floor(quiet / 1000),
      inFlightTools: tools.slice(-8).map((t) => t.text),
    };
    if (this.sent !== state || now - this.lastSent >= this.options.tickMs) {
      this.sent = state;
      this.lastSent = now;
      this.options.publish?.(snapshot);
    }
    if (state === 'stalled' || timeout) {
      this.stop();
      const duration = quiet >= 60000 ? Math.floor(quiet / 60000) + ' 分钟' : Math.floor(quiet / 1000) + ' 秒';
      this.options.onStall(
        (timeout ? '执行器已超过执行时限' : '执行器连续 ' + duration + '无响应') + '，最后操作：' + lastActivity,
      );
    }
    return snapshot;
  }
}

type Row = Record<string, unknown>;
function row(x: unknown): Row {
  return x && typeof x === 'object' ? (x as Row) : {};
}
function text(x: unknown) {
  return typeof x === 'string' ? x.trim() : '';
}

// Only report an allowlisted command prefix. Arguments, file contents and tool results stay local.
function tool(id: unknown, name: string, input: unknown, done: boolean): ExecutorActivity {
  const cmd = text(row(input)['command']) || text(input);
  const prefix =
    /\b((?:pnpm|yarn|npm|bun)(?: run)? (?:test|typecheck|build|lint|vitest)|pytest|cargo test|go test|vitest|jest)\b/i.exec(
      cmd,
    )?.[1];
  const kind = /^(?:task|agent|subagent|spawn_agent|collab_tool_call)$/i.test(name)
    ? 'subagent'
    : prefix
      ? 'test'
      : 'tool';
  const label = prefix || (/^[\w.-]{1,48}$/.test(name) ? name : '工具');
  return {
    kind,
    phase: done ? 'end' : 'start',
    toolId: typeof id === 'number' ? String(id) : text(id) || label,
    text: (done ? '已完成 ' : '运行 ') + label,
  };
}

export function observeActivity(frame: Row, report: (update: ExecutorActivity) => void) {
  const type = frame['type'] ?? frame['event'];
  const item = row(frame['item']);
  const step = row(frame['step_update'] ?? frame);
  const content = row(frame['message'])['content'];
  if (type === 'step_update') {
    const name = text(step['step_type']);
    if (name === 'tool' || name === 'subagent')
      report(
        tool(
          step['step_index'] ?? step['step_id'],
          text(step['tool_name']) || name,
          step['tool_info'],
          ['DONE', 'ERROR', 'FAILED', 'CANCELED'].includes(text(step['state'])),
        ),
      );
    else if (text(step['text_delta']))
      report({ text: name === 'agent_response' ? text(step['text_delta']) : '执行器正在推理' });
  }
  if (type === 'assistant' || type === 'user') {
    if (Array.isArray(content))
      for (const part of content) {
        const block = row(part);
        if (block['type'] === 'tool_use') report(tool(block['id'], text(block['name']), block['input'], false));
        if (block['type'] === 'tool_result') report(tool(block['tool_use_id'], '工具', undefined, true));
        if (type === 'assistant' && block['type'] === 'text' && text(block['text']))
          report({ text: text(block['text']) });
        if (block['type'] === 'thinking') report({ text: '执行器正在推理' });
      }
  }
  if (type === 'item.started' || type === 'item.updated' || type === 'item.completed') {
    const name = text(item['type']);
    if (/tool|command_execution|file_change|web_search/.test(name))
      report(tool(item['id'], text(item['tool']) || name, item['command'], type === 'item.completed'));
    else if (name === 'agent_message' && text(item['text'])) report({ text: text(item['text']) });
    else if (name === 'reasoning') report({ text: '执行器正在推理' });
  }
}
