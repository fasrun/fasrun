import { useState, useEffect, type ReactNode } from 'react';
import { useFasrunLocale, Activity, Clock, PenLine, RefreshCw, ShieldCheck } from '@fasrun/ui';
import { type ConnectorMappings, type ConnectorSettings } from '@fasrun/plugin-connect-common';
import { ConnectorTabs, defaultPolicies, MappingEditor, PolicyFields, secretLabels } from './connector-settings.js';
import { repositoryMessages } from './repository-messages.js';
import { timeline, HealthBars } from './connector-display.js';
import type { ExternalIntegrationView as Integration } from './types.js';

const logSummary = new Map([
  ['healthy', '验证通过'],
  ['degraded', '验证失败'],
  ['processed', '入站事件已处理'],
  ['received', '入站事件已接收'],
  ['failed', '入站事件处理失败'],
]);

export function ConnectorDetail({
  item,
  teams,
  editing,
  initialTab,
  busy,
  error,
  copy,
  stamp,
  save,
  edit,
  close,
  actions,
  rotate,
  footer,
  verify,
  checkNow,
  probe,
  back,
}: {
  item: Integration;
  teams: readonly { teamId: string; name: string }[];
  editing: boolean;
  initialTab?: string | undefined;
  busy: boolean;
  error: string;
  copy: (text: string, fingerprint?: boolean) => ReactNode;
  stamp: (value: string | null) => string;
  save: (settings: ConnectorSettings) => void;
  edit?: ((tab: string) => void) | undefined;
  close: () => void;
  actions?: ReactNode;
  rotate: ReactNode;
  footer: ReactNode;
  verify: ReactNode;
  checkNow?: (() => void) | undefined;
  probe?: ((s: ConnectorSettings) => void) | undefined;
  back?: boolean;
}) {
  const locale = useFasrunLocale();
  const msg = repositoryMessages(locale);
  const overview = editing ? '基础配置' : '概览与凭据';
  const [version] = useState(item.version);
  const [tab, setTab] = useState(initialTab ?? overview);
  const [policies, setPolicies] = useState(item.policies ?? defaultPolicies);
  const [mappings, setMappings] = useState<ConnectorMappings>();
  const [scope, setScope] = useState(item.scope.join('\n'));
  const [name, setName] = useState(item.name);
  const logs = timeline(item);
  const mapping = item.provider !== 'feishu';
  const tabs = [overview, ...(mapping ? ['工单映射'] : []), ...(editing ? [] : ['事件与验证日志'])];
  return (
    <form
      className="c9-form"
      data-fasrun-form=""
      onSubmit={(e) => {
        e.preventDefault();
        if (!editing || busy) return;
        const test = (e.nativeEvent.submitter as HTMLButtonElement | null)?.value === 'test';
        (test && probe ? probe : save)({
          version,
          name: name.trim(),
          scope: scope
            .split(/[\n,，]+/)
            .map((s) => s.trim())
            .filter(Boolean),
          policies,
          ...(mappings ? { mappings } : {}),
        });
      }}
      onInvalidCapture={(e) => setTab((e.target as HTMLElement).closest('.mapping-settings') ? '工单映射' : overview)}
    >
      <ConnectorTabs logCount={logs.length} tabs={tabs} value={tab} change={setTab} />
      <fieldset className="c9-body" disabled={busy}>
        <div className="form-section" hidden={tab !== overview}>
          {editing ? (
            <>
              <section className="cx-section">
                <strong>{item.providerLabel}</strong>
                <label className="form-group">
                  {msg('连接器名称')}
                  <input
                    className="field-input"
                    name="name"
                    value={name}
                    maxLength={120}
                    required
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <label className="form-group">
                  {msg('授权范围')}
                  <textarea
                    className="field-input mono"
                    rows={4}
                    name="scope"
                    required
                    value={scope}
                    onChange={(e) => setScope(e.target.value)}
                  />
                  <span className="form-hint">
                    {msg(
                      item.provider === 'jira'
                        ? '项目键'
                        : item.provider === 'feishu'
                          ? '授权范围（租户或群聊 ID）'
                          : '每行一个仓库路径，支持命名空间通配。修改后将重新验证。',
                    )}
                  </span>
                </label>
              </section>
              <PolicyFields value={policies} change={setPolicies} provider={item.provider} />
            </>
          ) : (
            <RuntimeOverview item={item} stamp={stamp} />
          )}
          <section className="cx-section cx-vault">
            <div className="cx-between">
              <h3>
                <ShieldCheck size={15} />
                {msg('网关托管凭据')}
              </h3>
              {item.envelopeMode && <span className="status-badge healthy">{msg('AES-256-GCM 信封加密')}</span>}
            </div>
            <div className="cx-vault-box">
              <div className="cx-between">
                <div className="cx-fingerprints">
                  <span>{msg('SHA-256 指纹')}</span>
                  {item.credentials?.length
                    ? item.credentials.map((c) => (
                        <div key={c.secretKind}>
                          {item.credentials!.length > 1 && (
                            <span>
                              {msg(secretLabels[c.secretKind])} · {stamp(c.lastRotatedAt)}
                            </span>
                          )}
                          {copy(c.keyFingerprint, true)}
                        </div>
                      ))
                    : copy(item.keyFingerprint, true)}
                </div>
                {!editing && rotate}
              </div>
              <div className="cx-flex">
                <span>{msg('托管位置：仅网关持有（执行器 0 项）')}</span>
                <span>·</span>
                <span>
                  {msg('最近轮换')} · {stamp(item.lastRotatedAt ?? item.credentials?.[0]?.lastRotatedAt ?? null)}
                </span>
              </div>
            </div>
          </section>
          {!editing && actions}
        </div>
        {mapping && (
          <div hidden={tab !== '工单映射'}>
            <MappingEditor
              item={item}
              teams={teams}
              disabled={busy}
              readOnly={!editing}
              edit={edit ? () => edit('工单映射') : undefined}
              change={setMappings}
            />
          </div>
        )}
        {tab === '事件与验证日志' && (
          <section className="cx-section cx-logs">
            <div className="cx-between">
              <h3>
                <Clock size={14} />
                {msg('最近事件与验证记录')}
              </h3>
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                disabled={busy || !checkNow}
                onClick={checkNow}
              >
                <RefreshCw size={13} />
                {msg('立即探测')}
              </button>
            </div>
            {logs.length ? (
              <ol>
                {logs.map((e, n) => {
                  const failed = ['degraded', 'failed', 'rejected'].includes(e.status);
                  const summary = logSummary.get(e.status);
                  return (
                    <li
                      key={n}
                      className={failed ? 'failed' : e.status === 'healthy' || e.status === 'processed' ? 'ok' : ''}
                    >
                      <div>
                        <strong>{e.label === '验证连接' ? msg('验证连接') : e.label}</strong>
                        <p>{summary ? msg(summary) : e.status}</p>
                      </div>
                      <time dateTime={e.at} title={stamp(e.at)}>
                        {new Date(e.at).toLocaleTimeString(locale, {
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: false,
                        })}
                      </time>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p>{msg('暂无事件或验证记录')}</p>
            )}
          </section>
        )}
      </fieldset>
      {error && (
        <div role="alert" className="form-error">
          {error}
        </div>
      )}
      <footer className="drawer-footer">
        {!editing && footer}
        <div className="connector-actions">
          {editing && probe && (
            <button type="submit" value="test" className="btn btn-secondary" disabled={busy}>
              {msg('测试连接')}
            </button>
          )}
          {editing ? (
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={close}>
              {msg(back ? '返回详情' : '取消')}
            </button>
          ) : (
            verify
          )}
          {editing ? (
            <button className="btn btn-primary" disabled={busy || !name.trim() || !scope.trim()}>
              {msg(busy ? '处理中…' : '保存更改')}
            </button>
          ) : (
            edit && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busy}
                onClick={() => edit(tab === '工单映射' ? tab : '基础配置')}
              >
                <PenLine size={13} />
                {msg('编辑配置')}
              </button>
            )
          )}
        </div>
      </footer>
    </form>
  );
}

function LastInbound({ at, stamp }: { at: string | undefined; stamp: (value: string) => string }) {
  const locale = useFasrunLocale();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!at) return;
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, [at]);
  if (!at) return <>—</>;
  const minutes = Math.floor((now - Date.parse(at)) / 60000);
  if (!Number.isFinite(minutes) || minutes < 0 || minutes >= 1440) return <>{stamp(at)}</>;
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  return (
    <time dateTime={at} title={stamp(at)}>
      {minutes < 60 ? formatter.format(-minutes, 'minute') : formatter.format(-Math.floor(minutes / 60), 'hour')}
    </time>
  );
}

