import { describe, expect, it, vi } from 'vitest';
import { organizationMailReady } from '@fasrun/plugin-identity-common';
import { saveOrganizationMail, testOrganizationMail } from './organization-mail.js';

const smtp = {
  provider: 'smtp',
  smtpHost: 'mx.example.org',
  smtpSecurity: 'starttls',
  fromAddress: 'sender@example.org',
} as const;
describe('organization mail', () => {
  it.each([
    [{ smtpSecurity: 'none', smtpUser: 'user' }, {}, '无加密（匿名中继）模式不支持配置用户名或密码'],
    [{ smtpSecurity: 'none' }, { smtpPassword: 'secret' }, '无加密（匿名中继）模式不支持配置用户名或密码'],
    [{ smtpSecurity: 'tls', smtpUser: ' ' }, { smtpPassword: 'secret' }, '配置 SMTP 密码时请同时填写用户名'],
    [{ smtpSecurity: 'starttls' }, { smtpPassword: 'secret' }, '配置 SMTP 密码时请同时填写用户名'],
  ] as const)(
    'rejects invalid credentials for %o before touching the database',
    async (config, credentials, detail) => {
      const withOrg = vi.fn();
      const db = { withOrg } as unknown as Parameters<typeof saveOrganizationMail>[0];
      expect(await saveOrganizationMail(db, 'org', { mailConfig: { ...smtp, ...config }, ...credentials })).toEqual({
        status: 400,
        detail,
      });
      expect(withOrg).not.toHaveBeenCalled();
    },
  );

  it('requires paired credentials on encrypted connections and forbids them on anonymous relays', () => {
    for (const smtpSecurity of ['starttls', 'tls', 'none'] as const) {
      const cfg = { ...smtp, smtpSecurity };
      expect(organizationMailReady(cfg, false, false)).toBe(true);
      expect(organizationMailReady({ ...cfg, smtpUser: '  ' }, true, false)).toBe(false);
      expect(organizationMailReady({ ...cfg, smtpUser: 'user' }, false, false)).toBe(false);
      expect(organizationMailReady({ ...cfg, smtpUser: 'user' }, true, false)).toBe(smtpSecurity !== 'none');
    }
  });
  it.each([
    ['Mail STARTTLS unsupported', '服务器不支持 STARTTLS，请尝试切换为 TLS（通常为 465 端口）'],
    ['Mail TLS failed', 'TLS 握手失败，请检查端口与安全模式是否匹配（TLS 常用 465，STARTTLS 常用 587）'],
    ['Mail connection refused', '无法连接到邮件服务器端口，请检查服务器地址、端口及网络/防火墙放行情况'],
    ['Mail DNS failed', '无法解析邮件服务器域名，请检查主机地址'],
    ['Mail SMTP 530', '邮件服务器拒绝发件请求（请确认已填写正确的用户名/授权码，且发件人邮箱与登录账号一致）'],
    ['Mail SMTP 553', '邮件服务器拒绝发件请求（请确认已填写正确的用户名/授权码，且发件人邮箱与登录账号一致）'],
    ['Mail SMTP 530 private response 10.1.2.3', '发送失败，请检查服务器地址、端口、凭据与安全模式'],
  ])('returns a safe diagnostic for %s', async (message, detail) => {
    const tx = {
      select: () => tx,
      from: () => tx,
      where: () => tx,
      for: () => [{ version: 1, config: smtp, mailSmtpPasswordConfigured: false, mailHttpSecretConfigured: false }],
      update: () => tx,
      set: () => tx,
    };
    const db = { withOrg: (_org: string, cb: (transaction: unknown) => unknown) => cb(tx) } as unknown as Parameters<
      typeof testOrganizationMail
    >[0];
    const transport = {
      configured: true,
      portalConfigured: true,
      sealMailSecret: vi.fn(),
      sendOrgTestMail: vi.fn().mockRejectedValue(new Error(message)),
    };
    expect(await testOrganizationMail(db, 'org', { recipient: 'member@example.org' }, transport)).toMatchObject({
      lastTestStatus: 'failed',
      lastTestError: detail,
    });
  });
});
