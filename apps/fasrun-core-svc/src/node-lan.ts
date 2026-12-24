import { createServer, type ServerOptions } from 'node:https';
import { once } from 'node:events';
import { CLI_MANIFEST_PATH, NODE_ENROLL_PATH, isPrivateIPv4 } from '@fasrun/plugin-environment-common';
import type { FastifyInstance } from 'fastify';

// Share the enrollment grant store and distribution handlers, never expose the portal or general API.
export function nodeLanListener(app: FastifyInstance, tls: ServerOptions) {
  const server = createServer({ ...tls, minVersion: 'TLSv1.2', requestTimeout: 15000 }, (req, res) => {
    const path = req.url ?? '';
    if (req.method === 'GET' && (path === '/healthz' || path === '/readyz')) {
      res.writeHead(200).end('OK');
      return;
    }
    if (
      (req.method === 'POST' && path === NODE_ENROLL_PATH) ||
      (req.method === 'GET' &&
        (path === CLI_MANIFEST_PATH || /^\/downloads\/cli\/[a-zA-Z0-9._-]+\.(?:tgz|tar\.gz)$/.test(path)))
    ) {
      // Use only the bound interface for absolute distribution URLs.
      req.headers.host = req.socket.localAddress + ':' + req.socket.localPort;
      app.routing(req, res);
      return;
    }
    res.writeHead(404).end();
  });
  return {
    async start(host: string, port: number) {
      if (!isPrivateIPv4(host) && host !== '127.0.0.1') throw new Error('节点接入仅允许绑定指定的内网 IPv4 地址。');
      server.listen(port, host);
      await once(server, 'listening');
      const addr = server.address();
      if (!addr || typeof addr === 'string') throw new Error('节点接入监听失败。');
      return 'https://' + host + ':' + addr.port;
    },
    async stop() {
      if (!server.listening) return;
      server.close();
      server.closeAllConnections();
      await once(server, 'close');
    },
  };
}
