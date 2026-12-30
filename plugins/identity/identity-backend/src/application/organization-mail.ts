import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  UpdatePlatformSettingsInputSchema,
  mailCredentialTargetChanged,
  organizationMailReady,
} from '@fasrun/plugin-identity-common';
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { organization as org } from '../infrastructure/schema/index.js';
import { organizationInfoFields } from '../infrastructure/directory-repository.js';
import { denied } from './invitation-service.js';

export interface OrgMailTransport {
  readonly configured: boolean;
  readonly portalConfigured: boolean;
  sealMailSecret: (value: string) => unknown;
  sendOrgTestMail: (orgId: string, recipient: string, version: number) => Promise<void>;
}
const fields = UpdatePlatformSettingsInputSchema.shape.notificationChannels.unwrap().shape;
const sender = {
  fromAddress: z.string().email(),
  replyTo: z
    .string()
    .trim()
    .transform((v) => v || null)
    .pipe(z.string().email().nullable())
    .nullish(),
};
const smtp = z
  .object({
    ...sender,
    provider: z.literal('smtp'),
    smtpHost: fields.emailSmtpHost.unwrap().unwrap().min(1),
    smtpPort: fields.emailSmtpPort.unwrap().default(587),
    smtpSecurity: fields.emailSmtpSecurity.unwrap().default('starttls'),
    smtpUser: fields.emailSmtpUser
      .unwrap()
      .unwrap()
      .transform((v) => v.trim() || undefined)
      .optional(),
  })
  .strict();
const http = z
  .object({
    ...sender,
    provider: z.literal('http_api'),
    endpointUrl: fields.emailHttpEndpointUrl.unwrap().unwrap(),
    httpPreset: fields.emailHttpPreset.unwrap().default('generic_webhook'),
    httpAuthHeader: fields.emailHttpAuthHeader.unwrap().default('Authorization'),
  })
  .strict();
const label = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .regex(/^[^<>\r\n]+$/);
const inputSchema = z
  .object({
    mailConfig: z.discriminatedUnion('provider', [smtp, http]),
    mailSubject: label.optional(),
    mailSenderName: label.optional(),
    smtpPassword: z.string().min(1).max(4096).optional(),
    httpSecret: z
      .string()
      .min(1)
      .max(4096)
      .regex(/^[^\r\n]+$/)
      .optional(),
    clearSecret: z.boolean().optional(),
    expectedVersion: z.number().int().positive().optional(),
  })
  .strict();
