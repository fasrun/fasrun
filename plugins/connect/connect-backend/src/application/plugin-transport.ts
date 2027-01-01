import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { BlockList } from 'node:net';
const blocked = new BlockList();
for (const [ip, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3],
  ['168.63.129.16', 32],
] as const)
  blocked.addSubnet(ip, bits);
// Pin a validated IPv4 address to the TLS connection. SNI and certificate checks still use the original hostname.
export async function send(
  url: URL,
  headers: Record<string, string>,
  body: string | undefined,
  signal: AbortSignal,
  method = 'POST',
  limit = 65536,
) {
  const answers = await lookup(url.hostname, { all: true, family: 4 });
  if (!answers.length || answers.some((a) => blocked.check(a.address))) throw Error('address denied');
  return new Promise<unknown>((resolve, reject) => {
    const client = request(
      url,
      {
        method,
        headers,
        signal,
        agent: false,
        family: 4,
        lookup: (_name, _options, done) => done(null, answers[0]!.address, 4),
      },
      (res) => {
        if (res.statusCode !== 200 && !(method === 'POST' && res.statusCode === 201)) {
          res.destroy();
          reject(Object.assign(Error('invalid status'), { status: res.statusCode }));
          return;
        }
        const chunks: Buffer[] = [];
        let bytes = 0;
        res.on('error', reject);
        res.on('data', (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > limit) res.destroy(Error('oversize'));
          else chunks.push(chunk);
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString()));
          } catch {
            reject(Error('invalid response'));
          }
        });
      },
    );
    client.on('error', reject);
    client.end(body);
  });
}
export function pluginTransport(hostname: string, mock?: typeof fetch): typeof fetch {
  return async (input, init) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    if (url.origin !== 'https://' + hostname || url.username || url.password) throw Error('Invalid destination');
    const signal = init?.signal ?? AbortSignal.timeout(12000);
    const limit = 1048576;
    if (mock) {
      const response = await mock(url.href, { ...init, signal, redirect: 'error' });
      if (!response.ok || response.redirected || !response.body)
        throw Object.assign(Error('Invalid upstream response'), { status: response.status });
      const reader = response.body.getReader() as ReadableStreamDefaultReader<Uint8Array>;
      const chunks: Uint8Array[] = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > limit) {
          await reader.cancel();
          throw Error('oversize');
        }
        chunks.push(value);
      }
      return new Response(Buffer.concat(chunks));
    }
    return Response.json(
      await send(
        url,
        Object.fromEntries(new Headers(init?.headers)),
        typeof init?.body === 'string' ? init.body : undefined,
        signal,
        init?.method ?? 'GET',
        limit,
      ),
    );
  };
}
