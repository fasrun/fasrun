// FASRUN-PORTAL-WEB host (SF-1 D-5, SF-7 T001): serves the Rsbuild output with strict plugin-derived CSP; ready when the page can be read.
import { constants } from 'node:fs';
import { access, readFile, stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPortalCspHeader } from '@fasrun/frontend-app';
import type { FrontendPluginManifest } from '@fasrun/frontend-plugin-api';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { pino, type Logger } from 'pino';
import { registerHostRoutes } from './http.js';

/** Loopback by default; container images and the Helm chart set 0.0.0.0 (SF-1 T018, T019). */
export const DEFAULT_HOST = '127.0.0.1';
export const DEFAULT_PORT = 7013;

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.map': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

export interface PortalHostOptions {
  env?: Readonly<Record<string, string | undefined>>;
  logger?: Logger;
  /** Directory with the built page; defaults to dist/web next to the built server. */
  webRoot?: string;
  /** Registered frontend plugins whose declared externalOrigins are allowlisted in CSP. */
  plugins?: readonly FrontendPluginManifest[];
}

export interface PortalHost {
  readonly server: FastifyInstance;
  readonly logger: Logger;
  readonly port: number;
  /** Listen address from FASRUN_PORTAL_HOST. */
  readonly hostname: string;
  /** Content-Security-Policy header enforced on portal page responses. */
  readonly cspHeader: string;
  stop(): Promise<void>;
}

export function createPortalHost(options: PortalHostOptions = {}): PortalHost {
  const env = options.env ?? process.env;
  const logger = options.logger ?? pino({ base: { component: 'fasrun-portal-web' } });
  const webRoot = resolve(options.webRoot ?? fileURLToPath(new URL('../web/', import.meta.url)));
  const index = join(webRoot, 'index.html');
  const extraOrigins = (env.FASRUN_PORTAL_CSP_EXTRA_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const cspHeader = buildPortalCspHeader(options.plugins ?? [], extraOrigins.length > 0 ? { extraOrigins } : undefined);
  const server = Fastify({ logger: false });
  registerHostRoutes(server, logger, { ready: () => access(index, constants.R_OK) });

  const serve = async (request: FastifyRequest, reply: FastifyReply) => {
    let path: string;
    try {
      path = decodeURIComponent(new URL(request.url, 'http://portal.invalid').pathname);
    } catch {
      return reply.code(400).send();
    }
    const file = resolve(webRoot, `.${path}`);
    if (file !== webRoot && !file.startsWith(webRoot + sep)) return reply.code(404).send();
    const isFile = await stat(file).then(
      (s) => s.isFile(),
      () => false,
    );
    // Unknown paths fall back to the page, which handles its own routes.
    const target = isFile ? file : index;
    const body = await readFile(target).catch(() => undefined);
    if (!body) return reply.code(404).send();
    const contentType = CONTENT_TYPES[extname(target)] ?? 'application/octet-stream';
    if (contentType.startsWith('text/html')) {
      reply.header('content-security-policy', cspHeader);
      reply.header('x-content-type-options', 'nosniff');
    }
    return reply.type(contentType).send(body);
  };
  server.get('/', serve);
  server.get('/*', serve);

  return {
    server,
    logger,
    port: Number(env.FASRUN_PORTAL_PORT ?? DEFAULT_PORT),
    hostname: env.FASRUN_PORTAL_HOST ?? DEFAULT_HOST,
    cspHeader,
    stop: () => server.close(),
  };
}
