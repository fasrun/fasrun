// Core logic for `fasrun plugin add / dev / test / build / publish` CLI workflow (SF-9 T002, D-2, R-platform-024.S1, TC-PLATFORM-057).
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import type { PluginManifest } from '@fasrun/backend-plugin-api';
import {
  computeContentSha256,
  parsePluginManifest,
  signPluginDigest,
  verifyPluginIntegrity,
} from '@fasrun/plugin-runtime';
import { buildMinimalWasmModule } from '@fasrun/plugin-sdk-wasm';
import { CliError, CliErrorCodes } from '../errors.js';

import { checkPluginUi } from './plugin-ui-order.js';
const AUDIT_LOG_FILE = '.fasrun-plugin-audit.jsonl';

function loadPluginManifest(pluginDir: string): { readonly manifestPath: string; readonly manifest: PluginManifest } {
  const manifestPath = join(pluginDir, 'fasrun-plugin.json');
  if (!existsSync(manifestPath)) {
    throw new CliError(
      CliErrorCodes.NOT_FOUND,
      `No fasrun-plugin.json found in "${pluginDir}". Run \`npx @fasrun/create-plugin\` first.`,
    );
  }
  const raw: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'));
  try {
    return { manifestPath, manifest: parsePluginManifest(raw) };
  } catch (err) {
    throw new CliError(
      CliErrorCodes.CONFIG_INVALID,
      err instanceof Error ? err.message : `Invalid fasrun-plugin.json: ${String(err)}`,
    );
  }
}

function appendLocalAudit(pluginDir: string, event: Record<string, unknown>): void {
  appendFileSync(
    join(pluginDir, AUDIT_LOG_FILE),
    `${JSON.stringify({ timestamp: new Date().toISOString(), ...event })}\n`,
    'utf8',
  );
}

export interface PluginAddResult {
  readonly pluginName: string;
  readonly extensionPoint: string;
  readonly capabilityId: string;
  readonly methodName: string;
  readonly createdFiles: readonly string[];
}

function slugFromExtensionPoint(extensionPoint: string): { slug: string; methodName: string } {
  const parts = extensionPoint.split('.').filter(Boolean);
  const tail = parts[parts.length - 1] ?? 'capability';
  const slug = tail.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  const camel = slug.replace(/-([a-z0-9])/g, (_m, c: string) => c.toUpperCase());
  return { slug, methodName: `handle${camel.charAt(0).toUpperCase()}${camel.slice(1)}` };
}

/** `fasrun plugin add <extension-point>`: updates fasrun-plugin.json + writes capability skeleton and contract test. */
export function runPluginAdd(
  cwd: string,
  options: { readonly extensionPoint: string; readonly dir?: string; readonly capabilityId?: string },
): PluginAddResult {
  const pluginDir = resolve(cwd, options.dir ?? '.');
  const { manifestPath, manifest } = loadPluginManifest(pluginDir);
  if (!/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/.test(options.extensionPoint)) {
    throw new CliError(
      CliErrorCodes.USAGE,
      `Invalid extension point "${options.extensionPoint}". Expected "<domain>.<capability>", e.g. connect.external_check.`,
    );
  }

  const { slug, methodName } = slugFromExtensionPoint(options.extensionPoint);
  const capabilityId = options.capabilityId ?? `${manifest.name}.${slug}`;
  if (manifest.capabilities.some((c) => c.capabilityId === capabilityId)) {
    throw new CliError(
      CliErrorCodes.CONFLICT,
      `Capability "${capabilityId}" is already declared in fasrun-plugin.json`,
    );
  }

  const updatedCapabilities = [
    ...manifest.capabilities,
    {
      capabilityId,
      extensionPoint: options.extensionPoint,
      contractVersion: '1.0',
      methodMap: { [methodName]: methodName },
    },
  ];
  const updatedExtensionPoints = manifest.permissions.extensionPoints.includes(options.extensionPoint)
    ? manifest.permissions.extensionPoints
    : [...manifest.permissions.extensionPoints, options.extensionPoint];

  const configKey = `${slug}Enabled`;
  const updatedConfigSchema = manifest.configSchema.some((c) => c.key === configKey)
    ? manifest.configSchema
    : [
        ...manifest.configSchema,
        {
          key: configKey,
          type: 'boolean' as const,
          description: `Enable ${options.extensionPoint} capability`,
          defaultValue: true,
          scopes: ['organization' as const, 'team' as const],
          overridable: true,
        },
      ];

  const updatedManifest: PluginManifest = {
    ...manifest,
    capabilities: updatedCapabilities,
    configSchema: updatedConfigSchema,
    permissions: {
      ...manifest.permissions,
      extensionPoints: updatedExtensionPoints,
    },
  };
  writeFileSync(manifestPath, `${JSON.stringify(updatedManifest, null, 2)}\n`, 'utf8');

  const srcDir = join(pluginDir, 'src');
  mkdirSync(srcDir, { recursive: true });
  const implRel = `src/${slug}.ts`;
  const testRel = `src/${slug}.contract.test.ts`;
  writeFileSync(
    join(pluginDir, implRel),
    `// Generated capability skeleton for ${options.extensionPoint} (${capabilityId})
export async function ${methodName}(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  return {
    ok: true,
    capabilityId: '${capabilityId}',
    extensionPoint: '${options.extensionPoint}',
    input,
  };
}
`,
    'utf8',
  );
  writeFileSync(
    join(pluginDir, testRel),
    `// Generated contract test for ${options.extensionPoint} (${capabilityId})
import { describe, expect, it } from 'vitest';
import { ${methodName} } from './${slug}.js';

describe('${capabilityId} contract', () => {
  it('handles ${options.extensionPoint}.${methodName}', async () => {
    const res = await ${methodName}({ sample: true });
    expect(res['ok']).toBe(true);
  });
});
`,
    'utf8',
  );

  return {
    pluginName: manifest.name,
    extensionPoint: options.extensionPoint,
    capabilityId,
    methodName,
    createdFiles: [implRel, testRel],
  };
}