function RuntimeOverview({ item, stamp }: { item: Integration; stamp: (value: string | null) => string }) {
  const msg = repositoryMessages(useFasrunLocale());
  const policies = item.policies ?? defaultPolicies;
  const tags: string[] = [];
  if (item.provider === 'jira' || item.credentials?.some((c) => c.secretKind === 'webhook_secret'))
    tags.push('Webhook 签名校验');
  if (item.provider === 'feishu') tags.push('群聊权限交集过滤');
  if (policies.reconciliation && (item.provider === 'github' || item.provider === 'jira')) tags.push('增量对账防漏');
  if (policies.readOnly) tags.push('只读');
  return (
    <>
      {item.healthStatus === 'degraded' && item.lastSyncSummary && (
        <div className="cx-section cx-degraded">{item.lastSyncSummary}</div>
      )}
      <section className="cx-section cx-overview">
        <div className="cx-between">
          <h3>
            <Activity size={20} />
            {msg('运行与授权概览')}
          </h3>
          <span>
            {msg('最近同步')} · {stamp(item.lastSyncedAt)}
          </span>
        </div>
        <dl>
          <div className="cx-full">
            <dt>{msg('授权范围')}</dt>
            <dd className="mono">{item.scope.join(', ') || '—'}</dd>
          </div>
          <div>
            <dt>{msg('最近入站事件')}</dt>
            <dd>
              <LastInbound at={item.recentEvents?.[0]?.receivedAt ?? item.lastEvent?.receivedAt} stamp={stamp} />
            </dd>
          </div>
          <div>
            <dt>{msg('24h 事件 / 中位延迟')}</dt>
            <dd>
              {item.eventCount24h == null ? '—' : item.eventCount24h + ' ' + msg('条')} ·{' '}
              {item.eventMedianMs == null ? '—' : Math.round(item.eventMedianMs) + ' ms'}
            </dd>
          </div>
          <div className="cx-full">
            <dt>{msg('近 10 次探测轨迹')}</dt>
            <dd className="cx-between cx-trajectory">
              <HealthBars item={item} stamp={stamp} />
            </dd>
          </div>
          <div className="cx-full">
            <dt>{msg('已启用安全策略')}</dt>
            <dd className="cx-tags">
              {tags.length ? tags.map((tag) => <span key={tag}>{msg(tag)}</span>) : msg('默认安全基线')}
            </dd>
          </div>
        </dl>
      </section>
    </>
  );
}
