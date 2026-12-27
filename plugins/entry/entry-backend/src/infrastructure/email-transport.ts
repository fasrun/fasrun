import { connect, type Socket } from 'node:net';
import { connect as secure } from 'node:tls';
import { createInterface } from 'node:readline';
import { randomUUID } from 'node:crypto';
import type { renderEmail } from '../application/email-templates.js';
type Config = {
  emailProvider?: 'smtp' | 'http_api';
  emailSmtpHost: string | null;
  emailSmtpPort?: number;
  emailSmtpSecurity?: 'starttls' | 'tls' | 'none';
  emailSmtpUser?: string | null;
  emailHttpPreset?: string;
  emailHttpEndpointUrl?: string | null;
  emailHttpAuthHeader?: string;
  emailFromAddress?: string | null;
  emailFromName?: string;
  emailReplyTo?: string | null;
};
type Mail = ReturnType<typeof renderEmail>;
const base64 = (text: string) => Buffer.from(text).toString('base64');
const word = (text: string) => `=?UTF-8?B?${base64(text)}?=`;
function mime(mail: Mail, from: string, to: string, reply?: string | null) {
  const boundary = randomUUID();
  return [
    `From: ${from}`,
    `To: ${to}`,
    ...(reply ? [`Reply-To: ${reply}`] : []),
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${randomUUID()}@fasrun.local>`,
    `Subject: ${word(mail.subject)}`,
    ...Object.entries(mail.headers).map(([k, v]) => k + ': ' + v),
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    ...(['plain', 'html'] as const).flatMap((type) => [
      `--${boundary}`,
      `Content-Type: text/${type}; charset=UTF-8`,
      'Content-Transfer-Encoding: base64',
      '',
      base64(type === 'plain' ? mail.text : mail.html)
        .match(/.{1,76}/g)
        ?.join('\r\n'),
    ]),
    `--${boundary}--`,
    '.',
    '',
  ].join('\r\n');
}
export async function sendMail(config: Config, secret: string | undefined, to: string, mail: Mail, timeout = 10000) {
  const from = config.emailFromAddress;
  const name = config.emailFromName ?? 'Fasrun';
  if (
    !from ||
    [from, to, config.emailReplyTo ?? '', name, ...Object.entries(mail.headers).flat()].some((v) => /[\r\n]/.test(v)) ||
    /[<>]/.test(from + to + name)
  )
    throw new Error('Mail configuration invalid');
  const signal = AbortSignal.timeout(timeout);
  try {
    if (config.emailProvider === 'http_api') {
      const endpoint = new URL(config.emailHttpEndpointUrl ?? '');
      if (
        endpoint.protocol !== 'https:' &&
        !(process.env['NODE_ENV'] === 'test' && endpoint.protocol === 'http:' && endpoint.hostname === '127.0.0.1')
      )
        throw new Error('Mail configuration invalid');
      const resend = config.emailHttpPreset === 'resend';
      const res = await fetch(endpoint, {
        method: 'POST',
        redirect: 'error',
        signal,
        headers: {
          'Content-Type': 'application/json',
          ...(secret ? { [config.emailHttpAuthHeader ?? 'Authorization']: resend ? 'Bearer ' + secret : secret } : {}),
        },
        body: JSON.stringify({
          ...mail,
          to: resend ? [to] : to,
          from: `${name} <${from}>`,
          ...(config.emailReplyTo ? { reply_to: config.emailReplyTo } : {}),
        }),
      });
      await res.body?.cancel();
      if (!res.ok) throw new Error('Mail HTTP ' + res.status);
      return;
    }
    const host = config.emailSmtpHost;
    const mode = config.emailSmtpSecurity ?? 'starttls';
    if (!host || (mode === 'none' && (secret || config.emailSmtpUser))) throw new Error('Mail configuration invalid');
    const port = config.emailSmtpPort ?? 587;
    let socket: Socket = mode === 'tls' ? secure({ host, port, servername: host }) : connect({ host, port });
    const abort = () => socket.destroy(new Error('Mail timeout'));
    signal.addEventListener('abort', abort, { once: true });
    let lines = createInterface({ input: socket, crlfDelay: Infinity });
    let iterator = lines[Symbol.asyncIterator]();
    async function expect(code: number, command?: string) {
      if (command) socket.write(command + '\r\n');
      const replies: string[] = [];
      for (;;) {
        const { value, done } = await iterator.next();
        if (done || !value || !/^\d{3}[- ]/.test(value)) throw new Error('Mail connection failed');
        const actual = Number(value.slice(0, 3));
        if (actual !== code && !(code === 250 && actual === 251)) throw new Error('Mail SMTP ' + actual);
        replies.push(value.slice(4));
        if (value[3] === ' ') return replies;
      }
    }
    try {
      await expect(220);
      let caps = await expect(250, 'EHLO fasrun.local');
      if (mode === 'starttls') {
        if (!caps.some((v) => /^STARTTLS$/i.test(v))) throw new Error('Mail configuration invalid');
        await expect(220, 'STARTTLS');
        lines.close();
        socket = secure({ socket, servername: host });
        lines = createInterface({ input: socket, crlfDelay: Infinity });
        iterator = lines[Symbol.asyncIterator]();
        caps = await expect(250, 'EHLO fasrun.local');
      }
      if (config.emailSmtpUser) {
        if (!secret) throw new Error('Mail configuration invalid');
        if (caps.some((v) => /^AUTH .*PLAIN/i.test(v)))
          await expect(235, 'AUTH PLAIN ' + base64('\0' + config.emailSmtpUser + '\0' + secret));
        else {
          await expect(334, 'AUTH LOGIN');
          await expect(334, base64(config.emailSmtpUser));
          await expect(235, base64(secret));
        }
      }
      await expect(250, `MAIL FROM:<${from}>`);
      await expect(250, `RCPT TO:<${to}>`);
      await expect(354, 'DATA');
      socket.write(mime(mail, `${word(name)} <${from}>`, to, config.emailReplyTo));
      await expect(250);
      socket.end('QUIT\r\n');
    } finally {
      signal.removeEventListener('abort', abort);
      lines.close();
      socket.destroy();
    }
  } catch (error) {
    if (signal.aborted) throw new Error('Mail timeout', { cause: error });
    if (error instanceof Error && /^Mail (HTTP \d{3}|SMTP \d{3}|configuration invalid)$/.test(error.message))
      throw error;
    throw new Error('Mail connection failed', { cause: error });
  }
}