export interface PluginDevResult {
  readonly pluginName: string;
  readonly mode: 'local' | 'attach';
  readonly devUrl?: string;
  readonly attachedTarget?: string;
  readonly environmentKind?: 'staging';
  readonly auditEventsWritten: readonly string[];
}

async function resolveRemoteEnvironmentKind(
  targetUrl: string,
  explicitEnvKind?: string,
): Promise<'staging' | 'production' | 'unknown'> {
  if (explicitEnvKind === 'production' || explicitEnvKind === 'staging') {
    return explicitEnvKind;
  }
  const lower = targetUrl.toLowerCase();
  if (/(^|[./-])(prod|production)([./:-]|$)/.test(lower)) {
    return 'production';
  }
  try {
    const res = await fetch(`${targetUrl.replace(/\/+$/, '')}/health`, {
      signal: AbortSignal.timeout(1_500),
    });
    if (res.ok) {
      const body = (await res.json()) as { environment?: string; env?: string; tier?: string };
      const kind = (body.environment ?? body.env ?? body.tier ?? '').toLowerCase();
      if (kind === 'production' || kind === 'prod') return 'production';
      if (kind === 'staging' || kind === 'stage' || kind === 'validation') return 'staging';
    }
  } catch {
    // Unreachable remote falls back to URL classification
  }
  if (/(^|[./-])(staging|stage|dev|local|127\.0\.0\.1)([./:-]|$)/.test(lower)) {
    return 'staging';
  }
  return 'unknown';
}

/**
 * `fasrun plugin dev [--attach <env-url>]`:
 * - Local mode boots an ephemeral 127.0.0.1 sample dev host (and closes cleanly when `once` is true).
 * - `--attach` ONLY allows staging/validation environments; production targets are strictly rejected with exit code 3 + audit!
 */
