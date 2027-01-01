import { normalizeAutopilotPath } from '@fasrun/plugin-workflow-common';

// Git quotes non-ASCII names as octal UTF-8 bytes. Reject malformed quotes and
// escapes instead of interpreting the raw quoted text as a different file.
function decodeGitPath(raw: string): string | null {
  if (!raw.startsWith('"')) return raw.includes('"') ? null : raw;
  if (raw.length < 2 || !raw.endsWith('"')) return null;
  const parts: Buffer[] = [];
  const content = raw.slice(1, -1);
  let start = 0;
  for (let i = 0; i < content.length; i++) {
    if (content[i] === '"') return null;
    if (content[i] !== '\\') continue;
    parts.push(Buffer.from(content.slice(start, i)));
    const oct = content.slice(i + 1, i + 4);
    if (/^[0-3][0-7]{2}$/.test(oct)) {
      parts.push(Buffer.from([Number.parseInt(oct, 8)]));
      i += 3;
    } else if (content[i + 1] === '"' || content[i + 1] === '\\') {
      parts.push(Buffer.from(content[++i]!));
    } else return null; // other C escapes decode to forbidden control characters
    start = i + 1;
  }
  parts.push(Buffer.from(content.slice(start)));
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Buffer.concat(parts));
  } catch {
    return null;
  }
}

export function extractGitDiffPaths(patch: string, declared: readonly string[]) {
  const paths = new Set<string>();
  let invalid = false;
  function add(raw: string, prefix?: 'a' | 'b') {
    const name = prefix ? decodeGitPath(raw) : raw;
    if (name === null || (prefix && !name.startsWith(prefix + '/'))) {
      invalid = true;
      return;
    }
    const path = normalizeAutopilotPath(prefix ? name.slice(2) : name);
    if (!path) invalid = true;
    else if (paths.size >= 500 && !paths.has(path)) invalid = true;
    else paths.add(path);
  }
  for (const path of declared) add(path);
  function pair(raw: string, separator: string) {
    // Unquoted spaces are legal. An ambiguous separator must not hide a path.
    let quote = false,
      split = -1;
    for (let i = 0; i < raw.length; i++) {
      if (quote && raw[i] === '\\') {
        i++;
        continue;
      }
      if (raw[i] === '"') quote = !quote;
      if (!quote && raw.startsWith(separator, i)) {
        const pos = i + separator.length;
        if (raw.startsWith('b/', pos) || raw.startsWith('"b/', pos) || raw.startsWith('/dev/null', pos)) {
          if (split !== -1) {
            invalid = true;
            return;
          }
          split = i;
        }
      }
    }
    if (quote || split < 0) {
      invalid = true;
      return;
    }
    const a = raw.slice(0, split),
      b = raw.slice(split + separator.length);
    if (a !== '/dev/null') add(a, 'a');
    if (b !== '/dev/null') add(b, 'b');
    if (a === b) invalid = true;
  }
  for (const line of patch.split(/\r?\n/)) {
    if (line.startsWith('diff --git ')) pair(line.slice(11), ' ');
    else if (line.startsWith('Binary files ')) {
      if (!line.endsWith(' differ')) invalid = true;
      else pair(line.slice(13, -7), ' and ');
    } else if (/^(?:rename|copy) (?:from|to) /.test(line)) {
      const name = decodeGitPath(line.replace(/^(?:rename|copy) (?:from|to) /, ''));
      if (name === null) invalid = true;
      else add(name);
    } else if (line.startsWith('--- ') || line.startsWith('+++ ')) {
      const raw = line.slice(4).split('\t', 1)[0]!;
      if (raw !== '/dev/null') add(raw, line.startsWith('--- ') ? 'a' : 'b');
    }
  }
  return { paths: [...paths], invalid };
}
