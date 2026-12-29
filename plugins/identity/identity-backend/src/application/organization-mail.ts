import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import { UpdatePlatformSettingsInputSchema, organizationMailReady } from '@fasrun/plugin-identity-common';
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
const sender = { fromAddress: z.string().email(), replyTo: z.string().email().nullish() };
const smtp = z
  .object({
    ...sender,
    provider: z.literal('smtp'),
    smtpHost: fields.emailSmtpHost.unwrap().unwrap().min(1),
    smtpPort: fields.emailSmtpPort.unwrap().default(587),
    smtpSecurity: fields.emailSmtpSecurity.unwrap().default('starttls'),
    smtpUser: fields.emailSmtpUser.unwrap().unwrap().optional(),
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
  if ((isHttp ? input.smtpPassword : input.httpSecret) || (input.clearSecret && secret))
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '请检查发信方式和凭据');
  if (secret && !transport?.configured)
    return { status: 400, detail: '服务端未配置邮件加密主密钥 FASRUN_MAIL_MASTER_KEY，无法保存发信凭据' } as const;
  return db.withOrg(orgId, async (tx) => {
    const [row] = await tx
      .select({ version: org.version, config: org.mailConfig })
      .from(org)
      .where(active(orgId))
      .for('update');
    if (!row) return denied();
    if (input.expectedVersion !== undefined && row.version !== input.expectedVersion)
      throw new FasrunError(ErrorCodes.CONFLICT, '组织配置已被其他管理员更新，请刷新后重试', { version: row.version });
    const old = row.config;
    const changed =
      old?.provider !== cfg.provider ||
      (cfg.provider === 'smtp'
        ? old.smtpHost !== cfg.smtpHost || old.smtpPort !== cfg.smtpPort || old.smtpSecurity !== cfg.smtpSecurity
        : old.endpointUrl !== cfg.endpointUrl);
    const [saved] = await tx
      .update(org)
      .set({
        mailConfig: { ...cfg, testTimes: old?.testTimes ?? [] },
        ...(secret
          ? { mailSecretEnvelope: { [isHttp ? 'http' : 'smtp']: transport!.sealMailSecret(secret) } }
          : changed || input.clearSecret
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
