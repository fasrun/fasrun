import { useState, useEffect, type ReactNode } from 'react';
import { useFasrunLocale, Activity, AlertTriangle, Check, Clock, PenLine, RefreshCw, ShieldCheck } from '@fasrun/ui';
import { type ConnectorMappings, type ConnectorSettings } from '@fasrun/plugin-connect-common';
import { ConnectorTabs, defaultPolicies, MappingEditor, PolicyFields, secretLabels } from './connector-settings.js';
import { repositoryMessages } from './repository-messages.js';
import { timeline, HealthBars, latestSync } from './connector-display.js';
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
  rotate?: (() => void) | undefined;
  footer: ReactNode;
  verify: ReactNode;
  checkNow?: (() => void) | undefined;
  probe?: ((s: ConnectorSettings) => void) | undefined;
}) {
  const locale = useFasrunLocale();
  const msg = repositoryMessages(locale);
  const overview = editing ? '基础与凭据' : '概览与凭据';
  const [version] = useState(item.version);
  const [tab, setTab] = useState(initialTab ?? overview);
  const [policies, setPolicies] = useState(item.policies ?? defaultPolicies);
  const [mappings, setMappings] = useState<ConnectorMappings>();
  const [scope, setScope] = useState(item.scope.join('\n'));
  const [name, setName] = useState(item.name);
  const logs = timeline(item);
  const mapping = item.provider !== 'feishu';
  const tabs = [overview, ...(mapping ? ['工单映射'] : []), ...(editing ? [] : ['事件与验证日志'])];
  const primary = item.credentials?.find(
    (c) => c.secretKind === 'private_key' || c.secretKind === 'access_token' || c.secretKind === 'app_secret',
  );
  const degraded = item.healthStatus === 'degraded';
  const repo = item.provider !== 'jira' && item.provider !== 'feishu';
  return (
    <form
      className="c9-form"
      data-fasrun-form=""
      onSubmit={(e) => {
        e.preventDefault();
        if (!editing || busy) return;
        const test = (e.nativeEvent.submitter as HTMLButtonElement | null)?.value === 'test';
        const secret = new FormData(e.currentTarget).get('replacement');
        (test && probe ? probe : save)({
          ...(primary && typeof secret === 'string' && secret.trim()
            ? { replacement: { secretKind: primary.secretKind, secret: secret.trim() } }
            : {}),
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
              <section className="cx-section cx-base">
                <h3>{msg('基础信息与授权范围')}</h3>
                <label className="form-group">
                  <strong>
                    {msg('连接器名称')}
                    <span aria-hidden="true"> *</span>
                  </strong>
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
                  <strong>
                    {msg('授权范围（仓库 / 站点 / 群组）')}
                    <span aria-hidden="true"> *</span>
                  </strong>
                  <textarea
                    className="field-input mono"
                    rows={Math.min(5, scope.split('\n').length)}
                    name="scope"
                    required
                    value={scope}
                    onChange={(e) => setScope(e.target.value)}
                  />
                  <span className="form-hint">
                    {msg('严格限制在最小授权边界内，仅拉取声明范围内的代码或工单元数据。')}
                  </span>
                </label>
              </section>
              {item.provider === 'github' && item.credentials?.some((c) => c.secretKind === 'webhook_secret') && (
                <section className="cx-section">
                  <h3>{msg('GitHub Webhook 回调路径')}</h3>
                  {copy(
                    '/webhooks/github?' + new URLSearchParams({ orgId: item.orgId, integrationId: item.id }).toString(),
                  )}
                  <span className="form-hint">
                    {msg('将路径附加到网关公网 HTTPS 地址，在 GitHub 订阅 Issues 事件，格式选择 application/json。')}
                  </span>
                </section>
              )}
              <PolicyFields
                value={policies}
                change={setPolicies}
                provider={item.provider}
                signed={item.credentials?.some((c) => c.secretKind === 'webhook_secret') ?? false}
              >
                <div className="form-group">
                  <strong>{msg('当前托管凭据指纹')}</strong>
                  <div className="cx-between cx-key">
                    <code>{primary?.keyFingerprint ?? item.keyFingerprint}</code>
                    <span>
                      {msg('最近轮换')} · {stamp(primary?.lastRotatedAt ?? item.lastRotatedAt ?? null)}
                    </span>
                  </div>
                </div>
                {primary && (
                  <label className="form-group">
                    <strong>{msg('更新凭据（留空保持当前凭据不变）')}</strong>
                    {primary.secretKind === 'private_key' ? (
                      <textarea
                        className="field-input private-key"
                        name="replacement"
                        autoComplete="off"
                        spellCheck={false}
                        rows={1}
                        placeholder={msg('粘贴新的 PEM 私钥')}
                      />
                    ) : (
                      <input
                        className="field-input"
                        type="password"
                        name="replacement"
                        autoComplete="new-password"
                        placeholder={msg('如需修复权限或轮换密钥，在此粘贴新凭据…')}
                      />
                    )}
                    <span className="form-hint">
                      {msg('提交后仅在网关侧计算 SHA-256 指纹并加密落库，执行器节点永不接触明文凭据。')}
                    </span>
                  </label>
                )}
              </PolicyFields>
            </>
          ) : (
            <>
              {degraded && (
                <section className="cx-section cx-degraded" role="alert">
                  <AlertTriangle size={14} aria-hidden="true" />
                  <div>
                    <h3>
                      {msg(
                        item.lastSyncStatus === 'failed'
                          ? '对账失败'
                          : item.checks?.[0]?.status === 'degraded'
                            ? repo
                              ? '仓库验证失败，请检查只读访问权限'
                              : '验证失败'
                            : '连接已降级',
                      )}
                    </h3>
                    <p>
                      {item.providerLabel} · {item.scope.join(', ')}。
                      {msg(
                        repo
                          ? '请检查凭据是否有效，确认授权范围覆盖目标仓库并具备读取权限。'
                          : '请检查凭据是否有效，以及应用是否有权访问当前授权范围。',
                      )}
                    </p>
                    <div className="cx-repair">
                      {checkNow && (
                        <button type="button" className="btn btn-sm cx-recheck" disabled={busy} onClick={checkNow}>
                          <RefreshCw size={13} />
                          {msg('重新验证')}
                        </button>
                      )}
                      {rotate && (
                        <button type="button" className="btn btn-sm btn-secondary" disabled={busy} onClick={rotate}>
                          {msg('轮换凭据修复')}
                        </button>
                      )}
                      {edit && (
                        <button
                          type="button"
                          className="btn btn-sm btn-secondary"
                          disabled={busy}
                          onClick={() => edit('基础与凭据')}
                        >
                          {msg('编辑授权范围')}
                        </button>
                      )}
                    </div>
                  </div>
                </section>
              )}
              <RuntimeOverview item={item} stamp={stamp} />
            </>
          )}
          {!editing && (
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
                  {!editing && rotate && (
                    <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={rotate}>
                      {msg('轮换凭据')}
                    </button>
                  )}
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
          )}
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
                        <strong>{e.label === '验证连接' || e.label === '自动探测' ? msg(e.label) : e.label}</strong>
                        <p>
                          {summary ? msg(summary) : e.status}
                          {'durationMs' in e && typeof e.durationMs === 'number' && ' · ' + e.durationMs + ' ms'}
                        </p>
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
        {editing && probe && (
          <button type="submit" value="test" className="btn btn-secondary btn-sm" disabled={busy}>
            <RefreshCw size={14} />
            {msg('测试连接')}
          </button>
        )}
        <div className="connector-actions">
          {editing ? (
            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={close}>
              {msg('取消')}
            </button>
          ) : (
            verify
          )}
          {editing ? (
            <button className="btn btn-primary btn-sm" disabled={busy || !name.trim() || !scope.trim()}>
              <Check size={14} />
              {msg(busy ? '处理中…' : '保存更改')}
            </button>
          ) : (
            edit && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busy}
                onClick={() => edit(tab === '工单映射' ? tab : '基础与凭据')}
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
  const msg = repositoryMessages(locale);
  if (!at) return <>{msg('暂无入站事件')}</>;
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
  const sync = latestSync(item);
  const tags: string[] = [];
  if (item.provider === 'jira' || item.credentials?.some((c) => c.secretKind === 'webhook_secret'))
    tags.push('Webhook 签名校验');
  if (item.provider === 'feishu') tags.push('群聊权限交集过滤');
  if (policies.reconciliation && (item.provider === 'github' || item.provider === 'jira')) tags.push('允许对账同步');
  if (policies.readOnly) tags.push('只读');
  return (
    <section className="cx-section cx-overview">
      <div className="cx-between">
        <h3>
          <Activity size={20} />
          {msg('运行与授权概览')}
        </h3>
        <span>
          {sync && sync !== '—'
            ? msg(sync === item.lastIssueSyncAt ? '最近同步 Issue' : '最近同步') + ' · ' + stamp(sync)
            : msg('暂无同步记录')}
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
            {item.eventMedianMs == null ? msg('暂无延迟样本') : Math.round(item.eventMedianMs) + ' ms'}
          </dd>
        </div>
        <div className="cx-full">
          <dt>{msg('最近探测')}</dt>
          <dd>
            {item.checks?.[0]
              ? stamp(item.checks[0].at) +
                (item.checks[0].durationMs == null ? '' : ' · ' + item.checks[0].durationMs + ' ms')
              : msg('暂无探测记录')}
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
  );
}
