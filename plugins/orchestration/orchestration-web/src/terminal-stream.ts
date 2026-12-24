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

// Strip the outer shell wrapper only. Never split quoted arguments on ';' or '|'.
function unwrap(command: string) {
  return command.replace(/^(?:\/[^\s]+\/)?(?:zsh|bash|sh)\s+-l?c\s+(['"])([\s\S]*)\1$/, '$2');
}

function failure(text: string) {
  // Codex embeds a JSON-quoted command inside the escaped router diagnostic.
  const rejection = text.match(/Rejected\(\x60(.+?)\x60 rejected:\s*(.+?)(?:\\?"\)|$)/);
  if (rejection) {
    try {
      const quoted = string(JSON.parse('"' + rejection[1] + '"'));
      const command = string(JSON.parse(quoted));
      if (command)
        return { label: 'Bash', status: 'blocked' as const, command: unwrap(command), output: rejection[2] ?? text };
    } catch {
      // A truncated diagnostic is still useful verbatim.
    }
  }
  return { label: /\bWARN(?:ING)?\b/i.test(text) ? 'Warn' : 'stderr', output: text };
}

export function terminalEntries(frames: readonly LogFrame[]) {
  const entries: TerminalEntry[] = [];
  const tools = new Map<string, TerminalEntry>();
  for (const frame of frames) {
    const text = frame.text.trim();
    const entry: TerminalEntry = { kind: 'agent', label: 'Agent', command: '', output: frame.text, frames: [frame] };
    if (frame.stream === 'stderr') {
      entries.push({ ...entry, kind: 'err', ...failure(frame.text) });
      continue;
    }
    if (text === '[command_execution]') {
      entries.push({ ...entry, kind: 'noise', label: 'stdout' });
      continue;
    }
    const marker = text.match(/^\[tool_use:([^\]]+)\]$/);
    const event = parse(text);
    const item = record(event['item']);
    const type = event['type'];
    const isItem = type === 'item.started' || type === 'item.updated' || type === 'item.completed';
    if (isItem && item['type'] === 'command_execution') {
      const id = string(item['id']);
      const previous = id ? tools.get(id) : undefined;
      const cmd = previous ?? { ...entry, kind: 'cmd' as const, label: 'Bash', output: '' };
      if (!previous) {
        entries.push(cmd);
        if (id) tools.set(id, cmd);
      } else cmd.frames.push(frame);
      cmd.command = unwrap(string(item['command'])) || cmd.command;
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
      if (id) {
        entry.status = 'running';
        tools.set(id, entry);
      }
      entries.push(entry);
    } else if (type === 'tool_result') {
      const tool = tools.get(string(event['tool_use_id'] ?? event['tool_id']));
      const result = tool ?? entry;
      if (tool) tool.frames.push(frame);
      else entries.push(result);
      result.output = string(event['content'] ?? event['output']) || frame.text;
      result.status = event['is_error'] || event['status'] === 'error' ? 'failed' : 'done';
    } else {
      if (isItem && item['type'] === 'agent_message') entry.output = string(item['text']) || frame.text;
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
