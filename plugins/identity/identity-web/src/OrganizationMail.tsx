import { useEffect, useState, useRef } from 'react';
import {
  Button,
  Input,
  Select,
  Eye,
  Info,
  Inbox,
  Send,
  CheckCircle2,
  X,
  ConfirmDialog,
  Dialog,
  FasrunBrandMark,
  UserAvatar,
} from '@fasrun/ui';
import { organizationMailReady, type OrganizationMailConfig } from '@fasrun/plugin-identity-common';
import { configError, type OrganizationInfoProps } from './ScopeInfoPage.js';
import { DeliveryFailures } from './OrganizationAccounts.js';
import { SettingSwitch } from './OrganizationSecurity.js';

type Info = {
  version?: number;
  name: string;
  notificationMailEnabled: boolean;
  mailSubject: string;
  mailSenderName: string;
  mailConfig: OrganizationMailConfig | null;
  mailSmtpPasswordConfigured: boolean;
  mailHttpSecretConfigured: boolean;
  mailService?: { encryptionConfigured: boolean; portalUrlConfigured: boolean };
};
type MailAction = 'toggle' | 'save' | 'config' | 'test';
const validEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const initial: OrganizationMailConfig = { provider: 'smtp', fromAddress: '', smtpSecurity: 'starttls', smtpPort: 587 };
function WorkMailPreview({
  subject,
  sender,
  from,
  recipient,
  orgName,
}: {
  subject: string;
  sender: string;
  from: string;
  recipient: string;
  orgName: string;
}) {
  const [sampleTime] = useState(() => new Date().toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }));
  return (
    <div className="os-mail-sample">
      <h3>邮件预览</h3>
      <div className="os-mail-preview" role="region" tabIndex={0} aria-label="工作通知邮件示例">
        <dl>
          <dt>主题</dt>
          <dd>[{subject}] 请核对评审或合并请求</dd>
          <dt>发件人名称</dt>
          <dd>
            {sender} <span>&lt;{from || '待配置发件地址'}&gt;</span>
          </dd>
          <dt>收件人</dt>
          <dd>我 {recipient && <span>&lt;{recipient}&gt;</span>}</dd>
        </dl>
        <article>
          <header>
            <FasrunBrandMark />
            Fasrun
          </header>
          <h4>有 1 项工作等待你评审</h4>
          <dl>
            <dt>工作编号</dt>
            <dd>WRK-16728</dd>
            <dt>工作名称</dt>
            <dd>编写测试计划</dd>
            <dt>所属组织</dt>
            <dd>{orgName}</dd>
          </dl>
          <strong>工作动态</strong>
          <div>
            <UserAvatar decorative name="陈晓" size="compact" /> 陈晓 提交了评审申请<small>{sampleTime}</small>
          </div>
          <span>查看详情</span>
        </article>
      </div>
    </div>
  );
}

