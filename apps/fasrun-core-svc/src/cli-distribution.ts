import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { open, readFile, readdir, realpath } from 'node:fs/promises';
import { join, sep } from 'node:path';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  CLI_MANIFEST_PATH,
  DEFAULT_CLI_PACKAGE,
  DEFAULT_NODE_VERSION,
  belowRecommended,
  evaluateNodeVersionPolicy,
  type CliManifest,
  type NodeVersionPolicy,
} from '@fasrun/plugin-environment-common';
import { installScript } from './install-script.js';

const safeName = /^[a-zA-Z0-9._-]+\.(?:tgz|tar\.gz)$/;
const config = {
  fasrunAuth: {
    permission: 'public',
    risk: { readOnly: true, destructive: false, idempotent: true },
    summary: 'Public Fasrun node installation resources',
  },
} as const;
const route = { config };
function origin(req: FastifyRequest, configured?: string) {
  const raw = configured || req.protocol + '://' + req.host;
  if (!/^https?:\/\/(?:[a-z0-9.-]+|\[[0-9a-f:]+\])(?::\d+)?\/?$/i.test(raw))
    throw Object.assign(new Error('Invalid public origin'), { statusCode: 400 });
  return new URL(raw).origin;
}
async function artifact(dir: string, name: string) {
  if (!safeName.test(name)) return;
  const root = await realpath(dir);
  const path = join(root, name);
  const resolved = await realpath(path);
  if (!resolved.startsWith(root + sep) || resolved !== path) return;
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  if ((await handle.stat()).isFile()) return handle;
  await handle.close();
}

export function registerCliDistribution(
  server: FastifyInstance,
  env: Readonly<Record<string, string | undefined>>,
  baseline: NodeVersionPolicy | (() => Promise<NodeVersionPolicy>),
  version?: string,
  publicUrl?: string,
) {
  const dir = env.FASRUN_CLI_DIST_DIR;
  const pkg = env.FASRUN_CLI_NPM_PACKAGE || DEFAULT_CLI_PACKAGE;
  const registry = env.FASRUN_CLI_NPM_REGISTRY || 'https://registry.npmjs.org';
  if (
    !/^(?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*$/i.test(pkg) ||
    !/^https?:\/\/[\w.:[\]-]+(?:\/[\w./~-]*)?$/.test(registry)
  )
    throw Error('Invalid CLI npm channel');
  const npm = { package: pkg, registry };
  const address = (req: FastifyRequest) => origin(req, publicUrl);
  async function release() {
    const policy = typeof baseline === 'function' ? await baseline() : baseline;
    let recommendedVersion = !evaluateNodeVersionPolicy(DEFAULT_NODE_VERSION, policy).compatible
      ? policy.minSupportedVersion
      : DEFAULT_NODE_VERSION;
    let filename: string | undefined;
    const entries = dir
      ? await readdir(dir, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
          if (error.code === 'ENOENT') return [];
          throw error;
        })
      : [];
    for (const entry of entries) {
      if (!entry.isFile() || !safeName.test(entry.name)) continue;
      const candidate =
        entry.name.match(/(?:^|[-_.])v?(\d+\.\d+\.\d+)\.(?:tgz|tar\.gz)$/)?.[1] ?? policy.minSupportedVersion;
      if (!evaluateNodeVersionPolicy(candidate, policy).compatible) continue;
      if (!filename || belowRecommended(recommendedVersion, candidate)) {
        filename = entry.name;
        recommendedVersion = candidate;
      }
    }
    return { filename, nodeVersionPolicy: { ...policy, recommendedVersion } };
  }
  async function joinGuide(req: FastifyRequest, reply: FastifyReply) {
    const base = address(req);
    const guide = await readFile(new URL('../../../JOIN.md', import.meta.url), 'utf8').catch(() =>
      readFile(new URL('./JOIN.md', import.meta.url), 'utf8'),
    );
    return reply
      .header('Access-Control-Allow-Origin', '*')
      .type('text/markdown; charset=utf-8')
      .send(
        '> 控制平面 ' +
          base +
          '  \n> [安装 Fasrun CLI](' +
          base +
          '/install.sh)\n\n' +
          guide
            .replaceAll('https://fasrun.example.com', base)
            .replaceAll('npm install -g @fasrun/cli', 'npm install -g ' + pkg + ' --registry ' + registry),
      );
  }
  server.get('/join/JOIN.md', route, joinGuide);
  // The portal proxies /api only and restricts browser connections to its own origin.
  server.get('/api/environment/v1/cli/JOIN.md', route, joinGuide);
  server.get('/install.sh', route, async (req, reply) =>
    reply.type('text/x-shellscript; charset=utf-8').send(installScript(address(req))),
  );
  server.get(CLI_MANIFEST_PATH, route, async (req, reply) => {
    const base = address(req);
    const { filename, nodeVersionPolicy } = await release();
    const installScriptUrl = base + '/install.sh';
    const channels: CliManifest['channels'] = { script: { url: installScriptUrl }, npm };
    if (dir && filename) {
      const file = await artifact(dir, filename);
      if (!file) return reply.code(404).send();
      const hash = createHash('sha256');
      for await (const chunk of file.createReadStream()) hash.update(chunk as Buffer);
      channels.tarball = {
        url: base + '/downloads/cli/' + filename,
        sha256: hash.digest('hex'),
        filename,
        version: nodeVersionPolicy.recommendedVersion,
      };
    }
    return reply.header('cache-control', 'no-store').send({
      controlPlaneVersion: version || DEFAULT_NODE_VERSION,
      nodeVersionPolicy,
      installScriptUrl,
      joinGuideUrl: base + '/join/JOIN.md',
      channels,
    } satisfies CliManifest);
  });
  if (dir)
    server.get('/downloads/cli/:filename', route, async (req, reply) => {
      const name = (req.params as { filename: string }).filename;
      const file = await artifact(dir, name).catch(() => undefined);
      if (!file) return reply.code(404).send();
      return reply
        .type('application/gzip')
        .header('content-disposition', 'attachment; filename="' + name + '"')
        .send(file.createReadStream());
    });
  return { npm, release };
}
