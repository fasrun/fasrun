import type { ExecutorInvocationContext } from '@fasrun/plugin-environment-node';
import { object, str, type Frame, type ExecutionInbox, type LivePort } from './executor-session.js';

export function appServerArgs(args: readonly string[]) {
  const result = [...args.slice(0, args.indexOf('exec')), 'app-server', '-c', 'sandbox_mode="workspace-write"'];
  for (let i = args.indexOf('exec') + 1; i < args.length; i++) if (args[i] === '-c') result.push('-c', args[++i]!);
  return result;
}
export class CodexSession implements LivePort {
  private thread = '';
  private turn = '';
  private next = 4;
  private pending = new Map<number, string>();
  private accepted = new Set<string>();
  private closed = false;
  private deadline: ReturnType<typeof setTimeout>;
  private usage: Frame = {};
  constructor(
    private ctx: ExecutorInvocationContext,
    private prompt: string,
    private inbox: ExecutionInbox,
    private write: (line: string) => boolean,
    private end: () => void,
    private fallback: () => void,
    timeoutMs = 60000,
  ) {
    this.deadline = setTimeout(() => this.failStartup(), timeoutMs);
    this.deadline.unref();
    this.rpc(1, 'initialize', { clientInfo: { name: 'fasrun', version: '1.0.0' } });
  }
  owns(frame: Frame) {
    const params = object(frame['params']);
    return !!this.turn && params['threadId'] === this.thread && params['turnId'] === this.turn;
  }
  get started() {
    return !!this.turn;
  }
  private failStartup() {
    if (this.closed || this.started) return;
    this.close();
    this.fallback();
  }
  private rpc(id: number | undefined, method: string, params: Frame) {
    return this.write(JSON.stringify({ id, method, params }) + '\n');
  }
  send(text: string, id: string) {
    if (!this.turn || this.closed) return false;
    const seq = this.next++;
    if (
      !this.rpc(seq, 'turn/steer', {
        threadId: this.thread,
        expectedTurnId: this.turn,
        clientUserMessageId: id,
        input: [{ type: 'text', text, text_elements: [] }],
      })
    )
      return false;
    this.pending.set(seq, id);
    return true;
  }
  close() {
    if (this.closed) return;
    clearTimeout(this.deadline);
    this.closed = true;
    this.inbox.detach();
    this.end();
  }
  observe(frame: Frame): Frame | undefined {
    if (this.closed) return;
    const id = frame['id'];
    const method = frame['method'];
    const params = object(frame['params']);
    if (method && id != null) {
      // Never answer a tool/permission request with approval.
      this.write(JSON.stringify({ id, error: { code: -32601, message: 'Unsupported request' } }) + '\n');
      return;
    }
    const result = object(frame['result']);
    if (id === 1) {
      if (frame['error']) {
        this.failStartup();
        return;
      }
      this.rpc(undefined, 'initialized', {});
      this.rpc(2, 'thread/start', {
        cwd: this.ctx.worktreeDir,
        ephemeral: true,
        approvalPolicy: 'never',
        model: this.ctx.model,
      });
    } else if (id === 2) {
      this.thread = str(object(result['thread'])['id']);
      if (!this.thread) {
        this.failStartup();
        return;
      }
      this.rpc(3, 'turn/start', {
        threadId: this.thread,
        input: [{ type: 'text', text: this.prompt, text_elements: [] }],
        effort: this.ctx.reasoningEffort,
        approvalPolicy: 'never',
        sandboxPolicy: {
          type: 'workspaceWrite',
          writableRoots: [this.ctx.worktreeDir, this.ctx.tmpDir],
          networkAccess: this.ctx.allowedDomains.length > 0,
          excludeTmpdirEnvVar: true,
          excludeSlashTmp: true,
        },
      });
    } else if (id === 3 || method === 'turn/started') {
      if (this.started || !this.thread) return;
      if (method && params['threadId'] !== this.thread) return;
      this.turn = str(object((method ? params : result)['turn'])['id']);
      if (!this.turn) {
        this.failStartup();
        return;
      }
      clearTimeout(this.deadline);
      this.inbox.attach(this);
      return { type: 'turn.started' };
    } else if (typeof id === 'number') {
      const message = this.pending.get(id);
      if (!message) return;
      this.pending.delete(id);
      if (frame['error'] || result['turnId'] !== this.turn) this.inbox.receipt(message, 'deferred');
      else {
        this.accepted.add(message);
        this.inbox.receipt(message, 'acknowledged');
      }
    } else if (this.turn && params['threadId'] === this.thread) {
      if (params['turnId'] && params['turnId'] !== this.turn) return;
      if (method === 'thread/tokenUsage/updated') {
        const totals = object(object(params['tokenUsage'])['total']);
        this.usage = { input_tokens: totals['inputTokens'], output_tokens: totals['outputTokens'] };
      }
      if (method === 'item/started' || method === 'item/completed') {
        const item = object(params['item']);
        const kind = str(item['type']);
        if (kind === 'userMessage') return;
        return {
          type: method.replace('/', '.'),
          item: {
            type: kind.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase()),
            id: item['id'],
            command: item['command'],
            text: item['text'],
            exit_code: item['exitCode'],
            aggregated_output: item['aggregatedOutput'],
            changes: item['changes'],
            tool: item['tool'],
          },
        };
      }
      if (method === 'turn/completed') {
        const turn = object(params['turn']);
        if (turn['id'] !== this.turn) return;
        const success = turn['status'] === 'completed';
        if (success) for (const message of this.accepted) this.inbox.receipt(message, 'applied');
        this.close();
        return success ? { type: 'turn.completed', usage: this.usage } : { type: 'turn.failed', error: turn['error'] };
      }
    }
  }
}
