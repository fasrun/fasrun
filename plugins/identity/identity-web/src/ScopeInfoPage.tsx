import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Input, Button, Select, Copy, FasrunBrandMark } from '@fasrun/ui';
import type { MemberApi } from './MemberManagement.js';

interface Profile {
  name: string;
  logoPng: string | null;
}
export interface TeamInfoProps {
  teamId: string;
  teamName: string;
  api?: Pick<MemberApi, 'read' | 'write' | 'refreshScopes'>;
  markDirty?: (dirty: boolean) => void;
}

async function readLogo(file: File) {
  if (file.type !== 'image/png' || file.size > 128 * 1024) throw Error('请上传 128 KB 以内的 PNG 图片');
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string' ? resolve(reader.result) : reject(Error('读取图片失败，请重新选择'));
    reader.onerror = () => reject(Error('读取图片失败，请重新选择'));
    reader.readAsDataURL(file);
  });
  const image = new Image();
  image.src = url;
  await image.decode().catch(() => {
    throw Error('无法识别 PNG 图片，请重新选择');
  });
  if (image.naturalWidth > 2048 || image.naturalHeight > 2048) throw Error('图片宽高不能超过 2048 像素');
  return url.slice(url.indexOf(',') + 1);
}

export interface OrganizationInfoProps extends Pick<TeamInfoProps, 'api' | 'markDirty'> {
  orgId: string;
  matrixOnly?: boolean;
  actorName?: string | undefined;
  actorEmail?: string | undefined;
  actorId: string;
  orgName: string;
}
export function ScopeInfoPage(props: TeamInfoProps | OrganizationInfoProps) {
  const { api, markDirty } = props;
  const org = 'orgId' in props;
  const label = org ? '组织' : '团队';
  const fieldId = org ? 'org-name' : 'team-name';
  const path = org ? 'organization' : 'teams/' + encodeURIComponent(props.teamId);
  const initialName = org ? props.orgName : props.teamName;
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
  async function copyId(id: string) {
    clear();
    try {
      await navigator.clipboard.writeText(id);
      setNotice('组织 ID 已复制');
    } catch {
      setError('无法访问剪贴板，请选中组织 ID 手动复制');
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!saved || busy || !dirty || !name.trim() || length > limit) return;
    const next = { name: name.trim(), logoPng: logo };
    clear();
    setBusy(true);
    try {
      await api?.write(
        path,
        {
          ...(saved.name !== next.name ? { name: next.name } : {}),
          ...(saved.logoPng !== logo ? { logoPng: logo } : {}),
        },
        'PATCH',
      );
      setSaved(next);
      setName(next.name);
      setNotice(api ? `${label}信息已更新` : '预览模式，仅在当前页面生效');
      if (saved.name !== next.name) await api?.refreshScopes?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : `更新${label}信息失败`);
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
    <form className="team-info" onSubmit={(event) => void submit(event)} data-testid={org ? 'org-info' : 'team-info'}>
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

      {org && (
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
        </>
      )}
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
      <Button type="submit" size="sm" variant="primary" disabled={busy || !dirty || !name.trim()}>
        更新信息
      </Button>
      {error ? <p role="alert">{error}</p> : notice ? <p role="status">{notice}</p> : null}
    </form>
  );
}

const zones = [...new Set(['UTC', ...Intl.supportedValuesOf('timeZone')])];
export function OrganizationTimezone({ api, markDirty }: OrganizationInfoProps) {
  const [saved, setSaved] = useState(api ? '' : 'Asia/Shanghai');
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
    void read<{ timezone: string }>('organization/info', ctrl.signal)
      .then(({ timezone }) => {
        if (!ctrl.signal.aborted) {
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
      await api?.write('organization', { timezone: zone }, 'PATCH');
      setSaved(zone);
      setNotice(api ? '组织时区已更新' : '预览模式，仅在当前页面生效');
    } catch {
      fail('更新时区失败，请重试');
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
          <Select
            searchable
            className="team-info-name"
            id="org-timezone"
            value={zone}
            disabled={busy}
            onValueChange={(value) => {
              select(value);
              fail('');
              setNotice('');
            }}
          >
            {(!zones.includes(zone) ? [zone, ...zones] : zones).map((z) => (
              <option key={z}>{z}</option>
            ))}
          </Select>
          <p>作为尚未设置个人时区的成员的默认时区。</p>
          <Button variant="primary" size="sm" disabled={busy || !dirty} onClick={() => void save()}>
            更新信息
          </Button>
          {error ? <p role="alert">{error}</p> : notice && <p role="status">{notice}</p>}
        </>
      )}
    </div>
  );
}
