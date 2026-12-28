import { isIP } from 'node:net';
import { GithubUnavailable, retryRead } from './github-transport.js';

function proxyUrl(value: string) {
  if (!/^(?:https?|socks4a?|socks5h?):\/\/[^/?#\\\s]+\/?$/i.test(value) || !URL.canParse(value)) return false;
  const url = new URL(value);
  return !!url.hostname && url.port !== '0';
}

function noProxyHost(value: string) {
  if (value === '*' || isIP(value)) return true;
  const cidr = /^([^/]+)\/(\d{1,3})$/.exec(value);
  if (cidr) {
    const ip = isIP(cidr[1]!);
    return !!ip && Number(cidr[2]) <= (ip === 4 ? 32 : 128);
  }
  const match = /^(\[[\da-f:]+\]|[\w.*-]+)(?::(\d{1,5}))?$/i.exec(value);
  if (!match || (match[2] && !(+match[2] > 0 && +match[2] <= 65535))) return false;
  const host = match[1]!;
  if (host.startsWith('[')) return isIP(host.slice(1, -1)) === 6;
  return (
    host.length <= 253 &&
    host
      .replace(/^\*?\./, '')
      .split('.')
      .every((label) => /^[\w](?:[\w-]{0,61}\w)?$/.test(label))
  );
}

export function gitProxyEnv(env: NodeJS.ProcessEnv) {
  const result: NodeJS.ProcessEnv = {};
  for (const name of ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY']) {
    for (const key of [name, name.toLowerCase()]) {
      const value = env[key];
      if (!value || value.length > 4096 || /\p{Cc}/u.test(value)) continue;
      if (name === 'NO_PROXY' ? value.split(',').every((host) => noProxyHost(host.trim())) : proxyUrl(value))
        result[key] = value;
    }
  }
  return result;
}

function gitFailure(error: unknown) {
  if (!(error instanceof Error)) return;
  const stderr = 'stderr' in error && typeof error.stderr === 'string' ? error.stderr : error.message;
  let upstreamFailure = false;
  for (const match of stderr.matchAll(
    /(?:^|returned error:|HTTP(?:\/[\d.]+)?(?: code)?|status(?: code)?)\s*[:=]?\s*([45]\d\d)\b/gim,
  )) {
    if (match[1]!.startsWith('4')) return;
    upstreamFailure = true;
  }
  // A rejected request can also end with RPC failed / EOF. Never replay it.
  if (
    (!upstreamFailure && /\bcurl 22\b/i.test(stderr)) ||
    /authentication failed|could not read username|invalid username|access denied|permission denied|not authorized|unauthorized|forbidden/i.test(
      stderr,
    ) ||
    /certificate (?:verify failed|verification failed|problem|has expired)|self.signed certificate|unable to get local issuer certificate/i.test(
      stderr,
    ) ||
    /repository not found|couldn't find remote ref|invalid refspec|cannot lock ref|non-fast-forward|stale info|rejected/i.test(
      stderr,
    )
  )
    return;
  if ('killed' in error && error.killed) return 'Git timeout';
  if (
    upstreamFailure ||
    /SSL_ERROR_SYSCALL|SSL_connect|SSL_read|gnutls_handshake|TLS(?:v[\d.]+)?[ _-]handshake|RPC failed/i.test(stderr) ||
    /timed? out|timeout|operation too slow|TLS connection was non-properly terminated|\bEOF\b|ECONNRESET|connection (?:reset|refused|closed)|could not resolve (?:host|proxy)|failed to connect|unable to connect|network is unreachable|empty reply|remote end hung up|broken pipe|recv failure|curl (?:6|7|16|18|28|35|52|55|56|92)\b|HTTP\/2 stream/i.test(
      stderr,
    )
  )
    return 'Git transport failure';
}

// push may have reached the remote even if its response was lost.
export function runGitNetwork<T>(command: string, run: () => Promise<T>) {
  const read = command === 'ls-remote' || command === 'fetch';
  return retryRead(read ? [400, 1200, 2500] : [], async () => {
    try {
      return await run();
    } catch (error) {
      const reason = gitFailure(error);
      if (!reason) throw error;
      throw new GithubUnavailable(reason);
    }
  });
}
