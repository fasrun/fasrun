export interface KnowledgeDocument {
  id: string;
  title: string;
  contentMarkdown: string;
  url: string;
}
export interface KnowledgeChunk {
  docId: string;
  heading: string;
  snippet: string;
  url: string;
}

export function chunkMarkdownDocument(doc: KnowledgeDocument): KnowledgeChunk[] {
  const result: KnowledgeChunk[] = [],
    headings: string[] = [];
  let text = '';
  function emit() {
    if (text.trim() && result.length < 64)
      result.push({
        docId: doc.id,
        url: doc.url,
        heading: [doc.title, ...headings.filter(Boolean)].join(' › '),
        snippet: text.trim(),
      });
    text = '';
  }
  for (const section of doc.contentMarkdown
    .slice(0, 128000)
    .replaceAll('\r', '')
    .split(/\n{2,}|\n(?=#{1,3} )/)) {
    if (result.length >= 64) break;
    const header = /^(#{1,3})[ \t]+([^\n]+)\n?/.exec(section);
    if (header) {
      emit();
      headings.length = header[1]!.length - 1;
      headings.push(header[2]!.trim());
    }
    const body = section.slice(header?.[0].length ?? 0).trim();
    if (!body) continue;
    if (text.length >= 300 && text.length + body.length + 2 > 700) emit();
    text += (text ? '\n\n' : '') + body;
    while (text.length > 700 && result.length < 64) {
      let cut = Math.min(700, Math.max(400, text.length - 300));
      if (/[\uD800-\uDBFF]/.test(text[cut - 1]!)) cut--;
      const rest = text.slice(cut);
      text = text.slice(0, cut);
      emit();
      text = rest;
    }
  }
  emit();
  return result;
}
function terms(text: string) {
  const tokens: string[] = [];
  for (const word of text.toLowerCase().match(/[a-z0-9_]+|[\p{Script=Han}]+/gu) ?? []) {
    if (/^[a-z0-9_]/.test(word) || word.length === 1) tokens.push(word);
    else for (let i = 1; i < word.length; i++) tokens.push(word.slice(i - 1, i + 1));
  }
  return tokens;
}
export function rankKnowledgeChunks(query: string, chunks: readonly KnowledgeChunk[], limit = 6) {
  const wanted = new Set(terms(query));
  const df = new Map<string, number>();
  const rows = chunks.map((chunk) => {
    const tf = new Map<string, number>();
    for (const [text, weight] of [
      [chunk.heading, 4],
      [chunk.snippet, 1],
    ] as const)
      for (const term of terms(text)) if (wanted.has(term)) tf.set(term, (tf.get(term) ?? 0) + weight);
    for (const term of tf.keys()) df.set(term, (df.get(term) ?? 0) + 1);
    return { chunk, tf };
  });
  return rows
    .map(({ chunk, tf }) => {
      let score = 0;
      for (const [term, count] of tf)
        score +=
          (Math.log(1 + (chunks.length - df.get(term)! + 0.5) / (df.get(term)! + 0.5)) * count * 2.2) /
          (count + 1.2 * (0.25 + (0.75 * chunk.snippet.length) / 500));
      return { ...chunk, score };
    })
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score || a.docId.localeCompare(b.docId))
    .slice(0, Math.max(0, limit));
}
