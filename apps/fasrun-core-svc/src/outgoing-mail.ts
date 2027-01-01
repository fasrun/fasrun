import { createHmac, timingSafeEqual } from 'node:crypto';
import { encryptSecretEnvelope, decryptSecretEnvelope, parseMasterKeyring } from '@fasrun/plugin-connect-backend';
import {
  sendMail,
  renderEmail,
  mandatoryMail,
  type MailScenario,
  type NotificationOverride,
} from '@fasrun/plugin-entry-backend';
import { normalizeNotificationEventType, type NotificationOutboxEntry } from '@fasrun/plugin-entry-common';
import type { readOrganizationMail } from '@fasrun/plugin-identity-backend';
import {
  organizationMailReady,
  type MemberOptions,
  type PlatformNotificationChannelsSettings,
} from '@fasrun/plugin-identity-common';
import { FasrunError, ErrorCodes } from '@fasrun/contracts-core';

export function describeNotification(payload: Record<string, unknown>): [MailScenario, string] {
  const topic = normalizeNotificationEventType(typeof payload['topic'] === 'string' ? payload['topic'] : '');
  if (payload['escalationLevel']) return ['todo_escalation_l1_l2', 'todo.due'];
  if (payload['topic'] === 'governance.budget') return ['budget_usage_warning', topic];
  if (topic === 'governance.budget') return ['budget_hard_limit_release', topic];
  if (topic === 'identity.role') return ['identity_role_changed', topic];
  if (topic === 'member.welcome') return ['member_welcome_invite', topic];
  if (topic === 'environment.node') return ['node_health_cert_alert', topic];
  if (topic === 'security.account') return ['security_pat_account_alert', topic];
  if (topic === 'todo.needs_human') return ['work_needs_human_urgent', topic];
  if (topic === 'todo.waiting_input') return ['work_clarification_urgent', topic];
  if (topic.startsWith('todo.')) return ['todo_approval_urgent', topic];
  return ['daily_workbench_digest', topic || 'work.digest'];
}

function testMailChannel(config: Parameters<typeof sendMail>[0]) {
  if (config.emailProvider === 'http_api') return 'HTTP 邮件网关';
  if (config.emailSmtpSecurity === 'none') return 'SMTP · 匿名中继';
  if (config.emailSmtpSecurity === 'tls') return 'SMTP · TLS';
  return 'SMTP · STARTTLS';
}

