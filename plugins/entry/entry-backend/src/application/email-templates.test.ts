import { createServer } from 'node:http';
import { createServer as smtp } from 'node:net';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { describe, it, expect } from 'vitest';
import { sendMail } from '../infrastructure/email-transport.js';
import { renderEmail, mandatoryMail } from './email-templates.js';
import { deliveryTime } from './todo-notification-service.js';
const links = {
  link: 'https://example.org/?a=x&b="><script>',
  unsubscribeUrl: 'https://example.org/opt-out',
  settingsUrl: 'https://example.org/settings',
  reference: '<script>secret</script>',
};
describe('mail', () => {
  for (const scenario of [
    'todo_approval_urgent',
    'work_clarification_urgent',
    'todo_escalation_l1_l2',
    'budget_hard_limit_release',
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
  it('delivers both MIME alternatives and refuses missing STARTTLS', async () => {
    let input = '';
    const server = smtp((socket) => {
      socket.write('220 local\r\n');
      let data = false;
      createInterface({ input: socket })
        .on('error', () => undefined)
        .on('line', (line) => {
          if (line === 'QUIT') return;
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
      expect(input).toContain('text/plain');
      expect(input).toContain('text/html');
      await expect(sendMail(config, 'sensitive', 'member@example.com', message)).rejects.toThrow(
        'configuration invalid',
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
