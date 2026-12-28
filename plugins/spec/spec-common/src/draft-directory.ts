export const sfChangeDir = /^(SF-\d+)-[A-Za-z0-9]+(?:[._-][A-Za-z0-9]+)*$/;

/** Both ends of the node handoff enforce one live change, never archive or arbitrary repository files. */
export function specDraftDirectory(files: readonly string[], workKey?: string) {
  const dir = files[0]?.split('/')[2];
  if (!dir || !(sfChangeDir.test(dir) || (/^WRK-\d+-spec$/.test(dir) && (!workKey || dir === workKey + '-spec'))))
    return;
  const prefix = 'fasrun/changes/' + dir + '/';
  const allowed = /^(?:meta\.yaml|(?:requirements|design|tasks)\.md|specs\/[A-Za-z0-9_-]+\/spec\.md)$/;
  return files.every((file) => file.startsWith(prefix) && allowed.test(file.slice(prefix.length))) ? dir : undefined;
}

/** Checklist entries in examples are not evidence of delivery. */
export function specTaskRows(markdown: string) {
  const rows: Array<{ taskId: string; text: string; done: boolean }> = [];
  let fence = '';
  for (const line of markdown.split(/\r?\n/)) {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker) {
      if (!fence) fence = marker;
      else if (marker.startsWith(fence) && line.trim() === marker) fence = '';
      continue;
    }
    if (fence) continue;
    const match = /^\s*[-*+]\s+\[([ xX])\]\s+(T\d+)\b\s*(.*)$/.exec(line);
    if (match) rows.push({ taskId: match[2]!, text: match[3]!.trim(), done: match[1] !== ' ' });
  }
  return rows;
}
