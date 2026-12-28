import { ExecutorHealth, credentialStamp } from './executor-health.js';
import { runtimeLabels, executors } from './node-capabilities.js';
import { createDispatchHandler, type DispatchOptions } from './node-dispatch.js';
// A join grant authorizes a public key once. Only the local CLI ever holds the private key.
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync, X509Certificate } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import {
  createNodeGrpcClient,
  nodeProcessScope,
  computePemCertFingerprint256,
  type NodeGrpcClientOptions,
} from '@fasrun/plugin-environment-backend';
import { NODE_ENROLL_PATH } from '@fasrun/plugin-environment-common';
import { CliError, CliErrorCodes } from '../errors.js';
import type { NodeJoinStateFile } from './node-join-wizard.js';

type Connection = Pick<NodeGrpcClientOptions, 'orgId' | 'target' | 'declaration'> & {
  detectedLabels?: Record<string, string>;
  nodeId: string;
  serverName?: string;
};

export async function readJoinToken() {
  process.stderr.write('请粘贴一次性接入令牌，按回车确认（输入隐藏）\n');
  const reader = createInterface({ input: process.stdin, terminal: !!process.stdin.isTTY, historySize: 0 });
  try {
    for await (const line of reader) return line.trim();
    return '';
  } finally {
    reader.close();
    process.stdin.pause();
  }
}

export function deviceType() {
  try {
    if (process.platform === 'darwin') {
      const model = execFileSync('/usr/sbin/sysctl', ['-n', 'hw.model'], { encoding: 'utf8', timeout: 1200 }).trim();
      if (/^MacBook/.test(model)) return 'laptop';
      // Some newer Macs use generic model numbers.
      return execFileSync('/usr/bin/pmset', ['-g', 'batt'], { encoding: 'utf8', timeout: 1200 }).includes(
        'InternalBattery',
      )
        ? 'laptop'
        : 'desktop';
    }
    if (process.platform === 'linux') {
      const chassis = Number(readFileSync('/sys/class/dmi/id/chassis_type', 'utf8'));
      return [8, 9, 10, 14, 31, 32].includes(chassis) ? 'laptop' : 'server';
    }
  } catch {
    /* Chassis details are optional on VMs and containers. */
  }
  return undefined;
}
export async function enrollNode(
  input: NodeJoinStateFile['inputs'],
  token: string,
  fetchFn: typeof fetch,
): Promise<Connection> {
  const address = new URL(input.controlPlaneUrl);
  if (address.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(address.hostname))
    throw new CliError(CliErrorCodes.CONFIG_INVALID, '远程接入必须使用 HTTPS。');
  if (!token)
    throw new CliError(CliErrorCodes.USAGE, '请在执行节点页生成接入令牌，使用 --token-stdin 或 FASRUN_JOIN_TOKEN。');
  const certs = join(input.outputDir, 'certs');
  if (existsSync(certs))
    throw new CliError(CliErrorCodes.CONFIG_INVALID, '本地证书目录已存在，请使用 --resume 或选择新的 --output-dir。');
  const [installed, detected] = await Promise.all([executors({}, { startupBudgetMs: 500 }), runtimeLabels()]);
  if (!installed.length)
    throw new CliError(CliErrorCodes.CONFIG_INVALID, '未检测到可用的 Codex、Claude Code 或 agy，请先安装执行器。');
  const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const publicKey = pair.publicKey.export({ format: 'pem', type: 'spki' });
  const res = await fetchFn(input.controlPlaneUrl + NODE_ENROLL_PATH, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify({
      publicKey,
      declaration: {
        name: input.nodeName,
        nodeVersion: input.nodeVersion,
        labels: { os: process.platform, arch: process.arch, ...detected, deviceType: deviceType(), ...input.labels },
        enabledCallModes: [input.callMode],
        executors: installed,
      },
    }),
  });
  if (!res.ok)
    throw new CliError(
      CliErrorCodes.CHECK_FAILED,
      res.status === 401
        ? '接入令牌失效，请刷新后重试。'
        : res.status === 403
          ? '团队授权不匹配，请重新选择服务团队。'
          : '节点登记失败 HTTP ' + res.status + '，请检查节点版本和签发配置。',
    );
  const data = (await res.json()) as Connection & { certificate: string; ca: string; port: number };
  const cert = new X509Certificate(data.certificate);
  if (
    !cert.checkPrivateKey(pair.privateKey) ||
    !cert.verify(new X509Certificate(data.ca).publicKey) ||
    computePemCertFingerprint256(data.certificate) !== data.declaration.certFingerprint ||
    !Number.isInteger(data.port) ||
    data.port < 1 ||
    data.port > 65535
  )
    throw new CliError(CliErrorCodes.CHECK_FAILED, '服务端返回的证书、节点身份或端口无效。');
  mkdirSync(certs, { mode: 0o700 });
  for (const [name, content] of [
    ['node.crt', data.certificate],
    ['ca.crt', data.ca],
    ['node.key', pair.privateKey.export({ format: 'pem', type: 'pkcs8' })],
  ] as const) {
    writeFileSync(join(certs, name), content, { mode: 0o600, flag: 'wx' });
  }
  return {
    orgId: data.orgId,
    nodeId: data.nodeId,
    declaration: data.declaration,
    detectedLabels: Object.fromEntries(Object.entries(detected).filter(([key]) => !(key in input.labels))),
    target: address.hostname + ':' + data.port,
    ...(data.serverName ? { serverName: data.serverName } : {}),
  };
}

