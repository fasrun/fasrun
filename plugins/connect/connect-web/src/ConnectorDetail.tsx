import { useState, type ReactNode } from 'react';
import { useFasrunLocale, ShieldCheck } from '@fasrun/ui';
import { type ConnectorMappings, type ConnectorSettings } from '@fasrun/plugin-connect-common';
import { ConnectorTabs, defaultPolicies, MappingEditor, PolicyFields, secretLabels } from './connector-settings.js';
import { repositoryMessages } from './repository-messages.js';
import { statusLabels } from './management-page.js';
import type { ExternalIntegrationView as Integration } from './types.js';

export function timeline(item: Integration) {
  const events = item.recentEvents ?? (item.lastEvent ? [item.lastEvent] : []);
  return [
    ...events.map((e) => ({ at: e.receivedAt, label: e.eventType, status: e.status })),
    ...(item.checks ?? []).map((c) => ({ ...c, label: '验证连接' })),
  ].sort((a, b) => b.at.localeCompare(a.at));
}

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
  footer,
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
  footer: ReactNode;
  probe?: ((s: ConnectorSettings) => void) | undefined;
  back?: boolean;
}) {
  const msg = repositoryMessages(useFasrunLocale());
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
      <ConnectorTabs tabs={tabs} value={tab} change={setTab} />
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
            <>
              <section className="cx-section">
                <div className="cx-between">
                  <strong>{msg('运行与授权概览')}</strong>
                  <span className={'status-badge ' + item.healthStatus}>{msg(statusLabels[item.healthStatus])}</span>
                </div>
                <span>{item.lastSyncSummary}</span>
                <div className="cx-between">
                  <span>{msg('最近同步')}</span>
                  {stamp(item.lastSyncedAt)}
                </div>
                <div className="cx-between">
                  <span>{msg('入站事件 24h')}</span>
                  {item.eventCount24h ?? '—'}
                </div>
                <div className="cx-between">
                  <span>{msg('中位延迟')}</span>
                  {item.eventMedianMs == null ? '—' : Math.round(item.eventMedianMs) + ' ms'}
                </div>
              </section>
              <section className="cx-section">
                <strong>{msg('授权范围')}</strong>
                <div className="cx-flex">
                  {item.scope.map((s) => (
                    <code className="scope-chip" key={s}>
                      {s}
                    </code>
                  ))}
                </div>
                <div className="cx-between">
                  {msg('同步策略')}
                  <span>
                    {msg(policies.readOnly ? '只读' : '允许回写')}
                    {(item.provider === 'github' || item.provider === 'jira') &&
                      ' · ' + msg(policies.reconciliation ? '允许对账同步' : '对账已关闭')}
                  </span>
                </div>
              </section>
            </>
          )}
          <section className="cx-section">
            <strong className="cx-flex">
              <ShieldCheck size={16} />
              {msg('网关持有 · 执行器不持有')}
            </strong>
            {item.credentials?.length ? (
              item.credentials.map((c) => (
                <div className="form-group" key={c.secretKind}>
                  <div className="cx-between">
                    {msg(secretLabels[c.secretKind])} · SHA-256 {copy(c.keyFingerprint, true)}
                  </div>
                  <span className="form-hint">
                    {msg('最近轮换')} · {stamp(c.lastRotatedAt)}
                  </span>
                </div>
              ))
            ) : (
              <div className="cx-flex">
                SHA-256 {copy(item.keyFingerprint, true)} {msg('最近轮换')} · {stamp(item.lastRotatedAt ?? null)}
              </div>
            )}
          </section>
          {!editing && actions}
        </div>
        {mapping && (
          <div hidden={tab !== '工单映射'}>
            <MappingEditor item={item} teams={teams} disabled={!editing || busy} change={setMappings} />
          </div>
        )}
        {tab === '事件与验证日志' && (
          <section className="cx-section">
            <strong>{msg('最近事件与验证记录')}</strong>
            {logs.length ? (
              logs.map((e, n) => (
                <div key={n} className="cx-between">
                  <time>{stamp(e.at)}</time>
                  <span>{e.label === '验证连接' ? msg(e.label) : e.label}</span>
                  <code>
                    {e.status === 'healthy' ? msg('验证通过') : e.status === 'degraded' ? msg('验证失败') : e.status}
                  </code>
                </div>
              ))
            ) : (
              <span>{msg('暂无事件或验证记录')}</span>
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
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={close}>
            {msg(back ? '返回详情' : editing ? '取消' : '关闭')}
          </button>
          {editing ? (
            <button className="btn btn-primary" disabled={busy || !name.trim() || !scope.trim()}>
              {msg(busy ? '处理中…' : '保存更改')}
            </button>
          ) : (
            edit && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => edit(tab === '工单映射' ? tab : '基础配置')}
              >
                {msg('编辑连接器')}
              </button>
            )
          )}
        </div>
      </footer>
    </form>
  );
}
