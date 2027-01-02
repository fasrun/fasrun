import { useEffect, useState, type FormEvent } from 'react';
import { TimezoneSelect } from './TimezoneSelect.js';
import { PageHeader, FormError, ConfigSkeleton, Input, Button, Copy } from '@fasrun/ui';
import { ScopeLogoField } from './ScopeLogoField.js';
import { readLogo } from './read-logo.js';
import type { MemberApi } from './MemberManagement.js';

export function configError(e: unknown, fallback: string) {
  return typeof e === 'object' && e !== null && 'status' in e && e.status === 409
    ? '组织配置已被其他管理员更新，请刷新后重试'
    : e instanceof Error
      ? e.message
      : fallback;
}
interface Profile {
  version?: number | undefined;
  name: string;
  logoPng: string | null;
}
export interface OrganizationInfoProps {
  api?: Pick<MemberApi, 'read' | 'write' | 'refreshScopes'>;
  markDirty?: (dirty: boolean) => void;
  orgId: string;
  actorName?: string | undefined;
  actorEmail?: string | undefined;
  actorId: string;
  orgName: string;
}
export function ScopeInfoPage(props: OrganizationInfoProps) {
  const { api, markDirty } = props;
  const label = '组织',
    fieldId = 'org-name',
    path = 'organization',
    initialName = props.orgName;
  const [saved, setSaved] = useState<Profile | undefined>(() =>
    api ? undefined : { name: initialName, logoPng: null },
  );
  const [name, setName] = useState(initialName);
  const [logo, setLogo] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, retry] = useState(0);
  const dirty = !!saved && (saved.name !== name.trim() || saved.logoPng !== logo);
  const limit = Math.max(64, Array.from(saved?.name ?? '').length);
  const length = Array.from(name).length;
  const read = api?.read;
  useEffect(() => {
    if (!read) return;
    const ctrl = new AbortController();
    setError('');
    void read<Profile>(path + '/info', ctrl.signal)
      .then((info) => {
        if (ctrl.signal.aborted) return;
        setSaved(info);
        setName(info.name);
        setLogo(info.logoPng);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setError(`无法读取${label}信息`);
      });
    return () => ctrl.abort();
  }, [path, read, revision, label]);
  useEffect(() => {
    if (!dirty) return;
    markDirty?.(true);
    return () => markDirty?.(false);
  }, [dirty, markDirty]);
  function clear() {
    setError('');
    setNotice('');
  }
  async function changeLogo(file: File | null) {
    clear();
    setBusy(true);
    try {
      setLogo(file ? await readLogo(file) : null);
    } catch (err) {
      setError(err instanceof Error ? err.message : '读取图片失败');
    } finally {
      setBusy(false);
    }
  }
  async function copyId() {
    clear();
    try {
      await navigator.clipboard.writeText(props.orgId);
      setNotice('组织 ID 已复制');
    } catch {
      setError('无法访问剪贴板，请选中标识手动复制');
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!saved || busy || !dirty || !name.trim() || length > limit) return;
    const next = { name: name.trim(), logoPng: logo };
    clear();
    setBusy(true);
    try {
      const result = await api?.write(
        path,
        {
          ...(saved.version ? { expectedVersion: saved.version } : {}),
          ...(saved.name !== next.name ? { name: next.name } : {}),
          ...(saved.logoPng !== logo ? { logoPng: logo } : {}),
        },
        'PATCH',
      );
      setSaved({ ...saved, ...next, version: result?.version ?? saved.version });
      setName(next.name);
      setNotice(api ? `${label}信息已更新` : '预览模式，仅在当前页面生效');
      await api?.refreshScopes?.();
    } catch (err) {
      setError(configError(err, `更新${label}信息失败`));
    } finally {
      setBusy(false);
    }
  }
  if (!saved)
    return error ? (
      <FormError as="div">
        {error} <Button onClick={() => retry((v) => v + 1)}>重试</Button>
      </FormError>
    ) : (
      <ConfigSkeleton variant="form" />
    );
  return (
    <form className="team-info" onSubmit={(event) => void submit(event)} data-testid={'org-info'}>
      <PageHeader level={2} title={<>{label}信息</>} />
      <label htmlFor={fieldId}>{label}名称</label>
      <Input
        count={{ current: length, limit }}
        id={fieldId}
        value={name}
        required
        disabled={busy}
        onChange={(e) => {
          clear();
          setName(Array.from(e.target.value).slice(0, limit).join(''));
        }}
      />

      <label htmlFor="org-id">组织ID</label>
      <div className="scope-info-id">
        <Input
          variant="embedded"
          id="org-id"
          title={props.orgId}
          readOnly
          value={props.orgId}
          onFocus={(e) => e.target.select()}
        />
        <Button size="sm" onClick={() => void copyId()}>
          <Copy size={15} />
          复制
        </Button>
      </div>
      <ScopeLogoField label={label} logo={logo} busy={busy} onChange={changeLogo} />
      <div className="team-logo-actions">
        <Button type="submit" size="sm" variant="primary" disabled={busy || !dirty || !name.trim()}>
          更新信息
        </Button>
        {dirty && (
          <Button
            disabled={busy}
            size="sm"
            onClick={() => {
              setName(saved.name);
              setLogo(saved.logoPng);
              clear();
            }}
          >
            重置
          </Button>
        )}
      </div>
      <p>组织停用、归档与配额调整由平台管理配置统一管控。</p>
      {error ? (
        <FormError as="p">
          {error}{' '}
          {
            <Button
              onClick={() => {
                setSaved(undefined);
                retry((v) => v + 1);
              }}
            >
              重新加载
            </Button>
          }
        </FormError>
      ) : notice ? (
        <p role="status">{notice}</p>
      ) : null}
    </form>
  );
}

