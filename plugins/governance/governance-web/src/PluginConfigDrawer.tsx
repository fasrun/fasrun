import { PluginSync, syncPlugin } from './PluginSync.js';
import { PluginSecretField, type GatewayRef } from './PluginSecretField.js';
import { useEffect, useState } from 'react';
import { Button, Textarea, Loading, SlideOverDrawer } from '@fasrun/ui';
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
  syncTeams = [],
  canApprove,
  onNavigate,
  notify,
}: AdminPluginsPageProps & { item: PluginInstallationRecord; onClose: () => void }) {
  const [scope, setScope] = useState<UpsertPluginConfigInput['scopeType']>(
    !canApprove && syncTeams.length ? 'team' : 'organization',
  );
  const [team, setTeam] = useState(syncTeams[0]?.teamId ?? teams[0]?.teamId ?? '');
  const [project, setProject] = useState('');
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [refs, setRefs] = useState<GatewayRef[]>([]);
  const [warning, setWarning] = useState('');
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [config, load] = useState<ConfigResult>();
  const [reload, refresh] = useState(0);
  const ref = scope === 'organization' ? orgId : scope === 'team' ? team : project.trim();
  const fields = (item.manifest['configSchema'] ?? []) as Field[];
  const hasSecrets = fields.some((f) => f.type === 'secret' || f.secret);
  const catalog = item.pluginName === 'fasrun.builtin.service-catalog';
  const domains = (item.manifest['permissions'] as { outboundDomains?: string[] } | undefined)?.outboundDomains ?? [];
  useEffect(() => {
    let current = true;
    setWarning('');
    setRefs([]);
    if (hasSecrets && api?.listSecrets)
      void api
        .listSecrets()
        .then((rows) => {
          if (current) setRefs(rows);
        })
        .catch(() => {
          if (current) setWarning('无法加载凭据列表，可手工填写引用名。');
        });
    return () => {
      current = false;
    };
  }, [api, hasSecrets, item.id]);
  async function test() {
    if (!api?.test || busy) return;
    setBusy(true);
    setError('');
    setResult('');
    try {
      const check = await api.test(item.id, {
        ...(scope !== 'organization' && team ? { teamId: team } : {}),
        ...(scope === 'project' ? { projectId: ref } : {}),
      });
      const message = [
        check.summary,
        check.latencyMs + ' ms',
        ...(check.samples ?? []),
        ...(check.fieldNames ?? []),
        ...(check.matchedTeam ? [check.matchedTeam.key + ' ' + check.matchedTeam.name] : []),
      ].join(' · ');
      if (check.ok) setResult(message);
      else setError(message);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    setResult('');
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
    if (
      fields.some(
        (f) =>
          f.type === 'number' &&
          Object.hasOwn(draft, f.key) &&
          (!Number.isSafeInteger(draft[f.key]) || Number(draft[f.key]) < 1),
      )
    ) {
      setError('请输入有效的正整数');
      return;
    }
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
        {warning && <small>{warning}</small>}
        {error && <div role="alert">{error}</div>}
        {!ref ? (
          <p>请先选择团队或输入项目 ID。</p>
        ) : !config && api && !error ? (
          <Loading label="正在读取配置…" />
        ) : null}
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
                    <Textarea
                      clearable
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
                {secret && api?.listSecrets && (
                  <PluginSecretField
                    name={f.key}
                    value={valueText}
                    domains={domains}
                    refs={refs}
                    register={api.registerSecret}
                    disabled={!editable}
                    onSelect={update}
                    onRegistered={(r) => {
                      setRefs((previous) => [r, ...previous.filter((p) => p.secretRef !== r.secretRef)]);
                      update(r.secretRef);
                    }}
                  />
                )}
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
        {config &&
          (canApprove || (scope !== 'organization' && syncTeams.some((t) => t.teamId === team))) &&
          (api?.test || api?.sync) &&
          (catalog || syncPlugin(item.pluginName) || item.pluginName === 'fasrun.builtin.external-quality-gate') && (
            <>
              <div>
                {canApprove && api?.test && (
                  <Button disabled={busy} onClick={() => void test()}>
                    {catalog ? '预览命中上下文' : '测试连通性'}
                  </Button>
                )}{' '}
                <PluginSync
                  key={[item.id, scope, team, ref, reload].join(':')}
                  item={item}
                  api={api}
                  disabled={busy}
                  onBusy={setBusy}
                  {...(scope !== 'organization' && team ? { teamId: team } : {})}
                  {...(scope === 'project' ? { projectId: ref } : {})}
                />
                <small>使用当前层级已保存的配置</small>
              </div>
              {result && <div role="status">{result}</div>}
            </>
          )}
        {config && canApprove && fields.length > 0 && (
          <Button variant="primary" disabled={busy} onClick={() => void save()}>
            保存配置
          </Button>
        )}
      </section>
    </SlideOverDrawer>
  );
}
