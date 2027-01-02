import { useEffect, useContext, useState, useLayoutEffect, useRef } from 'react';
import { History, Plus, Drawer, Sparkles, ArrowRight, Button } from '@fasrun/ui';
import {
  AssistantProvider,
  AssistantContext,
  useAssistant,
  type ContextAssistantDrawerProps,
} from './assistant-session.js';
import { AssistantCore, AssistantTrustBar } from './assistant-core.js';

export type { ContextAssistantDrawerProps, AssistantDrawerMessageItem } from './assistant-session.js';
const widthKey = 'fasrun_assistant_drawer_w';
const minWidth = 420;

function savedWidth() {
  try {
    const value = Number(localStorage.getItem(widthKey));
    if (value >= minWidth && value <= 860) return value;
  } catch {
    /* Width preferences are optional. */
  }
  return undefined;
}

function DrawerWidth() {
  const [custom, setCustom] = useState(savedWidth);
  const [wide, setWide] = useState(false);
  const [viewport, setViewport] = useState(() => (typeof window === 'undefined' ? 0 : window.innerWidth));
  const handle = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; width: number; id: number } | null>(null);
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    const changed = () => {
      setViewport(window.innerWidth);
      drag.current = null;
      setMoving(false);
    };
    window.addEventListener('resize', changed);
    return () => window.removeEventListener('resize', changed);
  }, []);
  const limit = Math.min(860, Math.floor(viewport * 0.72));
  const width = wide
    ? Math.min(820, viewport * 0.64)
    : custom !== undefined
      ? Math.min(custom, limit)
      : Math.min(680, Math.max(480, viewport * 0.38));
  useLayoutEffect(() => {
    const panel = handle.current?.closest<HTMLElement>('.fr-drawer');
    if (!panel) return;
    panel.style.setProperty('--as-width', width + 'px');
    return () => {
      panel.style.removeProperty('--as-width');
    };
  }, [width, viewport]);
  if (viewport <= 900) return null;
  function save(value?: number) {
    setCustom(value);
    setWide(false);
    try {
      if (value === undefined) localStorage.removeItem(widthKey);
      else localStorage.setItem(widthKey, String(value));
    } catch {
      /* In-memory sizing still works. */
    }
  }
  const clamp = (w: number) => Math.max(minWidth, Math.min(limit, Math.round(w)));
  const title = wide ? '还原默认自适应宽度' : '加宽抽屉';
  return (
    <>
      <Button
        variant="rimless"
        embedded
        type="button"
        className="icon-btn as-wide"
        aria-pressed={wide}
        aria-label={title}
        title={title}
        onClick={() => {
          save();
          setWide(!wide);
        }}
      >
        <svg
          viewBox="0 0 24 24"
          width="14"
          height="14"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d={wide ? 'M4 14h6v6m10-10h-6V4m0 6 7-7M3 21l7-7' : 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7'} />
        </svg>
      </Button>
      <div
        ref={handle}
        className={'drawer-resizer' + (moving ? ' is-resizing' : '')}
        role="separator"
        tabIndex={0}
        aria-label="调整助手宽度"
        aria-orientation="vertical"
        aria-valuemin={minWidth}
        aria-valuemax={limit}
        aria-valuenow={Math.round(width)}
        title="拖拽调整宽度（双击还原默认自适应宽度）"
        onDoubleClick={() => save()}
        onKeyDown={(ev) => {
          if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
            ev.preventDefault();
            save(clamp(width + (ev.key === 'ArrowLeft' ? 16 : -16)));
          } else if (ev.key === 'Enter' || ev.key === 'Home') {
            ev.preventDefault();
            save();
          }
        }}
        onPointerDown={(ev) => {
          if (ev.button !== 0 || !ev.isPrimary) return;
          ev.currentTarget.setPointerCapture(ev.pointerId);
          drag.current = { x: ev.clientX, width, id: ev.pointerId };
          setMoving(true);
        }}
        onPointerMove={(ev) => {
          const start = drag.current;
          if (!start || start.id !== ev.pointerId) return;
          setWide(false);
          setCustom(clamp(start.width + start.x - ev.clientX));
        }}
        onPointerUp={(ev) => {
          const start = drag.current;
          if (start?.id === ev.pointerId && start.x !== ev.clientX) save(clamp(start.width + start.x - ev.clientX));
        }}
        onLostPointerCapture={() => {
          drag.current = null;
          setMoving(false);
        }}
      />
    </>
  );
}

