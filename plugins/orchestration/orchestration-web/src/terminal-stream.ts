import { blockedRemoval, scriptLines, shellCommand } from './terminal-shell.js';
export type LogFrame = { seq: number; timestamp?: string; stream: string; text: string };

export interface TerminalEntry {
  kind: 'cmd' | 'agent' | 'err' | 'noise';
  label: string;
  command: string;
  output: string;
  frames: LogFrame[];
  status?: 'running' | 'done' | 'failed' | 'blocked';
  elapsed?: number;
  exit?: number;
  exec?: { id: string; shell: string; title: string; recorded: string; alternative?: string };
  folded?: number;
  diagnostic?: { time: string; module: string };
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function parse(text: string) {
  if (!text.startsWith('{')) return {};
  try {
    return record(JSON.parse(text));
  } catch {
    return {};
  }
}

function string(value: unknown) {
  return typeof value === 'string' ? value : '';
}

export function terminalIdentity(frames: readonly LogFrame[] | undefined) {
  let version = '',
    model = '';
  for (const frame of frames ?? []) {
    if (frame.stream !== 'stdout' || (!frame.text.includes('model') && !frame.text.includes('version'))) continue;
    const event = parse(frame.text.trim());
    const type = event['type'];
    const item = record(event['item']);
    if (
      type === 'init' ||
      type === 'thread.started' ||
      type === 'turn.started' ||
      (type === 'system' && event['subtype'] === 'init')
    ) {
      version = string(event['executor_version'] ?? event['claude_code_version'] ?? event['cli_version']) || version;
    } else if (type !== 'assistant' && type !== 'message' && item['type'] !== 'agent_message') continue;
    const name = string(item['model']) || string(record(event['message'])['model']) || string(event['model']);
    if (name && name !== 'unknown') model = name;
  }
  return { version, model };
}

function diagnostic(frame: LogFrame) {
  const match = frame.text.match(
    /^(?:(?:\d{4}-\d\d-\d\dT)?(\d\d:\d\d:\d\d(?:\.\d{1,3})?)\d*(?:Z|[+-]\d\d:\d\d)?\s+)?(?:ERROR|WARN|INFO|DEBUG)\s+([\w.-]+(?:::[\w.-]+)*):/,
  );
  return {
    time: match?.[1] ?? frame.timestamp?.match(/\d\d:\d\d:\d\d(?:\.\d{1,3})?/)?.[0] ?? '',
    module: match?.[2] ?? '',
  };
}

function failure(text: string) {
  // Codex embeds a JSON-quoted command inside the escaped router diagnostic.
  const rejection = text.match(/Rejected\(\x60(.+?)\x60 rejected:\s*(.+?)(?:\\?"\)|$)/);
  if (rejection) {
    try {
      const quoted = string(JSON.parse('"' + rejection[1] + '"'));
      const command = string(JSON.parse(quoted));
      if (command)
        return {
          label: 'Bash',
          status: 'blocked' as const,
          command: shellCommand(command).command,
          output: rejection[2] ?? text,
        };
    } catch {
      // A truncated diagnostic is still useful verbatim.
    }
  }
  return { label: /\bWARN(?:ING)?\b/i.test(text) ? 'Warn' : 'stderr', output: text };
}

export function terminalEntries(frames: readonly LogFrame[], executor = '执行器', model = '') {
  let lastCommand: TerminalEntry | undefined;
  const entries: TerminalEntry[] = [];
  const tools = new Map<string, TerminalEntry>();
  for (const frame of frames) {
    const text = frame.text.trim();
    const entry: TerminalEntry = { kind: 'agent', label: executor, command: '', output: frame.text, frames: [frame] };
    const preceding = lastCommand;
    if (text === '[command_execution]' || text === '[file_change]') {
      if (preceding && text === '[command_execution]') preceding.folded = (preceding.folded ?? 0) + 1;
      entries.push({ ...entry, kind: 'noise', label: 'stdout' });
      continue;
    }
    lastCommand = undefined;
    if (frame.stream === 'stderr') {
      entries.push({ ...entry, kind: 'err', diagnostic: diagnostic(frame), ...failure(frame.text) });
      continue;
    }
    const readable = text.match(/^\$ ([^\n]+?)(?: \(exit (-?\d+)\))?(?:\n([\s\S]*))?$/);
    if (readable) {
      const exit = readable[2] === undefined ? undefined : Number(readable[2]);
      entries.push({
        ...entry,
        kind: 'cmd',
        label: 'Bash',
        command: shellCommand(readable[1]!).command,
        output: readable[3] ?? '',
        ...(exit === undefined ? {} : { exit, status: exit ? 'failed' : 'done' }),
      });
      continue;
    }
    if (text.startsWith('修改文件: ')) {
      entries.push({ ...entry, kind: 'cmd', label: 'Write', command: text.slice('修改文件: '.length), output: '' });
      continue;
    }
    const marker = text.match(/^\[tool_use:([^\]]+)\]$/);
    const event = parse(text);
    const item = record(event['item']);
    const type = event['type'];
    const isItem = type === 'item.started' || type === 'item.updated' || type === 'item.completed';
    if (
      (type === 'system' && event['subtype'] === 'init') ||
      type === 'turn.started' ||
      type === 'thread.started' ||
      type === 'init'
    ) {
      model = string(event['model']) || model;
      entries.push({ ...entry, kind: 'noise', label: 'stdout' });
    } else if (isItem && item['type'] === 'file_change') {
      const changes = Array.isArray(item['changes']) ? item['changes'].map(record) : [];
      entries.push({
        ...entry,
        kind: 'cmd',
        label: 'Write',
        command: changes
          .map((change) => string(change['path']))
          .filter(Boolean)
          .join(', '),
        output: changes
          .map((change) => string(change['kind']))
          .filter(Boolean)
          .join(', '),
        ...(item['status'] === 'failed' ? { status: 'failed' as const } : {}),
      });
    } else if (isItem && item['type'] === 'command_execution') {
      const id = string(item['id']);
      const previous = id ? tools.get(id) : undefined;
      const cmd: TerminalEntry = previous ?? { ...entry, kind: 'cmd' as const, label: 'Bash', output: '' };
      if (!previous) {
        entries.push(cmd);
        if (id) tools.set(id, cmd);
      } else cmd.frames.push(frame);
      const source = string(item['command']);
      const script = shellCommand(source);
      cmd.command = script.command || cmd.command;
      lastCommand = cmd;
      cmd.exec ??= {
        id: id.match(/^item_(\d+)$/)?.[1] ?? String(frame.seq),
        shell: script.shell,
        title: '',
        recorded: '',
      };
      if (source) cmd.exec.shell = script.shell;
      cmd.exec.title = string(item['description']) || string(item['title']) || cmd.exec.title;
      cmd.exec.recorded = string(item['status']) || cmd.exec.recorded;
      const prior = entries.at(-2);
      if (!previous && prior?.status === 'blocked') {
        const blocked = scriptLines(prior.command).find((line) => blockedRemoval(line, prior.output));
        const target = blocked?.trim().split(/\s+/).at(-1);
        const move = scriptLines(cmd.command).find((line) => {
          const from = line.match(/^\s*mv\s+([^\s-]\S*)\s+/)?.[1];
          return from && (from === target || target?.startsWith(from + '/'));
        });
        if (move) cmd.exec.alternative = move;
      }
      cmd.output = string(item['aggregated_output']) || cmd.output;
      const exit = item['exit_code'];
      if (typeof exit === 'number') cmd.exit = exit;
      const status = item['status'];
      if (status === 'failed' || cmd.exit) cmd.status = 'failed';
      else if (type === 'item.completed' || status === 'completed' || cmd.exit === 0) cmd.status = 'done';
      else cmd.status = 'running';
      const duration = item['duration_ms'];
      const delta = Date.parse(frame.timestamp ?? '') - Date.parse(cmd.frames[0]?.timestamp ?? '');
      if (typeof duration === 'number' && duration >= 0) cmd.elapsed = duration;
      else if (previous && cmd.status !== 'running' && delta >= 0) cmd.elapsed = delta;
    } else if (marker || type === 'tool_use') {
      const input = record(event['input'] ?? event['parameters']);
      const id = string(event['id'] ?? event['tool_id']);
      entry.kind = 'cmd';
      entry.label = marker?.[1] || string(event['name'] ?? event['tool_name']) || 'Tool';
      entry.command = string(input['command'] ?? input['file_path'] ?? input['path']);
      entry.output = string(input['content']);
      if (input['command'] && entry.command) {
        const script = shellCommand(entry.command);
        entry.command = script.command;
        entry.exec = {
          id: String(frame.seq),
          shell: script.shell === 'shell' ? entry.label.toLowerCase() : script.shell,
          title: string(input['description']),
          recorded: '',
        };
      }
      if (id) {
        entry.status = 'running';
        tools.set(id, entry);
      }
      entries.push(entry);
    } else if (type === 'tool_result') {
      const tool = tools.get(string(event['tool_use_id'] ?? event['tool_id']));
      if (!tool) {
        entry.kind = 'cmd';
        entry.label = 'Tool';
      }
      const result = tool ?? entry;
      if (tool) tool.frames.push(frame);
      else entries.push(result);
      result.output = string(event['content'] ?? event['output']) || frame.text;
      result.status = event['is_error'] || event['status'] === 'error' ? 'failed' : 'done';
    } else {
      const message = record(event['message']);
      if (isItem && item['type'] === 'agent_message') entry.output = string(item['text']) || frame.text;
      else if (type === 'assistant' && Array.isArray(message['content'])) {
        entry.output = message['content']
          .map((block) => string(record(block)['text']))
          .filter(Boolean)
          .join('\n');
        if (!entry.output) entry.kind = 'noise';
      } else if (type === 'message' && event['role'] === 'assistant')
        entry.output = string(event['content']) || frame.text;
      else if (isItem || (typeof type === 'string' && type.includes('.')) || /^\[[a-z_]+\]$/.test(text))
        entry.kind = 'noise';
      if (type === 'assistant' || type === 'message' || item['type'] === 'agent_message')
        model = string(item['model']) || string(message['model']) || string(event['model']) || model;
      entry.label = [executor, model === 'unknown' ? '' : model].filter(Boolean).join(' · ');
      entries.push(entry);
    }
  }
  // Historical Codex frames may only have anonymous completion markers.
  // Never show earlier, uncorrelated starts as concurrently running.
  for (const entry of entries) {
    if (entry.status === 'running' && entry.frames.at(-1) !== frames.at(-1)) delete entry.status;
  }
  return entries;
}
