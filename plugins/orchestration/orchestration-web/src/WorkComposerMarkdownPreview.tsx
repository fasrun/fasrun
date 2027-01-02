import { DataTable, Checkbox } from '@fasrun/ui';
import { type ReactNode } from 'react';

// Keep source line numbers while parsing. Fenced examples must never become interactive tasks.
const taskPattern = /^(\s*[-*+]\s+\[)([ xX])\]\s+(.*)$/;
const listPattern = /^(\s*)([-*+]|\d+\.)\s+(.*)$/;
function cells(line: string) {
  return line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((cell) => cell.trim());
}
function separator(line: string) {
  return line.includes('|') && cells(line).every((cell) => /^:?-+:?$/.test(cell));
}

// User text stays in React text nodes. Links are limited to HTTP(S).
function inline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const token =
    /`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*\*([^*]+)\*\*|~~([^~]+)~~|\*([^*]+)\*|#[a-zA-Z0-9_-]{3,}|「[^」]+」/g;
  let offset = 0;
  for (const match of text.matchAll(token)) {
    const index = match.index;
    parts.push(text.slice(offset, index));
    const [raw, code, label, url, bold, del, em] = match;
    if (code)
      parts.push(
        <code className="md-inline-code" key={index}>
          {code}
        </code>,
      );
    else if (url)
      parts.push(
        <a key={index} href={url} target="_blank" rel="noopener noreferrer">
          {label}
        </a>,
      );
    else if (bold) parts.push(<strong key={index}>{bold}</strong>);
    else if (del) parts.push(<del key={index}>{del}</del>);
    else if (em) parts.push(<em key={index}>{em}</em>);
    else
      parts.push(
        <span key={index} className="md-ref-badge">
          {raw}
        </span>,
      );
    offset = index + raw.length;
  }
  parts.push(text.slice(offset));
  return parts;
}

export function markdownPreview(
  source: string,
  onToggle?: (next: string) => void,
  taskActions?: (text: string, done: boolean) => ReactNode,
) {
  const lines = source.split('\n');
  const content: ReactNode[] = [];
  let total = 0,
    done = 0;
  let i = 0;
  function renderList(indent: number, ordered: boolean, depth = 0): ReactNode {
    const start = i;
    const List = ordered ? 'ol' : 'ul';
    const items: ReactNode[] = [];
    while (i < lines.length) {
      const item = listPattern.exec(lines[i]!);
      if (!item || item[1]!.length !== indent || item[2]!.endsWith('.') !== ordered || taskPattern.test(lines[i]!))
        break;
      const row = i++;
      const children: ReactNode[] = [];
      // Cap nesting for untrusted specs with pathological indentation.
      while (depth < 24 && i < lines.length) {
        const next = listPattern.exec(lines[i]!);
        if (!next || next[1]!.length <= indent || taskPattern.test(lines[i]!)) break;
        children.push(renderList(next[1]!.length, next[2]!.endsWith('.'), depth + 1));
      }
      items.push(
        <li key={row}>
          {inline(item[3]!)}
          {children}
        </li>,
      );
    }
    return <List key={start}>{items}</List>;
  }
  while (i < lines.length) {
    const start = i;
    const line = lines[i++]!;
    if (!line.trim()) continue;
    const fence = /^\s*```\s*([\w.+-]*)\s*$/.exec(line);
    if (fence) {
      const code = [];
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i]!)) code.push(lines[i++]!);
      i++;
      content.push(
        <div className="md-code-block" key={start}>
          <div className="md-code-head">
            <span>{fence[1] || 'text'}</span>
            <span>code</span>
          </div>
          <pre>
            <code>{code.join('\n')}</code>
          </pre>
        </div>,
      );
      continue;
    }
    if (line.includes('|') && separator(lines[i] ?? '')) {
      i++;
      const rows: string[][] = [];
      while (i < lines.length && lines[i]!.includes('|')) rows.push(cells(lines[i++]!));
      content.push(
        <div className="md-table-wrap" key={start}>
          <DataTable>
            <thead>
              <tr>
                {cells(line).map((s, n) => (
                  <th scope="col" key={n}>
                    {inline(s)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, n) => (
                <tr key={n}>
                  {row.map((s, m) => (
                    <td key={m}>{inline(s)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>,
      );
      continue;
    }
    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading) {
      const Heading = (['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const)[heading[1]!.length - 1]!;
      content.push(<Heading key={start}>{inline(heading[2]!)}</Heading>);
    } else if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)) {
      content.push(<hr key={start} />);
    } else if (/^>\s?/.test(line)) {
      content.push(<blockquote key={start}>{inline(line.replace(/^>\s?/, ''))}</blockquote>);
    } else if (taskPattern.test(line)) {
      const items = [];
      i = start;
      while (i < lines.length) {
        const task = taskPattern.exec(lines[i]!);
        if (!task) break;
        const row = i++;
        const checked = task[2] !== ' ';
        total++;
        if (checked) done++;
        items.push(
          <li key={row}>
            <label className={'md-task-item' + (checked ? ' checked' : '')}>
              <Checkbox
                labelled

                aria-label={task[3] || '验收项 ' + total}
                checked={checked}
                disabled={!onToggle}
                onChange={
                  onToggle &&
                  (() => {
                    const next = lines.slice();
                    const index = task[1]!.length;
                    next[row] = task.input.slice(0, index) + (checked ? ' ' : 'x') + task.input.slice(index + 1);
                    onToggle(next.join('\n'));
                  })
                }
              />
              <span className="md-task-text">{inline(task[3]!)}</span>
            </label>
            {taskActions?.(task[3]!, checked)}
          </li>,
        );
      }
      content.push(
        <ul key={start} className="md-task-list">
          {items}
        </ul>,
      );
    } else if (listPattern.test(line)) {
      const item = listPattern.exec(line)!;
      i = start;
      content.push(renderList(item[1]!.length, item[2]!.endsWith('.')));
    } else content.push(<p key={start}>{inline(line)}</p>);
  }
  return { content, total, done };
}