export function outgoingMail(options: {
  template?: (
    org: string,
    scenario: Exclude<MailScenario, 'platform_smtp_test'>,
    locale: 'zh-CN' | 'zh-TW' | 'en',
  ) => Promise<NotificationOverride | undefined>;
  key: string | undefined;
  portal: string | undefined;
  workKey: (org: string, id: string) => Promise<string | undefined>;
  preference: (
    org: string,
    member: string,
    topic: string,
  ) => Promise<{ mandatory: boolean; channels: readonly string[] } | undefined>;
  organization: (orgId: string) => ReturnType<typeof readOrganizationMail>;
  document: () => Promise<Readonly<Record<string, unknown>> | undefined>;
  member: (
    org: string,
    id: string,
  ) => Promise<
    | {
        email: string;
        mail?: MemberOptions['mail'];
      }
    | undefined
  >;
}) {
  const keyring = () => {
    if (!options.key) throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Mail encryption is not configured');
    return parseMasterKeyring(options.key);
  };
  function mac(value: string, key: Buffer) {
    return createHmac('sha256', key)
      .update('fasrun-mail-v1:' + value)
      .digest('base64url');
  }
  function signed(path: string, claims: Record<string, string>) {
    if (
      !options.portal ||
      (!/^https:\/\//i.test(options.portal) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/i.test(options.portal))
    )
      throw new Error('Mail configuration invalid');
    const body = Buffer.from(JSON.stringify({ ...claims, expires: Date.now() + 30 * 86400000 })).toString('base64url');
    const ring = keyring();
    return new URL(
      '/api/entry/v1/mail/' + path + '?token=' + body + '.' + mac(body, ring.keys.get(ring.activeKeyId)!),
      options.portal,
    ).href;
  }
  function verify(token: string, action: string) {
    const [body, sig, extra] = token.split('.');
    if (
      !body ||
      !sig ||
      extra !== undefined ||
      sig.length !== 43 ||
      !/^[a-zA-Z0-9_-]+$/.test(sig) ||
      ![...keyring().keys.values()].some((key) => timingSafeEqual(Buffer.from(mac(body, key)), Buffer.from(sig)))
    )
      return;
    const data = JSON.parse(Buffer.from(body, 'base64url').toString()) as {
      expires: number;
      action: string;
      org: string;
      member: string;
      topic: string;
      path: string;
    };
    return data.expires > Date.now() && data.action === action ? data : undefined;
  }
  const portalConfigured =
    !!options.portal &&
    (/^https:\/\//i.test(options.portal) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/i.test(options.portal));
  function ready(row: Awaited<ReturnType<typeof readOrganizationMail>>) {
    return (
      !!row && organizationMailReady(row.mailConfig, !!row.mailSecretEnvelope?.smtp, !!row.mailSecretEnvelope?.http)
    );
  }
  type MailRequest =
    | { kind: 'platform'; recipient: string }
    | { kind: 'test'; org: string; recipient: string; version: number }
    | { kind: 'invite'; org: string; recipient: string; path: string }
    | { kind: 'notification'; entry: NotificationOutboxEntry };
  async function deliver(request: MailRequest) {
    const entry = request.kind === 'notification' ? request.entry : undefined;
    const recipient = request.kind === 'notification' ? undefined : request.recipient;
    const invitePath = request.kind === 'invite' ? request.path : undefined;
    if (entry && entry.channel !== 'email') return 'skipped' as const;
    const row =
      request.kind === 'platform'
        ? undefined
        : await options.organization(request.kind === 'notification' ? request.entry.orgId : request.org);
    let config: Parameters<typeof sendMail>[0];
    let envelope: unknown;
    let subject: string | null = null;
    if (request.kind === 'platform') {
      const doc = await options.document();
      const platform = doc?.['notificationChannels'] as PlatformNotificationChannelsSettings | undefined;
      if (!platform?.emailEnabled) throw Error('Mail configuration invalid');
      config = platform;
      envelope = (doc?.['mailSecrets'] as Record<string, unknown> | undefined)?.[
        config.emailProvider === 'http_api' ? 'http' : 'smtp'
      ];
    } else {
      const cfg = row?.mailConfig;
      if (!row || !cfg || !ready(row) || !options.key || !portalConfigured) {
        if (entry) return 'skipped' as const;
        throw Error('当前组织尚未配置发信服务');
      }
      if (request.kind === 'test' && row.version !== request.version) throw Error('Mail configuration invalid');
      if (entry && !row.notificationMailEnabled) return 'skipped' as const;
      subject = row.mailSubject?.trim() || 'Fasrun通知';
      config = {
        emailProvider: cfg.provider,
        emailFromAddress: cfg.fromAddress,
        emailFromName: row.mailSenderName?.trim() || 'Fasrun',
        emailReplyTo: cfg.replyTo ?? null,
        emailSmtpHost: cfg.smtpHost ?? null,
        emailSmtpPort: cfg.smtpPort ?? 587,
        emailSmtpSecurity: cfg.smtpSecurity ?? 'starttls',
        emailSmtpUser: cfg.smtpUser?.trim() || null,
        emailHttpEndpointUrl: cfg.endpointUrl ?? null,
        emailHttpPreset: cfg.httpPreset ?? 'generic_webhook',
        emailHttpAuthHeader: cfg.httpAuthHeader ?? 'Authorization',
      };
      envelope = row.mailSecretEnvelope?.[cfg.provider === 'http_api' ? 'http' : 'smtp'];
    }
    const person = entry ? await options.member(entry.orgId, entry.recipientMemberId) : undefined;
    const to = recipient ?? person?.email;
    if (!to) return 'skipped' as const;
    const items = entry?.payload['items'];
    const batch = Array.isArray(items) ? items : [entry?.payload ?? {}];
    const first = batch[0] as Record<string, unknown>;
    const [scenario, topic] = invitePath
      ? ['member_welcome_invite' as const, 'invite']
      : entry
        ? describeNotification(first)
        : ['platform_smtp_test' as const, 'test'];
    const workId = typeof first['workId'] === 'string' ? first['workId'] : undefined;
    const reference = entry && workId && batch.length === 1 ? await options.workKey(entry.orgId, workId) : undefined;
    const specific =
      entry && typeof first['topic'] === 'string' && first['topic'] !== topic
        ? await options.preference(entry.orgId, entry.recipientMemberId, first['topic'])
        : undefined;
    const policy = entry
      ? specific?.mandatory
        ? specific
        : ((await options.preference(entry.orgId, entry.recipientMemberId, topic)) ?? specific)
      : undefined;
    if (policy && !policy.channels.includes('email') && !mandatoryMail(scenario)) return 'skipped' as const;
    const todoId =
      typeof first['todoId'] === 'string' && /^tod_[a-zA-Z0-9_-]+$/.test(first['todoId']) ? first['todoId'] : undefined;
    const nodeCode =
      batch.length === 1 && typeof first['nodeCode'] === 'string' && /^NOD-\d+$/.test(first['nodeCode'])
        ? first['nodeCode']
        : undefined;
    const deadline = first['deadlineAt'] ?? first['certExpiresAt'];
    const path = recipient
      ? request.kind === 'platform'
        ? '/admin/platform/settings'
        : '/admin/mail'
      : scenario === 'identity_role_changed'
        ? '/?profile=roles'
        : scenario === 'member_welcome_invite' && entry
          ? '/?welcome=' + encodeURIComponent(entry.orgId)
          : scenario === 'budget_usage_warning'
            ? first['actionUrl'] === '/admin/team/budgets'
              ? '/admin/team/budgets'
              : '/admin/budgets'
            : scenario.startsWith('todo') || scenario.startsWith('work_') || scenario.startsWith('budget')
              ? todoId
                ? '/todos?todo=' + todoId
                : '/todos'
              : scenario.startsWith('node')
                ? nodeCode
                  ? '/machines?node=' + nodeCode
                  : '/machines'
                : scenario.startsWith('security')
                  ? '/?profile=pat'
                  : '/';
    const effectiveScenario =
      batch.length > 1 && scenario !== 'node_health_cert_alert' && scenario !== 'identity_role_changed'
        ? 'daily_workbench_digest'
        : scenario;
    const locale = person?.mail?.locale ?? 'zh-CN';
    const tenant = entry?.orgId ?? (request.kind === 'invite' ? request.org : undefined);
    const message = renderEmail({
      scenario: effectiveScenario,
      override:
        tenant && effectiveScenario !== 'platform_smtp_test'
          ? await options.template?.(tenant, effectiveScenario, locale)
          : undefined,
      mandatory: policy?.mandatory,
      reference: reference ?? nodeCode,
      deadline: batch.length === 1 && typeof deadline === 'string' ? deadline : undefined,
      organizationName: row?.name,
      timeZone: row?.timezone,
      channel: request.kind === 'test' || request.kind === 'platform' ? testMailChannel(config) : undefined,
      at: entry?.createdAt ?? new Date().toISOString(),
      locale,
      ...(entry ? { count: batch.length } : {}),
      level: Number(first['escalationLevel']),
      link: invitePath ? new URL(invitePath, options.portal).href : signed('open', { action: 'open', path }),
      settingsUrl: signed('open', { action: 'open', path: '/?profile=notifications' }),
      unsubscribeUrl: signed('unsubscribe', {
        action: 'unsubscribe',
        org: entry?.orgId ?? '',
        member: entry?.recipientMemberId ?? '',
        topic,
      }),
    });
    await sendMail(
      config,
      envelope ? decryptSecretEnvelope(keyring(), envelope as ReturnType<typeof encryptSecretEnvelope>) : undefined,
      to,
      subject ? { ...message, subject: '[' + subject + '] ' + message.subject.replace(/^Fasrun · /, '') } : message,
      10000,
      request.kind === 'platform',
    );
  }
  return {
    portalConfigured,
    get configured() {
      try {
        keyring();
        return true;
      } catch {
        return false;
      }
    },
    async available(orgId: string) {
      if (!this.configured || !portalConfigured) return false;
      const row = await options.organization(orgId);
      return !!row?.notificationMailEnabled && ready(row);
    },
    verify,
    deliver: (entry: NotificationOutboxEntry) => deliver({ kind: 'notification', entry }),
    sealMailSecret: (value: string) => encryptSecretEnvelope(keyring(), 'access_token', value),
    async sendPlatformTestMail(recipient: string) {
      await deliver({ kind: 'platform', recipient });
    },
    async sendOrgTestMail(org: string, recipient: string, version: number) {
      await deliver({ kind: 'test', org, recipient, version });
    },
    async sendInvitation(org: string, recipient: string, path: string) {
      await deliver({ kind: 'invite', org, recipient, path });
    },
  };
}
