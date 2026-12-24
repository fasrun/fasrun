import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { terminalEntries, type LogFrame, type TerminalEntry } from './terminal-stream.js';

const filters = { all: '全部', cmd: '命令', agent: '消息', err: '异常' };
type Filter = keyof typeof filters;

function Highlight({ text, query }: { text: string; query: string }) {
  if (!query) return text;
  const needle = new RegExp('(' + query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi');
  return text.split(needle).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part));
}

function Raw({ frames, query }: { frames: LogFrame[]; query: string }) {
  return frames.map((frame) => (
    <div className="wt-raw" key={frame.seq} data-stream={frame.stream}>
      <b>{frame.stream}</b>
      <code>
        <Highlight text={frame.text} query={query} />
      </code>
    </div>
  ));
}

function Output({ text, query }: { text: string; query: string }) {
  return text
    .trimEnd()
    .split('\n')
    .map((line, i) => {
      const tone = /^(\+|PASS\b|--- PASS:)/.test(line)
        ? 'add'
        : /^(-[^-]|FAIL\b|--- FAIL:)/.test(line)
          ? 'remove'
          : /^(WARN|warning:)/i.test(line)
            ? 'warn'
            : undefined;
      return (
        <div key={i} data-tone={tone}>
          {query ? (
            <Highlight text={line} query={query} />
          ) : (
            line
              .split(/(`[^`]+`|\*\*[^*]+\*\*)/g)
              .map((part, j) =>
                j % 2 === 0 ? (
                  part
                ) : part.startsWith('`') ? (
                  <code key={j}>{part.slice(1, -1)}</code>
                ) : (
                  <strong key={j}>{part.slice(2, -2)}</strong>
                ),
              )
          )}
        </div>
      );
    });
}

function Entry({
  item,
  query,
  folded,
  active,
  showRaw,
}: {
  item: TerminalEntry;
  query: string;
  folded: boolean;
  active: boolean;
  showRaw: boolean;
}) {
  const [collapsed, setCollapsed] = useState(folded);
  const [raw, setRaw] = useState(false);
  const [copy, setCopy] = useState('复制');
  const { command, label, frames, output, exit, elapsed, status } = item;
  const closed = collapsed && !query;
  const [first, ...rest] = command.split('\n');
  const live = status === 'running' && active;
  const tone =
    status === 'blocked' || status === 'failed'
      ? 'failed'
      : item.kind === 'err'
        ? 'warn'
        : live
          ? 'live'
          : status === 'done'
            ? 'done'
            : 'neutral';
  const info =
    status === 'blocked' ? '已拦截' : exit ? '退出码 ' + exit : status === 'failed' ? '失败' : live ? '运行中' : '';
  const summary = [info, elapsed !== undefined ? (elapsed / 1000).toFixed(1) + 's' : ''].filter(Boolean).join(' · ');
  const copyCommand = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopy('已复制');
    } catch {
      setCopy('复制失败');
    }
  };
  return (
    <div className="wt-entry" data-tone={tone}>
      <div className="wt-head">
        <button
          type="button"
          className="wt-title"
          aria-expanded={!closed}
          onClick={() => setCollapsed(!collapsed)}
          disabled={!!query}
        >
          <strong>{label}</strong>
          {command && (
            <span>
              ({' '}
              <code>
                <Highlight text={first ?? command} query={query} />
              </code>
              &nbsp;)
            </span>
          )}
          {closed && <span>▸ {command ? '' : output.slice(0, 90)}</span>}
        </button>
        <span className="wt-actions">
          {command && (
            <button type="button" onClick={() => void copyCommand()}>
              {copy}
            </button>
          )}
          <button type="button" aria-pressed={raw} onClick={() => setRaw(!raw)}>
            raw
          </button>
        </span>
        {summary && <span className="wt-time">{summary}</span>}
      </div>
      {!closed && rest.length > 0 && (
        <div className="wt-tree wt-script">
          {rest.map((line, i) => (
            <div key={i}>
              <Highlight text={line} query={query} />
            </div>
          ))}
        </div>
      )}
      {!closed && output && (
        <div className="wt-tree">
          <Output text={output} query={query} />
        </div>
      )}
      {(raw || showRaw) && <Raw frames={frames} query={query} />}
    </div>
  );
}

