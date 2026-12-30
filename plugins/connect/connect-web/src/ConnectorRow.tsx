import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Copy, EllipsisVertical, Settings, useFasrunLocale } from '@fasrun/ui';
import { defaultMappings } from '@fasrun/plugin-connect-common';
import { PlatformIcon } from './PlatformIcon.js';
import {
  connectorName,
  platforms,
  ConnectionStatus,
  credentialLabel,
  HealthBars,
  latestSync,
} from './connector-display.js';
import { repositoryMessages } from './repository-messages.js';
import type { ExternalIntegrationView as Integration } from './types.js';

function policyLabel(i: Integration) {
  if (i.policies?.readOnly) return '只读';
  if (i.provider === 'feishu') return '群聊权限交集过滤';
  if (i.provider === 'github' || i.provider === 'jira') {
    if (i.policies?.reconciliation === false) return '对账已关闭';
    if (i.provider === 'jira' || i.credentials?.some((c) => c.secretKind === 'webhook_secret'))
      return 'Webhook 签名校验';
    return '允许对账同步';
  }
  return '工单同步';
}

export function ConnectorRow({
  item: i,
  select,
  selected,
  stamp,
  busy,
  verify,
  inspect,
  rotate,
  edit,
  toggle,
  copy,
}: {
  item: Integration;
  select?: (() => void) | undefined;
  selected: boolean;
  stamp: (s: string) => string;
  busy: boolean;
  verify: ReactNode;
  inspect: (tab?: string) => void;
  rotate?: (() => void) | undefined;
  edit?: (() => void) | undefined;
  toggle?: (() => void) | undefined;
  copy: (s: string) => void;
}) {
  const msg = repositoryMessages(useFasrunLocale());
  const [menu, setMenu] = useState<{ left: number; top: number }>();
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    function dismiss(event: Event) {
      if (!menuRef.current?.contains(event.target as Node)) setMenu(undefined);
    }
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => {
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [menu]);
  const disabled = i.healthStatus === 'disabled';
  const mapping = i.provider !== 'feishu';
  const fields = Object.values(i.fieldMapping ?? defaultMappings(i.provider).fieldMapping);
  const writes = fields.filter((f) => f.direction !== 'read').length;
  const sync = latestSync(i);
  const sub =
    i.healthStatus === 'degraded'
      ? i.lastSyncSummary || msg('连接已降级')
      : sync && sync !== '—'
        ? msg('同步') + ' ' + stamp(sync)
        : msg('暂无同步记录');
  const name = connectorName(i, msg(platforms[i.provider]));
  const providerLabel = credentialLabel(i);
  const sha = i.keyFingerprint;
  const canCopy = !!sha && sha !== '—';
  return (
    <article
      className={'cx-row ' + i.healthStatus + (selected ? ' selected' : '')}
      data-testid={'c9-integration-row-' + i.id}
      onClick={(e) => {
        if (!(e.target as Element).closest('button,input,.cx-menu')) {
          if (select) select();
          else inspect();
        }
      }}
    >
      {select && (
        <input
          type="checkbox"
          aria-label={msg('选择') + ' ' + i.name}
          checked={selected}
          disabled={busy}
          onChange={select}
        />
      )}
      <div className="cx-identity">
        <PlatformIcon provider={i.provider} />
        <div className="cx-stack">
          <button type="button" className="connector-name" title={name} onClick={() => inspect()}>
            {name}
          </button>
          <div className="cx-sha">
            <code title={i.id}>{i.connectorCode}</code> <strong>{providerLabel}</strong> ·
            <button
              disabled={!canCopy}
              aria-label={msg('复制指纹') + ' ' + i.name}
              title={sha}
              className="mono"
              onClick={() => copy(sha)}
            >
              <span>{sha.length > 22 ? sha.slice(0, 15) + '…' + sha.slice(-4) : sha}</span>
              {canCopy && <Copy size={11} aria-hidden="true" />}
            </button>
          </div>
        </div>
      </div>
      <div className="cx-stack cx-scope">
        <code className="mono" title={i.scope.join(', ')}>
          {i.scope.join(', ') || '—'}
        </code>
        <span title={sub}>{sub}</span>
      </div>
      <div className="cx-tags">
        {mapping && (
          <button onClick={() => inspect('工单映射')}>
            {fields.length} {msg('字段')} · {i.policies?.readOnly ? 0 : writes} {msg('回写')}
          </button>
        )}
        <span>{msg(policyLabel(i))}</span>
      </div>
      <div className="cx-status">
        <ConnectionStatus item={i} />
      </div>
      <button
        className="cx-stack cx-health"
        aria-label={msg('事件与验证日志') + ' ' + i.name}
        onClick={() => inspect('事件与验证日志')}
      >
        <HealthBars item={i} stamp={stamp} />
      </button>
      <div className="cx-actions">
        {verify}
        <button
          className="btn btn-secondary btn-sm"
          disabled={!edit || busy}
          onClick={edit}
          aria-label={msg('编辑连接器')}
          title={msg('编辑连接器')}
        >
          <Settings size={15} />
        </button>
        <div
          className="cx-menu"
          ref={menuRef}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setMenu(undefined);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setMenu(undefined);
              e.currentTarget.querySelector('button')?.focus();
            }
          }}
        >
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            aria-label={msg('更多操作')}
            aria-expanded={!!menu}
            onClick={(e) => {
              e.currentTarget.focus();
              const box = e.currentTarget.getBoundingClientRect();
              setMenu(
                menu
                  ? undefined
                  : {
                      left: Math.max(5, box.right - 160),
                      top: box.bottom + 235 < window.innerHeight ? box.bottom + 4 : Math.max(8, box.top - 228),
                    },
              );
            }}
          >
            <EllipsisVertical size={15} />
          </button>
          {menu && (
            <div
              style={menu}
              onClick={() => {
                menuRef.current?.querySelector('button')?.focus();
                setMenu(undefined);
              }}
            >
              <button onClick={() => inspect()}>{msg('查看详情')}</button>
              {mapping && <button onClick={() => inspect('工单映射')}>{msg('查看工单映射')}</button>}
              <button onClick={() => inspect('事件与验证日志')}>{msg('事件与验证日志')}</button>
              <button disabled={!canCopy} onClick={() => copy(sha)}>
                {msg('复制指纹')}
              </button>
              <button disabled={!rotate || busy} onClick={rotate}>
                {msg('轮换凭据')}
              </button>
              <button
                style={disabled ? undefined : { color: 'var(--fasrun-color-danger)' }}
                disabled={!toggle || busy}
                onClick={toggle}
              >
                {msg(disabled ? '启用' : '停用')}
              </button>
            </div>
          )}
        </div>
        <span aria-hidden="true" className="cx-divider" />
        <button
          type="button"
          className="cx-switch"
          role="switch"
          aria-checked={!disabled}
          aria-label={msg(disabled ? '启用' : '停用') + ' ' + i.name}
          title={msg(disabled ? '启用' : '停用')}
          disabled={!toggle || busy}
          onClick={toggle}
        >
          <span />
        </button>
      </div>
    </article>
  );
}