const active = (orgId: string) => and(eq(org.id, orgId), isNull(org.archivedAt), isNull(org.deactivatedAt));
const safeFields = {
  version: org.version,
  mailConfig: organizationInfoFields.mailConfig,
  mailSmtpPasswordConfigured: organizationInfoFields.mailSmtpPasswordConfigured,
  mailHttpSecretConfigured: organizationInfoFields.mailHttpSecretConfigured,
};
export async function saveOrganizationMail(
  db: OrgScopedDatabaseService,
  orgId: string,
  body: unknown,
  transport?: OrgMailTransport,
) {
  const input = inputSchema.parse(body);
  const cfg = input.mailConfig;
  const isHttp = cfg.provider === 'http_api';
  const secret = isHttp ? input.httpSecret : input.smtpPassword;
  const anonymous = !isHttp && cfg.smtpSecurity === 'none';
  const anonymousError = { status: 400, detail: '无加密（匿名中继）模式不支持配置用户名或密码' } as const;
  const missingUser = { status: 400, detail: '配置 SMTP 密码时请同时填写用户名' } as const;
  if (anonymous && (cfg.smtpUser || input.smtpPassword)) return anonymousError;
  if (!isHttp && input.smtpPassword && !cfg.smtpUser) return missingUser;
  if ((isHttp ? input.smtpPassword : input.httpSecret) || (input.clearSecret && secret))
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '请检查发信方式和凭据');
  if (secret && !transport?.configured)
    return { status: 400, detail: '服务端未配置邮件加密主密钥 FASRUN_MAIL_MASTER_KEY，无法保存发信凭据' } as const;
  return db.withOrg(orgId, async (tx) => {
    const [row] = await tx
      .select({ version: org.version, config: org.mailConfig, hasPassword: safeFields.mailSmtpPasswordConfigured })
      .from(org)
      .where(active(orgId))
      .for('update');
    if (!row) return denied();
    if (input.expectedVersion !== undefined && row.version !== input.expectedVersion)
      throw new FasrunError(ErrorCodes.CONFLICT, '组织配置已被其他管理员更新，请刷新后重试', { version: row.version });
    const old = row.config;
    const clear = input.clearSecret || mailCredentialTargetChanged(old, cfg);
    if (!isHttp) {
      const hasPassword = !!secret || (!clear && row.hasPassword);
      if (anonymous && hasPassword) return anonymousError;
      if (hasPassword && !cfg.smtpUser) return missingUser;
      if (cfg.smtpUser && !hasPassword) return { status: 400, detail: '填写用户名后需同时配置 SMTP 密码' } as const;
    }
    const [saved] = await tx
      .update(org)
      .set({
        mailConfig: { ...cfg, testTimes: old?.testTimes ?? [] },
        ...(secret
          ? { mailSecretEnvelope: { [isHttp ? 'http' : 'smtp']: transport!.sealMailSecret(secret) } }
          : clear
            ? { mailSecretEnvelope: null }
            : {}),
        ...(input.mailSubject ? { mailSubject: input.mailSubject } : {}),
        ...(input.mailSenderName ? { mailSenderName: input.mailSenderName } : {}),
        updatedAt: new Date(),
        version: sql`${org.version}+1`,
      })
      .where(active(orgId))
      .returning(safeFields);
    return saved!;
  });
}
function diagnose(e: unknown) {
  const message = e instanceof Error ? e.message : '';
  if (message === 'Mail host forbidden') return '目标邮件服务器地址不在允许访问范围内';
  if (message === 'Mail SMTP 535') return 'SMTP 认证失败，请检查用户名与密码/授权码';
  if (message === 'Mail STARTTLS unsupported') return '服务器不支持 STARTTLS，请尝试切换为 TLS（通常为 465 端口）';
  if (message === 'Mail TLS failed')
    return 'TLS 握手失败，请检查端口与安全模式是否匹配（TLS 常用 465，STARTTLS 常用 587）';
  if (message === 'Mail connection refused')
    return '无法连接到邮件服务器端口，请检查服务器地址、端口及网络/防火墙放行情况';
  if (message === 'Mail DNS failed') return '无法解析邮件服务器域名，请检查主机地址';
  if (/^Mail SMTP (530|553)$/.test(message))
    return '邮件服务器拒绝发件请求（请确认已填写正确的用户名/授权码，且发件人邮箱与登录账号一致）';
  if (message === 'Mail timeout') return '连接邮件服务器超时';
  if (/^Mail HTTP (401|403)$/.test(message)) return '邮件网关认证失败，请检查认证头与 API 密钥';
  if (/^Mail (SMTP|HTTP) \d{3}$/.test(message)) return '邮件服务拒绝请求（' + message.slice(5) + '）';
  return '发送失败，请检查服务器地址、端口、凭据与安全模式';
}
export async function testOrganizationMail(
  db: OrgScopedDatabaseService,
  orgId: string,
  body: unknown,
  transport?: OrgMailTransport,
) {
  const { recipient } = z.object({ recipient: z.string().email() }).strict().parse(body);
  // Reserve a slot under the tenant row lock. No database lock spans network I/O.
  const state = await db.withOrg(orgId, async (tx) => {
    const [row] = await tx
      .select({ ...safeFields, config: org.mailConfig })
      .from(org)
      .where(active(orgId))
      .for('update');
    if (!row) return denied();
    const cfg = row.config;
    if (!cfg || !organizationMailReady(cfg, row.mailSmtpPasswordConfigured, row.mailHttpSecretConfigured))
      return { status: 400, detail: '当前组织尚未配置发信服务' } as const;
    if (!transport?.configured || !transport.portalConfigured)
      return { status: 400, detail: '请检查邮件加密主密钥 FASRUN_MAIL_MASTER_KEY 和门户地址配置' } as const;
    const now = Date.now();
    const times = (cfg.testTimes ?? []).filter((t) => now - t < 60000);
    if (times.length >= 5) return { status: 429, detail: '每分钟最多发送 5 封测试邮件，请稍后重试' } as const;
    await tx
      .update(org)
      .set({ mailConfig: { ...cfg, testTimes: [...times, now] } })
      .where(active(orgId));
    return { version: row.version };
  });
  if ('status' in state) return state;
  const start = Date.now();
  let error: string | null = null;
  try {
    await transport!.sendOrgTestMail(orgId, recipient, state.version);
  } catch (e) {
    error = diagnose(e);
  }
  const receipt = {
    lastTestAt: new Date().toISOString(),
    lastTestStatus: error ? 'failed' : 'ok',
    lastTestRecipient: recipient.replace(/^(.).*@/, '$1***@'),
    lastTestDurationMs: Date.now() - start,
    lastTestError: error,
  };
  await db.withOrg(orgId, (tx) =>
    tx
      .update(org)
      .set({ mailConfig: sql`${org.mailConfig} || ${JSON.stringify(receipt)}::jsonb` })
      .where(and(active(orgId), eq(org.version, state.version))),
  );
  return receipt;
}
