// Display only. Copy and raw views always use the unsplit source.
export function shellCommand(source: string) {
  const match = source.match(/^(?:\/\S+\/)?(zsh|bash|sh|fish)\s+-l?c\s+(['"])([\s\S]*)\2$/);
  return { shell: match?.[1] ?? 'shell', command: match?.[3] ?? source };
}

export function scriptLines(command: string) {
  // Preserve compound statements, here-docs and substitutions as written.
  if (/<<|\$\(|\x60|\b(?:for|while|case|if|until)\b/.test(command)) return command.split('\n');
  const lines: string[] = [];
  let quote = '';
  let start = 0;
  let comment = false;
  for (let i = 0; i < command.length; i++) {
    const c = command[i]!;
    if (c === '\n') {
      lines.push(command.slice(start, i));
      start = i + 1;
      comment = false;
    } else if (comment) continue;
    else if (c === '\\' && quote !== "'" && command[i + 1] !== '\n') i++;
    else if (quote) {
      if (quote === c) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '#' && (i === start || /\s/.test(command[i - 1]!))) comment = true;
    else if (c === ';') {
      lines.push(command.slice(start, i));
      while (command[i + 1] === ' ' || command[i + 1] === '\t') i++;
      if (command[i + 1] === '\n') i++;
      start = i + 1;
    }
  }
  if (start < command.length) lines.push(command.slice(start));
  return lines;
}

export function scriptTitle(lines: string[]) {
  const tasks = lines.filter((line) => line && !/^(?:set|export)\s/.test(line));
  const commit = tasks.find((line) => /^git commit\b/.test(line));
  if (commit) return 'git commit' + (commit.includes(' -- ') ? ' ' + commit.split(' -- ').at(-1) : '');
  const check = tasks.find((line) => /\bprettier(?:\.cjs)? --check /.test(line));
  if (check) return check.replace(/^.*\bprettier(?:\.cjs)? --check /, 'prettier --check ');
  const labels = tasks.map(
    (line) =>
      line
        .trim()
        .replace(/^(?:npm|pnpm|yarn) run /, '')
        .match(/^(?:git\s+[\w-]+|[^\s;|]+)/)?.[0],
  );
  return [...new Set(labels.filter(Boolean))].slice(0, 3).join(' & ') || lines[0] || '';
}

// Only associate a line with the policy if the reason names the offending flag.
export function blockedRemoval(line: string, reason: string) {
  return (
    /\brm -f\b/.test(reason) &&
    /^(?:\/bin\/)?rm\s+(?:-[a-zA-Z]+\s+)*(?:-[a-zA-Z]*f[a-zA-Z]*|--force)(?=\s|$)/.test(line.trim())
  );
}

export function shellTokens(line: string) {
  const parts = line.match(/'(?:[^']*)'|"(?:\\.|[^"\\])*"|\s+|&&?|\|\|?|[;=]|\$\{?\w+\}?|[^\s"';&|=$]+|./g) ?? [];
  let command = true;
  return parts.map((text, i) => {
    if (/^\s/.test(text)) return { text };
    const operator = /^[;|&]/.test(text);
    const tone = operator
      ? 'operator'
      : text.startsWith('$') || parts[i + 1] === '='
        ? 'variable'
        : command
          ? 'command'
          : /^-./.test(text)
            ? 'flag'
            : /^['"]|\/|\.\w+$/.test(text)
              ? 'string'
              : undefined;
    command = operator;
    return { text, tone };
  });
}
