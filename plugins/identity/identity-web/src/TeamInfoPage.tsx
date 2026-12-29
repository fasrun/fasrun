import { useEffect, useRef, useState, type FormEvent } from 'react';
import { readLogo } from './read-logo.js';
import { Input, Button, FasrunBrandMark } from '@fasrun/ui';
import type { MemberApi } from './MemberManagement.js';

export interface TeamInfoProps {
  teamId: string;
  teamName: string;
  api?: Pick<MemberApi, 'read' | 'write' | 'refreshScopes'>;
  markDirty?: (dirty: boolean) => void;
}

interface TeamInfo {
  name: string;
  version?: number | undefined;
  logoPng: string | null;
  syncSource?: 'manual' | 'idp' | 'scim';
}
export function TeamInfoPage({ teamId, teamName, api, markDirty }: TeamInfoProps) {
  const path = 'teams/' + encodeURIComponent(teamId);
  const initialName = teamName;
  const label = '团队',
    fieldId = 'team-name';
  const [saved, setSaved] = useState<TeamInfo | undefined>(() =>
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
  const limit = 64;
  const length = Array.from(name).length;
  const read = api?.read;
  useEffect(() => {
    if (!read) return;
    const ctrl = new AbortController();
    setError('');
    void read<TeamInfo>(path + '/info', ctrl.signal)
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
      setSaved({ ...saved, ...next, version: result?.team?.version ?? saved.version });
      setName(next.name);
      setNotice(api ? `${label}信息已更新` : '预览模式，仅在当前页面生效');
      await api?.refreshScopes?.();
    } catch (err) {
      setError(
        typeof err === 'object' && err && 'status' in err && err.status === 409
          ? '团队信息已被其他管理员更新，请刷新后重试'
          : err instanceof Error
            ? err.message
            : '团队信息更新失败',
      );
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
    <form className="team-info" onSubmit={(event) => void submit(event)} data-testid={'team-info'}>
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

      {saved.syncSource === 'scim' && <p>该团队由 SCIM 2.0 同步托管，手动修改团队名称可能在下次同步时被上游覆盖</p>}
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
        <Button type="submit" size="sm" variant="primary" disabled={busy || !dirty || !name.trim() || length > limit}>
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
      <p>团队停用与跨团队权限配置请前往「组织配置 → 团队管理」操作。</p>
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
