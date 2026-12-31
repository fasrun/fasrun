import { useEffect, useState } from 'react';
import { Button, SlideOverDrawer } from '@fasrun/ui';
import type {
  PluginConfigRecord,
  PluginInstallationRecord,
  UpsertPluginConfigInput,
} from '@fasrun/plugin-governance-common';
import type { AdminPluginsPageProps } from './AdminPluginsPage.js';

export type ConfigResult = { records: PluginConfigRecord[]; effectiveValues: Record<string, unknown> };
interface Field {
  key: string;
  description?: string;
  defaultValue?: unknown;
  type: string;
  maxLength?: number;
  secret?: boolean;
  overridable?: boolean;
  enumValues?: string[];
  scopes?: string[];
}
export function PluginConfigDrawer({
  item,
  onClose,
  api,
  orgId,
  teams = [],
  canApprove,
  onNavigate,
  notify,
}: AdminPluginsPageProps & { item: PluginInstallationRecord; onClose: () => void }) {
  const [scope, setScope] = useState<UpsertPluginConfigInput['scopeType']>('organization');
  const [team, setTeam] = useState(teams[0]?.teamId ?? '');
  const [project, setProject] = useState('');
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [config, load] = useState<ConfigResult>();
  const [reload, refresh] = useState(0);
  const ref = scope === 'organization' ? orgId : scope === 'team' ? team : project.trim();
  const fields = (item.manifest['configSchema'] ?? []) as Field[];
  useEffect(() => {
    let current = true;
    setError('');
    load(undefined);
    setDraft({});
    if (!api || !ref) return;
    const params = new URLSearchParams();
    if (scope !== 'organization' && team) params.set('teamId', team);
    if (scope === 'project') params.set('projectId', ref);
    const timer = setTimeout(
      () => {
        void api
          .config(item.id, params)
          .then((result) => {
            if (!current) return;
            load(result);
            setDraft({ ...result.records.find((r) => r.scopeType === scope && r.scopeRefId === ref)?.values });
          })
          .catch((e) => {
            if (current) setError(String(e));
          });
      },
      scope === 'project' ? 300 : 0,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [item.id, api, scope, team, ref, reload]);
  async function save() {
    if (!ref || !api || !canApprove || !config || busy) return;
    setBusy(true);
    setError('');
    try {
      await api.save(item.id, { scopeType: scope, scopeRefId: ref, values: draft });
      notify?.('插件配置已保存');
      refresh((n) => n + 1);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <SlideOverDrawer title="配置与权限点" onClose={onClose} closeDisabled={busy} size="detail">
      <section className="ext-form">
        <h2>{typeof item.manifest['displayName'] === 'string' ? item.manifest['displayName'] : item.pluginName}</h2>
        <div>
          自定义权限点 ·{' '}
          {((item.manifest['permissionPoints'] ?? []) as { code: string }[]).map((p) => p.code).join('、') || '无'}
        </div>
        {item.grantedPermissions.map((g) => (
          <div key={g.permissionCode}>
            {g.permissionCode} · {g.roles.join('、')}
          </div>
        ))}
        <label>
          配置层级
          <select disabled={busy} value={scope} onChange={(e) => setScope(e.target.value as typeof scope)}>
            <option value="organization">组织级默认</option>
            <option value="team">团队级覆盖</option>
            <option value="project">项目级覆盖</option>
          </select>
        </label>
        {scope !== 'organization' && (
          <label>
            团队
            <select disabled={busy} value={team} onChange={(e) => setTeam(e.target.value)}>
              {teams.map((t) => (
                <option key={t.teamId} value={t.teamId}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {scope === 'project' && (
          <label>
            项目 ID
            <input disabled={busy} value={project} onChange={(e) => setProject(e.target.value)} />
          </label>
        )}
        {error && <div role="alert">{error}</div>}
        {!ref ? <p>请先选择团队或输入项目 ID。</p> : !config && api && !error ? <p>正在读取配置…</p> : null}
        {config &&
          fields.map((f) => {
            const value = draft[f.key] ?? config.effectiveValues[f.key] ?? f.defaultValue ?? '';
            const valueText = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
            const update = (next: unknown) => setDraft((old) => ({ ...old, [f.key]: next }));
            const editable =
              canApprove &&
              !busy &&
              (scope === 'organization' || f.overridable !== false) &&
              (!f.scopes || f.scopes.includes(scope));
            const secret = f.type === 'secret' || f.secret;
            const props = { 'aria-label': f.key, disabled: !editable };
            return (
              <div key={f.key}>
                <label>
                  {f.description ?? f.key} · {f.key}
                  {f.type === 'boolean' ? (
                    <input
                      {...props}
                      type="checkbox"
                      checked={value === true}
                      onChange={(e) => update(e.target.checked)}
                    />
                  ) : f.enumValues ? (
                    <select {...props} value={valueText} onChange={(e) => update(e.target.value)}>
                      {f.enumValues.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  ) : f.key === 'quickLinks' || f.type === 'string_array' ? (
                    <textarea
                      {...props}
                      rows={4}
                      value={Array.isArray(value) ? value.join('\n') : valueText}
                      onChange={(e) => update(f.type === 'string_array' ? e.target.value.split('\n') : e.target.value)}
                    />
                  ) : (
                    <input
                      {...props}
                      type={f.type === 'number' ? 'number' : 'text'}
                      autoComplete="off"
                      maxLength={f.maxLength}
                      value={valueText}
                      onChange={(e) =>
                        update(f.type === 'number' && e.target.value ? Number(e.target.value) : e.target.value)
                      }
                    />
                  )}
                </label>
                {secret && (
                  <small>
                    仅填接入网关凭据引用名（secretRef），插件侧零明文。
                    <button type="button" className="ext-link" onClick={() => onNavigate?.('/admin/integrations')}>
                      前往系统集成管理网关凭据 ↗
                    </button>
                  </small>
                )}
                {scope !== 'organization' && (
                  <small>
                    {Object.hasOwn(draft, f.key) ? (
                      editable ? (
                        <button
                          className="ext-link"
                          onClick={() => {
                            const next = { ...draft };
                            delete next[f.key];
                            setDraft(next);
                          }}
                        >
                          恢复继承
                        </button>
                      ) : (
                        '本级覆盖'
                      )
                    ) : (
                      '继承上级'
                    )}
                  </small>
                )}
              </div>
            );
          })}
        {config && canApprove && fields.length > 0 && (
          <Button variant="primary" disabled={busy} onClick={() => void save()}>
            保存配置
          </Button>
        )}
      </section>
    </SlideOverDrawer>
  );
}
