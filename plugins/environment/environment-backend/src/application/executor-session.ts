import { randomUUID } from 'node:crypto';
import {
  STEER_BOUNDARY,
  type SteerMessage,
  type SteerReceipt,
  type ExecutionProgress,
} from '@fasrun/plugin-environment-common';
import { redactNodeText } from './node-output.js';

export type Frame = Record<string, unknown>;
export const object = (v: unknown): Frame => (v && typeof v === 'object' ? (v as Frame) : {});
export const str = (v: unknown) => (typeof v === 'string' ? v : '');
export type LivePort = { send: (text: string, id: string) => boolean; close: () => void };
export const instruction = (m: SteerMessage) => STEER_BOUNDARY + '\n' + m.text;

// One inbox per run. A transport write is never evidence of model acceptance.
export class ExecutionInbox {
  private readonly messages = new Map<string, SteerMessage>();
  private readonly states = new Map<string, SteerReceipt['status']>();
  private port: LivePort | undefined;
  constructor(private readonly report: (r: SteerReceipt) => void) {}
  receipt = (id: string, status: SteerReceipt['status']) => {
    if (!this.messages.has(id) || this.states.get(id) === status || this.states.get(id) === 'applied') return;
    this.states.set(id, status);
    this.report({ messageId: id, status });
  };
  receive(message: SteerMessage) {
    const id = message.messageId;
    if (this.messages.has(id)) return;
    this.messages.set(id, message);
    this.receipt(id, 'delivered');
    if (!this.port?.send(instruction(message), id)) this.receipt(id, 'deferred');
  }
  deferred() {
    return [...this.messages.values()].filter((m) => this.states.get(m.messageId) === 'deferred');
  }
  attach(port: LivePort) {
    this.port = port;
    for (const m of this.deferred()) if (port.send(instruction(m), m.messageId)) this.receipt(m.messageId, 'delivered');
  }
  detach() {
    this.port = undefined;
    for (const [id, state] of this.states) if (state === 'delivered') this.receipt(id, 'deferred');
  }
  write(text: string) {
    return this.port?.send(text, randomUUID()) ?? false;
  }
}

export class JsonConversation implements LivePort {
  private pending: string[] = [];
  private replayed = new Set<string>();
  private ended = false;
  private waiting = false;
  private answered = false;
  constructor(
    private readonly agy: boolean,
    initial: string,
    private readonly write: (line: string) => boolean,
    private readonly end: () => void,
    private readonly inbox: ExecutionInbox,
  ) {
    this.pending.push(agy ? randomUUID() : str(object(JSON.parse(initial))['uuid']));
    write(initial);
    inbox.attach(this);
  }
  send(text: string, id: string) {
    if (this.ended) return false;
    const frame = this.agy
      ? { event: 'user', message: { content: text } }
      : { type: 'user', uuid: id, parent_tool_use_id: null, message: { role: 'user', content: text } };
    if (!this.write(JSON.stringify(frame) + '\n')) return false;
    this.pending.push(id);
    return true;
  }
  question(answer: Promise<string>) {
    if (this.waiting || this.ended) return;
    this.waiting = true;
    void answer.then(
      (text) => {
        this.waiting = false;
        this.answered = this.send(text, randomUUID());
        if (!this.answered) this.close();
      },
      () => this.close(),
    );
  }
  observe(row: Frame) {
    const type = row['event'] ?? row['type'];
    if (!this.agy && type === 'user' && row['isReplay'] === true) {
      const id = str(row['uuid']);
      if (this.pending.includes(id)) {
        this.replayed.add(id);
        this.inbox.receipt(id, 'acknowledged');
      }
    }
    if (type !== 'result') return;
    const r = this.agy ? object(row['result'] ?? row) : row;
    const ok = this.agy ? r['status'] === 'SUCCESS' : !r['is_error'] && (!r['subtype'] || r['subtype'] === 'success');
    if (!ok) {
      this.close();
      return;
    }
    const ids = r['user_message_uuids'];
    const queued = Number(r['queued_turn_count'] ?? 0);
    const consumed = this.agy
      ? this.pending.slice(0, 1)
      : Array.isArray(ids)
        ? this.pending.filter((id) => ids.includes(id))
        : this.pending.filter(
            (id, index) => index === 0 || (!queued && this.replayed.has(id) && Number(r['num_turns']) > 0),
          );
    for (const id of consumed) {
      if (this.agy || Array.isArray(ids) || Number(r['num_turns']) > 0) {
        this.inbox.receipt(id, 'acknowledged');
        this.inbox.receipt(id, 'applied');
      }
      this.pending.splice(this.pending.indexOf(id), 1);
    }
    if (!this.waiting && !queued && (!this.pending.length || (!this.agy && !this.answered))) this.close();
  }
  close() {
    if (this.ended) return;
    this.ended = true;
    this.inbox.detach();
    this.end();
  }
}

