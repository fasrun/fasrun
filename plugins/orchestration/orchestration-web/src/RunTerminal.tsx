import scope from './ExecutionScope.module.css';
import terminal from './Terminal.module.css';
import { Button, Input, ExecutionSpinner } from '@fasrun/ui';
import { blockedRemoval, scriptLines, scriptTitle, shellTokens } from './terminal-shell.js';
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

function Output({ text, query, message }: { text: string; query: string; message: boolean }) {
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
        <div key={i} data-tone={message ? undefined : tone}>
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

function Script({ lines, item, query }: { lines: string[]; item: TerminalEntry; query: string }) {
  const rejected = item.status === 'blocked';
  return (
    <div className="wt-code">
      {lines.map((line, i) => {
        const blocked = rejected && blockedRemoval(line, item.output);
        return (
          <div className="wt-row" key={i} data-blocked={blocked}>
            <span aria-hidden="true">{rejected ? '┃' : '│'}</span>
            <span aria-hidden="true">{i === 0 && !rejected ? '$' : i + 1}</span>
            <code>
              {query && line.toLowerCase().includes(query) ? (
                <Highlight text={line} query={query} />
              ) : (
                shellTokens(line).map(({ text, tone }, j) =>
                  tone ? (
                    <span key={j} data-token={tone}>
                      {text}
                    </span>
                  ) : (
                    text
                  ),
                )
              )}
              {blocked && <small>◀── ⛔ blocked: rm -f</small>}
              {item.exec?.alternative === line && <small>◀── 替代命令</small>}
            </code>
          </div>
        );
      })}
    </div>
  );
}

function Entry({
  item,
  query,
  folded,
  active,
  showRaw,
  quiet,
}: {
  item: TerminalEntry;
  query: string;
  folded: boolean;
  active: boolean;
  showRaw: boolean;
  quiet: boolean;
}) {
  const [collapsed, setCollapsed] = useState(folded);
  const [raw, setRaw] = useState(false);
  const [copy, setCopy] = useState('[copy]');
  const { command, label, frames, output, exit, elapsed, status } = item;
  const closed = collapsed && !query;
  const { exec, diagnostic } = item;
  const lines = useMemo(() => scriptLines(command), [command]);
  const blocked = status === 'blocked';
  const isError = item.kind === 'err';
  const script = !!exec || blocked;
  const description = exec?.title || scriptTitle(lines);
  const recorded = status === 'done' ? 'completed' : status === 'failed' ? 'failed' : exec?.recorded;
  const severity = blocked ? '✗ REJECTED' : label === 'Warn' ? '⚠ WARN' : '✗ ERROR';
  const live = status === 'running' && active;
  const tone =
    status === 'blocked' || status === 'failed'
      ? 'failed'
      : isError
        ? label === 'Warn'
          ? 'warn'
          : 'failed'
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
      setCopy('[copied ✓]');
    } catch {
      setCopy('[复制失败]');
    }
  };
  return (
    <div className="wt-entry" data-tone={tone} data-kind={exec ? 'exec' : item.kind}>
      <div className="wt-head">
        <Button
          variant="rimless"
          embedded
          type="button"
          className="wt-title"
          aria-expanded={!closed}
          onClick={() => setCollapsed(!collapsed)}
          disabled={!!query}
        >
          {exec ? (
            <>
              <span className="wt-symbol" aria-hidden="true">
                {closed ? '▸' : status === 'done' ? '●' : status === 'failed' ? '✗' : '›'}
              </span>
              <strong>exec #{exec.id}</strong> {exec.shell}
              <span className="wt-delimiter">·</span>
              <span className="wt-description" title={description}>
                <Highlight text={description} query={query} />
              </span>
              {exec.alternative && <small>↻ fallback: mv 替代 rm -f</small>}
              {closed && ' (' + lines.length + ' cmds)'}
            </>
          ) : isError ? (
            <>
              <strong>{severity}</strong>
              <time>{diagnostic?.time}</time>
              <span className="wt-module">{diagnostic?.module}</span>
            </>
          ) : (
            <>
              <strong>
                <Highlight text={label} query={query} />
              </strong>
              {command && (
                <span>
                  ({' '}
                  <code>
                    <Highlight text={command} query={query} />
                  </code>{' '}
                  )
                </span>
              )}
              {closed && <span>▸ {command ? '' : output.slice(0, 90)}</span>}
            </>
          )}
        </Button>
        {summary && !blocked && (
          <span className="wt-time">
            {live && <ExecutionSpinner inline />}
            {summary}
          </span>
        )}
        <span className="wt-actions">
          {recorded && !closed && (
            <span className="wt-recorded" title="最后一条带编号的命令事件状态">
              [{recorded}]
            </span>
          )}
          {command && !blocked && (
            <Button variant="rimless" embedded type="button" aria-label="复制命令" onClick={() => void copyCommand()}>
              {copy}
            </Button>
          )}
          <Button variant="rimless" embedded type="button" aria-pressed={raw} onClick={() => setRaw(!raw)}>
            [raw]
          </Button>
          {(exec || isError) && (
            <Button
              variant="rimless"
              embedded
              type="button"
              aria-label={closed ? '展开' : '折叠'}
              disabled={!!query}
              onClick={() => setCollapsed(!collapsed)}
            >
              {closed ? '[+]' : '[-]'}
            </Button>
          )}
        </span>
      </div>
      {isError && (
        <div className="wt-reason">
          <span aria-hidden="true">┃</span>
          <div>
            {blocked && <b>reason: </b>}
            <Highlight text={output} query={query} />
          </div>
        </div>
      )}
      {!closed && script && <Script lines={lines} item={item} query={query} />}
      {!closed && !isError && output && (
        <div className="wt-tree">
          <Output text={output} query={query} message={item.kind === 'agent'} />
        </div>
      )}
      {!closed && quiet && !!item.folded && (
        <div className="wt-folded">└─ folded {item.folded} × [command_execution]</div>
      )}
      {(raw || showRaw) && <Raw frames={frames} query={query} />}
    </div>
  );
}