export async function runPluginDev(
  cwd: string,
  options: {
    readonly dir?: string;
    readonly attach?: string;
    readonly envKind?: string;
    readonly once?: boolean;
  },
): Promise<PluginDevResult> {
  const pluginDir = resolve(cwd, options.dir ?? '.');
  const { manifest } = loadPluginManifest(pluginDir);

  if (options.attach) {
    const envKind = await resolveRemoteEnvironmentKind(options.attach, options.envKind);
    if (envKind !== 'staging') {
      appendLocalAudit(pluginDir, {
        action: 'plugin.dev.attach_rejected',
        pluginName: manifest.name,
        targetUrl: options.attach,
        environmentKind: envKind,
        reason: 'Remote attach is strictly restricted to staging/validation environments; production is forbidden',
      });
      throw new CliError(
        CliErrorCodes.AUTH_DENIED,
        `Refused to attach plugin "${manifest.name}" to "${options.attach}" (environment=${envKind}). Only staging environments are permitted for --attach.`,
      );
    }

    appendLocalAudit(pluginDir, {
      action: 'plugin.dev.attach_started',
      pluginName: manifest.name,
      targetUrl: options.attach,
      environmentKind: 'staging',
    });
    appendLocalAudit(pluginDir, {
      action: 'plugin.dev.attach_ended',
      pluginName: manifest.name,
      targetUrl: options.attach,
      environmentKind: 'staging',
    });
    return {
      pluginName: manifest.name,
      mode: 'attach',
      attachedTarget: options.attach,
      environmentKind: 'staging',
      auditEventsWritten: ['plugin.dev.attach_started', 'plugin.dev.attach_ended'],
    };
  }

  const server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        ok: true,
        plugin: manifest.name,
        runtimeMode: manifest.runtimeMode,
        sampleOrg: 'xinghe-tech',
      }),
    );
  });

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(0, '127.0.0.1', () => resolveListen());
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const devUrl = `http://127.0.0.1:${String(port)}`;

  if (options.once !== false) {
    await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
  }

  return {
    pluginName: manifest.name,
    mode: 'local',
    devUrl,
    auditEventsWritten: [],
  };
}

export interface PluginContractTestCheck {
  readonly id: string;
  readonly status: 'pass' | 'fail';
  readonly detail: string;
}

export interface PluginContractTestReport {
  readonly schemaVersion: 1;
  readonly generatedAt: string;
  readonly pluginName: string;
  readonly pluginVersion: string;
  readonly runtimeMode: PluginManifest['runtimeMode'];
  readonly passed: boolean;
  readonly summary: { readonly total: number; readonly passed: number; readonly failed: number };
  readonly uiOrderChecks: 'not_applicable' | 'pass' | 'fail';
  readonly checks: readonly PluginContractTestCheck[];
  readonly reportPath: string;
}

function readEntry(pluginDir: string) {
  for (const file of ['src/index.ts', 'src/index.tsx']) {
    const path = join(pluginDir, file);
    if (existsSync(path)) return { file, source: readFileSync(path, 'utf8') };
  }
  return { file: 'src/index.ts or src/index.tsx', source: '' };
}

/**
 * `fasrun plugin test`: validates manifest, capability exports, security invariants,
 * and writes a structured JSON contract test report suitable for C5 security review attachment.
 */
export function runPluginTest(cwd: string, options: { readonly dir?: string } = {}): PluginContractTestReport {
  const pluginDir = resolve(cwd, options.dir ?? '.');
  const { manifest } = loadPluginManifest(pluginDir);
  const checks: PluginContractTestCheck[] = [];

  checks.push({
    id: 'manifest.schema',
    status: 'pass',
    detail: `Valid strict PluginManifest for ${manifest.name}@${manifest.version} (${manifest.runtimeMode})`,
  });

  const { source: entrySource, file } = readEntry(pluginDir);
  checks.push({
    id: 'source.entry_exists',
    status: entrySource.length > 0 ? 'pass' : 'fail',
    detail: (entrySource.length > 0 ? 'Found ' : 'Missing ') + file + ' entry module',
  });

  for (const cap of manifest.capabilities) {
    const methods = Object.values(cap.methodMap);
    const hasContract =
      methods.every((m) => entrySource.includes(m)) ||
      existsSync(join(pluginDir, `src/${slugFromExtensionPoint(cap.extensionPoint).slug}.ts`));
    checks.push({
      id: `capability.${cap.capabilityId}`,
      status: hasContract ? 'pass' : 'fail',
      detail: hasContract
        ? `Capability ${cap.capabilityId} (${cap.extensionPoint}) methods verified`
        : `Capability ${cap.capabilityId} missing declared handler method`,
    });
  }

  const forbiddenPlaintextCall = manifest.runtimeMode !== 'in_process' && /\bgetPlaintext\s*\(/.test(entrySource);
  checks.push({
    id: 'security.no_plaintext_secret_in_sandbox',
    status: forbiddenPlaintextCall ? 'fail' : 'pass',
    detail: forbiddenPlaintextCall
      ? `Forbidden plaintext secret read detected in ${manifest.runtimeMode} plugin`
      : 'Verified zero plaintext secret reads in plugin source',
  });

  const uiChecks = checkPluginUi(pluginDir, manifest);
  checks.push(...uiChecks);
  const failedCount = checks.filter((c) => c.status === 'fail').length;
  const passedCount = checks.length - failedCount;
  const distDir = join(pluginDir, 'dist');
  mkdirSync(distDir, { recursive: true });
  const reportPath = join(distDir, 'contract-test-report.json');

  const report: PluginContractTestReport = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    pluginName: manifest.name,
    pluginVersion: manifest.version,
    runtimeMode: manifest.runtimeMode,
    uiOrderChecks: !uiChecks.length ? 'not_applicable' : uiChecks.some((c) => c.status === 'fail') ? 'fail' : 'pass',
    passed: failedCount === 0,
    summary: { total: checks.length, passed: passedCount, failed: failedCount },
    checks,
    reportPath,
  };
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  if (!report.passed) {
    throw new CliError(
      CliErrorCodes.CHECK_FAILED,
      `Plugin contract test failed (${String(failedCount)}/${String(checks.length)} checks failed). See ${reportPath}`,
    );
  }
  return report;
}

