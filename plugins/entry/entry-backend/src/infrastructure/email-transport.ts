import { BlockList, isIP, connect, type Socket } from 'node:net';
import { lookup } from 'node:dns/promises';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { connect as secure } from 'node:tls';
import { createInterface } from 'node:readline';
import { setImmediate } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';
import type { renderEmail } from '../application/email-templates.js';
const denied = new BlockList();
for (const [ip, bits] of [
  ['0.0.0.0', 8],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const)
  denied.addSubnet(ip, bits);
for (const [ip, bits] of [
  ['::', 96],
  ['fe80::', 10],
  ['ff00::', 8],
  ['64:ff9b::', 96],
] as const)
  denied.addSubnet(ip, bits, 'ipv6');
const internal = new BlockList();
internal.addSubnet('10.0.0.0', 8);
internal.addSubnet('172.16.0.0', 12);
internal.addSubnet('192.168.0.0', 16);
internal.addSubnet('100.64.0.0', 10);
internal.addSubnet('fc00::', 7, 'ipv6');

// Pin the transport to one verified address. Keep the original hostname for TLS and HTTP.
export async function resolveMailHost(host: string, http: boolean, signal: AbortSignal, allowPrivateSmtp = true) {
  const hostname = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (!hostname || hostname.includes('%')) throw new Error('Mail host forbidden');
  const privateAllowed =
    (!http && allowPrivateSmtp) ||
    (process.env['FASRUN_MAIL_ALLOW_PRIVATE_HOSTS'] ?? '')
      .toLowerCase()
      .split(',')
      .some((h) => h.trim() === hostname);
  const addresses = await new Promise<Array<{ address: string; family: number }>>((resolve, reject) => {
    const abort = () => reject(new Error('Mail timeout'));
    signal.throwIfAborted();
    signal.addEventListener('abort', abort, { once: true });
    void lookup(hostname, { all: true })
      .then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', abort));
  });
  if (!addresses.length) throw new Error('Mail DNS failed');
  for (const { address, family } of addresses) {
    if (process.env['NODE_ENV'] === 'test' && hostname === '127.0.0.1' && address === hostname) continue;
    const kind = family === 6 ? 'ipv6' : 'ipv4';
    if (isIP(address) !== family || denied.check(address, kind) || (!privateAllowed && internal.check(address, kind)))
      throw new Error('Mail host forbidden');
  }
  return { host: addresses[0]!.address, ...(!isIP(hostname) ? { servername: hostname } : {}) };
}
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
function mime(mail: Mail, from: string, to: string, domain: string, reply?: string | null) {
  const boundary = randomUUID();
  return (
    [
      `From: ${from}`,
      `To: ${to}`,
      ...(reply ? [`Reply-To: ${reply}`] : []),
      `Date: ${new Date().toUTCString()}`,
      `Message-ID: <${randomUUID()}@${domain}>`,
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
    ]
      .join('\r\n')
      .replace(/^\./gm, '..') + '\r\n.\r\n'
  );
}
export async function sendMail(
  config: Config,
  secret: string | undefined,
  to: string,
  mail: Mail,
  timeout = 10000,
  allowPrivateSmtp = true,
) {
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
      if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash)
        throw new Error('Mail configuration invalid');
      const pinned = await resolveMailHost(endpoint.hostname, true, signal);
      const request = endpoint.protocol === 'https:' ? httpsRequest : httpRequest;
      const payload = JSON.stringify({
        ...mail,
        to: resend ? [to] : to,
        from: `${name} <${from}>`,
        ...(config.emailReplyTo ? { reply_to: config.emailReplyTo } : {}),
      });
      await new Promise<void>((resolve, reject) => {
        const req = request(
          {
            ...pinned,
            port: endpoint.port || (endpoint.protocol === 'https:' ? 443 : 80),
            path: endpoint.pathname,
            agent: false,
            method: 'POST',
            signal,
            headers: {
              Host: endpoint.host,
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(payload),
              ...(secret
                ? { [config.emailHttpAuthHeader ?? 'Authorization']: resend ? 'Bearer ' + secret : secret }
                : {}),
            },
          },
          (res) => {
            const code = res.statusCode ?? 500;
            res.destroy();
            if (code >= 200 && code < 300) resolve();
            else reject(new Error('Mail HTTP ' + code));
          },
        );
        req.on('error', reject);
        req.end(payload);
      });
      return;
    }
    const host = config.emailSmtpHost;
    const mode = config.emailSmtpSecurity ?? 'starttls';
    if (!host || (mode === 'none' && (secret || config.emailSmtpUser))) throw new Error('Mail configuration invalid');
    const port = config.emailSmtpPort ?? 587;
    const pinned = await resolveMailHost(host, false, signal, allowPrivateSmtp);
    const domainPart = from.split('@')[1] ?? '';
    const domain =
      domainPart.length <= 253 && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(domainPart)
        ? domainPart
        : 'localhost';
    let socket: Socket = mode === 'tls' ? secure({ ...pinned, port }) : connect({ host: pinned.host, port });
    let fail: (error: Error) => void;
    const failure = new Promise<never>((_, reject) => {
      fail = reject;
    });
    let socketError: Error | undefined;
    function onSocketError(error: Error) {
      socketError ??= error;
      fail(error);
    }
    socket.on('error', onSocketError);
    const abort = () => socket.destroy(new Error('Mail timeout'));
    signal.addEventListener('abort', abort, { once: true });
    let lines = createInterface({ input: socket, crlfDelay: Infinity });
    let iterator = lines[Symbol.asyncIterator]();
    async function expect(code: number, command?: string) {
      if (command) socket.write(command + '\r\n');
      const replies: string[] = [];
      for (;;) {
        const { value, done } = await Promise.race([iterator.next(), failure]);
        if (done) {
          // readline may reach EOF before TLSSocket reports a reset during the handshake.
          if (!socketError) await setImmediate();
          throw socketError ?? new Error('Mail connection failed');
        }
        if (!value || !/^\d{3}[- ]/.test(value)) throw new Error('Mail connection failed');
        const actual = Number(value.slice(0, 3));
        if (actual !== code && !(code === 250 && actual === 251)) throw new Error('Mail SMTP ' + actual);
        replies.push(value.slice(4));
        if (value[3] === ' ') return replies;
      }
    }
    try {
      await expect(220);
      let caps = await expect(250, 'EHLO ' + domain);
      if (mode === 'starttls') {
        if (!caps.some((v) => /^STARTTLS$/i.test(v.trim()))) throw new Error('Mail STARTTLS unsupported');
        await expect(220, 'STARTTLS');
        lines.close();
        socket = secure({ socket, ...pinned });
        socket.on('error', onSocketError);
        lines = createInterface({ input: socket, crlfDelay: Infinity });
        iterator = lines[Symbol.asyncIterator]();
        caps = await expect(250, 'EHLO ' + domain);
      }
      if (config.emailSmtpUser) {
        if (!secret) throw new Error('Mail configuration invalid');
        if (caps.some((v) => /^AUTH(?:=|\s+).*\bPLAIN\b/i.test(v)))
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
      socket.write(mime(mail, `${word(name)} <${from}>`, to, domain, config.emailReplyTo));
      await expect(250);
      await expect(221, 'QUIT').catch(() => undefined);
    } finally {
      signal.removeEventListener('abort', abort);
      lines.close();
      socket.destroy();
    }
  } catch (error) {
    throw mailFailure(error, signal.aborted);
  }
}

function mailFailure(error: unknown, aborted: boolean): Error {
  // Only propagate fixed diagnostics. Socket errors may include the resolved address or credentials.
  if (aborted) return new Error('Mail timeout');
  const code = (error as NodeJS.ErrnoException | null)?.code ?? '';
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return new Error('Mail DNS failed');
  if (code === 'ECONNREFUSED' || code === 'ECONNRESET') return new Error('Mail connection refused');
  if (code === 'ETIMEDOUT') return new Error('Mail timeout');
  if (
    /^(ERR_SSL_|ERR_TLS_|CERT_|DEPTH_ZERO_SELF_SIGNED_CERT|SELF_SIGNED_CERT_IN_CHAIN|UNABLE_TO_(GET_ISSUER_CERT|VERIFY_LEAF_SIGNATURE)|INVALID_CA|HOSTNAME_MISMATCH)/.test(
      code,
    )
  )
    return new Error('Mail TLS failed');
  if (
    error instanceof Error &&
    /^Mail (HTTP \d{3}|SMTP \d{3}|host forbidden|configuration invalid|STARTTLS unsupported|DNS failed)$/.test(
      error.message,
    )
  )
    return new Error(error.message);
  return new Error('Mail connection failed');
}
