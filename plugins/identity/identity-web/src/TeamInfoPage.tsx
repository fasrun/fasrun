import { useEffect, useRef, useState, type FormEvent } from 'react';
import { readLogo } from './read-logo.js';
import { Input, Button, Copy, Users } from '@fasrun/ui';
import type { MemberApi } from './MemberManagement.js';

export interface TeamInfoProps {
  teamId: string;
  teamName: string;
  orgId?: string;
  canManageOrgTeams?: boolean;
  onNavigate?: (path: string) => void;
  api?: Pick<MemberApi, 'read' | 'write' | 'refreshScopes'>;
  markDirty?: (dirty: boolean) => void;
}

type Lead = { id: string; name: string; email: string };
interface TeamInfo {
  id: string;
  slug?: string;
  createdAt?: string;
  lead?: Lead | null;
  leads?: (Lead & { primary: boolean })[];
  stats?: { memberCount: number; departmentCount: number; repoCount: number; nodeCount: number };
  name: string;
  version?: number | undefined;
  logoPng: string | null;
  syncSource?: 'manual' | 'idp' | 'scim';
}
const sources = { manual: '手动创建', scim: 'SCIM 2.0 同步', idp: '身份源同步' };
export function TeamInfoPage({
  teamId,
  teamName,
  api,
  markDirty,
  orgId,
  canManageOrgTeams,
  onNavigate,
}: TeamInfoProps) {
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
  const [copyResult, setCopyResult] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, retry] = useState(0);
  const picker = useRef<HTMLInputElement>(null);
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
      <div role="alert">
        {error} <Button onClick={() => retry((v) => v + 1)}>重新加载</Button>
      </div>
    ) : (
      <p role="status">正在读取{label}信息…</p>
    );
  const leads = saved.leads ?? (saved.lead ? [{ ...saved.lead, primary: true }] : []);
  const stats = saved.stats;
  const created = saved.createdAt ? new Date(saved.createdAt) : undefined;
  const query = new URLSearchParams({ team: teamId, ...(orgId ? { org: orgId } : {}) });
  function link(href: string, text: string) {
    return (
      <a
        href={href}
        onClick={(e) => {
          if (!onNavigate || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
          e.preventDefault();
          onNavigate(href);
        }}
      >
        {text}
      </a>
    );
  }
  async function copy(title: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyResult(title + ' 已复制');
    } catch {
      setCopyResult('无法访问剪贴板，请选中内容手动复制');
    }
  }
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

      {invalidName && <p role="alert">请输入 1 至 64 个字符的团队名称，不含控制字符。</p>}
      {saved.syncSource === 'scim' && <p>该团队由 SCIM 2.0 同步托管，手动修改团队名称可能在下次同步时被上游覆盖</p>}
      <div>{label} Logo</div>
      <div className="team-info-logo team-logo-preview">
        {logo ? (
          <img alt={label + ' Logo'} src={'data:image/png;base64,' + logo} />
        ) : (
          <>
            <Users size={18} aria-hidden="true" />
            <span title={name.trim() || saved.name}>{name.trim() || saved.name}</span>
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
      <p>
        导航栏徽标最大显示为 60 × 20 像素。建议上传方形或横向比例不超过 3:1 的透明背景 PNG 图片（如 64 × 64 或 120 × 40
        像素），大小不超过 128 KB。
      </p>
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
        <p role="alert">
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
        </p>
      ) : notice ? (
        <p role="status">{notice}</p>
      ) : null}
      <section className="team-profile" aria-label="团队档案">
        <h3>团队档案</h3>
        <dl>
          {(
            [
              ['team-id', '团队 ID', saved.id || teamId],
              ['team-slug', '团队标识', saved.slug],
            ] as const
          ).map(([id, title, value]) => (
            <div key={id}>
              <dt>
                <label htmlFor={id}>{title}</label>
              </dt>
              <dd>
                {value ? (
                  <div className="scope-info-id">
                    <Input
                      variant="embedded"
                      id={id}
                      readOnly
                      title={value}
                      value={value}
                      onFocus={(e) => e.target.select()}
                    />
                    <Button size="sm" type="button" aria-label={'复制' + title} onClick={() => void copy(title, value)}>
                      <Copy size={15} />
                      复制
                    </Button>
                  </div>
                ) : (
                  '—'
                )}
              </dd>
            </div>
          ))}
          <div>
            <dt>创建来源</dt>
            <dd>{saved.syncSource ? (sources[saved.syncSource] ?? '—') : '—'}</dd>
          </div>
          <div>
            <dt>创建时间</dt>
            <dd>{created && Number.isFinite(created.getTime()) ? created.toLocaleString() : '—'}</dd>
          </div>
          <div>
            <dt>团队负责人</dt>
            <dd className="team-profile-leads">
              {leads.length
                ? leads.map((person) => (
                    <span key={person.id} title={person.email}>
                      {person.name}
                      {person.primary && <small>主负责人</small>}
                    </span>
                  ))
                : '未指定'}
            </dd>
          </div>
        </dl>
        {copyResult && <p role="status">{copyResult}</p>}
        <p>
          {canManageOrgTeams
            ? link('/admin/teams' + (orgId ? '?org=' + encodeURIComponent(orgId) : ''), '前往组织配置 → 团队管理')
            : '如需变更团队主负责人、标识或停用团队，请联系组织管理员'}
        </p>
        {stats && (
          <>
            <h3>资源概览</h3>
            <div className="team-resource-strip">
              {link('/admin/team/members?' + query.toString(), '活跃成员 ' + stats.memberCount)}
              <span>部门 {stats.departmentCount}</span>
              <span>关联代码仓 {stats.repoCount}</span>
              {link('/admin/team/nodes?' + query.toString(), '执行节点 ' + stats.nodeCount)}
            </div>
          </>
        )}
      </section>
    </form>
  );
}