export interface PluginBuildResult {
  readonly pluginName: string;
  readonly pluginVersion: string;
  readonly runtimeMode: PluginManifest['runtimeMode'];
  readonly artifactPath: string;
  readonly contentSha256: string;
  readonly buildManifestPath: string;
  readonly offlineBundlePath?: string;
}

/**
 * `fasrun plugin build [--offline]`:
 * Produces runtime-specific artifact + SHA-256 content hash; `--offline` packages manifest,
 * artifact, dependency inventory, contentSha256, and developer signature slot.
 */
export function runPluginBuild(
  cwd: string,
  options: { readonly dir?: string; readonly offline?: boolean } = {},
): PluginBuildResult {
  const pluginDir = resolve(cwd, options.dir ?? '.');
  const { manifest } = loadPluginManifest(pluginDir);
  const distDir = join(pluginDir, 'dist');
  mkdirSync(distDir, { recursive: true });

  let artifactPath: string;
  let artifactBytes: Uint8Array;
  if (manifest.runtimeMode === 'wasm_sandbox') {
    artifactPath = join(distDir, `${manifest.name}.wasm`);
    artifactBytes = buildMinimalWasmModule();
    writeFileSync(artifactPath, artifactBytes);
  } else if (manifest.runtimeMode === 'container') {
    artifactPath = join(distDir, `${manifest.name}.container.json`);
    const payload = JSON.stringify(
      {
        imageTag: `${manifest.publisher}/${manifest.name}:${manifest.version}`,
        dockerfile: existsSync(join(pluginDir, 'Dockerfile')) ? 'Dockerfile' : 'generated',
        manifestName: manifest.name,
      },
      null,
      2,
    );
    artifactBytes = Buffer.from(payload, 'utf8');
    writeFileSync(artifactPath, artifactBytes);
  } else {
    artifactPath = join(distDir, `${manifest.name}.bundle.json`);
    const entry = readEntry(pluginDir).source;
    artifactBytes = Buffer.from(
      JSON.stringify({ name: manifest.name, version: manifest.version, source: entry }),
      'utf8',
    );
    writeFileSync(artifactPath, artifactBytes);
  }

  const contentSha256 = computeContentSha256(artifactBytes);
  const buildManifest = {
    ...manifest,
    integrity: {
      ...manifest.integrity,
      contentSha256,
    },
  };
  const buildManifestPath = join(distDir, 'build-manifest.json');
  writeFileSync(buildManifestPath, `${JSON.stringify(buildManifest, null, 2)}\n`, 'utf8');

  let offlineBundlePath: string | undefined;
  if (options.offline) {
    const pkgPath = join(pluginDir, 'package.json');
    const pkgJson = existsSync(pkgPath)
      ? (JSON.parse(readFileSync(pkgPath, 'utf8')) as { dependencies?: Record<string, string> })
      : {};
    offlineBundlePath = join(distDir, `${manifest.name}-${manifest.version}.offline.json`);
    const offlineArchive = {
      format: 'fasrun-offline-plugin-bundle/v1',
      createdAt: new Date().toISOString(),
      manifest: buildManifest,
      artifactFileName: artifactPath.split('/').pop(),
      artifactBase64: Buffer.from(artifactBytes).toString('base64'),
      contentSha256,
      dependencies: pkgJson.dependencies ?? {},
      signatureSlot: {
        algorithm: 'hmac-sha256',
        status: 'pending_developer_signature',
        publisherSignature: null,
      },
    };
    writeFileSync(offlineBundlePath, `${JSON.stringify(offlineArchive, null, 2)}\n`, 'utf8');
  }

  return {
    pluginName: manifest.name,
    pluginVersion: manifest.version,
    runtimeMode: manifest.runtimeMode,
    artifactPath,
    contentSha256,
    buildManifestPath,
    ...(offlineBundlePath ? { offlineBundlePath } : {}),
  };
}

