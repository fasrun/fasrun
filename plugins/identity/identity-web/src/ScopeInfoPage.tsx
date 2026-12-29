import { useEffect, useRef, useState, type FormEvent } from 'react';
import { TimezoneSelect } from './TimezoneSelect.js';
import { Input, Button, Copy, FasrunBrandMark } from '@fasrun/ui';
import type { MemberApi } from './MemberManagement.js';

export function configError(e: unknown, fallback: string) {
  return typeof e === 'object' && e !== null && 'status' in e && e.status === 409
    ? '组织配置已被其他管理员更新，请刷新后重试'
    : e instanceof Error
      ? e.message
      : fallback;
}
interface Profile {
  slug?: string;
  version?: number | undefined;
  createdAt?: string;
  timezone?: string;
  stats?: { teamCount: number; memberCount: number };
  name: string;
  logoPng: string | null;
}
import { readLogo } from './read-logo.js';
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
  const picker = useRef<HTMLInputElement>(null);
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
  async function changeLogo(file: File) {
    clear();
    setBusy(true);
    try {
      setLogo(await readLogo(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : '读取图片失败');
    } finally {
      setBusy(false);
    }
  }
  async function copyId(id: string, field = '组织 ID') {
    clear();
    try {
      await navigator.clipboard.writeText(id);
      setNotice(field + ' 已复制');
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
      <div role="alert">
        {error} <Button onClick={() => retry((v) => v + 1)}>重试</Button>
      </div>
    ) : (
      <p role="status">正在读取{label}信息…</p>
    );
  return (
    <form className="team-info" onSubmit={(event) => void submit(event)} data-testid={'org-info'}>
      <h2>{label}信息</h2>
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

      {
        <>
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
            <Button size="sm" onClick={() => void copyId(props.orgId)}>
              <Copy size={15} />
              复制
            </Button>
          </div>
          {saved.slug && (
            <>
              <label htmlFor="org-slug">组织标识（Slug）</label>
              <div className="scope-info-id">
                <Input
                  variant="embedded"
                  id="org-slug"
                  readOnly
                  value={saved.slug}
                  onFocus={(e) => e.target.select()}
                />
                <Button size="sm" onClick={() => void copyId(saved.slug!, '组织标识')}>
                  <Copy size={15} />
                  复制
                </Button>
              </div>
              <p>用于 CLI、接口与初始化标识，创建后不可修改。</p>
            </>
          )}
          {saved.stats && (
            <>
              <div>组织概览</div>
              <div className="scope-overview">
                <span>状态 正常</span>
                <span>创建时间 {saved.createdAt && new Date(saved.createdAt).toLocaleString()}</span>
                <span>活跃团队 {saved.stats.teamCount}</span>
                <span>活跃成员 {saved.stats.memberCount}</span>
                <a href="/admin/timezone">默认时区 {saved.timezone}</a>
              </div>
            </>
          )}
        </>
      }
      <div>{label} Logo</div>
      <div className="team-info-logo">
        {logo ? (
          <img alt={label + ' Logo'} src={'data:image/png;base64,' + logo} />
        ) : (
          <>
            <FasrunBrandMark />
            Fasrun
          </>
        )}
      </div>
      <input
        hidden
        ref={picker}
        type="file"
        accept="image/png"
        aria-label={'上传' + label + ' Logo'}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void changeLogo(file);
        }}
      />
      <div className="team-logo-actions">
        <Button size="sm" disabled={busy} onClick={() => picker.current?.click()}>
          点击更换
        </Button>
        {logo && (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => {
              clear();
              setLogo(null);
            }}
          >
            恢复默认
          </Button>
        )}
      </div>
      <p>建议上传 200 × 52 像素、背景透明的 PNG 图片，大小不超过 128 KB。</p>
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
        <p role="alert">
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
        </p>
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
      <h2>时区</h2>
      {!saved ? (
        error ? (
          <p role="alert">
            {error} <Button onClick={() => retry((v) => v + 1)}>重试</Button>
          </p>
        ) : (
          <p role="status">正在读取组织时区…</p>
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
          <p>
            作为未单独设置个人时区成员的默认时区，以及新建定时任务的默认时区；已自定义个人时区的成员与已有定时任务不受影响。
          </p>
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
            <p role="alert">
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
            </p>
          ) : (
            notice && <p role="status">{notice}</p>
          )}
        </>
      )}
    </div>
  );
}