export function ContextAssistantDrawer(props: ContextAssistantDrawerProps) {
  const session = useContext(AssistantContext);
  if (!props.open) return null;
  const drawer = <AssistantPanel onClose={props.onClose} expand={props.onExpandToPage} />;
  return session ? drawer : <AssistantProvider {...props}>{drawer}</AssistantProvider>;
}
function AssistantPanel({ onClose, expand }: { onClose: () => void; expand: (() => void) | undefined }) {
  const {
    host,
    locked,
    lockHost,
    client,
    history,
    historyError,
    reset,
    select,
    busy,
    gateway,
    surface,
    thread,
    retry,
  } = useAssistant();
  const [listing, setListing] = useState(false);
  const visible = history.filter((c) => c.surface === surface || c.id === thread?.id);
  return (
    <Drawer
      mask
      size="md"
      footer={null}
      title="Fasrun 助手"
      layout="panel"
      onClose={onClose}
      testId="context-assistant-drawer"
      actions={
        <>
          <span className="as-logo">
            <Sparkles size={16} />
          </span>
          <DrawerWidth />
          <Button
            variant="rimless"
            embedded
            className="icon-btn"
            type="button"
            aria-label="新对话"
            disabled={!!busy}
            onClick={() => {
              reset();
              setListing(false);
            }}
          >
            <Plus size={15} />
          </Button>
          {client && (
            <Button
              variant="rimless"
              embedded
              className="icon-btn"
              type="button"
              aria-label="历史记录"
              disabled={!!busy}
              onClick={() => setListing(!listing)}
            >
              <History size={15} />
            </Button>
          )}
          {expand && (
            <Button
              variant="rimless"
              embedded
              type="button"
              className="icon-btn"
              title="在完整助手页打开"
              aria-label="在完整助手页打开"
              data-testid="assistant-expand"
              onClick={expand}
            >
              <ArrowRight size={16} />
            </Button>
          )}
        </>
      }
    >
      <AssistantTrustBar />
      <div className="as-host" data-testid="assistant-host">
        <span className={'as-context-dot' + (gateway === 'ready' ? '' : ' is-warn')} />
        <strong>
          {host.title}
          {host.attachment && ' · ' + host.attachment.label}
        </strong>
        <Button
          variant="rimless"
          embedded
          type="button"
          aria-pressed={!!locked}
          onClick={() => lockHost(locked ? undefined : host)}
        >
          {locked ? '解锁跟随' : '锁定情境'}
        </Button>
      </div>
      {listing ? (
        <div className="as-messages as-history">
          <strong>我的对话</strong>
          {historyError ? <Button onClick={retry}>重新加载会话</Button> : !visible.length && <p>还没有对话记录。</p>}
          {visible.map((c) => (
            <Button
              variant="rimless"
              embedded
              type="button"
              disabled={!!busy}
              key={c.id}
              onClick={() => {
                void select(c);
                setListing(false);
              }}
            >
              {c.title}
              <ArrowRight size={14} />
            </Button>
          ))}
          <Button onClick={() => setListing(false)}>返回对话</Button>
        </div>
      ) : (
        <AssistantCore />
      )}
    </Drawer>
  );
}
/** Legacy M3 placeholder kept exported for backward compatibility; M4 portal mounts ContextAssistantDrawer. */
export interface AssistantPlaceholderDrawerProps {
  readonly open: boolean;
  readonly currentPageTitle: string;
  readonly onClose: () => void;
}

export function AssistantPlaceholderDrawer({ open, currentPageTitle, onClose }: AssistantPlaceholderDrawerProps) {
  return <ContextAssistantDrawer open={open} currentPageTitle={currentPageTitle} onClose={onClose} />;
}
