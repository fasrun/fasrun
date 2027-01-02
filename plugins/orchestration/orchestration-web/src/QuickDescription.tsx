import { Textarea, Button } from '@fasrun/ui';
import { useEffect, useId, useRef, useState } from 'react';

type Entry = { id: string; title: string };
type Mention = { start: number; end: number; query: string };

function atCaret(source: HTMLTextAreaElement): Mention | undefined {
  const { selectionStart: end, selectionEnd, value } = source;
  if (end !== selectionEnd) return;
  const match = /#([^\s#]{0,40})$/u.exec(value.slice(0, end));
  if (match) return { start: match.index, end, query: match[1] ?? '' };
}

// Exact titles/IDs first, then prefixes, substrings and ordered non-contiguous matches.
function rank(text: string, query: string) {
  if (!query) return 0;
  const key = text.toLowerCase();
  if (key === query) return 0;
  const offset = key.indexOf(query);
  if (offset >= 0) return offset === 0 ? 1 : 2;
  let i = 0;
  for (const ch of query) {
    const found = key.indexOf(ch, i);
    if (found < 0) return Infinity;
    i = found + ch.length;
  }
  return 3;
}

export function QuickDescription({
  knowledge,
  specs,
  value,
  change,
  notice,
  onOpenChange,
}: {
  knowledge: readonly Entry[];
  specs: readonly Entry[] | null | undefined;
  value: string;
  change: (text: string) => void;
  notice: (message: string) => void;
  onOpenChange: (open: boolean) => void;
}) {
  const [mention, setMention] = useState<Mention>();
  const [active, setActive] = useState(0);
  const source = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  const open = !!mention;
  function display(next?: Mention) {
    setMention(next);
    setActive(0);
    onOpenChange(!!next);
  }
  const q = mention?.query.toLowerCase() ?? '';
  const matches = mention
    ? [
        ...knowledge.map((item) => ({
          text: '「' + item.title + '」',
          label: item.title,
          kind: '知识与工作流',
          title: item.title,
          score: rank(item.title, q),
        })),
        ...(specs ?? []).map((item) => ({
          text: '#' + item.id + ' ',
          label: item.id,
          kind: '现行规格',
          title: item.title,
          score: Math.min(rank(item.title, q), rank(item.id, q)),
        })),
      ]
        .filter((m) => Number.isFinite(m.score))
        .sort((a, b) => a.score - b.score)
    : [];
  const items = matches.slice(0, 10);
  const index = Math.min(active, items.length - 1);
  const optionId = listId + '-' + index;
  useEffect(() => {
    if (index >= 0) document.getElementById(optionId)?.scrollIntoView?.({ block: 'nearest' });
  }, [index, optionId]);
  function choose(text: string) {
    if (!mention) return;
    const next = value.slice(0, mention.start) + text + value.slice(mention.end);
    if (next.length > 4000) return notice('插入后说明将超过 4000 字。');
    const cursor = mention.start + text.length;
    display();
    change(next);
    notice('');
    source.current?.focus();
    queueMicrotask(() => source.current?.setSelectionRange(cursor, cursor));
  }
  return (
    <div
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) display();
      }}
    >
      <Textarea
        embedded
        ref={source}
        aria-label="描述"
        rows={3}
        data-testid="create-work-goal"
        name="goal"
        maxLength={4000}
        value={value}
        aria-autocomplete="list"
        aria-controls={open ? listId : undefined}
        aria-activedescendant={index >= 0 ? optionId : undefined}
        onChange={(e) => {
          change(e.currentTarget.value);
          display(atCaret(e.currentTarget));
        }}
        onClick={(e) => display(atCaret(e.currentTarget))}
        onKeyUp={(e) => {
          if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) display(atCaret(e.currentTarget));
        }}
        onKeyDown={(e) => {
          if (!mention || e.nativeEvent.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
          if (e.key === 'Escape') display();
          else if (items.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp'))
            setActive((index + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length);
          else if (items[index] && (e.key === 'Enter' || e.key === 'Tab')) choose(items[index].text);
          else return;
          e.preventDefault();
          e.stopPropagation();
        }}
        placeholder="补充背景、验收标准或粘贴报错片段（可选，输入 # 引用规格或知识）"
      />
      {value.length > 3200 && <div className="wc-counter">{value.length} / 4000</div>}
      {open && (
        <div className="wc-mentions" onMouseDown={(e) => e.preventDefault()}>
          <div className="md-mention-popover">
            <strong aria-live="polite">
              引用知识与工作流 / 现行规格 · {matches.length} 项{matches.length > 10 ? '（前 10 项）' : ''}
            </strong>
            <div role="listbox" aria-label="引用知识与工作流 / 现行规格" id={listId}>
              {items.map((item, i) => (
                <Button
                  variant="rimless"
                  embedded
                  key={item.kind + item.label + i}
                  type="button"
                  tabIndex={-1}
                  role="option"
                  aria-selected={i === index}
                  id={listId + '-' + i}
                  onClick={() => choose(item.text)}
                >
                  <span title={item.title}>#{item.label}</span>
                  <small>{item.kind}</small>
                </Button>
              ))}
            </div>
            {specs === undefined ? (
              <span role="status">正在读取现行规格…</span>
            ) : specs === null ? (
              <span role="status">现行规格暂不可用</span>
            ) : !items.length ? (
              <span role="status">{q ? '未找到匹配项' : '暂无可引用的知识或规格'}</span>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