export function RunTerminal({
  view,
  executor,
  model,
  logs,
  empty,
  query,
  onQuery,
  live,
  running,
}: {
  view?: { raw: boolean; setRaw: (raw: boolean) => void; entries: TerminalEntry[] };
  executor?: string;
  model?: string | undefined;
  logs: LogFrame[] | undefined;
  empty: string;
  query: string;
  onQuery: (value: string) => void;
  live: boolean;
  running: ReactNode;
}) {
  const [localRaw, setLocalRaw] = useState(false);
  const raw = view?.raw ?? localRaw;
  const setRaw = view?.setRaw ?? setLocalRaw;
  const [filter, setFilter] = useState<Filter>('all');
  const [quiet, setQuiet] = useState(true);
  const [folded, setFolded] = useState(false);
  const [position, seek] = useState<number>();
  const [follow, setFollow] = useState(true);
  const root = useRef<HTMLDivElement>(null);
  const grep = useRef<HTMLInputElement>(null);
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
  const items = useMemo(
    () => (!replay && view ? view.entries : terminalEntries(frames, executor, model)),
    [frames, executor, model, replay, view],
  );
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
    // During drawer expansion a resize can increase the distance to the end
    // before ResizeObserver runs. Only pause when the reader scrolls up.
    let lastTop = el.scrollTop;
    const track = () => {
      if (el.scrollHeight - el.scrollTop - el.clientHeight < 36) setFollow(true);
      else if (el.scrollTop < lastTop) setFollow(false);
      lastTop = el.scrollTop;
    };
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
    if (
      filter !== 'all' &&
      filter !== e.kind &&
      !(filter === 'cmd' && e.kind === 'noise' && /^\[(command_execution|file_change)\]$/.test(e.output.trim())) &&
      !(filter === 'err' && e.status === 'failed')
    )
      return false;
    return !keyword || matches(e.label + ' ' + e.command + ' ' + e.output) || e.frames.some((f) => matches(f.text));
  });
  const rawFrames = raw ? frames.filter((f) => matches(f.text)) : [];
  return (
    <div className={[terminal['terminal'], scope['root']].join(' ')}>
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
              grep.current?.focus();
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
            {!view && (
              <span className="wt-views">
                <Button variant="rimless" embedded type="button" aria-pressed={!raw} onClick={() => setRaw(false)}>
                  [1] 终端结构化
                </Button>
                <Button variant="rimless" embedded type="button" aria-pressed={raw} onClick={() => setRaw(true)}>
                  [2] 原始流
                </Button>
              </span>
            )}
            <span className="wt-filters">
              {raw
                ? 'raw stdout/stderr (' + frames.length + ' lines)'
                : (Object.keys(filters) as Filter[]).map((k) => (
                    <Button
                      variant="rimless"
                      embedded
                      type="button"
                      key={k}
                      title={filters[k]}
                      data-filter={k}
                      aria-pressed={filter === k}
                      onClick={() => setFilter(k)}
                    >
                      {filter === k ? '[' + k + ']' : k}
                    </Button>
                  ))}
            </span>
            <span className="wt-options">
              <span className="wt-grep">
                <span aria-hidden="true">/</span>
                <Input
                  variant="embedded"
                  ref={grep}
                  type="search"
                  aria-label="搜索终端输出"
                  placeholder="grep..."
                  spellCheck={false}
                  value={query}
                  onChange={(e) => onQuery(e.target.value)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      onQuery('');
                      root.current?.focus({ preventScroll: true });
                    }
                  }}
                />
              </span>
              {!raw && (
                <>
                  <Button
                    variant="rimless"
                    embedded
                    className="wt-quiet"
                    type="button"
                    aria-pressed={quiet}
                    onClick={() => setQuiet(!quiet)}
                  >
                    去噪({noise}):{quiet ? '开' : '关'}
                  </Button>
                  <Button
                    variant="rimless"
                    embedded
                    type="button"
                    disabled={!!keyword}
                    onClick={() => setFolded(!folded)}
                  >
                    {folded ? '展开全部' : '折叠全部'}
                  </Button>
                </>
              )}
              {!live && (
                <Button
                  variant="rimless"
                  embedded
                  className="wt-replay"
                  type="button"
                  onClick={() => {
                    seek(replay ? undefined : 1);
                    setFollow(true);
                  }}
                >
                  {replay ? '停止重放' : '重放'}
                </Button>
              )}
              {active && !follow && (
                <Button
                  variant="rimless"
                  embedded
                  type="button"
                  onClick={() => {
                    setFollow(true);
                    scroll();
                  }}
                >
                  跟随输出 ↓
                </Button>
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
              active={!!running && !replay}
              quiet={quiet && !keyword}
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
            {!replay && <ExecutionSpinner inline />}
            {replay ? '正在重放 ' + position + ' / ' + length : running}
          </div>
        )}
      </div>
    </div>
  );
}
