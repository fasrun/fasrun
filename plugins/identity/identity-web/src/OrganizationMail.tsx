import { useEffect, useState } from 'react';
import { Button, Input, Select, ConfirmDialog } from '@fasrun/ui';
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
const initial: OrganizationMailConfig = { provider: 'smtp', fromAddress: '', smtpSecurity: 'starttls', smtpPort: 587 };
export function OrganizationMail({ api, orgName, markDirty }: OrganizationInfoProps) {
  const [saved, setSaved] = useState<Info>();
  const [draft, set] = useState(initial);
  const [subject, title] = useState('');
  const [sender, rename] = useState('');
  const [secret, key] = useState('');
  const [clear, erase] = useState(false);
  const [confirm, ask] = useState(false);
  const [recipient, address] = useState('');
  const [busy, lock] = useState(false);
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
      erase(false);
    };
    void load().catch(() => {
      if (!ctrl.signal.aborted) fail('无法读取组织邮件配置');
    });
    return () => ctrl.abort();
  }, [read, revision, orgName]);
  const changed =
    !!saved && (JSON.stringify(saved.mailConfig ?? initial) !== JSON.stringify(draft) || !!secret || clear);
  const dirty = !!saved && (changed || subject !== saved.mailSubject || sender !== saved.mailSenderName);
  useEffect(() => {
    if (dirty) {
      markDirty?.(true);
      return () => markDirty?.(false);
    }
  }, [dirty, markDirty]);
  const retry = (
    <Button
      onClick={() => {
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
  const status = !saved.notificationMailEnabled
    ? '通知已关闭'
    : !saved.mailService?.encryptionConfigured
      ? '缺少加密主密钥 FASRUN_MAIL_MASTER_KEY'
      : !saved.mailService.portalUrlConfigured
        ? '缺少门户地址 FASRUN_PORTAL_BASE_URL'
        : organizationMailReady(saved.mailConfig, saved.mailSmtpPasswordConfigured, saved.mailHttpSecretConfigured)
          ? '已就绪'
          : '未配置发信服务';
  const guard = saved.version ? { expectedVersion: saved.version } : {};
  function update(patch: Partial<OrganizationMailConfig>) {
    set({ ...draft, ...patch });
    report('');
  }
  async function perform(action: 'toggle' | 'save' | 'test') {
    if (!saved || busy) return;
    lock(true);
    fail('');
    report('');
    ask(false);
    try {
      if (action === 'toggle') {
        const notificationMailEnabled = !saved.notificationMailEnabled;
        const result = await api?.write('organization', { notificationMailEnabled, ...guard }, 'PATCH');
        setSaved({ ...saved, notificationMailEnabled, ...(result?.version ? { version: result.version } : {}) });
      } else if (action === 'test') {
        const receipt = await api?.write('organization/mail-service/test', { recipient });
        if (receipt && saved.mailConfig) {
          const mailConfig = { ...saved.mailConfig, ...receipt };
          setSaved({ ...saved, mailConfig });
          set(mailConfig);
        }
      } else {
        const template = { mailSubject: subject.trim(), mailSenderName: sender.trim() };
        const config = { ...draft };
        for (const field of [
          'lastTestStatus',
          'lastTestRecipient',
          'lastTestDurationMs',
          'lastTestAt',
          'lastTestError',
        ] as const)
          delete config[field];
        const result = changed
          ? await api?.write(
              'organization/mail-service',
              {
                ...guard,
                ...template,
                mailConfig: config,
                ...(secret ? { [http ? 'httpSecret' : 'smtpPassword']: secret } : {}),
                ...(clear ? { clearSecret: true } : {}),
              },
              'PUT',
            )
          : await api?.write('organization', { ...guard, ...template }, 'PATCH');
        const next = { ...saved, ...template, ...(changed ? { mailConfig: config } : {}), ...result };
        setSaved(next);
        set(next.mailConfig ?? initial);
        title(next.mailSubject);
        rename(next.mailSenderName);
        key('');
        erase(false);
        report(api ? '邮件设置已保存' : '预览模式，仅在当前页面生效');
      }
    } catch (e) {
      fail(configError(e, '操作失败，请核对邮件配置'));
    } finally {
      lock(false);
    }
  }
  const last = saved.mailConfig;
  const switching =
    last &&
    (last.provider !== draft.provider ||
      (http
        ? last.endpointUrl !== draft.endpointUrl
        : last.smtpHost !== draft.smtpHost ||
          last.smtpPort !== draft.smtpPort ||
          last.smtpSecurity !== draft.smtpSecurity));
  return (
    <div className="org-settings org-preferences os-form org-mail">
      <h2>邮件设置</h2>
      <div className="org-hint">
        <strong>{status}</strong> 仅用于 {saved.name} 的通知、提醒、摘要和邀请。
      </div>
      <SettingSwitch
        title="邮件通知服务"
        value={saved.notificationMailEnabled}
        disabled={busy}
        onChange={(v) => (v ? void perform('toggle') : ask(true))}
      />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void perform('save');
        }}
      >
        <fieldset disabled={busy}>
          <h3>发信服务配置</h3>
          <div className="org-mail-fields">
            <label>
              发信方式
              <Select
                value={draft.provider}
                onValueChange={(v) => {
                  if (v === draft.provider) return;
                  key('');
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
                  网关预设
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
                  HTTPS 端点
                  <Input
                    type="url"
                    required
                    value={draft.endpointUrl ?? ''}
                    onChange={(e) => update({ endpointUrl: e.target.value })}
                  />
                </label>
                <label>
                  认证头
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
                  SMTP 主机
                  <Input
                    name="smtpHost"
                    required={changed}
                    value={draft.smtpHost ?? ''}
                    onChange={(e) => update({ smtpHost: e.target.value })}
                  />
                </label>
                <label>
                  端口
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
                  安全模式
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
                  <Input value={draft.smtpUser ?? ''} onChange={(e) => update({ smtpUser: e.target.value })} />
                </label>
              </>
            )}
            <label>
              {http ? 'API 密钥' : 'SMTP 密码'}
              <Input
                autoComplete="new-password"
                type="password"
                disabled={clear}
                value={secret}
                placeholder={configured && !switching ? '已配置，留空保留' : '请输入'}
                onChange={(e) => key(e.target.value)}
              />
            </label>
            <label>
              发件人邮箱
              <Input
                name="fromAddress"
                type="email"
                required={changed}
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
                }}
              />
              清除凭据
            </label>
          )}
          {switching && <p>更换服务器或安全模式会清除旧凭据，请重新填写。</p>}
          <h3>邮件模板设置</h3>
          <div className="os-mail">
            <div>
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
            <div className="os-mail-preview">
              <article>
                <header>
                  {sender} &lt;{draft.fromAddress || '待配置发件地址'}&gt;
                </header>
                <h4>[{subject}] 工作通知</h4>
                <p>{saved.name} 有一项工作等待你处理。</p>
              </article>
            </div>
          </div>
          <Button type="submit" variant="primary" disabled={!dirty}>
            保存设置
          </Button>
        </fieldset>
      </form>
      <h3>测试发信</h3>
      <form
        className="org-mail-test"
        onSubmit={(e) => {
          e.preventDefault();
          void perform('test');
        }}
      >
        <Input
          type="email"
          required
          aria-label="测试收件箱"
          placeholder="测试收件箱"
          value={recipient}
          onChange={(e) => address(e.target.value)}
        />
        <Button type="submit" disabled={busy || dirty || !api || !saved.mailConfig}>
          发送测试邮件
        </Button>
      </form>
      {last?.lastTestAt && (
        <p role="status">
          {last.lastTestStatus === 'ok' ? '测试成功' : '测试失败'} · {last.lastTestRecipient} ·{' '}
          {new Date(last.lastTestAt).toLocaleString()} · {last.lastTestDurationMs} ms {last.lastTestError}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p role="alert">
          {error} {retry}
        </p>
      )}
      {api?.read && <DeliveryFailures api={api} channel="email" />}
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