export class ProgressStream {
  private value: ExecutionProgress = { planItems: [], currentStep: '', activeTool: '' };
  private last = '';
  private timer: ReturnType<typeof setTimeout> | undefined;
  private dirty = false;
  constructor(private readonly emit: (p: ExecutionProgress) => void) {}
  observe(frame: Frame) {
    const type = frame['event'] ?? frame['type'] ?? frame['method'];
    const item = object(frame['item']);
    let plan: unknown;
    let step = this.value.currentStep;
    let tool = this.value.activeTool;
    const content = object(frame['message'])['content'];
    if (Array.isArray(content))
      for (const part of content) {
        const p = object(part);
        if (p['type'] === 'tool_use') {
          tool = str(p['name']);
          if (tool === 'TodoWrite') plan = object(p['input'])['todos'];
        } else if (p['type'] === 'tool_result') tool = '';
      }
    if (item['type'] === 'todo_list') plan = item['items'];
    if (type === 'turn/plan/updated') plan = object(frame['params'])['plan'];
    if (type === 'item.started') tool = str(item['tool'] ?? item['type']);
    if (type === 'item.completed') tool = '';
    if (type === 'step_update') {
      const p = object(frame['step_update'] ?? frame);
      if (p['step_type'] === 'tool') tool = p['state'] === 'ACTIVE' ? str(p['tool_name']) : '';
      step = str(p['title'] ?? p['description'] ?? p['step_name']) || tool || step;
      plan = p['plan_items'];
    }
    let items = this.value.planItems;
    if (Array.isArray(plan)) {
      items = plan
        .slice(0, 30)
        .map((v): ExecutionProgress['planItems'][number] => {
          const p = object(v);
          return {
            text: redactNodeText(p['content'] ?? p['text'] ?? p['step'], 160).trim(),
            status:
              p['completed'] || p['status'] === 'completed'
                ? 'completed'
                : ['in_progress', 'inProgress'].includes(str(p['status']))
                  ? 'in_progress'
                  : 'pending',
          };
        })
        .filter((i) => i.text);
      const current = items.find((i) => i.status === 'in_progress') ?? items.find((i) => i.status === 'pending');
      if (current?.status === 'pending' && item['type'] === 'todo_list') current.status = 'in_progress';
      step = current?.text ?? '';
    }
    const next = { planItems: items, currentStep: redactNodeText(step, 160), activeTool: redactNodeText(tool, 80) };
    const key = JSON.stringify(next);
    if (key === this.last || (!this.last && !items.length && !next.currentStep && !next.activeTool)) return;
    this.value = next;
    this.last = key;
    this.dirty = true;
    if (!this.timer) {
      this.flush();
      this.timer = setTimeout(() => this.flush(), 750);
      this.timer.unref();
    }
  }
  flush() {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.dirty) this.emit(this.value);
    this.dirty = false;
  }
}