export function RunTerminal({
  logs,
  empty,
  query,
  live,
  running,
}: {
  logs: LogFrame[] | undefined;
  empty: string;
  query: string;
  live: boolean;
  running: ReactNode;
}) {
  const [raw, setRaw] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [quiet, setQuiet] = useState(true);
  const [folded, setFolded] = useState(false);
  const [position, seek] = useState<number>();
  const [follow, setFollow] = useState(true);
  const root = useRef<HTMLDivElement>(null);
  const replay = position !== undefined;
  const length = logs?.length ?? 0;
  useEffect(() => {
    if (position === undefined) return;
    const timer = setTimeout(
      () => seek(position >= length ? undefined : position + 1),
      Math.max(50, Math.min(480, 18000 / length)),
    );
    return () => clearTimeout(timer);
  }, [position, length]);
  const frames = useMemo(() => (position === undefined ? logs : logs?.slice(0, position)) ?? [], [logs, position]);
  const items = useMemo(() => terminalEntries(frames), [frames]);
  const keyword = query.trim().toLowerCase();
  const matches = (text: string) => text.toLowerCase().includes(keyword);
  const active = !!running || replay;
  const scroll = () => {
    const el = root.current?.parentElement;
    if (el) el.scrollTop = el.scrollHeight;
  };
  useEffect(() => {
    const el = root.current?.parentElement;
    if (!el || !active) return;
    const track = () => setFollow(el.scrollHeight - el.scrollTop - el.clientHeight < 36);
    el.addEventListener('scroll', track);
    return () => el.removeEventListener('scroll', track);
  }, [active]);
  const following = active && follow && !keyword && (raw || filter === 'all');
  useLayoutEffect(() => {
    if (following) scroll();
  }, [frames, following, raw]);
  useLayoutEffect(() => {
    const content = root.current;
    const viewport = content?.parentElement;
    if (!following || !viewport || !content || typeof ResizeObserver === 'undefined') return;
    // The drawer and wrapped lines can change height after the first frame.
    const observer = new ResizeObserver(scroll);
    observer.observe(viewport);
    observer.observe(content);
    return () => observer.disconnect();
  }, [following]);
  const noise = items.filter((e) => e.kind === 'noise').length;
  const commands = items.filter((e) => e.kind === 'cmd' || e.status === 'blocked').length;
  const blocked = items.filter((e) => e.status === 'blocked').length;
  const visible = items.filter((e) => {
    if (quiet && e.kind === 'noise' && !keyword) return false;
    if (filter !== 'all' && filter !== e.kind && !(filter === 'err' && e.status === 'failed')) return false;
    return !keyword || matches(e.label + ' ' + e.command + ' ' + e.output) || e.frames.some((f) => matches(f.text));
  });
  const rawFrames = raw ? frames.filter((f) => matches(f.text)) : [];
  return (
    <div
      className="wr-log"
      role="region"
      aria-label="脱敏执行日志"
      ref={root}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
        switch (e.key) {
          case '1':
            setRaw(false);
            break;
          case '2':
            setRaw(true);
            break;
          case '/':
            root.current?.closest('.wr-panel')?.querySelector<HTMLInputElement>('.wr-search input')?.focus();
            break;
          case 'e':
            if (!raw && !keyword) setFolded(!folded);
            break;
          case 'r':
            if (!live && length) {
              seek(replay ? undefined : 1);
              setFollow(true);
            }
            break;
          default:
            return;
        }
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {length > 0 && (
        <nav className="wt-controls" aria-label="终端显示">
          <button type="button" aria-pressed={!raw} onClick={() => setRaw(false)}>
            终端结构化
          </button>
          <button type="button" aria-pressed={raw} onClick={() => setRaw(true)}>
            原始流
          </button>
          {!raw && (
            <span className="wt-filters">
              {(Object.keys(filters) as Filter[]).map((k) => (
                <button type="button" key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>
                  {filters[k]}
                </button>
              ))}
            </span>
          )}
          <span className="wt-options">
            {!raw && (
              <>
                <button type="button" aria-pressed={quiet} onClick={() => setQuiet(!quiet)}>
                  去噪{noise ? ' ' + noise : ''}
                </button>
                <button type="button" disabled={!!keyword} onClick={() => setFolded(!folded)}>
                  {folded ? '展开全部' : '折叠全部'}
                </button>
              </>
            )}
            {!live && (
              <button
                type="button"
                onClick={() => {
                  seek(replay ? undefined : 1);
                  setFollow(true);
                }}
              >
                {replay ? '停止重放' : '重放'}
              </button>
            )}
            {active && !follow && (
              <button
                type="button"
                onClick={() => {
                  setFollow(true);
                  scroll();
                }}
              >
                跟随输出 ↓
              </button>
            )}
          </span>
        </nav>
      )}
      {(raw ? rawFrames : visible).length === 0 ? (
        <small>{keyword ? '暂无匹配日志' : length ? '暂无符合筛选条件的日志' : empty}</small>
      ) : raw ? (
        <Raw frames={rawFrames} query={keyword} />
      ) : (
        visible.map((item) => (
          <Entry
            key={item.frames[0]!.seq + ':' + folded}
            item={item}
            active={active}
            folded={folded}
            query={keyword}
            showRaw={!!keyword && !matches(item.label + ' ' + item.command + ' ' + item.output)}
          />
        ))
      )}
      {length > 0 && (
        <div className="wt-stats">
          {commands} 条命令 · {blocked} 条拦截{quiet && !raw && noise > 0 ? ' · 已折叠 ' + noise + ' 条占位记录' : ''}
          <span>1/2 切换 · / 搜索 · E 折叠{!live && ' · R 重放'}</span>
        </div>
      )}
      {length > 0 && active && (
        <div className="wt-live" role="status">
          {replay ? '正在重放 ' + position + ' / ' + length : running}
        </div>
      )}
    </div>
  );
}
