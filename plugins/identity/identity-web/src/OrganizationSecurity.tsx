import { useEffect, useState } from 'react';
import { Button, ConfirmDialog, Dialog, Info, Select, FasrunBrandMark, ExternalLink } from '@fasrun/ui';
import {
  defaultMemberSecurity,
  defaultWatermark,
  watermarkText,
  type Watermark,
  type MemberSecurity,
} from '@fasrun/plugin-identity-common';
import type { OrganizationInfoProps } from './ScopeInfoPage.js';
const titles = {
  'member-security': '成员安全设置',
  watermark: '安全水印',
  mail: '邮件设置',
  sms: '手机号与短信服务设置',
};
const hints = {
  'member-security': '管理成员的登录密码规则、会话状态、两步验证等安全设置，保障数据安全。',
  watermark: '开启安全水印后，工作台和配置页面会显示指定内容，便于追溯截图来源。',
  mail: '开启邮件通知服务后，可通过邮件发送工作项、页面动态等通知。邮件通过平台配置的发信通道发送。',
  sms: '用于配置手机号和短信通知服务。当前仅保存渠道设置，尚未接入手机号绑定服务，不会发送短信。',
};
export function SettingSwitch({
  title,
  value,
  onChange,
  disabled = false,
}: {
  title: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <h3 className="os-switch">
      {title}
      <button
        type="button"
        role="switch"
        aria-label={title}
        aria-checked={value}
        disabled={disabled}
        onClick={() => onChange(!value)}
      />
    </h3>
  );
}
function Choice({
  title,
  value,
  onChange,
  choices = ['开启', '不开启'],
}: {
  title: string;
  value: boolean;
  onChange: (v: boolean) => void;
  choices?: [string, string];
}) {
  return (
    <div className="os-choice" role="radiogroup" aria-label={title}>
      {choices.map((label, index) => (
        <label key={label}>
          <input type="radio" name={title} checked={value === (index === 0)} onChange={() => onChange(index === 0)} />
          {label}
        </label>
      ))}
    </div>
  );
}
function Duration({
  title,
  description,
  value,
  unit,
  base,
  max,
  onChange,
}: {
  title: string;
  description: string;
  value: number | null;
  unit: string;
  base: number;
  max: number;
  onChange: (v: number | null) => void;
}) {
  const units = unit === '分钟' ? { 分钟: 1, 小时: 60, 天: 1440 } : unit === '小时' ? { 小时: 1, 天: 24 } : { 天: 1 };
  const [multiplier, setUnit] = useState(
    () =>
      Object.values(units)
        .filter((v) => v && (value ?? base) % v === 0)
        .at(-1) ?? 1,
  );
  return (
    <section>
      <SettingSwitch
        title={title}
        value={value !== null}
        onChange={(v) => {
          if (v)
            setUnit(
              Object.values(units)
                .filter((n) => n && base % n === 0)
                .at(-1) ?? 1,
            );
          onChange(v ? base : null);
        }}
      />
      <p>{description}</p>
      {value !== null && (
        <div className="os-duration field-frame">
          <input
            aria-label={title + '数值'}
            type="number"
            min={1}
            max={Math.floor(max / multiplier)}
            required
            value={value ? value / multiplier : ''}
            onChange={(e) => onChange(Number(e.target.value) * multiplier)}
          />
          {unit === '天' ? (
            <span>天</span>
          ) : (
            <Select
              aria-label={title + '单位'}
              value={String(multiplier)}
              onValueChange={(v) => {
                setUnit(+v);
                onChange(Math.round(value / multiplier) * Number(v));
              }}
            >
              {Object.entries(units).map(([k, v]) => (
                <option key={k} value={String(v)}>
                  {k}
                </option>
              ))}
            </Select>
          )}
        </div>
      )}
    </section>
  );
}
function SecurityTabs({
  data,
  change,
  pat,
  maxPat,
  changePat,
}: {
  data: MemberSecurity;
  change: (value: Partial<MemberSecurity>) => void;
  pat: number | null;
  maxPat: number;
  changePat: (v: number | null) => void;
}) {
  const [tab, select] = useState('密码规则');
  return (
    <>
      <div className="os-tabs" role="tablist" aria-label="安全设置">
        {['密码规则', '会话设置', '两步验证', '信息安全'].map((label) => (
          <button key={label} type="button" role="tab" aria-selected={tab === label} onClick={() => select(label)}>
            {label}
          </button>
        ))}
      </div>
      {tab === '密码规则' && (
        <Duration
          title="密码有效期"
          value={data.passwordDays}
          unit="天"
          base={30}
          max={3650}
          description="要求成员定期修改密码。此项记录组织要求，需在登录身份服务中配置后执行。"
          onChange={(passwordDays) => change({ passwordDays })}
        />
      )}
      {tab === '会话设置' && (
        <>
          <Duration
            title="空闲超时时间"
            description="超过此时间未操作，工作台会话将退出。"
            value={data.idleMinutes}
            unit="分钟"
            base={720}
            max={525600}
            onChange={(idleMinutes) => change({ idleMinutes })}
          />
          <Duration
            title="会话持续时间"
            description="登录状态最长可以保持的时间，仍受平台和身份服务时限约束。"
            value={data.durationHours}
            unit="小时"
            base={2160}
            max={8760}
            onChange={(durationHours) => change({ durationHours })}
          />
        </>
      )}
      {tab === '两步验证' && (
        <section>
          <SettingSwitch title="要求两步验证" value={data.twoStep} onChange={(twoStep) => change({ twoStep })} />
          <p>此项记录组织要求。请在登录身份服务中启用多因素认证并完成成员绑定。</p>
        </section>
      )}
      {tab === '信息安全' && (
        <>
          <section>
            <h3>成员邮箱可见性</h3>
            <p>设置团队成员目录中的邮箱显示方式。</p>
            <Choice
              title="成员邮箱可见性"
              value={!data.maskEmail}
              onChange={(v) => change({ maskEmail: !v })}
              choices={['公开', '加密（email@example.com 显示为 ***@example.com）']}
            />
          </section>
          <section>
            <h3>获取成员方式</h3>
            <p>设置成员选择器中获取成员列表的方式。</p>
            <Choice
              title="获取成员方式"
              value={data.searchOnly}
              onChange={(searchOnly) => change({ searchOnly })}
              choices={['受限，仅能通过搜索获取成员', '不受限']}
            />
          </section>
          <section>
            <h3>工作项成员属性可选范围</h3>
            <p>仅记录组织的范围要求，实际可选成员仍由工作项权限决定。</p>
            <Choice
              title="工作项成员属性可选范围"
              value={!data.projectOnly}
              onChange={(v) => change({ projectOnly: !v })}
              choices={['当前团队的团队成员', '所属项目的项目成员']}
            />
          </section>
          <Duration
            title="个人访问令牌最长有效期"
            value={pat}
            max={maxPat}
            unit="天"
            base={Math.min(30, maxPat)}
            description={'适用于新签发的令牌，关闭后沿用平台上限 ' + maxPat + ' 天。'}
            onChange={changePat}
          />
        </>
      )}
    </>
  );
}
function MailPreview({ subject, sender }: { subject: string; sender: string }) {
  return (
    <div>
      邮件预览
      <div className="os-mail-preview">
        <dl>
          <dt>主题</dt>
          <dd>[{subject}] Andy 编辑了「#16728 官网」</dd>
          <dt>发件人名称</dt>
          <dd>
            {sender} <small>&lt;sys@example.com&gt;</small>
          </dd>
          <dt>收件人</dt>
          <dd>
            我 <small>&lt;noreply@example.com&gt;</small>
          </dd>
        </dl>
        <article>
          <header>
            <FasrunBrandMark />
            Fasrun
          </header>
          <h4>工作项有 1 条工作项属性变更记录</h4>
          <dl>
            <dt>#16728</dt>
            <dd>编写测试计划</dd>
            <dt>工作项类型</dt>
            <dd>任务</dd>
            <dt>项目名称</dt>
            <dd>团队项目</dd>
          </dl>
          <strong>工作项属性</strong>
          <div>
            <b>用户 A</b> 移除了关注者「用户 B」
            <br />
            <small>2026-08-01 15:17</small>
          </div>
          <span>查看详情</span>
        </article>
      </div>
    </div>
  );
}
const defaults = {
  memberPatDays: null as number | null,
  maxPatDays: 90,
  memberSecurity: defaultMemberSecurity,
  watermarkEnabled: false,
  watermark: defaultWatermark,
  notificationMailEnabled: true,
  mailSubject: 'Fasrun通知',
  mailSenderName: 'Fasrun',
  smsBindingEnabled: false,
  smsNotificationsEnabled: false,
  smsEndpoint: '',
  smsTokenConfigured: false,
};
type Settings = typeof defaults;
export function OrganizationSecurity({
  page,
  api,
  markDirty,
  actorName,
  actorEmail,
}: OrganizationInfoProps & { page: keyof typeof titles }) {
  const [saved, setSaved] = useState<Settings | undefined>(api ? undefined : defaults);
  const [draft, set] = useState(defaults);
  const [custom, setCustom] = useState(false);
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState('');
  const [dialog, open] = useState('');
  const [notice, notify] = useState('');
  const [error, fail] = useState('');
  const [revision, reload] = useState(0);
  const read = api?.read;
  useEffect(() => {
    if (!read) return;
    const controller = new AbortController();
    void read<Settings>('organization/info', controller.signal)
      .then((row) => {
        if (controller.signal.aborted) return;
        const data = { ...defaults, ...Object.fromEntries(Object.entries(row).filter(([, v]) => v != null)) };
        setSaved(data);
        set(data);
        setCustom(!!data.watermark.custom);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail('无法读取配置');
      });
    return () => controller.abort();
  }, [read, revision]);
  const {
    watermark: wm,
    watermarkEnabled,
    memberSecurity: security,
    mailSubject,
    mailSenderName,
    notificationMailEnabled,
    smsBindingEnabled: binding,
    smsNotificationsEnabled: notifications,
    smsEndpoint: endpoint,
  } = draft;
  const dirty = !!saved && (!!token || JSON.stringify(saved) !== JSON.stringify(draft));
  useEffect(() => {
    if (dirty) {
      markDirty?.(true);
      return () => markDirty?.(false);
    }
  }, [dirty, markDirty]);
  function patch(value: Partial<Settings>) {
    set({ ...draft, ...value });
    notify('');
    fail('');
  }
  function mark(value: Partial<Watermark>) {
    patch({ watermark: { ...wm, ...value } });
  }
  const preview = watermarkText(wm, actorName || '当前成员', actorEmail || 'member@example.com');
  const needsToken = !saved?.smsTokenConfigured || saved.smsEndpoint !== endpoint;
  const invalid =
    page === 'watermark' && watermarkEnabled && (!preview || (custom && !wm.custom.trim()))
      ? '请选择水印内容并填写已勾选的自定义内容。'
      : page === 'mail' &&
          notificationMailEnabled &&
          [mailSubject, mailSenderName].some((v) => !v.trim() || /[<>]/.test(v))
        ? '主题和发件人名称不能为空或包含尖括号。'
        : page === 'member-security' &&
            security.idleMinutes &&
            security.durationHours &&
            security.idleMinutes > security.durationHours * 60
          ? '空闲超时时间不能超过会话持续时间。'
          : '';
  async function save(toggle?: boolean) {
    if (!saved || busy || (toggle === undefined && (!dirty || invalid))) return;
    setBusy(true);
    fail('');
    try {
      let next = draft;
      if (page === 'sms') {
        await api?.write(
          'organization/sms',
          binding ? { binding, notifications, endpoint, ...(token ? { token } : {}) } : { binding },
          'PUT',
        );
        next = binding ? { ...draft, smsTokenConfigured: true } : { ...saved, smsBindingEnabled: false };
        setToken('');
      } else {
        if (toggle !== undefined) next = { ...saved, notificationMailEnabled: toggle };
        else if (page === 'mail')
          next = { ...draft, mailSubject: mailSubject.trim(), mailSenderName: mailSenderName.trim() };
        else if (page === 'watermark')
          next = { ...draft, watermark: watermarkEnabled ? { ...wm, custom: wm.custom.trim() } : saved.watermark };
        const fields =
          page === 'watermark'
            ? { watermarkEnabled, watermark: next.watermark }
            : page === 'member-security'
              ? { memberSecurity: security, memberPatDays: draft.memberPatDays }
              : toggle !== undefined
                ? { notificationMailEnabled: toggle }
                : { mailSubject: next.mailSubject, mailSenderName: next.mailSenderName };
        await api?.write('organization', fields, 'PATCH');
      }
      setSaved(next);
      set(next);
      setCustom(!!next.watermark.custom);
      open('');
      notify(!api ? '预览模式，仅在当前页面生效' : page === 'sms' ? '短信设置已保存，尚未接通发送服务' : '设置已更新');
      if (page === 'watermark' || page === 'member-security') await api?.refreshScopes?.();
    } catch (e) {
      fail(e instanceof Error ? e.message : '保存失败，请重试');
    } finally {
      setBusy(false);
    }
  }
  const submit = (
    <Button type="submit" variant="primary" size="sm" disabled={!dirty || busy || !!invalid}>
      {page === 'sms' ? '保存' : '更新'}
    </Button>
  );
  const help = page === 'member-security';
  return (
    <form
      className="org-settings org-preferences os-form"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <h2>{titles[page]}</h2>
      <div className="org-hint">
        <Info size={17} />
        <span>
          {hints[page]}
          {help && (
            <button type="button" onClick={() => open('安全设置帮助')}>
              查看帮助手册 <ExternalLink size={14} />
            </button>
          )}
        </span>
      </div>
      {!saved ? (
        error ? (
          <Button
            onClick={() => {
              fail('');
              reload((v) => v + 1);
            }}
          >
            重试
          </Button>
        ) : (
          <p role="status">正在加载…</p>
        )
      ) : (
        <fieldset disabled={busy}>
          {help && (
            <SecurityTabs
              data={security}
              change={(v) => patch({ memberSecurity: { ...security, ...v } })}
              pat={draft.memberPatDays}
              maxPat={draft.maxPatDays}
              changePat={(memberPatDays) => patch({ memberPatDays })}
            />
          )}
          {page === 'watermark' && (
            <>
              <SettingSwitch
                title="开启安全水印"
                value={watermarkEnabled}
                onChange={(watermarkEnabled) => patch({ watermarkEnabled })}
              />
              {watermarkEnabled && (
                <div className="os-watermark">
                  <div>
                    <b className="os-required">内容设置</b>
                    <div className="os-choice">
                      {(
                        [
                          ['用户名', 'name'],
                          ['邮箱', 'email'],
                        ] as const
                      ).map(([label, key]) => (
                        <label key={key}>
                          <input
                            type="checkbox"
                            checked={wm[key]}
                            onChange={(e) => mark({ [key]: e.target.checked })}
                          />
                          {label}
                        </label>
                      ))}
                      <label>
                        <input
                          type="checkbox"
                          checked={custom}
                          onChange={(e) => {
                            setCustom(e.target.checked);
                            if (!e.target.checked) mark({ custom: '' });
                          }}
                        />
                        自定义内容
                      </label>
                    </div>
                    {custom && (
                      <input
                        aria-label="自定义水印"
                        required
                        maxLength={64}
                        value={wm.custom}
                        onChange={(e) => mark({ custom: e.target.value })}
                      />
                    )}
                    <section>
                      <b>不透明度设置</b>
                      <label className="os-slider">
                        <input
                          aria-label="不透明度"
                          type="range"
                          min={1}
                          max={100}
                          value={wm.opacity}
                          onChange={(e) => mark({ opacity: +e.target.value })}
                        />
                        {wm.opacity}%
                      </label>
                    </section>
                    {submit}
                  </div>
                  <div>
                    <b>预览</b>
                    <div className="os-mark-preview">
                      {Array.from({ length: 4 }, (_, n) => (
                        <span style={{ opacity: wm.opacity / 100 }} key={n}>
                          {preview}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
          {page === 'mail' && (
            <>
              <SettingSwitch
                title="邮件通知服务"
                value={notificationMailEnabled}
                onChange={(v) => (v ? void save(true) : open('关闭邮件通知服务'))}
              />
              {notificationMailEnabled && (
                <section>
                  <h3>设置邮件模板</h3>
                  <p>邮件模板用于设置系统发送邮件时，显示的主题、发件人名称等信息。</p>
                  <div className="os-mail">
                    <div>
                      {(
                        [
                          ['主题', 'mailSubject'],
                          ['发件人名称', 'mailSenderName'],
                        ] as const
                      ).map(([label, key]) => (
                        <label key={key}>
                          <span className="os-required">{label}</span>
                          <span className="os-field field-frame">
                            <input
                              aria-label={label}
                              required
                              maxLength={32}
                              value={draft[key]}
                              onChange={(e) => patch({ [key]: e.target.value })}
                            />
                            <small>{draft[key].length}/32</small>
                          </span>
                        </label>
                      ))}
                    </div>
                    <MailPreview subject={mailSubject} sender={mailSenderName} />
                  </div>
                </section>
              )}
            </>
          )}
          {page === 'sms' && (
            <>
              <h3>手机号绑定服务</h3>
              <p>接入服务后，成员可在个人中心绑定通知手机号。</p>
              <Choice
                title="手机号绑定服务"
                value={binding}
                onChange={(v) => {
                  patch(v ? { smsBindingEnabled: true } : { ...saved, smsBindingEnabled: false });
                  setToken('');
                }}
              />
              {binding && (
                <>
                  <section>
                    <h3>短信渠道配置</h3>
                    <p>
                      配置短信服务接口地址。
                      <button type="button" className="os-link" onClick={() => open('短信服务接口定义')}>
                        短信服务接口定义 <ExternalLink size={14} />
                      </button>
                    </p>
                    <label className="os-sms">
                      <span className="os-required">URL</span>
                      <input
                        required
                        type="url"
                        maxLength={1024}
                        placeholder="例：https://sms.example.com/SendSms"
                        value={endpoint}
                        onChange={(e) => patch({ smsEndpoint: e.target.value })}
                      />
                    </label>
                    <label className="os-sms">
                      <span className="os-required">Token</span>
                      <input
                        required={needsToken}
                        autoComplete="new-password"
                        type="password"
                        maxLength={2048}
                        placeholder={needsToken ? '请输入接口令牌' : '已配置，留空保持不变'}
                        value={token}
                        onChange={(e) => {
                          setToken(e.target.value);
                          notify('');
                          fail('');
                        }}
                      />
                    </label>
                  </section>
                  <section>
                    <h3>短信通知服务</h3>
                    <p>用于配置是否将工作项变更等系统通知发送至指定成员的手机。</p>
                    <Choice
                      title="短信通知服务"
                      value={notifications}
                      onChange={(smsNotificationsEnabled) => patch({ smsNotificationsEnabled })}
                    />
                  </section>
                </>
              )}
            </>
          )}
          {!(page === 'watermark' && watermarkEnabled) && !(page === 'mail' && !notificationMailEnabled) && submit}
        </fieldset>
      )}
      {notice && <p role="status">{notice}</p>}
      {(error || invalid) && <p role="alert">{error || invalid}</p>}
      {dialog === '关闭邮件通知服务' ? (
        <ConfirmDialog
          title={dialog}
          confirmLabel="确定"
          closeDisabled={busy}
          onClose={() => open('')}
          onConfirm={() => void save(false)}
        >
          关闭后将停止发送工作通知邮件，邀请和必要的安全邮件仍会发送。重新开启后会恢复上次保存的配置。确定关闭邮件通知服务？
          {error && <p role="alert">{error}</p>}
        </ConfirmDialog>
      ) : (
        dialog && (
          <Dialog title={dialog} onClose={() => open('')}>
            {help
              ? '密码有效期和两步验证需由身份服务执行。会话时限在刷新组织权限后生效。个人访问令牌有效期仅影响新签发的令牌。'
              : '填写 HTTP 或 HTTPS 服务地址，不支持用户名、密码、查询参数或锚点。令牌单独加密保存，修改地址需重新填写令牌。'}
          </Dialog>
        )
      )}
    </form>
  );
}
