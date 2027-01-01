// Only controlled metadata, the organization display name and application-issued links belong in mail.
// Notification summaries, titles, log output and third-party input are never rendered.
const messages = {
  identity_role_changed: ['你的角色权限已变更', '你的角色權限已變更', 'Your roles and permissions have changed'],
  todo_approval_urgent: ['请核对评审或合并请求', '請核對評審或合併請求', 'Review or merge approval requested'],
  work_needs_human_urgent: [
    '工作执行异常，需人工介入',
    '工作執行異常，需人工介入',
    'Work execution failed. Manual intervention required',
  ],
  work_clarification_urgent: ['工作等待你补充说明', '工作等待你補充說明', 'A work item needs clarification'],
  todo_escalation_l1_l2: ['待办超时升级', '待辦逾時升級', 'Overdue decision escalated'],
  budget_usage_warning: [
    '预算使用预警，请关注消耗趋势',
    '預算使用預警，請關注消耗趨勢',
    'Budget warning. Review spending trends',
  ],
  budget_hard_limit_release: [
    '已达预算硬上限，请核查放行申请',
    '已達預算硬上限，請核查放行申請',
    'Budget hard limit reached. Review the release request',
  ],
  daily_workbench_digest: ['工作台动态摘要', '工作台動態摘要', 'Your workbench digest'],
  member_welcome_invite: [
    '欢迎加入 Fasrun，请完成启航设置',
    '歡迎加入 Fasrun，請完成啟航設定',
    'Welcome to Fasrun. Complete your setup',
  ],
  node_health_cert_alert: [
    '请检查离线节点或即将到期的节点证书',
    '請檢查離線節點或即將到期的節點憑證',
    'Check offline nodes or expiring node certificates',
  ],
  security_pat_account_alert: [
    '账户安全提醒，请检查访问令牌有效期',
    '帳戶安全提醒，請檢查存取權杖有效期',
    'Account security alert. Check token expiry',
  ],
  platform_smtp_test: ['发信通道测试，请核对投递结果', '發信通道測試，請核對投遞結果', 'Outgoing mail delivery test'],
};
const actions = {
  todo_approval_urgent: ['前往工作台评审', '前往工作台評審', 'Review request'],
  identity_role_changed: ['查看我的权限', '查看我的權限', 'View my permissions'],
  work_needs_human_urgent: ['前往工作台处理', '前往工作台處理', 'Resolve in workbench'],
  work_clarification_urgent: ['回复澄清', '回覆澄清', 'Reply to question'],
  todo_escalation_l1_l2: ['接管或重新指派', '接管或重新指派', 'Review escalation'],
  budget_usage_warning: ['查看预算使用', '查看預算使用', 'View budget usage'],
  budget_hard_limit_release: ['审批放行请求', '審批放行請求', 'Review budget request'],
  daily_workbench_digest: ['打开工作台总览', '開啟工作台總覽', 'View workbench'],
  member_welcome_invite: ['进入 Fasrun 工作空间', '進入 Fasrun 工作空間', 'Enter your workspace'],
  node_health_cert_alert: ['查看节点详情', '查看節點詳情', 'Check node health'],
  security_pat_account_alert: ['检查安全与令牌设置', '檢查安全與權杖設定', 'Review access tokens'],
  platform_smtp_test: ['查看发信设置', '查看發信設定', 'View mail configuration'],
};
export type MailScenario = keyof typeof messages;
export const notificationScenarios = (Object.keys(messages) as MailScenario[]).filter(
  (k) => k !== 'platform_smtp_test',
);
export const notificationVariables = ['title', 'organization', 'reference', 'count', 'scenario'] as const;
export type NotificationOverride = { subjectTemplate: string; bodyTemplate: string };
export function renderNotificationTemplate(
  template: string,
  vars: Record<string, string | number>,
  { htmlEscape }: { htmlEscape: boolean },
) {
  const rendered = template.replace(/\{\{([A-Za-z][A-Za-z0-9_]*)\}\}/g, (raw: string, key: string) =>
    notificationVariables.some((k) => k === key) && Object.hasOwn(vars, key) ? String(vars[key]).slice(0, 240) : raw,
  );
  return htmlEscape ? escape(rendered) : rendered;
}
export function renderOverride(
  template: NotificationOverride,
  vars: Record<string, string | number>,
  htmlEscape = false,
) {
  const body = renderNotificationTemplate(template.bodyTemplate, vars, { htmlEscape: false }).slice(0, 8000);
  return {
    subject: renderNotificationTemplate(template.subjectTemplate, vars, { htmlEscape: false })
      .replace(/[\r\n]+/g, ' ')
      .slice(0, 240),
    body,
    ...(htmlEscape ? { htmlBody: escape(body) } : {}),
  };
}
export function notificationDefaults(scenario: MailScenario, locale: string, channel: string) {
  const i = locale === 'en' ? 2 : locale === 'zh-TW' ? 1 : 0;
  return {
    subjectTemplate: channel === 'email' ? 'Fasrun · ' + messages[scenario][i] : '{{title}}',
    bodyTemplate: channel === 'email' ? messages[scenario][i]! : '{{title}}',
  };
}
export const mandatoryMail = (scenario: MailScenario) =>
  [
    'budget_usage_warning',
    'budget_hard_limit_release',
    'security_pat_account_alert',
    'todo_escalation_l1_l2',
    'platform_smtp_test',
    'member_welcome_invite',
  ].includes(scenario);
