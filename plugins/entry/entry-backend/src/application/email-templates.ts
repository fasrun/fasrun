// Deliberately allow only typed counts, a public identifier and application-issued links.
// Notification summaries, titles, log output and third-party input are never rendered.
const messages = {
  todo_approval_urgent: ['请核对评审或合并请求', '請核對評審或合併請求', 'Review or merge approval requested'],
  work_clarification_urgent: ['工作等待你补充说明', '工作等待你補充說明', 'A work item needs clarification'],
  todo_escalation_l1_l2: ['待办超时升级', '待辦逾時升級', 'Overdue decision escalated'],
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
  work_clarification_urgent: ['回复澄清', '回覆澄清', 'Reply to question'],
  todo_escalation_l1_l2: ['接管或重新指派', '接管或重新指派', 'Review escalation'],
  budget_hard_limit_release: ['审批放行请求', '審批放行請求', 'Review budget request'],
  daily_workbench_digest: ['打开工作台总览', '開啟工作台總覽', 'View workbench'],
  member_welcome_invite: ['进入 Fasrun 工作空间', '進入 Fasrun 工作空間', 'Enter your workspace'],
  node_health_cert_alert: ['查看节点详情', '查看節點詳情', 'Check node health'],
  security_pat_account_alert: ['检查安全与令牌设置', '檢查安全與權杖設定', 'Review access tokens'],
  platform_smtp_test: ['查看发信设置', '查看發信設定', 'View mail configuration'],
};
export type MailScenario = keyof typeof messages;
export const mandatoryMail = (scenario: MailScenario) =>
  ['security_pat_account_alert', 'todo_escalation_l1_l2', 'platform_smtp_test', 'member_welcome_invite'].includes(
    scenario,
  );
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
export function renderEmail(input: {
  scenario: MailScenario;
  locale: 'zh-CN' | 'zh-TW' | 'en';
  link: string;
  settingsUrl: string;
  unsubscribeUrl: string;
  count?: number;
  mandatory?: boolean | undefined;
  deadline?: string | undefined;
  at?: string | undefined;
  reference?: string | undefined;
  level?: number;
}) {
  const i = input.locale === 'en' ? 2 : input.locale === 'zh-TW' ? 1 : 0;
  const title = messages[input.scenario][i]!;
  const link = url(input.link);
  const required = input.mandatory || mandatoryMail(input.scenario);
  const detail = [
    required ? ['强制通知', '強制通知', 'Required notice'][i] : null,
    input.scenario === 'todo_escalation_l1_l2' ? (input.level === 2 ? 'L2' : 'L1') : null,
    input.reference && /^(WRK|TOD|NOD)-[\d-]{1,20}$/.test(input.reference) ? input.reference : null,
    input.at && Number.isFinite(Date.parse(input.at))
      ? new Date(input.at).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
      : null,
    input.deadline && Number.isFinite(Date.parse(input.deadline))
      ? (input.scenario === 'node_health_cert_alert'
          ? ['证书到期', '憑證到期', 'Certificate expiry'][i]
          : ['截止', '截止', 'Due'][i]) +
        ' ' +
        new Date(input.deadline).toISOString().slice(0, 16).replace('T', ' ') +
        ' UTC'
      : null,
    Number.isInteger(input.count) ? ['共', '共', 'Items'][i] + ' ' + String(input.count) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const action = actions[input.scenario][i]!;
  const preference = ['通知偏好', '通知偏好', 'Notification preferences'][i]!;
  const help = ['为保护隐私，请登录后查看详情。', '為保護隱私，請登入後查看詳情。', 'Sign in to view private details.'][
    i
  ]!;
  const headers: Record<string, string> = {};
  if (!required) {
    headers['List-Unsubscribe'] = `<${url(input.unsubscribeUrl)}>`;
    headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
  }
  const settings = url(input.settingsUrl);
  const text = [title, detail, help, action + ' ' + link, required ? '' : preference + ' ' + settings]
    .filter(Boolean)
    .join('\n\n');
  const html = `<!doctype html><html lang="${escape(input.locale)}"><head><meta charset="utf-8"><meta name="color-scheme" content="light dark"><style>@media (prefers-color-scheme: dark){.canvas{background:#101827!important}.card{background:#1e293b!important;color:#f1f5f9!important}.secondary{color:#b6ccfa!important}}</style></head>
<body style="margin:0"><div style="display:none;max-height:0;overflow:hidden">${escape(title)} · ${escape(detail)}</div><table role="presentation" width="100%" class="canvas" style="background:#f1f5f9"><tr><td align="center" style="padding:32px 12px"><table role="presentation" width="100%" class="card" style="max-width:560px;background:white;color:#172033;border-radius:16px;font:16px/1.6 Arial,sans-serif"><tr><td style="padding:32px"><b class="secondary" style="color:#235ac5">Fasrun</b><h1 style="font-size:22px">${escape(title)}</h1>${escape(detail)}<p>${escape(help)}</p><table role="presentation"><tr><td bgcolor="#1855c8" style="border-radius:8px;mso-padding-alt:12px 20px"><a href="${escape(link)}" style="display:inline-block;padding:12px 20px;color:#fff;text-decoration:none">${escape(action)}</a></td></tr></table>${required ? '' : `<p><a class="secondary" style="color:#235ac5" href="${escape(settings)}">${escape(preference)}</a></p>`}</td></tr></table></td></tr></table></body></html>`;
  return { html, text, subject: 'Fasrun · ' + title, headers };
}
