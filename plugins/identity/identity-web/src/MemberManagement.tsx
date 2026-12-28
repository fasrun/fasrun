import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ServiceAccounts } from './ServiceAccounts.js';
import { SecretCopy } from './SecretCopy.js';
import {
  organizationOnlyRoles,
  teamOnlyRoles,
  type MemberOffboardingResult,
  type ServiceAccountToken,
} from '@fasrun/plugin-identity-common';
import type { DirectoryCandidate, InvitationSummary } from '@fasrun/plugin-identity-common';
import { RESOURCE_ROLES, roleLabelZh } from './role-labels.js';
import { RoleOptions } from './RoleOptions.js';
import { Button, Card } from '@fasrun/ui';
import { memberStyles } from './member-styles.js';
interface Person {
  id: string;
  name: string;
  email: string;
  status: string;
  teams: { id: string; name: string }[];
  roles: { assignmentId: string; scopeName: string; scopeRefId?: string; scopeType?: string; roleCode: string }[];
}
interface Team {
  canManage?: boolean;
  id: string;
  name: string;
  slug: string;
  memberCount: number;
  nodeCount: number;
  repoCount: number;
}
export interface DirectoryData {
  canAdmin: boolean;
  members: Person[];
  teams: Team[];
  invitations: (InvitationSummary & { canManage: boolean })[];
  runs: { id: string; provider: string; status: string; addedCount: number; createdAt: string }[];
  links: { id: string; externalUserId: string; provider: string }[];
  accounts: { id: string; name: string }[];
}
export interface MemberApi {
  data: DirectoryData;
  orgId: string;
  candidates: (provider: string) => Promise<DirectoryCandidate[]>;
  write: (
    path: string,
    payload: object,
    method?: 'PATCH' | 'DELETE',
  ) => Promise<{
    items?: { email?: string; code?: string; acceptUrl?: string; delivery?: string }[];
    acceptUrl?: string;
    offboarding?: MemberOffboardingResult;
    plaintextToken?: string;
    verificationRequired?: boolean;
  }>;
  listTokens?: (id: string) => Promise<readonly ServiceAccountToken[]>;
  refreshScopes?: () => Promise<void>;
  refresh: () => void;
}
const labels: Record<string, string> = {
  pending: '待接受',
  revoked: '已撤销',
  accepted: '已接受',
  expired: '已过期',
  link: '受控链接',
  directory: '通讯录',
  email: '邮箱',
  completed: '已完成',
  partial: '部分完成',
  failed: '失败',
};
const split = (s: string) => [
  ...new Set(
    s
      .trim()
      .toLowerCase()
      .split(/[\s,;，；]+/)
      .filter(Boolean),
  ),
];
const titles = ['组织成员', '待接受邀请', '团队管理', '目录同步与关联', '服务账号'];
type Panel =
  | '邀请成员'
  | '新建团队'
  | '编辑团队'
  | '增删成员'
  | '授角色'
  | '重新激活'
  | '5 步离职'
  | '停用团队'
  | '撤销角色'
  | '撤销邀请';