export function OrganizationMail({ api, orgName, markDirty, actorEmail }: OrganizationInfoProps) {
  const [saved, setSaved] = useState<Info>();
  const [draft, set] = useState(initial);
  const [subject, title] = useState('');
  const [sender, rename] = useState('');
  const [secret, key] = useState('');
  const [clear, erase] = useState(false);
  const [modal, open] = useState(false);
  const [visible, reveal] = useState(false);
  const [failures, countFailures] = useState(0);
  const [dismissed, dismiss] = useState(false);
  const testInput = useRef<HTMLInputElement>(null);
  const [confirm, ask] = useState(false);
  const [recipient, address] = useState('');
  const [pending, setPending] = useState<MailAction>();
  const busy = !!pending;
  const [notice, report] = useState('');
  const [error, fail] = useState('');
  const [revision, reload] = useState(0);
  const read = api?.read;
  useEffect(() => {
    const ctrl = new AbortController();
    const load = async () => {
      const row = await read?.<Info>('organization/info', ctrl.signal);
      if (ctrl.signal.aborted) return;
      const info = {
        ...row,
        name: row?.name ?? orgName,
        notificationMailEnabled: row?.notificationMailEnabled ?? true,
        mailConfig: row?.mailConfig ?? null,
        mailSubject: row?.mailSubject ?? 'Fasrun通知',
        mailSenderName: row?.mailSenderName ?? 'Fasrun',
        mailSmtpPasswordConfigured: !!row?.mailSmtpPasswordConfigured,
        mailHttpSecretConfigured: !!row?.mailHttpSecretConfigured,
      };
      setSaved(info);
      set(info.mailConfig ?? initial);
      title(info.mailSubject);
      rename(info.mailSenderName);
      key('');
      reveal(false);
      erase(false);
    };
    void load().catch(() => {
      if (!ctrl.signal.aborted) fail('无法读取组织邮件配置');
    });
    return () => ctrl.abort();
  }, [read, revision, orgName]);
  const changed =
    !!saved && (JSON.stringify(saved.mailConfig ?? initial) !== JSON.stringify(draft) || !!secret || clear);
  const templateChanged = !!saved && (subject !== saved.mailSubject || sender !== saved.mailSenderName);
  const dirty = changed || templateChanged;
  useEffect(() => {
    if (dirty) {
      markDirty?.(true);
      return () => markDirty?.(false);
    }
  }, [dirty, markDirty]);
  const retry = (
    <Button
      onClick={() => {
        open(false);
        key('');
        reveal(false);
        address('');
        setSaved(undefined);
        reload((n) => n + 1);
        fail('');
        report('');
      }}
    >
      重新加载
    </Button>
  );
  if (!saved)
    return error ? (
      <p role="alert">
        {error} {retry}
      </p>
    ) : (
      <p>正在读取组织邮件配置…</p>
    );
  const http = draft.provider === 'http_api';
  const configured = http ? saved.mailHttpSecretConfigured : saved.mailSmtpPasswordConfigured;
  const guard = saved.version ? { expectedVersion: saved.version } : {};
  function update(patch: Partial<OrganizationMailConfig>) {
    set({ ...draft, ...patch });
    report('');
  }
  function closeModal() {
    open(false);
    set(saved?.mailConfig ?? initial);
    key('');
    reveal(false);
    erase(false);
    address('');
    fail('');
  }
  async function perform(action: MailAction) {
    if (!saved || busy || (action === 'test' && !canTest)) return;
    setPending(action);
    fail('');
    report('');
    ask(false);
    try {
      if (action === 'toggle') {
        const notificationMailEnabled = !saved.notificationMailEnabled;
        const result = await api?.write('organization', { notificationMailEnabled, ...guard }, 'PATCH');
        setSaved({ ...saved, notificationMailEnabled, ...(result?.version ? { version: result.version } : {}) });
      } else if (action === 'test') {
        dismiss(true);
        const receipt = await api?.write('organization/mail-service/test', { recipient: recipient.trim() });
        if (receipt && saved.mailConfig) {
          const mailConfig = { ...saved.mailConfig, ...receipt };
          setSaved({ ...saved, mailConfig });
          set(mailConfig);
          dismiss(false);
        }
      } else if (action === 'config') {
        const config = { ...draft };
        for (const field of [
          'lastTestStatus',
          'lastTestRecipient',
          'lastTestDurationMs',
          'lastTestAt',
          'lastTestError',
        ] as const)
          delete config[field];
        const result = await api?.write(
          'organization/mail-service',
          {
            ...guard,
            mailConfig: config,
            ...(secret ? { [http ? 'httpSecret' : 'smtpPassword']: secret } : {}),
            ...(clear ? { clearSecret: true } : {}),
          },
          'PUT',
        );
        const next = { ...saved, mailConfig: config, ...result };
        setSaved(next);
        set(next.mailConfig ?? initial);
        key('');
        reveal(false);
        erase(false);
        dismiss(false);
        report(api ? '发信服务配置已保存' : '预览模式，仅在当前页面生效');
      } else {
        const template = { mailSubject: subject.trim(), mailSenderName: sender.trim() };
        const result = await api?.write('organization', { ...guard, ...template }, 'PATCH');
        const next = { ...saved, ...template, ...result };
        setSaved(next);
        title(next.mailSubject);
        rename(next.mailSenderName);
        report(api ? '邮件设置已保存' : '预览模式，仅在当前页面生效');
      }
    } catch (e) {
      fail(configError(e, '操作失败，请核对邮件配置'));
    } finally {
      setPending(undefined);
    }
  }
  const last = saved.mailConfig;
  const ready =
    !!api &&
    !!saved.mailService?.encryptionConfigured &&
    saved.mailService.portalUrlConfigured &&
    organizationMailReady(last, saved.mailSmtpPasswordConfigured, saved.mailHttpSecretConfigured);
  const warning = error && (
    <p role="alert">
      {error} {retry}
    </p>
  );

  const switching =
    last &&
    (last.provider !== draft.provider ||
      (http
        ? last.endpointUrl !== draft.endpointUrl
        : last.smtpHost !== draft.smtpHost ||
          last.smtpPort !== draft.smtpPort ||
          last.smtpSecurity !== draft.smtpSecurity));
  const complete =
    validEmail(draft.fromAddress) &&
    (!draft.replyTo || validEmail(draft.replyTo)) &&
    (http
      ? /^https:\/\/[^\s/]+/.test(draft.endpointUrl ?? '') && !!(draft.httpAuthHeader ?? 'Authorization').trim()
      : !!draft.smtpHost?.trim() &&
        Number.isInteger(draft.smtpPort) &&
        (draft.smtpPort ?? 0) > 0 &&
        (draft.smtpPort ?? 0) <= 65535);
  const canSave = changed && complete && !busy;
  const canTest = ready && !changed && !templateChanged && validEmail(recipient.trim()) && !busy;
  const reason = !saved.mailService?.encryptionConfigured
    ? '缺少邮件加密主密钥 FASRUN_MAIL_MASTER_KEY'
    : !saved.mailService.portalUrlConfigured
      ? '缺少门户地址 FASRUN_PORTAL_BASE_URL'
      : '请先完成本组织的发信服务配置，保存后即可发送测试邮件。';
  const badge = failures ? '存在投递失败' : ready ? '已生效' : '未配置';
  const testHint = changed
    ? '发信参数有未保存的修改，请先保存配置。'
    : !ready
      ? reason
      : templateChanged
        ? '请先保存邮件模板设置，再发送测试邮件。'
        : '';
  const channel =
    last?.provider === 'http_api'
      ? 'HTTP 邮件网关'
      : 'SMTP · ' + (last?.smtpSecurity === 'none' ? '匿名中继' : last?.smtpSecurity === 'tls' ? 'TLS' : 'STARTTLS');
  const receipt = last?.lastTestAt && (
    <span>
      {' '}
      {last.lastTestStatus === 'ok' ? '测试成功' : '测试失败'} · {last.lastTestRecipient} ·{' '}
      {new Date(last.lastTestAt).toLocaleString()} · {last.lastTestDurationMs} ms {last.lastTestError}
    </span>
  );
  return (
    <div className="org-settings org-preferences os-form org-mail">
      <h2>邮件设置</h2>
      <div className="org-hint">开启邮件通知服务后，可通过邮件发送工作项、页面动态等通知。</div>
      <div className="org-mail-toolbar">
        <SettingSwitch
          title="邮件通知服务"
          value={saved.notificationMailEnabled}
          disabled={busy}
          onChange={(v) => (v ? void perform('toggle') : ask(true))}
        />
        <Button
          size="sm"
          disabled={busy}
          onClick={() => {
            fail('');
            report('');
            countFailures(0);
            dismiss(false);
            open(true);
          }}
        >
          发信服务配置
        </Button>
      </div>
      <div className="os-mail">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void perform('save');
          }}
        >
          <fieldset disabled={busy}>
            <h3>邮件模板设置</h3>
            <div className="org-mail-template-fields">
              <label>
                主题前缀
                <Input
                  aria-label="主题"
                  required
                  maxLength={32}
                  value={subject}
                  onChange={(e) => title(e.target.value)}
                />
              </label>
              <label>
                发件人名称
                <Input required maxLength={32} value={sender} onChange={(e) => rename(e.target.value)} />
              </label>
            </div>
            <Button type="submit" variant="primary" disabled={!templateChanged}>
              保存设置
            </Button>
          </fieldset>
        </form>
        <WorkMailPreview
          subject={subject}
          sender={sender}
          from={last?.fromAddress ?? ''}
          recipient={actorEmail ?? ''}
          orgName={saved.name}
        />
      </div>

      {!modal && receipt && <p role="status">{receipt}</p>}
      {!modal && notice && <p role="status">{notice}</p>}
      {!modal && warning}
      {modal && (
        <Dialog
          className="org-mail-dialog"
          title="发信服务配置"
          size="wide"
          layout="panel"
          onClose={closeModal}
          closeDisabled={busy}
          footer={
            <>
              <span className="omail-hint" data-dirty={changed} role="status">
                {changed ? '存在未保存的配置更改' : ready ? '当前配置已同步生效' : '填写完整必填项后即可保存配置'}
              </span>
              <Button disabled={busy} onClick={closeModal}>
                取消
              </Button>
              <Button variant="primary" type="submit" form="org-mail-form" disabled={!canSave}>
                {pending === 'config' ? '保存中…' : '保存配置'}
              </Button>
            </>
          }
        >
          <header className="omail-head">
            <div>
              <h2>发信服务配置</h2>
              <span className="omail-tag" data-tone={failures ? 'error' : ready ? 'ok' : ''}>
                {badge}
              </span>
              {changed && (
                <span className="omail-tag" data-tone="warn">
                  有未保存修改
                </span>
              )}
            </div>
            <p>配置组织邮件通道，保存后可在当前弹窗内直接发信测试并查看投递失败记录</p>
            <Button iconOnly variant="ghost" aria-label="关闭弹窗" disabled={busy} onClick={closeModal}>
              <X size={16} />
            </Button>
          </header>
          <div className="omail-body">
            <div className="omail-banner" data-tone={ready ? 'ok' : ''} role="status">
              {ready ? <CheckCircle2 size={16} /> : <Info size={16} />}
              <div>
                <strong>{ready ? '发信服务已配置（' + channel + '）' : '未配置发信服务'}</strong>
                <p>
                  {ready
                    ? (last?.provider === 'smtp'
                        ? '发件服务器 ' + last.smtpHost + ':' + last.smtpPort
                        : '发件人 ' + last?.fromAddress) + '，可在下方发送测试邮件。'
                    : reason}
                </p>
              </div>
            </div>
            <section>
              <h3>
                <Inbox size={16} />
                发信通道参数<small>带 * 为必填项</small>
              </h3>
              <form
                id="org-mail-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (canSave) void perform('config');
                }}
              >
                <fieldset disabled={busy}>
                  <div className="org-mail-fields">
                    <label>
                      <span>
                        发信方式<i>*</i>
                      </span>
                      <Select
                        value={draft.provider}
                        onValueChange={(v) => {
                          if (v === draft.provider) return;
                          key('');
                          reveal(false);
                          erase(false);
                          const base = { fromAddress: draft.fromAddress, replyTo: draft.replyTo ?? null };
                          set(
                            v === last?.provider
                              ? { ...last, ...base }
                              : v === 'smtp'
                                ? { ...initial, ...base }
                                : {
                                    ...base,
                                    provider: 'http_api',
                                    endpointUrl: 'https://api.resend.com/emails',
                                    httpPreset: 'resend',
                                    httpAuthHeader: 'Authorization',
                                  },
                          );
                        }}
                      >
                        <option value="smtp">SMTP / TLS</option>
                        <option value="http_api">HTTP 邮件网关</option>
                      </Select>
                    </label>
                    {http ? (
                      <>
                        <label>
                          <span>
                            网关预设<i>*</i>
                          </span>
                          <Select
                            value={draft.httpPreset ?? 'generic_webhook'}
                            onValueChange={(v) =>
                              update(
                                v === 'resend'
                                  ? {
                                      httpPreset: 'resend',
                                      endpointUrl: 'https://api.resend.com/emails',
                                      httpAuthHeader: 'Authorization',
                                    }
                                  : { httpPreset: 'generic_webhook', endpointUrl: '' },
                              )
                            }
                          >
                            <option value="resend">Resend</option>
                            <option value="generic_webhook">通用 Webhook</option>
                          </Select>
                        </label>
                        <label>
                          <span>
                            HTTPS 端点<i>*</i>
                          </span>
                          <Input
                            type="url"
                            required
                            value={draft.endpointUrl ?? ''}
                            onChange={(e) => update({ endpointUrl: e.target.value })}
                          />
                        </label>
                        <label>
                          <span>
                            认证头<i>*</i>
                          </span>
                          <Input
                            required
                            value={draft.httpAuthHeader ?? 'Authorization'}
                            onChange={(e) => update({ httpAuthHeader: e.target.value })}
                          />
                        </label>
                      </>
                    ) : (
                      <>
                        <label>
                          <span>
                            SMTP 主机<i>*</i>
                          </span>
                          <Input
                            name="smtpHost"
                            placeholder="例如 smtp.feishu.cn"
                            required
                            value={draft.smtpHost ?? ''}
                            onChange={(e) => update({ smtpHost: e.target.value })}
                          />
                        </label>
                        <label>
                          <span>
                            端口<i>*</i>
                          </span>
                          <Input
                            type="number"
                            min={1}
                            max={65535}
                            required
                            value={draft.smtpPort || ''}
                            onChange={(e) => update({ smtpPort: Number(e.target.value) })}
                          />
                        </label>
                        <label>
                          <span>
                            安全模式<i>*</i>
                          </span>
                          <Select
                            value={draft.smtpSecurity ?? 'starttls'}
                            onValueChange={(value) =>
                              update({ smtpSecurity: value === 'tls' ? 'tls' : value === 'none' ? 'none' : 'starttls' })
                            }
                          >
                            <option value="starttls">STARTTLS</option>
                            <option value="tls">TLS</option>
                            <option value="none">无加密（仅匿名中继）</option>
                          </Select>
                        </label>
                        <label>
                          用户名
                          <Input
                            placeholder="发信账号，匿名中继可留空"
                            value={draft.smtpUser ?? ''}
                            onChange={(e) => update({ smtpUser: e.target.value })}
                          />
                        </label>
                      </>
                    )}
                    <div className="omail-password">
                      <label htmlFor="org-mail-secret">{http ? 'API 密钥' : 'SMTP 密码'}</label>
                      <div>
                        <Input
                          id="org-mail-secret"
                          autoComplete="new-password"
                          type={visible ? 'text' : 'password'}
                          disabled={clear}
                          value={secret}
                          placeholder={
                            configured && !switching
                              ? '已配置，留空保留'
                              : http
                                ? '请输入 API 密钥'
                                : '请输入密码或专用授权码'
                          }
                          onChange={(e) => key(e.target.value)}
                        />
                        <button
                          type="button"
                          aria-label={visible ? '隐藏密码' : '显示密码'}
                          aria-pressed={visible}
                          disabled={clear}
                          onClick={() => reveal(!visible)}
                        >
                          <Eye size={15} />
                        </button>
                      </div>
                    </div>
                    <label>
                      <span>
                        发件人邮箱<i>*</i>
                      </span>
                      <Input
                        name="fromAddress"
                        placeholder="例如 noreply@example.com"
                        type="email"
                        required
                        value={draft.fromAddress}
                        onChange={(e) => update({ fromAddress: e.target.value })}
                      />
                    </label>
                    <label>
                      回复地址
                      <Input
                        type="email"
                        value={draft.replyTo ?? ''}
                        onChange={(e) => update({ replyTo: e.target.value || null })}
                      />
                    </label>
                  </div>
                  {configured && (
                    <label>
                      <input
                        type="checkbox"
                        checked={clear}
                        onChange={(e) => {
                          erase(e.target.checked);
                          key('');
                          reveal(false);
                        }}
                      />
                      清除凭据
                    </label>
                  )}
                  {switching && <p>更换服务器或安全模式会清除旧凭据，请重新填写。</p>}
                </fieldset>
              </form>
            </section>
            <section>
              <h3>
                <Send size={16} />
                发信测试与投递诊断
                <span className="omail-tag" data-tone={testHint ? '' : 'ok'}>
                  {!testHint ? '可立即测试' : templateChanged && !changed && ready ? '需先保存模板' : '需先保存配置'}
                </span>
              </h3>
              <div className="omail-diagnostics">
                <form
                  className="omail-send"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (canTest) void perform('test');
                  }}
                >
                  <label>
                    测试收件箱
                    <Input
                      type="email"
                      required
                      aria-label="测试收件箱"
                      ref={testInput}
                      placeholder="请输入收件人邮箱"
                      disabled={busy || !ready}
                      value={recipient}
                      onChange={(e) => address(e.target.value)}
                    />
                  </label>
                  <Button type="submit" disabled={!canTest}>
                    <Send size={14} />
                    {pending === 'test' ? '发送中…' : '发送测试邮件'}
                  </Button>
                </form>
                {testHint && (
                  <p className="omail-hint" data-dirty={changed}>
                    {testHint}
                  </p>
                )}
                {receipt && !dismissed && !changed && (
                  <div
                    role="status"
                    className="omail-feedback"
                    data-tone={last?.lastTestStatus === 'ok' ? 'ok' : 'error'}
                  >
                    {receipt}
                    <Button
                      iconOnly
                      variant="ghost"
                      aria-label="关闭测试结果"
                      onClick={(event) => {
                        if (testInput.current && !testInput.current.disabled) testInput.current.focus();
                        else event.currentTarget.closest<HTMLElement>('[role=dialog]')?.focus();
                        dismiss(true);
                      }}
                    >
                      <X size={14} />
                    </Button>
                  </div>
                )}
                {api?.read && <DeliveryFailures api={api} channel="email" onCount={countFailures} />}
              </div>
            </section>
          </div>
          {error
            ? warning
            : !changed &&
              notice && (
                <p className="omail-notice" role="status">
                  {notice}
                </p>
              )}
        </Dialog>
      )}
      {confirm && (
        <ConfirmDialog
          title="关闭邮件通知服务"
          confirmLabel="确定"
          onClose={() => ask(false)}
          onConfirm={() => void perform('toggle')}
        >
          关闭后停止投递工作通知与摘要。成员邀请和测试仍使用本组织的发信服务。确认关闭？
        </ConfirmDialog>
      )}
    </div>
  );
}
