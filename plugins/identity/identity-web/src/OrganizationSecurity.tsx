import sheet from './OrganizationSecurity.module.css';
import {
  SettingRow,
  Stack,
  Radio,
  Checkbox,
  ConfigSkeleton,
  Button,
  CircleHelp,
  Dialog,
  Info,
  Input,
  Select,
  Slider,
  ExternalLink,
  ChevronDown,
} from '@fasrun/ui';
import { useEffect, useState } from 'react';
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
  sms: '手机号与短信服务设置',
};
const hints = {
  'member-security': '管理成员的登录密码规则、会话状态、两步验证等安全设置，保障数据安全。',
  watermark: '开启安全水印后，工作台和配置页面会显示指定内容，便于追溯截图来源。',
  sms: '用于配置手机号和短信通知服务。当前仅保存渠道设置，尚未接入手机号绑定服务，不会发送短信。',
};
export function SettingSwitch({
  title,
  hint,
  value,
  onChange,
  disabled = false,
}: {
  title: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <h3 className="os-switch">
      {title}
      {hint && (
        <span aria-label={hint} title={hint} role="img">
          <CircleHelp size={15} />
        </span>
      )}
      <Button
        variant="rimless"
        embedded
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
          <Radio labelled name={title} checked={value === (index === 0)} onChange={() => onChange(index === 0)} />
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
          <Input
            variant="embedded"
            aria-label={title + '数值'}
            type="number"
            min={1}
            max={Math.floor(max / multiplier)}
            required
            value={Number.isFinite(value) ? value / multiplier : ''}
            onChange={(e) =>
              onChange(
                e.target.value === '' || !Number.isInteger(+e.target.value) ? NaN : Number(e.target.value) * multiplier,
              )
            }
          />
          {unit === '天' ? (
            <span className="os-duration-unit">天</span>
          ) : (
            <Select
              aria-label={title + '单位'}
              value={String(multiplier)}
              onValueChange={(v) => {
                setUnit(+v);
                onChange(Math.max(1, Math.min(Math.floor(max / +v), Math.round(value / +v) || 1)) * Number(v));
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
  oidc,
  providers,
}: {
  oidc: boolean;
  providers: string[];
  data: MemberSecurity;
  change: (value: Partial<MemberSecurity>) => void;
  pat: number | null;
  maxPat: number;
  changePat: (v: number | null) => void;
}) {
  const initial = () => new URLSearchParams(location.search).get('tab') ?? 'auth';
  const [tab, select] = useState(initial);
  useEffect(() => {
    const sync = () => select(initial());
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  const current = ['session', 'info'].includes(tab) ? tab : 'auth';
  return (
    <>
      <div className="os-tabs" data-fasrun-page-tabs="" role="tablist" aria-label="安全设置">
        {Object.entries({ auth: '登录与认证', session: '会话设置', info: '信息安全' }).map(([id, label]) => (
          <Button
            variant="rimless"
            embedded
            key={id}
            type="button"
            role="tab"
            aria-selected={id === current}
            onClick={() => {
              const url = new URL(location.href);
              url.searchParams.set('tab', id);
              history.replaceState(history.state, '', url);
              select(id);
            }}
          >
            {label}
          </Button>
        ))}
      </div>
      {current === 'auth' && (
        <section className="org-hint">
          <div>
            <h3>身份认证策略</h3>
            <p>
              OIDC {oidc ? '已配置' : '未配置'} 账号集成{' '}
              {providers.map((p) => (p === 'feishu' ? '飞书' : p === 'slack' ? 'Slack' : p)).join('、') || '未配置'}
            </p>
            密码有效期和两步验证（MFA）由实际登录使用的身份提供商（Keycloak、飞书或
            Slack）统一执行。请在对应身份提供商中配置强制策略。
          </div>
        </section>
      )}
      {current === 'session' && (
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
            description="实际会话时长取本设置与平台会话硬上限的较小值。"
            value={data.durationHours}
            unit="小时"
            base={2160}
            max={8760}
            onChange={(durationHours) => change({ durationHours })}
          />
        </>
      )}
      {current === 'info' && (
        <>
          <Stack gap="4">
            <SettingRow
              title="成员邮箱可见性"
              description="开启脱敏后，组织和团队成员目录及搜索结果仅显示他人的邮箱域名，管理员同样适用。"
            >
              <Choice
                title="成员邮箱可见性"
                value={!data.maskEmail}
                onChange={(v) => change({ maskEmail: !v })}
                choices={['公开', '脱敏（email@example.com 显示为 ***@example.com）']}
              />
            </SettingRow>
            <SettingRow title="获取成员方式" description="设置成员选择器中获取成员列表的方式。">
              <Choice
                title="获取成员方式"
                value={data.searchOnly}
                onChange={(searchOnly) => change({ searchOnly })}
                choices={['受限，仅能通过搜索获取成员', '不受限']}
              />
            </SettingRow>
          </Stack>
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
const defaults = {
  oidcConfigured: false,
  accountBindings: [] as string[],
  memberPatDays: null as number | null,
  maxPatDays: 90,
  memberSecurity: defaultMemberSecurity,
  watermarkEnabled: false,
  watermark: defaultWatermark,
  timezone: 'Asia/Shanghai',
  smsBindingEnabled: false,
  smsNotificationsEnabled: false,
  smsEndpoint: '',
  smsTokenConfigured: false,
};
import { configError } from './ScopeInfoPage.js';
type Settings = typeof defaults & { version?: number };
export function OrganizationSecurity({
  page,
  api,
  markDirty,
  actorName,
  actorEmail,
}: OrganizationInfoProps & { page: keyof typeof titles }) {
  const [saved, setSaved] = useState<Settings | undefined>(api ? undefined : defaults);
  const [draft, set] = useState<Settings>(defaults);
  const [resetKey, resetForm] = useState(0);
  const [touched, touch] = useState(false);
  const [custom, setCustom] = useState(false);
  const [more, expand] = useState(false);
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
        data.watermark = {
          ...defaultWatermark,
          ...row.watermark,
          opacity: Math.min(50, row.watermark?.opacity ?? defaultWatermark.opacity),
        };
        data.memberSecurity = { ...defaultMemberSecurity, ...row.memberSecurity };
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
    smsBindingEnabled: binding,
    smsNotificationsEnabled: notifications,
    smsEndpoint: endpoint,
  } = draft;
  const dirty =
    !!saved &&
    ((page === 'member-security' &&
      [security.idleMinutes, security.durationHours, draft.memberPatDays].some((v) => Number.isNaN(v))) ||
      !!token ||
      JSON.stringify(saved) !== JSON.stringify(draft));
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
  const preview = watermarkText(
    wm,
    actorName || '当前成员',
    actorEmail || 'member@example.com',
    new Date().toLocaleString('sv-SE', { timeZone: draft.timezone }).slice(0, 16),
  );
  const needsToken = !saved?.smsTokenConfigured || saved.smsEndpoint !== endpoint;
  const badDuration = (
    [
      ['空闲超时时间', security.idleMinutes, 525600, '分钟'],
      ['会话持续时间', security.durationHours, 8760, '小时'],
      ['个人访问令牌最长有效期', draft.memberPatDays, draft.maxPatDays, '天'],
    ] as const
  ).find(([, v, max]) => v !== null && (!Number.isInteger(v) || v < 1 || v > max));
  const invalid =
    page === 'member-security' && badDuration
      ? badDuration[0] + '须为 1 至 ' + badDuration[2] + ' ' + badDuration[3] + '的整数'
      : page === 'watermark' && watermarkEnabled && (!preview || (custom && !wm.custom.trim()))
        ? '请选择水印内容并填写已勾选的自定义内容。'
        : page === 'member-security' &&
            security.idleMinutes &&
            security.durationHours &&
            security.idleMinutes > security.durationHours * 60
          ? '空闲超时时间不能超过会话持续时间。'
          : '';
  async function save() {
    if (!saved || busy || !dirty || invalid) return;
    setBusy(true);
    fail('');
    try {
      let next = draft;
      const guard = saved.version ? { expectedVersion: saved.version } : {};
      let response;
      if (page === 'sms') {
        response = await api?.write(
          'organization/sms',
          { ...guard, ...(binding ? { binding, notifications, endpoint, ...(token ? { token } : {}) } : { binding }) },
          'PUT',
        );
        next = binding ? { ...draft, smsTokenConfigured: true } : { ...saved, smsBindingEnabled: false };
        setToken('');
      } else {
        if (page === 'watermark')
          next = { ...draft, watermark: watermarkEnabled ? { ...wm, custom: wm.custom.trim() } : saved.watermark };
        const fields =
          page === 'watermark'
            ? { watermarkEnabled, watermark: next.watermark }
            : { memberSecurity: security, memberPatDays: draft.memberPatDays };
        response = await api?.write('organization', { ...fields, ...guard }, 'PATCH');
      }
      if (response?.version) next = { ...next, version: response.version };
      setSaved(next);
      set(next);
      setCustom(!!next.watermark.custom);
      open('');
      notify(!api ? '预览模式，仅在当前页面生效' : page === 'sms' ? '短信设置已保存，尚未接通发送服务' : '设置已更新');
      if (page === 'watermark' || page === 'member-security') await api?.refreshScopes?.();
    } catch (e) {
      open('');
      fail(configError(e, '保存失败，请重试'));
    } finally {
      setBusy(false);
    }
  }
  const submit = (
    <Button
      type="submit"
      variant="primary"
      size="sm"
      className={page === 'watermark' ? sheet['button'] : undefined}
      disabled={!dirty || busy || !!invalid}
    >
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
            <Button type="button" onClick={() => open('安全设置帮助')}>
              查看帮助手册 <ExternalLink size={14} />
            </Button>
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
          <ConfigSkeleton variant="form" heading={false} />
        )
      ) : (
        <fieldset disabled={busy}>
          {help && (
            <SecurityTabs
              key={resetKey}
              oidc={draft.oidcConfigured}
              providers={draft.accountBindings}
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
                    <Button
                      variant="rimless"
                      embedded
                      type="button"
                      className="os-required os-mark-content"
                      aria-expanded={more}
                      title="更多水印设置"
                      onClick={() => expand(!more)}
                    >
                      内容设置
                      <ChevronDown size={14} />
                    </Button>
                    <div className="os-choice">
                      {(
                        [
                          ['用户名', 'name'],
                          ['邮箱', 'email'],
                        ] as const
                      ).map(([label, key]) => (
                        <label key={key}>
                          <Checkbox
                            labelled

                            checked={!!wm[key]}
                            onChange={(e) => mark({ [key]: e.target.checked })}
                          />
                          {label}
                        </label>
                      ))}
                      {(more || wm.timestamp) && (
                        <label>
                          <Checkbox
                            labelled

                            checked={!!wm.timestamp}
                            onChange={(e) => mark({ timestamp: e.target.checked })}
                          />
                          当前时间（精确到分钟）
                        </label>
                      )}
                      <label>
                        <Checkbox
                          labelled

                          checked={custom}
                          onChange={(e) => {
                            touch(false);
                            setCustom(e.target.checked);
                            if (!e.target.checked) mark({ custom: '' });
                          }}
                        />
                        自定义内容
                      </label>
                    </div>
                    {custom && (
                      <Input
                        aria-label="自定义水印"
                        onBlur={() => touch(true)}
                        required
                        maxLength={64}
                        value={wm.custom}
                        onChange={(e) => mark({ custom: e.target.value })}
                      />
                    )}
                    <section>
                      <b>不透明度设置</b>
                      <div className="os-slider">
                        <Slider
                          aria-label="不透明度"
                          aria-valuetext={wm.opacity + '%'}
                          min={1}
                          max={50}
                          value={wm.opacity}
                          onValueChange={(opacity) => mark({ opacity })}
                        />
                        <span>{wm.opacity}%</span>
                      </div>
                      {more && <small>1% ~ 50%，推荐 6% ~ 15%</small>}
                      {wm.opacity > 25 && <p>过高不透明度可能影响页面阅读体验</p>}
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
                      <Button
                        variant="rimless"
                        embedded
                        type="button"
                        className="os-link"
                        onClick={() => open('短信服务接口定义')}
                      >
                        短信服务接口定义 <ExternalLink size={14} />
                      </Button>
                    </p>
                    <label className="os-sms">
                      <span className="os-required">URL</span>
                      <Input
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
                      <Input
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
          {page === 'watermark' ? (
            !watermarkEnabled && submit
          ) : help && dirty ? (
            <div className="os-mark-buttons">
              {submit}
              <Button
                size="sm"
                disabled={!dirty && !custom}
                onClick={() => {
                  resetForm((v) => v + 1);
                  set(saved);
                  setCustom(!!saved.watermark.custom);
                  touch(false);
                  fail('');
                  notify('');
                }}
              >
                重置
              </Button>
            </div>
          ) : help && !dirty ? null : (
            submit
          )}
        </fieldset>
      )}
      {notice && <p role="status">{notice}</p>}
      {(error || (invalid && (page !== 'watermark' || !custom || touched))) && (
        <p role="alert">
          {error || invalid}{' '}
          {error && saved && (
            <Button
              onClick={() => {
                fail('');
                setToken('');
                setSaved(undefined);
                reload((v) => v + 1);
              }}
            >
              重新加载
            </Button>
          )}
        </p>
      )}
      {dialog && (
        <Dialog title={dialog} onClose={() => open('')}>
          {help
            ? '密码有效期和两步验证需由身份服务执行。会话时限在刷新组织权限后生效。个人访问令牌有效期仅影响新签发的令牌。'
            : '填写 HTTP 或 HTTPS 服务地址，不支持用户名、密码、查询参数或锚点。令牌单独加密保存，修改地址需重新填写令牌。'}
        </Dialog>
      )}
    </form>
  );
}
