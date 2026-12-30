import { lookup } from 'node:dns/promises';
import { createServer } from 'node:http';
import { createServer as smtp } from 'node:net';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { describe, it, expect, vi } from 'vitest';
import { normalizeNotificationEventType } from '@fasrun/plugin-entry-common';
import { resolveMailHost, sendMail } from '../infrastructure/email-transport.js';
import { renderEmail, mandatoryMail } from './email-templates.js';
import { deliveryTime } from './todo-notification-service.js';
vi.mock('node:dns/promises', { spy: true });
const links = {
  link: 'https://example.org/?a=x&b="><script>',
  unsubscribeUrl: 'https://example.org/opt-out',
  settingsUrl: 'https://example.org/settings',
  reference: '<script>secret</script>',
};
describe('mail', () => {
  for (const scenario of [
    'identity_role_changed',
    'todo_approval_urgent',
    'work_clarification_urgent',
    'work_needs_human_urgent',
    'todo_escalation_l1_l2',
    'budget_hard_limit_release',
    'budget_usage_warning',
    'daily_workbench_digest',
    'member_welcome_invite',
    'node_health_cert_alert',
    'security_pat_account_alert',
    'platform_smtp_test',
  ] as const) {
    it(scenario, () => {
      const subjects = new Set<string>();
      for (const locale of ['zh-CN', 'zh-TW', 'en'] as const) {
        const m = renderEmail({ scenario, locale, ...links });
        subjects.add(m.subject);
        if (scenario.startsWith('budget_')) {
          expect(mandatoryMail(scenario)).toBe(true);
          expect(m.headers['List-Unsubscribe']).toBeUndefined();
        }
        if (scenario === 'work_needs_human_urgent' && locale === 'zh-CN') {
          expect(m.subject).toContain('工作执行异常，需人工介入');
          expect(m.text).toContain('前往工作台处理');
          expect(m.html).not.toContain('回复澄清');
        }
        expect(m.text).toContain(m.subject.slice('Fasrun · '.length));
        expect(m.html).toContain('prefers-color-scheme: dark');
        expect(m.html).toContain('&amp;');
        expect(m.text + m.html).not.toMatch(/<script>|secret/);
        expect(Buffer.byteLength(m.html)).toBeLessThan(60000);
        expect(m.headers['List-Unsubscribe-Post']).toBe(
          mandatoryMail(scenario) ? undefined : 'List-Unsubscribe=One-Click',
        );
      }
      expect(subjects.size).toBe(3);
    });
  }
  it('renders a branded test card with safe organization metadata and local delivery time', () => {
    const payload = {
      ...links,
      scenario: 'platform_smtp_test',
      locale: 'zh-CN',
      count: 1,
      channel: 'SMTP · TLS',
      at: '2026-01-01T22:23:00Z',
      timeZone: 'Asia/Shanghai',
      organizationName: '云 & <测试> "组织" ' + '甲'.repeat(100) + '尾部',
      title: 'private-title',
      summary: 'private-summary',
      log: 'private-log',
      thirdParty: 'private-response',
      smtpHost: '10.0.0.9',
      smtpPassword: 'private-key',
    } as const;
    const { html, text, headers } = renderEmail(payload);
    expect(html).toContain('bgcolor="#1855c8"');
    expect(html).toContain('>F</td>');
    expect(html).toContain('>Fasrun</td>');
    expect(html).toContain('font-size:20px');
    expect(html).toContain('border-radius:3px;mso-padding-alt');
    expect(html).not.toContain('<img');
    expect(html).toContain('云 &amp; &lt;测试&gt; &quot;组织&quot;');
    expect(text).toContain('所属组织：云 & <测试> "组织"');
    for (const body of [html, text]) {
      for (const field of [
        '通知类型',
        '发信通道测试',
        '所属组织',
        'SMTP · TLS',
        '发送时间',
        '2026/01/02',
        '06:23',
        '查看发信设置',
      ])
        expect(body).toContain(field);
      expect(body).not.toMatch(/共 1|数量|管理通知偏好|尾部|private-|10\.0\.0\.9|secret/);
    }
    expect(headers).toEqual({});
  });
  it('falls back to UTC and excludes counts and transport metadata on invitations', () => {
    const { html, text } = renderEmail({
      ...links,
      locale: 'zh-CN',
      scenario: 'member_welcome_invite',
      at: '2026-01-01T22:23:00Z',
      timeZone: 'Invalid/Zone',
      channel: 'HTTP 邮件网关',
      count: 1,
    });
    for (const body of [html, text]) {
      expect(body).toContain('系统通知');
      expect(body).not.toContain('强制通知');
      expect(body).toContain('UTC');
      expect(body).toContain('22:23');
      expect(body).not.toMatch(/共 1|数量|发信通道|HTTP 邮件网关|Invalid/);
    }
  });
  it('shows only applicable controlled details in both mail formats', () => {
    const meta = {
      ...links,
      locale: 'zh-CN',
      count: 3,
      level: 2,
      deadline: '2026-12-01T11:40:00Z',
      timeZone: 'Asia/Tokyo',
    } as const;
    const notice = renderEmail({ ...meta, scenario: 'node_health_cert_alert', reference: 'NOD-001' });
    const escalation = renderEmail({ ...meta, scenario: 'todo_escalation_l1_l2', reference: 'WRK-16728' });
    expect(notice.text).toContain('数量：3');
    for (const body of [notice.html, notice.text]) {
      for (const field of ['工作通知', '节点编号', 'NOD-001', '证书到期', '20:40', '管理通知偏好', links.settingsUrl])
        expect(body).toContain(field);
      expect(body).not.toMatch(/升级级别|发送时间|所属组织|发信通道/);
    }
    for (const body of [escalation.html, escalation.text]) {
      for (const field of ['系统通知', '工作编号', 'WRK-16728', '截止时间', '升级级别', 'L2'])
        expect(body).toContain(field);
      expect(body).not.toContain(links.settingsUrl);
    }
  });
  it('holds batches for the window end, respects local overnight quiet hours and urgent bypass', () => {
    const now = new Date('2026-01-01T15:01:10Z');
    const pref = {
      timezone: 'Asia/Taipei',
      quietStart: '22:00',
      quietEnd: '08:00',
      frequency: 'batch' as const,
      urgentBypass: true,
    };
    expect(deliveryTime(now, false, 300000).toISOString()).toContain('15:05:00');
    expect(deliveryTime(now, false, 300000, pref).toISOString()).toBe('2026-01-02T00:00:00.000Z');
    expect(deliveryTime(now, false, 300000, { ...pref, frequency: 'daily' }).toISOString()).toBe(
      '2026-01-02T01:00:00.000Z',
    );
    expect(deliveryTime(now, true, 300000, pref)).toEqual(now);
    expect(deliveryTime(now, true, 300000, { ...pref, urgentBypass: false })).not.toEqual(now);
  });
  const message = renderEmail({ ...links, scenario: 'platform_smtp_test', locale: 'zh-CN' });
  const base = { emailFromAddress: 'test@example.com', emailSmtpHost: '127.0.0.1' };
  it('applies the same canonical mail topics to intake, reviews and reminders', () => {
    for (const [event, category] of Object.entries({
      'todo.overdue': 'todo.due',
      'todo.escalated': 'todo.due',
      'spec.pr_opened': 'todo.review',
      'todo.spec_review': 'todo.review',
      'ci_repair.wrk_1': 'todo.needs_human',
      'intake.wrk_2': 'todo.waiting_input',
      'todo.ci_release': 'todo.review',
      'todo.release_approval': 'governance.budget',
    }))
      expect(normalizeNotificationEventType(event)).toBe(category);
  });
  it('filters literal and mapped addresses before SMTP or HTTPS connections', async () => {
    const resolve = (host: string, web = true) => resolveMailHost(host, web, AbortSignal.timeout(5000));
    vi.stubEnv('NODE_ENV', 'production');
    try {
      for (const ip of [
        '0.1.2.3',
        '169.254.169.254',
        '127.0.0.1',
        '::1',
        '::',
        '::ffff:127.0.0.1',
        'fe80::1',
        '224.0.0.1',
        'ff02::1',
      ]) {
        for (const http of [true, false]) await expect(resolve(ip, http)).rejects.toThrow(/^Mail host forbidden$/);
      }
      for (const ip of ['10.1.1.1', '172.31.1.2', '192.168.1.2', 'fc00::1'])
        await expect(resolve(ip)).rejects.toThrow('Mail host forbidden');
      for (const ip of ['10.1.1.1', '192.168.1.1'])
        await expect(resolveMailHost(ip, false, AbortSignal.timeout(1000), false)).rejects.toThrow(
          'Mail host forbidden',
        );
      await expect(resolve('10.1.1.1', false)).resolves.toEqual({ host: '10.1.1.1' });
      vi.stubEnv('FASRUN_MAIL_ALLOW_PRIVATE_HOSTS', '10.1.1.1,169.254.169.254');
      await expect(resolveMailHost('10.1.1.1', false, AbortSignal.timeout(1000), false)).resolves.toEqual({
        host: '10.1.1.1',
      });
      await expect(resolve('10.1.1.1')).resolves.toEqual({ host: '10.1.1.1' });
      await expect(resolve('169.254.169.254')).rejects.toThrow('Mail host forbidden');
      await expect(
        sendMail(
          { ...base, emailProvider: 'http_api', emailHttpEndpointUrl: 'https://[::1]/mail' },
          undefined,
          'to@example.com',
          message,
        ),
      ).rejects.toThrow('Mail host forbidden');
      await expect(sendMail(base, undefined, 'to@example.com', message)).rejects.toThrow('Mail host forbidden');
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it.each(['ENOTFOUND', 'EAI_AGAIN'])('sanitizes DNS failures (%s)', async (code) => {
    vi.mocked(lookup).mockRejectedValueOnce(Object.assign(new Error('internal 10.1.2.3'), { code }));
    await expect(sendMail(base, undefined, 'member@example.com', message)).rejects.toMatchObject({
      message: 'Mail DNS failed',
    });
  });
  it.each(['reset', 'close'])('reports a %s before the TLS handshake as refused', async (disconnect) => {
    const server = smtp((socket) => {
      if (disconnect === 'reset') socket.resetAndDestroy();
      else socket.end();
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const config = {
        ...base,
        emailSmtpPort: (server.address() as { port: number }).port,
        emailSmtpSecurity: 'tls' as const,
      };
      await expect(sendMail(config, undefined, 'member@example.com', message)).rejects.toMatchObject({
        message: 'Mail connection refused',
      });
    } finally {
      server.close();
    }
  });
  it('diagnoses a TLS client connecting to a plaintext port and a refused connection', async () => {
    const server = smtp((socket) => {
      socket.on('error', () => undefined);
      socket.end('220 local SMTP\r\n');
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const config = {
      ...base,
      emailSmtpPort: (server.address() as { port: number }).port,
      emailSmtpSecurity: 'tls' as const,
    };
    try {
      await expect(sendMail(config, undefined, 'member@example.com', message)).rejects.toMatchObject({
        message: 'Mail TLS failed',
      });
    } finally {
      server.close();
    }
    await expect(sendMail(config, undefined, 'member@example.com', message)).rejects.toMatchObject({
      message: 'Mail connection refused',
    });
  });
  it('delivers both MIME alternatives and refuses missing STARTTLS', async () => {
    let input = '';
    const server = smtp((socket) => {
      socket.write('220 local\r\n');
      let data = false;
      createInterface({ input: socket })
        .on('error', () => undefined)
        .on('line', (line) => {
          if (line === 'QUIT') {
            input += line;
            socket.end('221 bye\r\n');
            return;
          }
          input += line + '\n';
          if (data && line !== '.') return;
          data = line === 'DATA';
          socket.write(data ? '354 start\r\n' : '250 OK\r\n');
        });
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const config = { ...base, emailSmtpPort: (server.address() as { port: number }).port };
      await sendMail({ ...config, emailSmtpSecurity: 'none' }, undefined, 'member@example.com', message);
      expect(input).toContain('EHLO example.com');
      expect(input).toMatch(/Message-ID: <[^>]+@example\.com>/);
      expect(input).not.toContain('.local');
      expect(input).toContain('QUIT');
      expect(input).toContain('text/plain');
      expect(input).toContain('text/html');
      await expect(sendMail(config, 'sensitive', 'member@example.com', message)).rejects.toThrow(
        'Mail STARTTLS unsupported',
      );
      expect(input).not.toContain('sensitive');
    } finally {
      server.close();
    }
  });
  it('sends Resend payload, sanitizes errors and aborts stalled HTTP delivery', async () => {
    let payload = '',
      auth = '';
    const server = createServer((req, res) => {
      req.on('data', (chunk) => {
        payload += String(chunk);
      });
      auth = req.headers.authorization ?? '';
      req.on('end', () => {
        if (req.url === '/hang') return;
        res.statusCode = req.url === '/fail' ? 503 : 200;
        res.end('private log');
      });
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const endpoint = 'http://127.0.0.1:' + String((server.address() as { port: number }).port);
    const deliver = (url: string, timeout?: number) =>
      sendMail(
        { ...base, emailProvider: 'http_api', emailHttpPreset: 'resend', emailHttpEndpointUrl: endpoint + url },
        'key',
        'member@example.com',
        message,
        timeout,
      );
    try {
      await deliver('/');
      expect(auth).toBe('Bearer key');
      expect(JSON.parse(payload)).toMatchObject({ ...message, to: ['member@example.com'] });
      await expect(deliver('/fail')).rejects.toThrow(/^Mail HTTP 503$/);
      await expect(deliver('/hang', 50)).rejects.toThrow('timeout');
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
});