export function OrganizationTimezone({ api, markDirty }: OrganizationInfoProps) {
  const [saved, setSaved] = useState(api ? '' : 'Asia/Shanghai');
  const [version, setVersion] = useState<number>();
  const [zone, select] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const [notice, setNotice] = useState('');
  const [attempt, retry] = useState(0);
  const read = api?.read;
  useEffect(() => {
    if (!read) return;
    const ctrl = new AbortController();
    fail('');
    void read<{ timezone: string; version: number }>('organization/info', ctrl.signal)
      .then(({ timezone, version }) => {
        if (!ctrl.signal.aborted) {
          setVersion(version);
          setSaved(timezone);
          select(timezone);
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted) fail('无法读取组织时区');
      });
    return () => ctrl.abort();
  }, [read, attempt]);
  const dirty = saved !== zone;
  useEffect(() => {
    if (!dirty) return;
    markDirty?.(true);
    return () => markDirty?.(false);
  }, [dirty, markDirty]);
  async function save() {
    setBusy(true);
    fail('');
    try {
      const response = await api?.write(
        'organization',
        { timezone: zone, ...(version ? { expectedVersion: version } : {}) },
        'PATCH',
      );
      setVersion(response?.version ?? version);
      setSaved(zone);
      setNotice(api ? '组织时区已更新' : '预览模式，仅在当前页面生效');
      await api?.refreshScopes?.();
    } catch (e) {
      fail(configError(e, '更新时区失败，请重试'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="team-info">
      <PageHeader level={2} title="时区" />
      {!saved ? (
        error ? (
          <FormError as="p">
            {error} <Button onClick={() => retry((v) => v + 1)}>重试</Button>
          </FormError>
        ) : (
          <ConfigSkeleton variant="form" heading={false} />
        )
      ) : (
        <>
          <label htmlFor="org-timezone">组织时区</label>
          <TimezoneSelect
            id="org-timezone"
            value={zone}
            preview
            disabled={busy}
            onChange={(value) => {
              select(value);
              fail('');
              setNotice('');
            }}
          />
          <div className="team-logo-actions">
            <Button variant="primary" size="sm" disabled={busy || !dirty} onClick={() => void save()}>
              更新信息
            </Button>
            {dirty && (
              <Button
                size="sm"
                disabled={busy}
                onClick={() => {
                  select(saved);
                  fail('');
                  setNotice('');
                }}
              >
                重置
              </Button>
            )}
          </div>
          {error ? (
            <FormError as="p">
              {error}{' '}
              <Button
                onClick={() => {
                  setSaved('');
                  select('');
                  retry((v) => v + 1);
                }}
              >
                重新加载
              </Button>
            </FormError>
          ) : (
            notice && <p role="status">{notice}</p>
          )}
        </>
      )}
    </div>
  );
}