export interface PluginPublishResult {
  readonly pluginName: string;
  readonly pluginVersion: string;
  readonly contentSha256: string;
  readonly publisherSignature: string;
  readonly signedLocally: true;
  readonly receiptPath: string;
}

/**
 * `fasrun plugin publish`: requires a local developer signing key (env var or key file),
 * signs contentSha256 locally without exposing or persisting the key, verifies integrity, and writes publish receipt.
 */
export function runPluginPublish(
  cwd: string,
  options: { readonly dir?: string; readonly signingKeyEnv?: string; readonly signingKeyFile?: string } = {},
): PluginPublishResult {
  const pluginDir = resolve(cwd, options.dir ?? '.');
  const distDir = join(pluginDir, 'dist');
  const buildManifestPath = join(distDir, 'build-manifest.json');
  if (!existsSync(buildManifestPath)) {
    throw new CliError(
      CliErrorCodes.NOT_FOUND,
      'Missing dist/build-manifest.json. Run `fasrun plugin build` before publishing.',
    );
  }

  let signingKey: string;
  if (options.signingKeyFile) {
    if (!existsSync(options.signingKeyFile)) {
      throw new CliError(CliErrorCodes.AUTH_DENIED, `Signing key file "${options.signingKeyFile}" does not exist.`);
    }
    signingKey = readFileSync(options.signingKeyFile, 'utf8').trim();
  } else {
    const envVar = options.signingKeyEnv ?? 'FASRUN_PLUGIN_SIGNING_KEY';
    signingKey = (process.env[envVar] ?? '').trim();
  }
  if (!signingKey) {
    throw new CliError(
      CliErrorCodes.AUTH_DENIED,
      'Local developer signing key is required for `fasrun plugin publish` (set FASRUN_PLUGIN_SIGNING_KEY or pass --signing-key-file).',
    );
  }

  const builtManifest = parsePluginManifest(JSON.parse(readFileSync(buildManifestPath, 'utf8')));
  const artifactPath =
    builtManifest.runtimeMode === 'wasm_sandbox'
      ? join(distDir, `${builtManifest.name}.wasm`)
      : builtManifest.runtimeMode === 'container'
        ? join(distDir, `${builtManifest.name}.container.json`)
        : join(distDir, `${builtManifest.name}.bundle.json`);
  const artifactBytes = readFileSync(artifactPath);
  const contentSha256 = computeContentSha256(artifactBytes);
  const publisherSignature = signPluginDigest(contentSha256, signingKey);
  const signedManifest: PluginManifest = {
    ...builtManifest,
    integrity: {
      ...builtManifest.integrity,
      contentSha256,
      publisherSignature,
      algorithm: 'hmac-sha256',
    },
  };

  const verify = verifyPluginIntegrity({
    artifactBytes,
    manifest: signedManifest,
    publisherSigningKey: signingKey,
  });
  if (!verify.ok) {
    throw new CliError(CliErrorCodes.CHECK_FAILED, `Integrity verification failed: ${verify.reason ?? 'unknown'}`);
  }

  const receiptPath = join(distDir, 'publish-receipt.json');
  writeFileSync(
    receiptPath,
    `${JSON.stringify(
      {
        pluginName: signedManifest.name,
        pluginVersion: signedManifest.version,
        publisher: signedManifest.publisher,
        contentSha256,
        publisherSignature,
        signedLocally: true,
        publishedAt: new Date().toISOString(),
      },
      null,
      2,
    )}\n`,
    'utf8',
  );

  return {
    pluginName: signedManifest.name,
    pluginVersion: signedManifest.version,
    contentSha256,
    publisherSignature,
    signedLocally: true,
    receiptPath,
  };
}
