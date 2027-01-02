import {
  Textarea,
  Button,
  CircleAlert,
  ConfirmDialog,
  Copy,
  Dialog,
  Info,
  RefreshCw,
  Select,
  overflowTooltip,
} from '@fasrun/ui';
import { useEffect, useRef, useState } from 'react';
import { isTeamInviteLink, TEAM_INVITE_LINK, emailAddress } from '@fasrun/plugin-identity-common';
import { useMemberInfo } from './MemberGovernance.js';
import { InviteFallback, InvitationFailureDialog } from './InvitationRecords.js';
import type { MemberApi, InviteReceipt } from './MemberManagement.js';

type Props = {
  api?: MemberApi;
  teams: { id: string; name: string }[];
  initialTeamId: string;
  teamOnly?: boolean;
  busy?: boolean;
  onClose: () => void;
};
const memberGrant = (teamId: string) => ({ teamIds: [teamId], roleCode: 'member', roleCodes: ['member'] });
type Link = {
  status?: string;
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

export function InviteMembersDialog({ api, teams, initialTeamId, teamOnly, busy, onClose }: Props) {
  const [teamId, choose] = useState(initialTeamId || (!teamOnly && teams.length === 1 ? teams[0]!.id : ''));
  const team = teams.find((t) => t.id === teamId);
  const [email, tab] = useState(false);
  const [links, setLinks] = useState<Record<string, Link | null>>({});
  const [saving, save] = useState(false);
  const [error, fail] = useState('');
  const [notice, notify] = useState('');
  const [confirm, ask] = useState<'重置' | '停用'>();
  const [now, tick] = useState(Date.now);
  const [receipts, received] = useState<InviteReceipt[]>();
  const single = receipts?.length === 1 ? receipts[0] : undefined;
  const sent = single?.delivery === 'sent' ? single : undefined;
  const [former, confirmReactivation] = useState<InviteReceipt>();
  const [addresses, type] = useState('');
  const linkText = useRef<HTMLDivElement>(null);
  const matches = api?.data.invitations.filter((v) => v.canManage && v.teamIds[0] === teamId && isTeamInviteLink(v));
  const previous =
    matches?.find((v) => v.status === 'pending' && Date.parse(v.expiresAt) > now) ??
    matches?.find((v) => v.status === 'expired' || v.status === 'pending' || v.status === 'accepted');
  const local = links[teamId];
  const refreshed = local && matches?.find((v) => v.id === local.id);
  const link: Link | null | undefined =
    local === undefined
      ? previous
      : refreshed?.status === 'revoked'
        ? null
        : refreshed
          ? { ...local, ...refreshed }
          : local;
  const expiry = link ? Date.parse(link.expiresAt) : NaN;
  const full = !!link && link.usedCount >= link.maxUses;
  const expired = !!link && !full && (link.status === 'expired' || !Number.isFinite(expiry) || expiry <= now);
  const disabled = !!busy || saving;
  const current = useMemberInfo<{ acceptUrl: string }>(
    api,
    !email && team && link && !link.url && !expired && !full && link.status === 'pending'
      ? 'invitations/' + encodeURIComponent(link.id) + '/link'
      : '',
  );
  const url =
    link?.url ?? (current?.data?.acceptUrl ? new URL(current.data.acceptUrl, location.origin).href : undefined);
  const inviter = api?.data.members.find((member) => member.id === api.actorId)?.name.trim() || api?.actorName?.trim();
  const invitation =
    team && url && !expired && !full
      ? (inviter ? inviter + ' ' : '') + '邀请你加入「' + team.name + '」，点击链接加入团队： ' + url
      : '';
  useEffect(() => {
    if (!Number.isFinite(expiry) || expiry <= Date.now()) return;
    const timer = setTimeout(() => tick(Date.now()), Math.min(expiry - Date.now() + 10, 2147483647));
    return () => clearTimeout(timer);
  }, [expiry, now]);
  function clear() {
    fail('');
    notify('');
  }
  function dismissResults() {
    received(undefined);
    clear();
  }
  function close() {
    if (disabled) return;
    onClose();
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
        api.refresh();
        return;
      }
      const result =
        action === '重置'
          ? await api.write(path + '/reset', {})
          : await api.write('invitations', {
              source: 'link',
              ...memberGrant(teamId),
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
      api.refresh();
    } catch (e) {
      fail(e instanceof Error ? e.message : '操作失败，请重试');
    } finally {
      save(false);
    }
  }
  async function sendEmail(emails: string[]) {
    if (!api || !team || disabled || receipts) return;
    save(true);
    clear();
    try {
      const result = await api.write('invitations', { ...memberGrant(teamId), source: 'email', emails });
      if (!result.items?.length) throw Error('未收到邀请结果，请检查邀请记录');
      received(result.items);
      api.refresh();
    } catch (e) {
      // A single deactivated address still uses the legacy conflict response.
      if (emails.length === 1 && e instanceof Error && 'memberId' in e && typeof e.memberId === 'string')
        received([{ email: emails[0]!, memberId: e.memberId, code: 'identity.member_deactivated' }]);
      else fail(e instanceof Error ? e.message : '发送失败，请重试');
    } finally {
      save(false);
    }
  }
  async function reactivate() {
    if (!api?.data.canAdmin || !former?.memberId || !team || disabled) return;
    save(true);
    clear();
    confirmReactivation(undefined);
    try {
      await api.write('members/' + encodeURIComponent(former.memberId) + '/reactivate', memberGrant(teamId));
      received((rows) => rows?.map((r) => (r === former ? { ...r, code: 'reactivated' } : r)));
      api.refresh();
    } catch (e) {
      fail(e instanceof Error ? e.message : '重新激活失败，请重试');
    } finally {
      save(false);
    }
  }
  async function copy() {
    if (!invitation || Date.now() >= expiry) return;
    try {
      await navigator.clipboard.writeText(invitation);
      notify('链接已复制');
    } catch {
      const node = linkText.current;
      if (!node || node.textContent !== invitation) return;
      node.focus();
      window.getSelection()?.selectAllChildren(node);
      notify('链接已选中，请手动复制');
    }
  }
  return (
    <>
      <Dialog
        title="邀请成员"
        size="medium"
        className="om-invite"
        style={{ width: 650 }}
        closeDisabled={disabled}
        onClose={close}
        footer={
          email ? (
            <Button variant="primary" type="submit" form="invite-by-email" disabled={disabled || !team || !api}>
              {disabled ? '发送中…' : '发送邀请'}
            </Button>
          ) : (
            <Button variant="primary" disabled={disabled || !invitation} onClick={() => void copy()}>
              <Copy size={16} />
              复制链接
            </Button>
          )
        }
      >
        {api?.data.mailReady === false && (
          <div role="status" className="org-hint">
            <Info size={16} />
            <span>
              当前组织尚未配置发信服务，邮箱邀请无法自动发送，可复制专属邀请链接手动分发。外部成员通过团队邀请链接加入时无法接收邮箱验证邮件。
              {api.data.canAdmin && <a href="/admin/mail">前往邮件设置</a>}
            </span>
          </div>
        )}
        <div className="om-records-team">
          <strong>目标团队</strong>
          <Select
            aria-label="目标团队"
            required
            disabled={teamOnly || disabled || !teams.length}
            value={team?.id ?? ''}
            placeholder="请选择目标团队"
            onValueChange={(v) => {
              choose(v);
              clear();
            }}
          >
            {!team && (
              <option value="" disabled>
                请选择目标团队
              </option>
            )}
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="os-tabs" role="tablist" aria-label="邀请方式">
          {['链接邀请', '邮箱邀请'].map((label, j) => (
            <Button
              variant="rimless"
              embedded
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
            </Button>
          ))}
        </div>
        {!team ? (
          <p>{teams.length ? '请先选择目标团队。' : '暂无可邀请的团队，请先创建团队。'}</p>
        ) : email ? (
          <EmailInvite api={api} addresses={addresses} type={type} send={sendEmail} fail={fail} busy={disabled} />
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
                {invitation ? (
                  <div
                    className="om-link-text"
                    role="textbox"
                    aria-label="邀请链接"
                    aria-readonly="true"
                    tabIndex={0}
                    ref={(node) => {
                      linkText.current = node;
                      return overflowTooltip(node);
                    }}
                  >
                    {invitation}
                  </div>
                ) : (
                  <span className={expired ? 'expired' : ''}>
                    {full
                      ? '邀请人数已达上限（' + link.usedCount + '/' + link.maxUses + '），重置后可继续邀请'
                      : expired
                        ? '加入「' + team.name + '」的邀请链接已过期'
                        : link
                          ? (current?.error ?? '正在加载邀请链接…')
                          : '尚未生成邀请链接'}
                  </span>
                )}
                <Button
                  type="button"
                  disabled={disabled || !api}
                  onClick={() => (link ? ask('重置') : void update('生成'))}
                >
                  {link && <RefreshCw size={16} />}
                  {link ? '重置链接' : '生成链接'}
                </Button>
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
              <Button
                variant="rimless"
                embedded
                type="button"
                className="mi-risk"
                disabled={!link || full || disabled}
                onClick={() => ask('停用')}
              >
                停用链接
              </Button>
              。
            </div>
          </div>
        )}
        {!api && <small>预览模式下不会生成链接或发送邀请。</small>}
        {notice && <p role="status">{notice}</p>}
        {!receipts && error && <p role="alert">{error}</p>}
      </Dialog>
      {single?.delivery === 'failed' && single.email && single.acceptUrl ? (
        <InvitationFailureDialog email={single.email} acceptUrl={single.acceptUrl} onClose={dismissResults} />
      ) : (
        receipts && (
          <Dialog
            title={sent ? '邀请邮件已发送' : '邀请结果（' + receipts.length + '）'}
            className="om-receipts"
            style={{ width: 500 }}
            size="medium"
            closeDisabled={disabled}
            onClose={dismissResults}
            footer={
              <>
                <Button
                  disabled={disabled}
                  onClick={() => {
                    dismissResults();
                    type('');
                  }}
                >
                  继续邀请
                </Button>
                <Button variant="primary" disabled={disabled} onClick={close}>
                  完成
                </Button>
              </>
            }
          >
            {sent ? (
              <div role="status">
                已向 {sent.email} 发送加入「{team?.name}」的邀请。
              </div>
            ) : (
              receipts.map((r) => (
                <div key={r.email} className="om-receipt">
                  <div>
                    <strong>{r.email}</strong>
                    {r.code === 'identity.member_deactivated' ? (
                      <span>
                        已离职{' '}
                        {api?.data.canAdmin && r.memberId && (
                          <Button size="sm" disabled={disabled} onClick={() => confirmReactivation(r)}>
                            重新激活
                          </Button>
                        )}
                      </span>
                    ) : r.code === 'identity.member_exists' ? (
                      '已在组织内'
                    ) : r.code === 'reactivated' ? (
                      '已重新激活'
                    ) : r.delivery === 'sent' ? (
                      '已发送邮件'
                    ) : (
                      '发信失败'
                    )}
                  </div>
                  {r.delivery === 'failed' && r.email && r.acceptUrl && (
                    <InviteFallback email={r.email} acceptUrl={r.acceptUrl} />
                  )}
                </div>
              ))
            )}
            {error && <p role="alert">{error}</p>}
          </Dialog>
        )
      )}
      {former && (
        <ConfirmDialog
          title="重新激活成员"
          confirmLabel="确认重新激活"
          onClose={() => confirmReactivation(undefined)}
          onConfirm={() => void reactivate()}
        >
          确认重新激活 {former.email} 并以普通成员身份加入「{team?.name}」？原有的角色和团队权限不会恢复。
        </ConfirmDialog>
      )}
      {confirm && (
        <ConfirmDialog
          title={confirm + '邀请链接'}
          danger={confirm === '停用'}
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
  addresses,
  type,
  send,
  fail,
  busy,
}: {
  api: MemberApi | undefined;
  addresses: string;
  type: (value: string) => void;
  send: (emails: string[]) => Promise<void>;
  fail: (value: string) => void;
  busy: boolean;
}) {
  const emails = emailsFrom(addresses);
  return (
    <form
      id="invite-by-email"
      role="tabpanel"
      aria-label="邮箱邀请"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        if (!emails.length) return fail('请填写有效的邮箱地址');
        const invalid = emails.filter((v) => !emailAddress.safeParse(v).success);
        if (invalid.length)
          return fail('邮箱格式错误：' + invalid.slice(0, 3).join('、') + (invalid.length > 3 ? ' 等' : ''));
        if (emails.length > 100) return fail('每次最多邀请 100 人');
        void send(emails);
      }}
    >
      <div className="om-email-field">
        <label htmlFor="invite-emails">邮箱</label>
        <Textarea
          showCount={false}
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
    </form>
  );
}
