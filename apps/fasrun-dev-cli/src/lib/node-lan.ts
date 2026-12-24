import { X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { request } from 'node:https';
import { isIP } from 'node:net';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { isPrivateIPv4 } from '@fasrun/plugin-environment-common';
import { CliError, CliErrorCodes } from '../errors.js';

export function nodeEndpoint(raw: string) {
  const address = new URL(/^\d+\.\d+\.\d+\.\d+:\d+\/?$/.test(raw) ? 'https://' + raw : raw);
  if (address.protocol === 'http:' && isPrivateIPv4(address.hostname)) {
    // HTTP is accepted only as an address hint. No network operation happens before TLS.
    address.protocol = 'https:';
    if (!address.port && /:80\/?$/.test(raw)) address.port = '80';
  }
  return address;
}

export function grantTrust(grant: string) {
  const match = /^frn_join_[\w-]{43}\.([\w-]+)\.([\w.-]+)$/.exec(grant);
  if (!match) return;
  try {
    const ca = new X509Certificate(Buffer.from(match[1]!, 'base64url'));
    if (ca.ca) return { ca: ca.toString(), name: match[2]! };
  } catch {
    // Never include the input grant in errors.
  }
  throw new CliError(CliErrorCodes.CONFIG_INVALID, '接入令牌中的证书无效，请重新生成令牌。');
}

export function savedTrust(dir: string, origin: string) {
  const config = JSON.parse(readFileSync(join(dir, 'node-config.json'), 'utf8')) as {
    controlPlaneUrl: string;
    lanServerName?: string;
  };
  if (config.lanServerName && new URL(config.controlPlaneUrl).origin === origin)
    return { ca: readFileSync(join(dir, 'certs/ca.crt'), 'utf8'), name: config.lanServerName };
}

// Scope the private CA to this control plane only. Node verifies the chain and the advertised TLS name.
export function nodeFetch(origin: string, trust: { ca: string; name: string }): typeof fetch {
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.protocol !== 'https:' || url.origin !== origin || url.username || url.password)
      throw new CliError(CliErrorCodes.CONFIG_INVALID, '节点请求地址与控制平面不符。');
    return new Promise<Response>((resolve, reject) => {
      const req = request(
        url,
        {
          method: init?.method ?? 'GET',
          headers: Object.fromEntries(new Headers(init?.headers)),
          signal: init?.signal ?? undefined,
          agent: false,
          ca: trust.ca,
          ...(isIP(trust.name) ? {} : { servername: trust.name }),
        },
        (res) => {
          const status = res.statusCode ?? 500;
          if (status < 200 || status >= 300) {
            res.resume();
            if (status >= 300 && status < 400)
              reject(new CliError(CliErrorCodes.UNREACHABLE, '节点请求不允许重定向。'));
            else resolve(new Response(null, { status }));
            return;
          }
          resolve(
            new Response(status === 204 ? null : (Readable.toWeb(res) as ReadableStream<Uint8Array>), { status }),
          );
        },
      );
      req.on('error', () =>
        reject(
          new CliError(CliErrorCodes.UNREACHABLE, '无法验证或连接局域网控制平面，请检查地址、节点接入监听和令牌来源。'),
        ),
      );
      req.end(init?.body ?? undefined);
    });
  };
}
