import { FormError, Select, Input, Checkbox, Button, Textarea, Loading, Drawer } from '@fasrun/ui';
import { PluginSync, syncPlugin } from './PluginSync.js';
import { PluginSecretField, type GatewayRef } from './PluginSecretField.js';
import { useEffect, useState } from 'react';
import type {
  PluginConfigRecord,
  PluginInstallationRecord,
  UpsertPluginConfigInput,
} from '@fasrun/plugin-governance-common';
import type { AdminPluginsPageProps } from './AdminPluginsPage.js';

export type ConfigResult = {
  visibleKeys?: string[];
  records: PluginConfigRecord[];
  effectiveValues: Record<string, unknown>;
};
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
  teamScope,
  canEditTeam,
  permissions,
  onNavigate,
  notify,
}: AdminPluginsPageProps & { item: PluginInstallationRecord; onClose: () => void }) {
  const [scope, setScope] = useState<UpsertPluginConfigInput['scopeType']>(
    teamScope || (!canApprove && syncTeams.length) ? 'team' : 'organization',
  );
  const [team, setTeam] = useState(teamScope ?? syncTeams[0]?.teamId ?? teams[0]?.teamId ?? '');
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
  const sections = (item.manifest.settingsSections ?? []) as {
    key: string;
    scope: string;
    title: string;
    fieldKeys: string[];
    description?: string;
    permissionPoint?: string;
  }[];
  const groups = sections.length
    ? sections.filter(
        (s) =>
          s.scope === scope &&
          (!s.permissionPoint ||
            (config?.visibleKeys
              ? s.fieldKeys.some((k) => config.visibleKeys!.includes(k))
              : permissions?.has(s.permissionPoint))),
      )
    : [{ key: 'default', title: '', fieldKeys: fields.map((f) => f.key), description: '' }];
  const canSave = teamScope ? scope === 'team' && canEditTeam : canApprove;
  const writable = (f: Field) =>
    canSave &&
    (scope === 'organization' || f.overridable === true) &&
    (!f.scopes || f.scopes.includes(scope)) &&
    groups.some((g) => g.fieldKeys.includes(f.key)) &&
    (!config?.visibleKeys || config.visibleKeys.includes(f.key));
  const orgDefaults = config?.records.find((r) => r.scopeType === 'organization')?.values;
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
    if (!ref || !api || !canSave || !config || busy) return;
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
      await api.save(item.id, {
        scopeType: scope,
        scopeRefId: ref,
        values: Object.fromEntries(
          fields.filter((f) => writable(f) && Object.hasOwn(draft, f.key)).map((f) => [f.key, draft[f.key]]),
        ),
      });
      notify?.('插件配置已保存');
      refresh((n) => n + 1);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Drawer mask footer={null} title="配置与权限点" onClose={onClose} closeDisabled={busy} size="detail">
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
          <Select
            native
            disabled={busy || !!teamScope}
            value={scope}
            onChange={(e) => setScope(e.target.value as typeof scope)}
          >
            <option value="organization">组织级默认</option>
            <option value="team">团队级覆盖</option>
            {!sections.length && <option value="project">项目级覆盖</option>}
          </Select>
        </label>
        {scope !== 'organization' && (
          <label>
            团队
            <Select native disabled={busy || !!teamScope} value={team} onChange={(e) => setTeam(e.target.value)}>
              {teams.map((t) => (
                <option key={t.teamId} value={t.teamId}>
                  {t.name}
                </option>
              ))}
            </Select>
          </label>
        )}
        {scope === 'project' && (
          <label>
            项目 ID
            <Input disabled={busy} value={project} onChange={(e) => setProject(e.target.value)} />
          </label>
        )}
        {warning && <small>{warning}</small>}
        {error && <FormError as="div">{error}</FormError>}
        {!ref ? (
          <p>请先选择团队或输入项目 ID。</p>
        ) : !config && api && !error ? (
          <Loading label="正在读取配置…" />
        ) : null}
        {config &&
          groups.map((group) => (
            <section key={group.key}>
              {group.title && <h3>{group.title}</h3>}
              {group.description && <p>{group.description}</p>}
              {group.fieldKeys.map((key) => {
                const f = fields.find((v) => v.key === key);
                if (!f || (config.visibleKeys && !config.visibleKeys.includes(key))) return null;
                const secret = f.type === 'secret' || f.secret;
                const base = orgDefaults?.[key] ?? f.defaultValue;
                const override = Object.hasOwn(draft, key) && f.overridable === true;
                const value =
                  scope === 'team'
                    ? override
                      ? draft[key]
                      : base
                    : (draft[key] ?? config.effectiveValues[key] ?? f.defaultValue ?? '');
                const show = (v: unknown) => {
                  if (v === undefined || v === null || v === '') return '未设置';
                  if (secret) return '已配置';
                  if (Array.isArray(v)) return v.join('、');
                  return typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
                    ? String(v)
                    : '已设置';
                };
                const valueText = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
                const update = (next: unknown) => setDraft((old) => ({ ...old, [f.key]: next }));
                const editable = writable(f) && !busy;
                const props = { 'aria-label': f.key, disabled: !editable };
                return (
                  <div key={f.key}>
                    <label>
                      {f.description ?? f.key} · {f.key}
                      {f.type === 'boolean' ? (
                        <Checkbox
                          labelled
                          {...props}

                          checked={value === true}
                          onChange={(e) => update(e.target.checked)}
                        />
                      ) : f.enumValues ? (
                        <Select native {...props} value={valueText} onChange={(e) => update(e.target.value)}>
                          {f.enumValues.map((v) => (
                            <option key={v}>{v}</option>
                          ))}
                        </Select>
                      ) : f.key === 'quickLinks' || f.type === 'string_array' ? (
                        <Textarea
                          clearable
                          {...props}
                          rows={4}
                          value={Array.isArray(value) ? value.join('\n') : valueText}
                          onChange={(e) =>
                            update(f.type === 'string_array' ? e.target.value.split('\n') : e.target.value)
                          }
                        />
                      ) : (
                        <Input
                          {...props}
                          type={secret ? 'password' : f.type === 'number' ? 'number' : 'text'}
                          autoComplete="off"
                          maxLength={f.maxLength}
                          value={
                            secret &&
                            (!Object.hasOwn(draft, f.key) || config.records.some((r) => r.values[key] === value))
                              ? ''
                              : valueText
                          }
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
                        <Button
                          variant="rimless"
                          embedded
                          type="button"
                          className="ext-link"
                          onClick={() => onNavigate?.('/admin/integrations')}
                        >
                          前往系统集成管理网关凭据 ↗
                        </Button>
                      </small>
                    )}
                    {scope === 'team' && (
                      <div className="ext-inheritance">
                        <span>
                          组织默认值<strong>{show(base)}</strong>
                        </span>
                        <span>
                          本团队覆写
                          <strong>
                            {f.overridable !== true ? '继承自组织 · 只读' : override ? show(draft[key]) : '未覆写'}
                          </strong>
                        </span>
                        <span>
                          当前生效值<strong>{show(value)}</strong>
                        </span>
                      </div>
                    )}
                    {scope !== 'organization' && (
                      <small>
                        {Object.hasOwn(draft, f.key) ? (
                          editable ? (
                            <Button
                              variant="rimless"
                              embedded
                              className="ext-link"
                              onClick={() => {
                                const next = { ...draft };
                                delete next[f.key];
                                setDraft(next);
                              }}
                            >
                              {scope === 'team' ? '恢复继承组织默认' : '恢复继承'}
                            </Button>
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
            </section>
          ))}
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
        {config && fields.some(writable) && (
          <Button variant="primary" disabled={busy} onClick={() => void save()}>
            保存配置
          </Button>
        )}
      </section>
    </Drawer>
  );
}