function canRemove(v: Person, team: string) {
  const local = v.roles.filter((r) => r.scopeType === 'team' && r.scopeRefId === team);
  return local.length > 0 && local.every((r) => ['member', 'viewer'].includes(r.roleCode));
}
function offboardSummary(r: MemberOffboardingResult) {
  const { step1AccountAndCredentials: a, step2Nodes: b, step3Works: c, step4Todos: d, step5Preservation: e } = r;
  return `5 步离职已完成 · ① 已停用账号，撤销 ${a.revokedSessionCount} 个会话、${a.revokedPatCount} 个 PAT · ② 吊销 ${b.revokedNodeIds.length} 个节点 · ③ 暂停 ${c.pausedWorkIds.length} 项工作 · ④ 转派 ${d.reassignedTodoIds.length} 条待办，升级 ${d.escalatedTodoIds.length} 条 · ⑤ ${e.historyPreserved ? '历史记录已保留' : '请核对历史记录'}`;
}
export function MemberManagement({
  api,
  canManageServiceAccounts = false,
}: {
  api: MemberApi;
  canManageServiceAccounts?: boolean;
}) {
  const teams = api.data.teams.filter((t) => t.canManage !== false);
  const { members, canAdmin: admin, invitations, runs, links, accounts } = api.data;
  const params = new URLSearchParams(window.location.search);
  const [tab, setTab] = useState(params.get('tab') === 'teams' ? 2 : 0);
  const [panel, open] = useState<Panel | null>(null);
  const [target, setTarget] = useState(''),
    [query, search] = useState(''),
    [team, filter] = useState(''),
    [source, mode] = useState('email');
  const [roles, setRole] = useState('member'),
    [emails, paste] = useState(''),
    [provider, choose] = useState('feishu');
  const [contacts, setContacts] = useState<DirectoryCandidate[]>([]),
    [busy, working] = useState(false);
  const [error, fail] = useState(''),
    [receipt, notice] = useState(''),
    [secrets, setSecrets] = useState<string[]>([]);
  const [reactivate, setReactivate] = useState('');
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (tab !== 1) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [tab]);
  const cooldown = (at?: string | null) => (at ? Math.max(0, Math.ceil((Date.parse(at) + 60000 - now) / 1000)) : 0);
  useEffect(() => {
    if (!admin) return;
    const create = () => {
      setTab(2);
      setTarget('');
      open('新建团队');
      setSecrets([]);
      fail('');
      notice('');
      const url = new URL(window.location.href);
      if (url.searchParams.has('action')) {
        url.searchParams.delete('action');
        history.replaceState(history.state, '', url);
      }
    };
    const query = new URLSearchParams(location.search);
    if (query.get('tab') === 'teams' && query.get('action') === 'create') create();
    window.addEventListener('fasrun:create-team', create);
    return () => window.removeEventListener('fasrun:create-team', create);
  }, [admin]);
  const dialog = useRef<HTMLDialogElement>(null);
  const selected = teams.find((t) => t.id === target),
    person = members.find((v) => v.id === target);
  const show = (p: Panel, id = '') => {
    fail('');
    setReactivate('');
    notice('');
    setSecrets([]);
    setTarget(id);
    setRole('member');
    mode('email');
    paste('');
    open(p);
  };
  useEffect(() => {
    if (panel && !dialog.current?.open) dialog.current?.showModal?.();
  }, [panel]);
  useEffect(() => {
    if (panel !== '邀请成员' || source !== 'directory') return;
    let active = true;
    setContacts([]);
    fail('');
    void api.candidates(provider).then(
      (list) => {
        if (active) setContacts(list);
      },
      () => {
        if (active) fail('无法拉取通讯录，请检查应用授权与邮箱读取范围。');
      },
    );
    return () => {
      active = false;
    };
  }, [panel, source, provider, api.candidates]);
  const pending = invitations.filter((i) => i.status === 'pending').length;
  const teamOptions = teams.map((t) => (
    <option key={t.id} value={t.id}>
      {t.name}
    </option>
  ));
  const people = members.filter((v) => v.status === 'active');
  const memberOptions = people.map((v) => (
    <option key={v.id} value={v.id}>
      {v.name} · {v.email}
    </option>
  ));
  const providerField = (
    <select aria-label="目录来源" value={provider} onChange={(e) => choose(e.target.value)}>
      <option value="feishu">飞书</option>
      <option value="slack">Slack</option>
    </select>
  );
  const list = members.filter(
    (v) =>
      (!team || v.teams.some((t) => t.id === team)) &&
      (v.name + ' ' + v.email).toLowerCase().includes(query.toLowerCase()),
  );
  async function send(path: string, body: object = {}, method?: 'PATCH' | 'DELETE', stay = false) {
    if (busy) return;
    working(true);
    fail('');
    setReactivate('');
    notice('');
    setSecrets([]);
    try {
      const result = await api.write(path, body, method);
      const items = result.items ?? [result];
      setSecrets(items.flatMap((r) => (r.acceptUrl ? [new URL(r.acceptUrl, location.origin).href] : [])));
      const info = result.items
        ?.map(
          (r) =>
            (r.email ?? '受控链接') +
            ' · ' +
            (r.code === 'identity.member_exists'
              ? '已在组织内'
              : r.code
                ? '已离职，请重新激活'
                : r.delivery === 'failed'
                  ? '发送失败，请复制链接'
                  : r.delivery === 'sent'
                    ? '已发邮件'
                    : '已生成'),
        )
        .join('，');
      notice(
        info ??
          (result.acceptUrl
            ? '邮件未送达，请复制链接'
            : result.offboarding
              ? offboardSummary(result.offboarding)
              : '已更新'),
      );
      if (!stay) open(null);
      if (path === 'invitations') setTab(1);
      if (stay && method !== 'DELETE') dialog.current?.querySelector('form')?.reset();
      api.refresh();
      if (path === 'teams' || method === 'PATCH' || (path.startsWith('teams/') && path.endsWith('/deactivate')))
        await api.refreshScopes?.();
    } catch (e) {
      if (admin && e instanceof Error && 'memberId' in e && typeof e.memberId === 'string') setReactivate(e.memberId);
      fail(e instanceof Error ? e.message : '操作未完成，请重试');
    } finally {
      working(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const value = (key: string) => ((data.get(key) as string | null) ?? '').trim();
    const teamIds = data.getAll('teams').map(String);
    const grant = { teamIds, roleCode: roles };
    switch (panel) {
      case '邀请成员': {
        if ((!admin || source === 'link' || roles === 'team_lead') && !teamIds.length) return fail('请选择目标团队');
        const entries = contacts.filter((c) => data.getAll('contacts').includes(c.externalUserId));
        if (source === 'directory' && !entries.length) return fail('请勾选通讯录成员');
        return send('invitations', {
          ...grant,
          source,
          ...(source === 'email'
            ? { emails: split(emails) }
            : source === 'directory'
              ? { directoryEntries: entries }
              : {
                  maxUses: Number(value('limit')),
                  expiresInHours: Number(value('hours')),
                  allowedDomains: split(value('domains')),
                }),
        });
      }
      case '新建团队':
      case '编辑团队':
        return send(
          selected ? 'teams/' + target : 'teams',
          { name: value('name'), slug: value('slug'), ...(value('lead') ? { leadMemberId: value('lead') } : {}) },
          selected ? 'PATCH' : undefined,
        );
      case '增删成员':
        return send('teams/' + target + '/members', { memberId: value('member') }, undefined, true);
      case '授角色':
        if (teamOnlyRoles.has(roles) && !value('scope')) return fail('请先新建团队');
        return send('roles/assign', {
          memberId: target,
          roleCode: roles,
          scopeType: value('scope') ? 'team' : 'organization',
          scopeRefId: value('scope') || api.orgId,
        });
      case '重新激活':
        if (teamOnlyRoles.has(roles) && !teamIds.length) return fail('请选择目标团队');
        return send('members/' + target + '/reactivate', grant);
      case '5 步离职':
        return send('members/' + target + '/deactivate', { reason: value('reason') });
      case '停用团队':
        return send('teams/' + target + '/deactivate');
      case '撤销角色':
        return send('roles/' + target + '/revoke');
      case '撤销邀请':
        return send('invitations/' + target + '/revoke');
    }
  }
  const messages = (
    <>
      {error && <p role="alert">{error}</p>}
      {receipt && <p role="status">{receipt}</p>}
      {reactivate && admin && (
        <Button type="button" onClick={() => show('重新激活', reactivate)}>
          重新激活该成员
        </Button>
      )}
      {secrets.map((link) => (
        <SecretCopy value={link} key={link} label="仅展示一次的邀请链接" />
      ))}
      {secrets.length > 0 && (
        <small>
          仅本次显示，请妥善保管。<button onClick={() => setSecrets([])}>隐藏链接</button>
        </small>
      )}
    </>
  );
  return (
    <section className="mi" data-testid="page-admin-members">
      <style>{memberStyles}</style>
      <header className="mi-row">
        <div className="mi-grow">
          <h1>成员、邀请与团队管理</h1>
          <small>{admin ? '组织管理员 · 全组织成员与权限' : '团队负责人 · 仅管理所负责团队的成员与邀请'}</small>
        </div>
        {admin && <Button onClick={() => show('新建团队')}>＋ 新建团队</Button>}
        <Button variant="primary" onClick={() => show('邀请成员')}>
          ＋ 邀请成员
        </Button>
      </header>
      <div className="mi-health">
        {[
          ['活跃成员', people.length],
          ['待接受邀请', pending],
          ['活跃团队', api.data.teams.length],
          ['已离职', members.length - people.length],
        ].map(([title, count]) => (
          <div key={title}>
            <small>{title}</small>
            <strong>{count}</strong>
          </div>
        ))}
      </div>
      <nav>
        {titles.map((t, i) =>
          (i === 3 && !admin) || (i === 4 && !canManageServiceAccounts) ? null : (
            <button
              key={t}
              aria-pressed={tab === i}
              onClick={() => {
                setTab(i);
                fail('');
                setSecrets([]);
              }}
            >
              {t} <b>{[members.length, pending, api.data.teams.length, links.length, accounts.length][i]}</b>
            </button>
          ),
        )}
      </nav>
      {!panel && messages}
      <Card>
        {tab === 0 && (
          <>
            <div className="mi-row">
              <input
                className="mi-grow"
                type="search"
                placeholder="搜索成员姓名、邮箱"
                aria-label="搜索成员"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              <select aria-label="团队筛选" value={team} onChange={(e) => filter(e.target.value)}>
                <option value="">全部团队</option>
                {teamOptions}
              </select>
            </div>
            {list.map((v) => (
              <div key={v.id} className="mi-row">
                <b className="mi-avatar">{v.name.slice(0, 1)}</b>
                <div className="mi-grow">
                  <strong>{v.name}</strong> {v.status === 'deactivated' && <em>已离职</em>}
                  <small>
                    {v.email} · {v.teams.map((t) => t.name).join('、') || '未入组'}
                  </small>
                </div>
                <div className="mi-roles">
                  {v.roles.map((r) => (
                    <span key={r.assignmentId}>
                      {roleLabelZh(r.roleCode)} · {r.scopeName}
                      {admin && !RESOURCE_ROLES.some((code) => code === r.roleCode) && (
                        <button
                          aria-label={'撤销角色 ' + roleLabelZh(r.roleCode)}
                          onClick={() => show('撤销角色', r.assignmentId)}
                        >
                          ×
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                {admin &&
                  (v.status === 'active' ? (
                    <>
                      <Button onClick={() => show('授角色', v.id)}>＋ 授角色</Button>
                      <button className="mi-risk" onClick={() => show('5 步离职', v.id)}>
                        5 步离职
                      </button>
                    </>
                  ) : (
                    <Button onClick={() => show('重新激活', v.id)}>重新激活</Button>
                  ))}
              </div>
            ))}
            {!list.length && <p>没有符合条件的成员</p>}
          </>
        )}
        {tab === 1 && (
          <>
            {!invitations.length && <p>暂无邀请记录</p>}
            {invitations.map((v) => (
              <div key={v.id} className="mi-row">
                <div className="mi-grow">
                  <strong>{v.email ?? '团队邀请链接'}</strong> <em>{labels[v.source]}</em>
                  <small>
                    {roleLabelZh(v.roleCode)} ·{' '}
                    {v.teamIds
                      .map((id) => teams.find((t) => t.id === id)?.name)
                      .filter(Boolean)
                      .join('、')}{' '}
                    · {v.usedCount}/{v.maxUses} 次
                  </small>
                </div>
                <div>
                  {labels[v.status]}
                  <small>有效至 {new Date(v.expiresAt).toLocaleString()}</small>
                </div>
                {v.canManage && ['pending', 'expired'].includes(v.status) && (
                  <>
                    {v.email && (
                      <Button
                        disabled={busy || cooldown(v.lastSentAt) > 0}
                        onClick={() => void send('invitations/' + v.id + '/resend')}
                      >
                        {cooldown(v.lastSentAt) > 0 ? `${cooldown(v.lastSentAt)} 秒后可重发` : '重发邮件'}
                      </Button>
                    )}
                    <button className="mi-risk" onClick={() => show('撤销邀请', v.id)}>
                      撤销邀请
                    </button>
                  </>
                )}
              </div>
            ))}
          </>
        )}
        {tab === 2 &&
          api.data.teams.map((t) => (
            <div className="mi-row" key={t.id}>
              <div className="mi-grow">
                <strong>{t.name}</strong> <code>{t.slug}</code>
                <small>
                  {t.memberCount} 位成员 · {t.repoCount} 个仓库 · {t.nodeCount} 个节点
                </small>
              </div>
              {t.canManage === false ? (
                <small>只读</small>
              ) : (
                <>
                  {admin && <Button onClick={() => show('编辑团队', t.id)}>编辑团队</Button>}
                  <Button onClick={() => show('增删成员', t.id)}>增删成员</Button>
                  <Button variant="primary" onClick={() => show('邀请成员', t.id)}>
                    ＋ 邀请入组
                  </Button>
                  {admin && (
                    <button className="mi-risk" onClick={() => show('停用团队', t.id)}>
                      停用
                    </button>
                  )}
                </>
              )}
            </div>
          ))}
        {tab === 4 && canManageServiceAccounts && <ServiceAccounts api={api} />}
        {tab === 3 && admin && (
          <>
            <div className="mi-row">
              {providerField}
              <Button disabled={busy} onClick={() => void send('directory-sync', { provider, fromConnector: true })}>
                立即同步通讯录
              </Button>
            </div>
            {links.map((l) => (
              <form
                className="mi-row"
                key={l.id}
                onSubmit={(e) => {
                  e.preventDefault();
                  void send('external-links/' + l.id + '/confirm', {
                    memberId: new FormData(e.currentTarget).get('member'),
                  });
                }}
              >
                {l.provider} · {l.externalUserId}
                <select required name="member" aria-label="关联成员">
                  {memberOptions}
                </select>
                <Button type="submit">确认关联</Button>
              </form>
            ))}
            {runs.map((r) => (
              <div key={r.id} className="mi-row">
                {r.provider} · {new Date(r.createdAt).toLocaleString()} · {labels[r.status]} · 新增 {r.addedCount} 人
              </div>
            ))}
          </>
        )}
      </Card>
      {panel && (
        <dialog
          className="mi-panel"
          ref={dialog}
          aria-label={panel}
          onCancel={(e) => {
            e.preventDefault();
            if (!busy) open(null);
          }}
        >
          <form onSubmit={(e) => void submit(e)}>
            <header className="mi-row">
              <h2 className="mi-grow">
                {panel} {selected?.name ?? person?.name}
              </h2>
              <Button type="button" disabled={busy} onClick={() => open(null)}>
                关闭
              </Button>
            </header>
            {messages}
            {panel === '邀请成员' && (
              <>
                <nav>
                  {['email', 'directory', 'link'].map((t) => (
                    <button
                      type="button"
                      key={t}
                      aria-pressed={source === t}
                      onClick={() => {
                        mode(t);
                        setRole('member');
                        fail('');
                      }}
                    >
                      {labels[t]}
                    </button>
                  ))}
                </nav>
                {source === 'email' ? (
                  <>
                    <label>
                      邀请邮箱 · 最多 100 人
                      <textarea
                        required
                        rows={5}
                        placeholder="粘贴多个邮箱，以逗号或换行分隔"
                        value={emails}
                        onChange={(e) => paste(e.target.value)}
                      />
                    </label>
                    {members
                      .filter((m) => split(emails).includes(m.email.toLowerCase()))
                      .map((v) => (
                        <small key={v.id}>
                          {v.email} {v.status === 'active' ? '已加入组织' : '已离职，请联系组织管理员重新激活'}
                        </small>
                      ))}
                  </>
                ) : source === 'directory' ? (
                  <>
                    {providerField}
                    {contacts.map((c) => (
                      <label key={c.externalUserId}>
                        <input name="contacts" type="checkbox" value={c.externalUserId} /> {c.name} · {c.email}
                      </label>
                    ))}
                  </>
                ) : (
                  <>
                    <label>
                      最大使用人数
                      <input name="limit" type="number" min={1} max={1000} defaultValue={10} required />
                    </label>
                    <label>
                      有效小时数
                      <input name="hours" type="number" min={1} max={720} defaultValue={168} required />
                    </label>
                    <label>
                      限定邮箱域名
                      <input name="domains" placeholder="example.com" />
                    </label>
                  </>
                )}
              </>
            )}
            {['邀请成员', '授角色', '重新激活'].includes(panel) && (
              <>
                <label>
                  {panel === '授角色' ? '追加角色' : '初始角色'}
                  <select
                    aria-label={panel === '授角色' ? '追加角色' : '初始角色'}
                    value={roles}
                    onChange={(e) => setRole(e.target.value)}
                  >
                    <RoleOptions canAdmin={admin} />
                  </select>
                </label>
                {admin && (
                  <small>
                    {panel === '授角色' ? '追加职责会保留已有角色。' : '可在成员加入后追加审批职责。'}
                    节点归属请在「执行节点」中管理。
                  </small>
                )}
                {panel === '授角色' ? (
                  <label>
                    授权范围
                    <select
                      key={roles}
                      name="scope"
                      disabled={organizationOnlyRoles.has(roles)}
                      required={teamOnlyRoles.has(roles)}
                    >
                      {!teamOnlyRoles.has(roles) && <option value="">全组织</option>}
                      {!organizationOnlyRoles.has(roles) && teamOptions}
                    </select>
                    {teamOnlyRoles.has(roles) && !teams.length && <small>暂无活跃团队，请先新建团队。</small>}
                  </label>
                ) : (
                  <fieldset>
                    <legend>加入团队</legend>
                    {teams.map((t) => (
                      <label key={t.id}>
                        <input
                          type="checkbox"
                          value={t.id}
                          name="teams"
                          defaultChecked={target === t.id || teams.length === 1}
                        />
                        {t.name}
                      </label>
                    ))}
                  </fieldset>
                )}
              </>
            )}
            {['编辑团队', '新建团队'].includes(panel) && (
              <>
                <label>
                  团队名称
                  <input name="name" required defaultValue={selected?.name} />
                </label>
                <label>
                  团队标识
                  <input name="slug" required defaultValue={selected?.slug} />
                </label>
                {!selected && (
                  <label>
                    负责人
                    <select name="lead">
                      <option value="">稍后指定</option>
                      {memberOptions}
                    </select>
                  </label>
                )}
              </>
            )}
            {panel === '增删成员' && (
              <>
                {people
                  .filter((v) => v.teams.some((t) => t.id === target))
                  .map((v) => (
                    <div className="mi-row" key={v.id}>
                      <span className="mi-grow">{v.name}</span>
                      {(admin || canRemove(v, target)) && (
                        <button
                          disabled={busy}
                          type="button"
                          className="mi-risk"
                          onClick={() => void send('teams/' + target + '/members/' + v.id, {}, 'DELETE', true)}
                        >
                          移出团队
                        </button>
                      )}
                    </div>
                  ))}
                <label>
                  添加已有组织成员
                  {admin ? (
                    <select name="member" required>
                      <option value="">选择成员</option>
                      {people
                        .filter((v) => !v.teams.some((t) => t.id === target))
                        .map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.name}
                          </option>
                        ))}
                    </select>
                  ) : (
                    <input name="member" placeholder="输入组织成员邮箱或编号" required />
                  )}
                </label>
              </>
            )}
            {panel === '5 步离职' && (
              <>
                <p>停用成员、吊销节点、转派待办、暂停工作、撤销会话与凭据。请确认已完成交接。</p>
                <label>
                  离职原因
                  <input name="reason" required />
                </label>
              </>
            )}
            {['撤销角色', '停用团队', '撤销邀请'].includes(panel) && (
              <p>操作将立即生效，相关权限或访问入口将失效。确认继续？</p>
            )}
            <footer>
              <Button type="submit" variant="primary" disabled={busy || (teamOnlyRoles.has(roles) && !teams.length)}>
                {busy
                  ? '提交中…'
                  : panel === '邀请成员'
                    ? source === 'link'
                      ? '生成一次性展示链接'
                      : '发送邀请'
                    : panel === '增删成员'
                      ? '添加成员'
                      : '确认' + panel}
              </Button>
            </footer>
          </form>
        </dialog>
      )}
    </section>
  );
}
