import { createHmac, timingSafeEqual } from 'node:crypto';
import { encryptSecretEnvelope, decryptSecretEnvelope, parseMasterKeyring } from '@fasrun/plugin-connect-backend';
import { sendMail, renderEmail, mandatoryMail, type MailScenario } from '@fasrun/plugin-entry-backend';
import type { NotificationOutboxEntry } from '@fasrun/plugin-entry-common';
import type { MemberOptions, PlatformNotificationChannelsSettings } from '@fasrun/plugin-identity-common';
import { FasrunError, ErrorCodes } from '@fasrun/contracts-core';

function describe(payload: Record<string, unknown>): [MailScenario, string] {
  const topic = typeof payload['topic'] === 'string' ? payload['topic'] : '';
  if (payload['escalationLevel']) return ['todo_escalation_l1_l2', 'todo.due'];
  if (topic === 'todo.release_approval' || topic === 'governance.budget')
    return ['budget_hard_limit_release', 'governance.budget'];
  if (topic === 'member.welcome') return ['member_welcome_invite', topic];
  if (topic === 'environment.node') return ['node_health_cert_alert', topic];
  if (topic === 'security.account') return ['security_pat_account_alert', topic];
  if (topic.startsWith('ci_repair.') || topic === 'todo.waiting_input' || topic === 'todo.needs_human')
    return ['work_clarification_urgent', topic.startsWith('ci_repair.') ? 'todo.needs_human' : topic];
  if (topic === 'todo.reminder') return ['todo_approval_urgent', 'todo.due'];
  if (topic.startsWith('todo.')) return ['todo_approval_urgent', topic === 'todo.due' ? topic : 'todo.review'];
  return ['daily_workbench_digest', 'work.digest'];
}

export function outgoingMail(options: {
  key: string | undefined;
  portal: string | undefined;
  workKey: (org: string, id: string) => Promise<string | undefined>;
  preference: (
    org: string,
    member: string,
    topic: string,
  ) => Promise<{ mandatory: boolean; channels: readonly string[] } | undefined>;
  document: () => Promise<Readonly<Record<string, unknown>> | undefined>;
  member: (org: string, id: string) => Promise<{ email: string; mail?: MemberOptions['mail'] } | undefined>;
}) {
  const keyring = () => {
    if (!options.key) throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Mail encryption is not configured');
    return parseMasterKeyring(options.key);
  };
  function mac(value: string) {
    const ring = keyring();
    return createHmac('sha256', ring.keys.get(ring.activeKeyId)!)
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
    return new URL('/api/entry/v1/mail/' + path + '?token=' + body + '.' + mac(body), options.portal).href;
  }
  function verify(token: string, action: string) {
    const [body, sig, extra] = token.split('.');
    if (
      !body ||
      !sig ||
      extra !== undefined ||
      sig.length !== 43 ||
      !/^[a-zA-Z0-9_-]+$/.test(sig) ||
      !timingSafeEqual(Buffer.from(mac(body)), Buffer.from(sig))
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
  async function deliver(entry?: NotificationOutboxEntry, recipient?: string) {
    if (entry && entry.channel !== 'email') return 'skipped' as const;
    const doc = await options.document();
    const config = doc?.['notificationChannels'] as PlatformNotificationChannelsSettings | undefined;
    if (!config?.emailEnabled) {
      if (recipient) throw new Error('Mail configuration invalid');
      return 'skipped' as const;
    }
    const person = entry ? await options.member(entry.orgId, entry.recipientMemberId) : undefined;
    const to = recipient ?? person?.email;
    if (!to) return 'skipped' as const;
    const items = entry?.payload['items'];
    const batch = Array.isArray(items) ? items : [entry?.payload ?? {}];
    const first = batch[0] as Record<string, unknown>;
    const [scenario, topic] = entry ? describe(first) : ['platform_smtp_test' as const, 'test'];
    const workId = typeof first['workId'] === 'string' ? first['workId'] : undefined;
    const reference = entry && workId && batch.length === 1 ? await options.workKey(entry.orgId, workId) : undefined;
    const specific =
      entry && typeof first['topic'] === 'string' && first['topic'] !== topic
        ? await options.preference(entry.orgId, entry.recipientMemberId, first['topic'])
        : undefined;
    const policy = entry
      ? (specific ?? (await options.preference(entry.orgId, entry.recipientMemberId, topic)))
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
      ? '/admin/platform/settings'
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
    const message = renderEmail({
      scenario: batch.length > 1 && scenario !== 'node_health_cert_alert' ? 'daily_workbench_digest' : scenario,
      mandatory: policy?.mandatory,
      reference: reference ?? nodeCode,
      deadline: batch.length === 1 && typeof deadline === 'string' ? deadline : undefined,
      at: entry?.createdAt,
      locale: person?.mail?.locale ?? 'zh-CN',
      count: batch.length,
      level: Number(first['escalationLevel']),
      link: signed('open', { action: 'open', path }),
      settingsUrl: signed('open', { action: 'open', path: '/?profile=notifications' }),
      unsubscribeUrl: signed('unsubscribe', {
        action: 'unsubscribe',
        org: entry?.orgId ?? '',
        member: entry?.recipientMemberId ?? '',
        topic: specific && typeof first['topic'] === 'string' ? first['topic'] : topic,
      }),
    });
    const envelope = (doc?.['mailSecrets'] as Record<string, ReturnType<typeof encryptSecretEnvelope>> | undefined)?.[
      config.emailProvider === 'http_api' ? 'http' : 'smtp'
    ];
    await sendMail(config, envelope ? decryptSecretEnvelope(keyring(), envelope) : undefined, to, message);
  }
  return {
    verify,
    deliver,
    sealMailSecret: (value: string) => encryptSecretEnvelope(keyring(), 'access_token', value),
    async sendTestMail(recipient: string) {
      await deliver(undefined, recipient);
    },
  };
}
