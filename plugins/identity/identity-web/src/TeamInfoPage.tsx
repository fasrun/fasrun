import { useEffect, useState, type FormEvent } from 'react';
import { PageHeader, FormError, ConfigSkeleton, Input, Button } from '@fasrun/ui';
import { ScopeLogoField } from './ScopeLogoField.js';
import { readLogo } from './read-logo.js';
import type { MemberApi } from './MemberManagement.js';

export interface TeamInfoProps {
  teamId: string;
  teamName: string;
  orgId?: string;
  api?: Pick<MemberApi, 'read' | 'write' | 'refreshScopes'>;
  markDirty?: (dirty: boolean) => void;
}

interface TeamInfo {
  id: string;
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
    api ? undefined : { id: teamId, name: initialName, logoPng: null },
  );
  const [name, setName] = useState(initialName);
  const [logo, setLogo] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, retry] = useState(0);
  const dirty = !!saved && (saved.name !== name.trim() || saved.logoPng !== logo);
  const limit = Math.max(64, Array.from(saved?.name ?? '').length);
  const invalidName =
    !name.trim() || (name.trim() !== saved?.name && Array.from(name.trim()).length > 64) || /\p{Cc}/u.test(name);
  const length = Array.from(name).length;
  const read = api?.read;
  useEffect(() => {
    if (!read) return;
    const ctrl = new AbortController();
    setError('');
    setConflict(false);
    void read<TeamInfo>(path + '/info', ctrl.signal)
      .then((info) => {
        if (ctrl.signal.aborted) return;
        if (info.id && info.id !== teamId) throw Error();
        setSaved(info);
        setName(info.name);
        setLogo(info.logoPng);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setError(`无法读取${label}信息`);
      });
    return () => ctrl.abort();
  }, [path, read, revision, label, teamId]);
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
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!saved || busy || !dirty || invalidName || conflict) return;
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
      const stale = !!err && typeof err === 'object' && 'status' in err && err.status === 409;
      setConflict(stale);
      setError(
        stale ? '团队信息已被其他管理员更新，请刷新后重试' : err instanceof Error ? err.message : '团队信息更新失败',
      );
    } finally {
      setBusy(false);
    }
  }
  if (!saved)
    return error ? (
      <FormError as="div">
        {error} <Button onClick={() => retry((v) => v + 1)}>重新加载</Button>
      </FormError>
    ) : (
      <ConfigSkeleton variant="form" />
    );
  return (
    <form className="team-info" onSubmit={(event) => void submit(event)} data-testid={'team-info'}>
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

      {invalidName && <FormError as="p">请输入 1 至 64 个字符的团队名称，不含控制字符。</FormError>}
      {saved.syncSource === 'scim' && <p>该团队由 SCIM 2.0 同步托管，手动修改团队名称可能在下次同步时被上游覆盖</p>}
      <ScopeLogoField label={label} logo={logo} busy={busy} onChange={changeLogo} />
      <div className="team-logo-actions">
        <Button type="submit" size="sm" variant="primary" disabled={busy || !dirty || invalidName || conflict}>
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

      {error || conflict ? (
        <FormError as="p">
          {error || '团队信息已变更，请重新加载'}{' '}
          {conflict && (
            <Button
              onClick={() => {
                setSaved(undefined);
                retry((v) => v + 1);
              }}
            >
              重新加载
            </Button>
          )}
        </FormError>
      ) : notice ? (
        <p role="status">{notice}</p>
      ) : null}
    </form>
  );
}