export async function serveNode(
  configFile: string,
  onReady: (nodeId: string | undefined, nodeCode?: string) => void,
  options: DispatchOptions = {},
) {
  const config = JSON.parse(readFileSync(configFile, 'utf8')) as {
    connection?: Connection;
    labels?: Record<string, string>;
    pnpmStoreDir?: string;
    prewarmDependencies?: boolean;
    stallTimeoutMs?: number;
    codexAppServer?: boolean;
    repositories?: Record<string, string>;
    personalSubscriptionLoggedIn?: Parameters<typeof executors>[0];
    tls: { certPath: string; keyPath: string; caPath: string };
  };
  const connection = config.connection;
  if (!connection) throw new CliError(CliErrorCodes.CONFIG_INVALID, '旧配置尚未登记，请重新生成令牌并在新目录接入。');
  const { orgId, declaration, target, serverName } = connection;
  const hardware = deviceType();
  const custom = Object.fromEntries(
    Object.entries(declaration.labels).filter(([key, value]) => connection.detectedLabels?.[key] !== value),
  );
  const health = new ExecutorHealth();
  const scope = await nodeProcessScope(connection.nodeId);

  const handler = createDispatchHandler(orgId, (frame) => client.sendFrame(frame), {
    ...(config.pnpmStoreDir ? { pnpmStoreDir: config.pnpmStoreDir } : {}),
    ...(config.prewarmDependencies ? { prewarmDependencies: true } : {}),
    ...(config.repositories ? { repositories: config.repositories } : {}),
    codexAppServer: config.codexAppServer === true,
    ...(scope ? { processScope: scope } : {}),
    ...(typeof config.stallTimeoutMs === 'number' && config.stallTimeoutMs > 0
      ? { stallTimeoutMs: config.stallTimeoutMs }
      : {}),
    ...options,
    onPersonalResult(key, failure) {
      health.record(key, failure);
      // gRPC preserves order. A chain retry must see this account's new state
      // before the failure status of the previous attempt is delivered.
      reportHealth();
      options.onPersonalResult?.(key, failure);
    },
  });
  const stopped = Promise.withResolvers<void>();
  const stop = () => stopped.resolve();
  let online = false;
  let generation = 0;
  let nextProbe = 0;
  // Do not treat the enrollment file as proof of the current account.
  let previous: Connection['declaration']['executors'] = declaration.executors.map((e) => ({
    ...e,
    models: [],
    personalSubscriptionLoggedIn: false,
  }));
  let nextStamp = 0;
  const checkCredentials = async () => {
    nextStamp = Infinity;
    try {
      const invalidated = await health.invalidateChanged(previous, credentialStamp);
      if (invalidated) {
        ++generation;
        previous = invalidated;
        pending = previous;
        nextProbe = 0;
      }
    } finally {
      nextStamp = Date.now() + 15000;
    }
  };
  let lastHealth = '';
  const scheduleProbe = (entries: typeof previous, transient: boolean) => {
    if (entries.length) previous = entries;
    nextProbe = Date.now() + (transient || entries.some((e) => !e.models?.length) ? 30_000 : 300_000);
  };
  let pending: Connection['declaration']['executors'] | undefined;
  let mismatch = false;
  const client = createNodeGrpcClient({
    orgId,
    declaration,
    async refreshDeclaration() {
      const current = ++generation;
      pending = undefined;
      let transient = false;
      const [detected, installed] = await Promise.all([
        runtimeLabels(),
        executors(config.personalSubscriptionLoggedIn, {
          startupBudgetMs: 500,
          previous,
          onTransient() {
            transient = true;
          },
          onDiscovery(entries) {
            if (generation === current) {
              pending = entries;
              scheduleProbe(entries, transient);
            }
          },
        }),
      ]);
      if (current === generation) scheduleProbe(installed, transient);
      if (!installed.length) throw new CliError(CliErrorCodes.CONFIG_INVALID, '未检测到执行器');
      return {
        ...declaration,
        labels: { ...detected, ...(hardware ? { deviceType: hardware } : {}), ...custom, ...config.labels },
        executors: health.apply(installed),
      };
    },
    onFrameReceived: (frame) => {
      if (online && !mismatch) return handler.receive(frame);
    },
    target,
    tls: {
      caCertPem: readFileSync(config.tls.caPath),
      clientCertPem: readFileSync(config.tls.certPath),
      clientKeyPem: readFileSync(config.tls.keyPath),
      ...(serverName ? { serverNameOverride: serverName } : {}),
    },
    onTerminalError: stop,
    onConnected: ({ nodeId, nodeCode }) => {
      if (nodeId !== connection.nodeId) {
        mismatch = true;
        stop();
        return;
      }
      online = true;
      onReady(nodeId, nodeCode);
    },
  });
  function reportHealth() {
    if (!online || mismatch || !client.isConnected()) return;
    const entries = health.apply(pending ?? previous);
    const snapshot = entries.map((e) => [e.executor, e.availability, e.cooldownUntil].join(':')).join(',');
    if (entries.length && (pending || snapshot !== lastHealth)) {
      client.sendFrame({ kind: 'heartbeat', payload: { ts: new Date().toISOString(), executors: entries } });
      lastHealth = snapshot;
      pending = undefined;
    }
  }
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  // The transport unrefs its retry timers. Keep the worker alive while the network is down.
  const monitor = setInterval(() => {
    if (online && !client.isConnected()) {
      online = false;
      onReady(undefined);
    }
    if (!online || mismatch) return;
    if (Date.now() >= nextStamp) void checkCredentials();
    if (Date.now() >= nextProbe) {
      nextProbe = Infinity;
      const current = generation;
      let transient = false;
      void executors(config.personalSubscriptionLoggedIn, {
        previous,
        onTransient() {
          transient = true;
        },
      })
        .then((entries) => {
          if (current !== generation) return;
          scheduleProbe(entries, transient || !entries.length);
          if (entries.length) pending = entries;
        })
        .catch(() => {
          if (current === generation) nextProbe = Date.now() + 30_000;
        });
    }
    reportHealth();
  }, 1000);
  try {
    await scope?.cleanup();
    await checkCredentials();
    await client.start();
    await stopped.promise;
    if (mismatch || client.getTerminalError())
      throw new CliError(CliErrorCodes.AUTH_DENIED, '节点连接已被控制平面拒绝，请检查证书与授权。');
  } finally {
    clearInterval(monitor);
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
    await handler.stop();
    await scope?.cleanup();
    await client.stop();
  }
}
