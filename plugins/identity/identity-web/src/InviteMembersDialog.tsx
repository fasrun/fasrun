import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  isTeamInviteLink,
  TEAM_INVITE_LINK,
  emailAddress,
  type DirectoryCandidate,
} from '@fasrun/plugin-identity-common';
import { Button, CircleAlert, ConfirmDialog, Copy, Dialog, Info, RefreshCw, Select } from '@fasrun/ui';
import { RoleChecks, departmentPath } from './MemberGovernance.js';
import type { MemberApi } from './MemberManagement.js';

type Props = {
  api?: MemberApi;
  teams: { id: string; name: string }[];
  initialTeamId: string;
  teamOnly?: boolean;
  busy?: boolean;
  messages?: ReactNode;
  onClose: () => void;
  sendEmail?: (payload: object) => void;
};
type Link = {
  id: string;
  expiresAt: string;
  maxUses: number;
  usedCount: number;
  url?: string;
};
const { expiresInHours, maxUses } = TEAM_INVITE_LINK;
const date = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const emailsFrom = (value: string) => [
  ...new Set(
    value
      .trim()
      .toLowerCase()
      .split(/[\s,;，；]+/)
      .filter(Boolean),
  ),
];

export function InviteMembersDialog({
  api,
  teams,
  initialTeamId,
  teamOnly,
  busy,
  messages,
  onClose,
  sendEmail,
}: Props) {
  const [teamId, choose] = useState(
    teams.some((t) => t.id === initialTeamId) || teamOnly ? initialTeamId : (teams[0]?.id ?? ''),
  );
  const team = teams.find((t) => t.id === teamId);
  const [email, tab] = useState(false);
  const [links, setLinks] = useState<Record<string, Link | null>>({});
  const [saving, save] = useState(false);
  const [error, fail] = useState('');
  const [notice, notify] = useState('');
  const [confirm, ask] = useState<'重置' | '停用'>();
  const [now, tick] = useState(Date.now);
  const [addresses, type] = useState('');
  const linkText = useRef<HTMLInputElement>(null);
  const matches = api?.data.invitations.filter((v) => v.canManage && v.teamIds[0] === teamId && isTeamInviteLink(v));
  const previous =
    matches?.find((v) => v.status === 'pending' && Date.parse(v.expiresAt) > now) ??
    matches?.find((v) => v.status === 'expired' || v.status === 'pending');
  const link: Link | null | undefined = links[teamId] === undefined ? previous : links[teamId];
  const expiry = link ? Date.parse(link.expiresAt) : NaN;
  const expired = !!link && (!Number.isFinite(expiry) || expiry <= now);
  const disabled = !!busy || saving;
  const copyable = !!link?.url && !expired && link.usedCount < link.maxUses;
  useEffect(() => {
    if (!Number.isFinite(expiry) || expiry <= Date.now()) return;
    const timer = setTimeout(() => tick(Date.now()), Math.min(expiry - Date.now() + 10, 2147483647));
    return () => clearTimeout(timer);
  }, [expiry, now]);
  function clear() {
    fail('');
    notify('');
  }
  function close() {
    if (disabled) return;
    onClose();
    if (Object.keys(links).length) api?.refresh();
  }
  async function update(action: '生成' | '重置' | '停用') {
    if (!api || !team || disabled) return;
    save(true);
    clear();
    ask(undefined);
    try {
      const path = 'invitations/' + encodeURIComponent(link?.id ?? '');
      if (action === '停用') {
        await api.write(path + '/revoke', {});
        setLinks((prev) => ({ ...prev, [teamId]: null }));
        notify('邀请链接已停用');
        return;
      }
      const result =
        action === '重置'
          ? await api.write(path + '/reset', {})
          : await api.write('invitations', {
              source: 'link',
              teamIds: [teamId],
              roleCode: 'member',
              roleCodes: ['member'],
              ...TEAM_INVITE_LINK,
            });
      const row = result.items?.[0];
      if (!row?.id || !row.acceptUrl || !row.expiresAt) throw Error('未收到完整的邀请链接，请刷新邀请记录后重试');
      const fresh = {
        id: row.id,
        expiresAt: row.expiresAt,
        usedCount: row.usedCount ?? 0,
        maxUses: row.maxUses ?? maxUses,
        url: new URL(row.acceptUrl, location.origin).href,
      };
      setLinks((prev) => ({ ...prev, [teamId]: fresh }));
      tick(Date.now());
    } catch (e) {
      fail(e instanceof Error ? e.message : '操作失败，请重试');
    } finally {
      save(false);
    }
  }
  async function copy() {
    if (!copyable || !link?.url || Date.now() >= expiry) return;
    try {
      await navigator.clipboard.writeText(link.url);
      notify('链接已复制');
    } catch {
      linkText.current?.focus();
      linkText.current?.select();
      notify('链接已选中，请手动复制');
    }
  }
  return (
    <>
      <Dialog
        title="邀请成员"
        size="medium"
        className="om-invite"
        closeDisabled={disabled}
        onClose={close}
        footer={
          email ? (
            <Button variant="primary" type="submit" form="invite-by-email" disabled={disabled || !team || !sendEmail}>
              {busy ? '发送中…' : '发送邀请'}
            </Button>
          ) : (
            <Button variant="primary" disabled={disabled || !team || !copyable} onClick={() => void copy()}>
              <Copy size={16} />
              复制链接
            </Button>
          )
        }
      >
        <div className="om-records-team">
          <strong>目标团队</strong>
          <Select
            aria-label="目标团队"
            required
            disabled={teamOnly || disabled || !teams.length}
            value={teamId}
            placeholder="请选择目标团队"
            onValueChange={(v) => {
              choose(v);
              clear();
            }}
          >
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="os-tabs" role="tablist" aria-label="邀请方式">
          {['链接邀请', '邮箱邀请'].map((label, j) => (
            <button
              key={label}
              type="button"
              role="tab"
              disabled={disabled}
              aria-selected={email === (j === 1)}
              onClick={() => {
                tab(j === 1);
                clear();
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {!team ? (
          <p>暂无可邀请的团队，请先创建团队。</p>
        ) : email ? (
          <EmailInvite
            api={api}
            teamId={team.id}
            addresses={addresses}
            type={type}
            send={sendEmail}
            fail={fail}
            busy={disabled}
          />
        ) : (
          <div role="tabpanel" aria-label="链接邀请">
            <div className="org-hint">
              <Info size={16} />
              每条链接有效时长为 {expiresInHours} 小时，且最多可邀请 {maxUses} 人。
            </div>
            <strong>邀请链接</strong>
            <dl className="om-link">
              <dt>链接</dt>
              <dd>
                {copyable ? (
                  <input
                    ref={linkText}
                    aria-label="邀请链接"
                    value={link?.url}
                    readOnly
                    onFocus={(e) => e.target.select()}
                  />
                ) : (
                  <span className={expired ? 'expired' : ''}>
                    {expired
                      ? '加入「' + team.name + '」的邀请链接已过期'
                      : link
                        ? '链接仅在生成时展示，重置后可复制新链接'
                        : '尚未生成邀请链接'}
                  </span>
                )}
                <button
                  type="button"
                  disabled={disabled || !api}
                  onClick={() => (link ? ask('重置') : void update('生成'))}
                >
                  {link && <RefreshCw size={16} />}
                  {link ? '重置链接' : '生成链接'}
                </button>
              </dd>
              <dt>有效期至</dt>
              <dd className={expired ? 'om-expired' : ''}>
                {Number.isFinite(expiry) ? date.format(expiry) : '—'}
                {expired && <CircleAlert size={16} aria-label="已过期" />}
              </dd>
              <dt>已邀请人数</dt>
              <dd>
                {link?.usedCount ?? 0}/{link?.maxUses ?? maxUses}
              </dd>
            </dl>
            <div className="om-link-note">
              成员加入后，为避免链接泄漏，你可以{' '}
              <button type="button" disabled={!link || disabled} onClick={() => ask('停用')}>
                停用链接
              </button>
              。
            </div>
          </div>
        )}
        {!api && <small>预览模式下不会生成链接或发送邀请。</small>}
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}
        {email && messages}
      </Dialog>
      {confirm && (
        <ConfirmDialog
          title={confirm + '邀请链接'}
          confirmLabel={'确认' + confirm}
          onClose={() => ask(undefined)}
          onConfirm={() => void update(confirm)}
        >
          {confirm}后，原链接将立即失效，已加入「{team?.name}」的成员不受影响。
        </ConfirmDialog>
      )}
    </>
  );
}

function EmailInvite({
  api,
  teamId,
  addresses,
  type,
  send,
  fail,
  busy,
}: {
  api: MemberApi | undefined;
  teamId: string;
  addresses: string;
  type: (value: string) => void;
  send: Props['sendEmail'];
  fail: (value: string) => void;
  busy: boolean;
}) {
  const [directory, toggle] = useState(false);
  const [provider, choose] = useState('feishu');
  const [contacts, setContacts] = useState<DirectoryCandidate[]>();
  const emails = emailsFrom(addresses);
  const departments =
    api?.data.departments?.filter((d) => d.teamId === teamId || (!d.teamId && teamId === api.data.teamId)) ?? [];
  const candidates = api?.candidates;
  useEffect(() => {
    if (!directory || !candidates) return;
    let active = true;
    setContacts(undefined);
    fail('');
    void candidates(provider).then(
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
  }, [directory, provider, candidates, fail]);
  return (
    <form
      id="invite-by-email"
      role="tabpanel"
      aria-label="邮箱邀请"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        const form = new FormData(e.currentTarget);
        const roleCodes = form.getAll('roleCodes').map(String);
        const departmentId = form.get('departmentId');
        const entries = contacts?.filter((c) => form.getAll('contacts').includes(c.externalUserId)) ?? [];
        if (!roleCodes.length) return fail('请至少选择一个角色');
        if (directory && !entries.length) return fail('请勾选通讯录成员');
        if (!directory && (!emails.length || emails.some((v) => !emailAddress.safeParse(v).success)))
          return fail('请填写有效的邮箱地址');
        if ((directory ? entries : emails).length > 100) return fail('每次最多邀请 100 人');
        fail('');
        send?.({
          teamIds: [teamId],
          roleCode: roleCodes[0],
          roleCodes,
          ...(departmentId ? { departmentId } : {}),
          ...(directory ? { source: 'directory', directoryEntries: entries } : { source: 'email', emails }),
        });
      }}
    >
      {directory ? (
        <>
          <Select aria-label="目录来源" value={provider} onValueChange={choose}>
            <option value="feishu">飞书</option>
            <option value="slack">Slack</option>
          </Select>
          <div className="om-contacts">
            {contacts
              ? contacts.length
                ? contacts.map((c) => (
                    <label key={c.externalUserId}>
                      <input type="checkbox" name="contacts" value={c.externalUserId} />
                      {c.name} · {c.email}
                    </label>
                  ))
                : '暂无可邀请的通讯录成员'
              : '正在加载通讯录…'}
          </div>
        </>
      ) : (
        <>
          <div className="om-email-field">
            <label htmlFor="invite-emails">邮箱</label>
            <textarea
              id="invite-emails"
              placeholder="可以输入多个邮箱，使用空格或回车分隔邮箱"
              value={addresses}
              onChange={(e) => type(e.target.value)}
              rows={5}
              disabled={busy}
              autoFocus
              required
            />
          </div>
          {api?.data.members
            .filter((m) => emails.includes(m.email.toLowerCase()))
            .map((v) => (
              <small key={v.id}>
                {v.email} {v.status === 'active' ? '已加入组织' : '已离职，请联系组织管理员重新激活'}
              </small>
            ))}
        </>
      )}
      <div className="om-invite-options">
        <details key={teamId}>
          <summary>角色与部门设置</summary>
          <RoleChecks admin={!!api?.data.canAdmin} initial={['member']} />
          {api && !!departments.length && (
            <Select aria-label="预选主部门" name="departmentId" defaultValue="">
              <option value="">未分配部门</option>
              {departments.map((d) => (
                <option value={d.id} key={d.id}>
                  {departmentPath(api.data, d.id)}
                </option>
              ))}
            </Select>
          )}
        </details>
        {api && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              toggle(!directory);
              fail('');
            }}
          >
            {directory ? '手动输入' : '从通讯录选择'}
          </button>
        )}
      </div>
    </form>
  );
}