function escape(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
function url(value: string) {
  const u = new URL(value);
  if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password || value.length > 2048)
    throw new Error('Mail configuration invalid');
  return u.href;
}
const channels = {
  'SMTP · TLS': ['SMTP · TLS', 'SMTP · TLS', 'SMTP · TLS'],
  'SMTP · STARTTLS': ['SMTP · STARTTLS', 'SMTP · STARTTLS', 'SMTP · STARTTLS'],
  'SMTP · 匿名中继': ['SMTP · 匿名中继', 'SMTP · 匿名中繼', 'SMTP · Anonymous relay'],
  'HTTP 邮件网关': ['HTTP 邮件网关', 'HTTP 郵件閘道', 'HTTP mail gateway'],
};

function mailDateFormat(locale: string, timeZone?: string) {
  const options: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'short',
  };
  if (timeZone && /^[a-z]/i.test(timeZone)) {
    try {
      return new Intl.DateTimeFormat(locale, { ...options, timeZone });
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
    }
  }
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' });
}

export function renderEmail(input: {
  override?: NotificationOverride | undefined;
  scenario: MailScenario;
  locale: 'zh-CN' | 'zh-TW' | 'en';
  link: string;
  settingsUrl: string;
  unsubscribeUrl: string;
  organizationName?: string | undefined;
  timeZone?: string | undefined;
  channel?: keyof typeof channels | undefined;
  count?: number;
  mandatory?: boolean | undefined;
  deadline?: string | undefined;
  at?: string | undefined;
  reference?: string | undefined;
  level?: number;
}) {
  const i = input.locale === 'en' ? 2 : input.locale === 'zh-TW' ? 1 : 0;
  const standard = messages[input.scenario][i]!;
  const custom =
    input.override &&
    renderOverride(input.override, {
      title: standard,
      scenario: input.scenario,
      organization: input.organizationName ?? '',
      reference: input.reference ?? '',
      count: input.count ?? 1,
    });
  const title = custom?.body.trim() || standard;
  const link = url(input.link);
  const required = input.mandatory || mandatoryMail(input.scenario);
  const t = (cn: string, tw: string, en: string) => (i === 0 ? cn : i === 1 ? tw : en);
  const test = input.scenario === 'platform_smtp_test';
  const business = !test && input.scenario !== 'member_welcome_invite';
  const type = test
    ? t('发信通道测试', '發信通道測試', 'Mail delivery test')
    : required
      ? t('系统通知', '系統通知', 'System notification')
      : t('工作通知', '工作通知', 'Work notification');
  const rows: [string, string][] = [[t('通知类型', '通知類型', 'Notification type'), type]];
  if (custom && required) rows.push([type, standard]);
  if (input.reference && /^(WRK|TOD|NOD)-(?=[\d-]{1,20}$)\d+(?:-\d+)*$/.test(input.reference)) {
    const label = input.reference.startsWith('NOD-')
      ? t('节点编号', '節點編號', 'Node ID')
      : t('工作编号', '工作編號', 'Work ID');
    rows.push([label, input.reference]);
  }
  const org = input.organizationName?.replace(/\s+/g, ' ').trim();
  if (org) rows.push([t('所属组织', '所屬組織', 'Organization'), Array.from(org).slice(0, 80).join('')]);
  if (test && input.channel && Object.hasOwn(channels, input.channel)) {
    rows.push([t('发信通道', '發信通道', 'Mail channel'), channels[input.channel][i]!]);
  }
  if (business && input.count !== undefined && Number.isSafeInteger(input.count) && input.count > 0)
    rows.push([t('数量', '數量', 'Items'), String(input.count)]);
  if (input.scenario === 'todo_escalation_l1_l2' && (input.level === 1 || input.level === 2))
    rows.push([t('升级级别', '升級等級', 'Escalation level'), 'L' + input.level]);
  const format = mailDateFormat(input.locale, input.timeZone);
  const deadline = Date.parse(input.deadline ?? '');
  if (business && Number.isFinite(deadline)) {
    const label =
      input.scenario === 'node_health_cert_alert'
        ? t('证书到期', '憑證到期', 'Certificate expiry')
        : t('截止时间', '截止時間', 'Due');
    rows.push([label, format.format(deadline)]);
  }
  const at = Date.parse(input.at ?? '');
  if (Number.isFinite(at)) rows.push([t('发送时间', '傳送時間', 'Sent'), format.format(at)]);
  const action = actions[input.scenario][i]!;
  const preference = t('管理通知偏好', '管理通知偏好', 'Manage notification preferences');
  const help = t(
    '为保护隐私，请登录后查看详情。',
    '為保護隱私，請登入後查看詳情。',
    'Sign in to view private details.',
  );
  const headers: Record<string, string> = {};
  if (!required) {
    headers['List-Unsubscribe'] = `<${url(input.unsubscribeUrl)}>`;
    headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
  }
  const settings = url(input.settingsUrl);
  const detail = rows.map(([label, value]) => label + (i === 2 ? ': ' : '：') + value).join('\n');
  const text = [title, detail, help, action + ' ' + link, required ? '' : preference + ' ' + settings]
    .filter(Boolean)
    .join('\n\n');
  const table = 'role="presentation" border="0" cellpadding="0" cellspacing="0"';
  const detailsHtml = rows
    .map(
      ([label, value]) => `
    <tr>
      <td class="muted" valign="top" width="32%" style="padding:4px 10px 4px 0;color:#68696b">${escape(label)}</td>
      <td class="ink" valign="top" style="padding:4px 0;color:#2d2d2e;word-break:break-word;overflow-wrap:anywhere">${escape(value)}</td>
    </tr>`,
    )
    .join('');
  const html = `<!doctype html>
<html lang="${escape(input.locale)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<style>
@media (prefers-color-scheme: dark) {
  .canvas{background:#101827!important}
  .card{background:#1e293b!important}
  .ink{color:#f1f5f9!important;border-color:#475569!important}
  .note{background:#293649!important}
  .muted{color:#cbd5e1!important}
  .preference{color:#9dc1ff!important}
}
</style>
</head>
<body style="margin:0;padding:0">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${escape(title)}</div>
<table ${table} class="canvas" width="100%" bgcolor="#f6f7f9" style="background:#f6f7f9">
<tr><td align="center" style="padding:28px 12px">
<!--[if mso]><table role="presentation" width="410" align="center"><tr><td><![endif]-->
<table ${table} class="card" width="100%" bgcolor="#ffffff" style="max-width:410px;background:#ffffff;box-shadow:0 1px 5px rgba(15,23,42,0.10);font-family:Arial,'PingFang SC','Microsoft YaHei',sans-serif">
  <tr><td align="center" bgcolor="#1855c8" style="background:#1855c8;padding:21px 0">
    <table ${table} align="center"><tr>
      <td width="36" height="36" align="center" bgcolor="#205bd5" style="background:#205bd5;color:#fff;border:1px solid #749dec;border-radius:9px;font:italic bold 28px/36px Arial,sans-serif">F</td>
      <td style="padding-left:8px;font:bold 32px/38px Arial,sans-serif;color:#ffffff">Fasrun</td>
    </tr></table>
  </td></tr>
  <tr><td style="padding:22px 28px 18px">
    <h1 class="ink" style="margin:0 0 16px;padding-bottom:18px;border-bottom:1px solid #e1e4ea;font-size:20px;line-height:28px;color:#2d2d2e">${escape(title)}</h1>
    <table ${table} width="100%" style="table-layout:fixed;font-size:14px;line-height:22px">${detailsHtml}
    </table>
  </td></tr>
  <tr><td class="note muted" bgcolor="#f1f4f8" style="padding:10px 28px;background:#f1f4f8;font-size:13px;line-height:20px;color:#68696b">${escape(help)}</td></tr>
  <tr><td align="center" style="padding:24px">
    <table ${table} align="center"><tr>
      <td align="center" bgcolor="#1855c8" style="background:#1855c8;border-radius:3px;mso-padding-alt:11px 26px">
        <a href="${escape(link)}" style="display:inline-block;padding:11px 26px;font-size:15px;line-height:22px;font-weight:bold;color:#ffffff;text-decoration:none">${escape(action)}</a>
      </td>
    </tr></table>
  </td></tr>
  ${required ? '' : `<tr><td align="center" style="padding:0 24px 22px"><a class="preference" href="${escape(settings)}" style="color:#1855c8;font-size:13px;line-height:20px">${escape(preference)}</a></td></tr>`}
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`;
  return { html, text, subject: custom?.subject.trim() || 'Fasrun · ' + standard, headers };
}
