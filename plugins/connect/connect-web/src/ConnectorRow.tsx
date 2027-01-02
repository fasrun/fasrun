import styles from './ConnectorWorkspace.module.css';
import { Checkbox, Button, Copy, EllipsisVertical, Settings, useFasrunLocale } from '@fasrun/ui';
import { useId, useEffect, useRef, useState, type ReactNode } from 'react';
import { defaultMappings } from '@fasrun/plugin-connect-common';
import { PlatformIcon } from './PlatformIcon.js';
import {
  connectorName,
  capabilityLabel,
  isAlertWebhook,
  platforms,
  ConnectionStatus,
  credentialLabel,
  HealthBars,
  hasTransientProbeFailure,
  latestSync,
} from './connector-display.js';
import { repositoryMessages } from './repository-messages.js';
import type { ExternalIntegrationView as Integration } from './types.js';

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
  const fingerprintId = useId();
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
  const mapping = i.provider !== 'feishu' && !isAlertWebhook(i);
  const fields = Object.values(i.fieldMapping ?? defaultMappings(i.provider).fieldMapping);
  const writes = fields.filter((f) => f.direction !== 'read').length;
  const sync = latestSync(i);
  const sub =
    i.healthStatus === 'degraded'
      ? hasTransientProbeFailure(i)
        ? msg('连接探测暂时不可达')
        : i.lastSyncSummary || msg('连接已降级')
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
        <Checkbox
          labelled

          aria-label={msg('选择') + ' ' + i.name}
          checked={selected}
          disabled={busy}
          onChange={select}
        />
      )}
      <div className="cx-identity">
        <PlatformIcon provider={isAlertWebhook(i) ? 'alert' : i.provider} />
        <div className="cx-stack">
          <Button
            variant="rimless"
            embedded
            type="button"
            className="connector-name"
            title={name}
            onClick={() => inspect()}
          >
            {name}
          </Button>
          <div className="cx-sha">
            <code title={i.id}>{i.connectorCode}</code> <strong>{providerLabel}</strong> ·
            <Button
              variant="rimless"
              embedded
              disabled={!canCopy}
              id={fingerprintId}
              aria-labelledby={fingerprintId + ' ' + fingerprintId + '-value'}
              aria-label={msg('复制指纹') + ' ' + i.name}
              title={sha}
              className="mono"
              onClick={() => copy(sha)}
            >
              <span id={fingerprintId + '-value'}>
                {sha.length > 22 ? sha.slice(0, 15) + '…' + sha.slice(-4) : sha}
              </span>
              {canCopy && <Copy size={11} aria-hidden="true" />}
            </Button>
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
          <Button variant="rimless" embedded onClick={() => inspect('工单映射')}>
            {fields.length} {msg('字段')} · {i.policies?.readOnly ? 0 : writes} {msg('回写')}
          </Button>
        )}
        <span>{msg(capabilityLabel(i))}</span>
        {i.policies?.readOnly && <span>{msg('只读')}</span>}
        {i.policies?.reconciliation === false && (i.provider === 'github' || i.provider === 'jira') && (
          <span>{msg('对账已关闭')}</span>
        )}
      </div>
      <div className="cx-status">
        <ConnectionStatus item={i} />
      </div>
      <Button
        variant="rimless"
        embedded
        className="cx-stack cx-health"
        aria-label={msg('事件与验证日志') + ' ' + i.name}
        onClick={() => inspect('事件与验证日志')}
      >
        <HealthBars item={i} stamp={stamp} />
      </Button>
      <div className="cx-actions">
        {verify}
        <Button
          variant="rimless"
          embedded
          className="btn btn-secondary btn-sm"
          disabled={!edit || busy}
          onClick={edit}
          aria-label={msg('编辑连接器')}
          title={msg('编辑连接器')}
        >
          <Settings size={15} />
        </Button>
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
          <Button
            variant="rimless"
            embedded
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
          </Button>
          {menu && (
            <div
              style={menu}
              onClick={() => {
                menuRef.current?.querySelector('button')?.focus();
                setMenu(undefined);
              }}
            >
              <Button variant="rimless" embedded onClick={() => inspect()}>
                {msg('查看详情')}
              </Button>
              {mapping && (
                <Button variant="rimless" embedded onClick={() => inspect('工单映射')}>
                  {msg('查看工单映射')}
                </Button>
              )}
              <Button variant="rimless" embedded onClick={() => inspect('事件与验证日志')}>
                {msg('事件与验证日志')}
              </Button>
              <Button variant="rimless" embedded disabled={!canCopy} onClick={() => copy(sha)}>
                {msg('复制指纹')}
              </Button>
              <Button variant="rimless" embedded disabled={!rotate || busy} onClick={rotate}>
                {msg('轮换凭据')}
              </Button>
              <Button
                variant="rimless"
                embedded
                className={disabled ? undefined : styles['disableAction']}
                disabled={!toggle || busy}
                onClick={toggle}
              >
                {msg(disabled ? '启用' : '停用')}
              </Button>
            </div>
          )}
        </div>
        <span aria-hidden="true" className="cx-divider" />
        <Button
          variant="rimless"
          embedded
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
        </Button>
      </div>
    </article>
  );
}
