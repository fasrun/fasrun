// Plugin manifest schema, integrity verification, version compatibility, and permission diffing (SF-9 T001, D-1, R-platform-023).
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import {
  PLUGIN_CONFIG_SCOPES,
  PLUGIN_HOOK_NAMES,
  PLUGIN_PLATFORM_SERVICE_NAMES,
  PLUGIN_RUNTIME_MODES,
  type PluginManifest,
  type PluginPermissionsDeclaration,
} from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import { validRange } from 'semver';
import { z } from 'zod';

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?$/;
const SHA256_RE = /^[a-f0-9]{64}$/i;

export const PluginPackageCompositionSchema = z
  .object({
    name: z.string().min(1).max(160),
    role: z.enum(['common', 'node', 'react', 'backend', 'web', 'backend-module', 'web-module']),
  })
  .strict();

export const PluginCapabilityDeclarationSchema = z
  .object({
    capabilityId: z.string().min(1).max(160),
    extensionPoint: z.string().min(1).max(160),
    contractVersion: z.string().min(1).max(32).optional(),
    methodMap: z.record(z.string().min(1), z.string().min(1)),
    config: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export const PluginConfigFieldDeclarationSchema = z
  .object({
    key: z.string().min(1).max(120),
    type: z.enum(['string', 'secret', 'number', 'boolean', 'enum', 'string_array']),
    description: z.string().min(1).max(500),
    required: z.boolean().optional(),
    defaultValue: z.unknown().optional(),
    enumValues: z.array(z.string().min(1)).optional(),
    secret: z.boolean().optional(),
    maxLength: z.number().int().positive().optional(),
    scopes: z.array(z.enum(PLUGIN_CONFIG_SCOPES)).min(1),
    overridable: z.boolean().optional(),
  })
  .strict();

export const PluginPermissionPointDeclarationSchema = z
  .object({
    code: z.string().min(1).max(120),
    displayName: z.string().min(1).max(120),
    description: z.string().min(1).max(500),
    suggestedRoles: z.array(z.string().min(1)).optional(),
  })
  .strict();

export const PluginPermissionsDeclarationSchema = z
  .object({
    platformServices: z.array(z.enum(PLUGIN_PLATFORM_SERVICE_NAMES)),
    dataCategories: z.array(z.string().min(1)),
    dataLabels: z.array(z.string().min(1)),
    outboundDomains: z.array(z.string().min(1)),
    fileStorageQuotaBytes: z
      .number()
      .int()
      .nonnegative()
      .max(1024 * 1024 * 1024),
    publishEvents: z.array(z.string().min(1)),
    subscribeEvents: z.array(z.string().min(1)),
    registeredSteps: z.array(z.string().min(1)),
    extensionPoints: z.array(z.string().min(1)),
  })
  .strict();

export const PluginIntegrityDeclarationSchema = z
  .object({
    contentSha256: z.string().regex(SHA256_RE, 'contentSha256 must be a 64-character hex SHA-256 digest'),
    publisherSignature: z.string().min(1).max(512),
    algorithm: z.enum(['hmac-sha256', 'ed25519']).optional(),
  })
  .strict();

const pluginName = z
  .string()
  .regex(/^(?:fasrun\.builtin\.)?[a-z0-9][a-z0-9-]{1,62}$/, 'Plugin name must be lowercase alphanumeric with hyphens');
const dependencies = z.record(
  pluginName,
  z
    .string()
    .trim()
    .min(1)
    .max(160)
    .refine((range) => validRange(range) !== null),
);
const key = z.string().trim().min(1).max(120);
const sections = z.array(
  z.strictObject({
    key,
    title: key,
    scope: z.enum(['platform', 'organization', 'team']),
    permissionPoint: key.optional(),
    fieldKeys: z.array(key).min(1),
    description: z.string().max(500).optional(),
  }),
);
export function validSettings(m: {
  settingsSections?: z.infer<typeof sections> | undefined;
  configSchema: { key: string; scopes?: string[] | undefined }[];
  permissionPoints: { code: string }[];
}) {
  const seen = new Set<string>();
  for (const section of m.settingsSections ?? []) {
    const id = section.scope + ':' + section.key;
    if (
      seen.has(id) ||
      (section.permissionPoint && !m.permissionPoints.some((p) => p.code === section.permissionPoint))
    )
      return false;
    seen.add(id);
    for (const field of section.fieldKeys) {
      const f = m.configSchema.find((x) => x.key === field);
      const ref = 'field:' + section.scope + ':' + field;
      if (!f || seen.has(ref) || (f.scopes && !f.scopes.includes(section.scope))) return false;
      seen.add(ref);
    }
  }
  return true;
}
export const PluginManifestSchema = z
  .object({
    builtIn: z.boolean().optional(),
    externalOrigins: z
      .array(
        z.url({ protocol: /^https$/ }).refine((raw) => {
          const u = URL.parse(raw);
          if (!u) return false;
          return !u.username && !u.password && !u.hostname.includes('*') && u.pathname === '/' && !u.search && !u.hash;
        }, 'Expected an HTTPS origin'),
      )
      .optional(),
    extensions: z
      .array(
        z.strictObject({
          kind: z.string().min(1),
          id: z.string().optional(),
          surface: z.string().optional(),
          path: z.string().optional(),
          group: z.string().optional(),
          semanticGroup: z.string().optional(),
          replacesBuiltInId: z.string().optional(),
          target: z.string().optional(),
          card: z.record(z.string(), z.unknown()).optional(),
          tabKey: z.string().optional(),
          label: z.string().optional(),
          title: z.string().optional(),
          requiredPermissions: z.array(z.string()).optional(),
        }),
      )
      .optional(),
    name: pluginName,
    pluginDependencies: dependencies.optional(),
    settingsSections: sections.optional(),
    assistantTools: z
      .array(
        z.strictObject({
          name: z.string().regex(/^[a-z][a-z0-9_.-]{0,99}$/),
          title: z.string().trim().min(1).max(120),
          description: z.string().trim().min(1).max(500),
          readOnly: z.boolean(),
          requiredPermission: z.string().trim().min(1).optional(),
          capabilityId: z.string().min(1).max(160),
          method: z.string().regex(/^[a-zA-Z][\w.-]{0,99}$/),
          categories: z.array(z.string().trim().min(1)).optional(),
        }),
      )
      .max(100)
      .optional(),
    version: z.string().regex(SEMVER_RE, 'Plugin version must be valid SemVer'),
    publisher: z.string().min(1).max(120),
    displayName: z.string().min(1).max(160).optional(),
    description: z.string().min(1).max(1000).optional(),
    packages: z.array(PluginPackageCompositionSchema).min(1),
    compatibility: z
      .object({
        fasrunVersionRange: z.string().min(1).max(120),
        nodeVersionRange: z.string().min(1).max(120).optional(),
      })
      .strict(),
    runtimeMode: z.enum(PLUGIN_RUNTIME_MODES),
    capabilities: z.array(PluginCapabilityDeclarationSchema),
    configSchema: z.array(PluginConfigFieldDeclarationSchema),
    permissionPoints: z.array(PluginPermissionPointDeclarationSchema),
    permissions: PluginPermissionsDeclarationSchema,
    lifecycleHooks: z.array(z.enum(PLUGIN_HOOK_NAMES)),
    integrity: PluginIntegrityDeclarationSchema,
  })
  .strict()
  .refine(
    (m) =>
      new Set(m.assistantTools?.map((t) => t.name)).size === (m.assistantTools?.length ?? 0) &&
      m.assistantTools?.every((t) => m.capabilities.some((c) => c.capabilityId === t.capabilityId)) !== false,
    'Duplicate assistant tool or undeclared capabilityId',
  )
  .refine(validSettings, 'Invalid settings scope, permission or field');

/** Parses and validates a raw plugin manifest object against the strict Zod contract. */
export function parsePluginManifest(raw: unknown): PluginManifest {
  const result = PluginManifestSchema.safeParse(raw);
  if (!result.success) {
    throw new FasrunError(
      ErrorCodes.VALIDATION_FAILED,
      `Invalid plugin manifest: ${result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
      { problemCode: 'plugin.manifest_invalid' },
    );
  }
  return result.data as PluginManifest;
}

export function computeContentSha256(artifactBytes: Uint8Array): string {
  return createHash('sha256').update(artifactBytes).digest('hex');
}

export function signPluginDigest(contentSha256: string, signingKey: string): string {
  return createHmac('sha256', signingKey).update(contentSha256).digest('hex');
}

export function verifyPluginIntegrity(input: {
  readonly artifactBytes: Uint8Array;
  readonly manifest: PluginManifest;
  readonly publisherSigningKey?: string;
}): { readonly ok: boolean; readonly actualSha256: string; readonly reason?: string } {
  const actualSha256 = computeContentSha256(input.artifactBytes);
  if (actualSha256.toLowerCase() !== input.manifest.integrity.contentSha256.toLowerCase()) {
    return { ok: false, actualSha256, reason: 'content_sha256_mismatch' };
  }
  if (input.publisherSigningKey) {
    const expectedSig = signPluginDigest(actualSha256, input.publisherSigningKey);
    const a = Buffer.from(expectedSig, 'utf8');
    const b = Buffer.from(input.manifest.integrity.publisherSignature, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return { ok: false, actualSha256, reason: 'publisher_signature_invalid' };
    }
  }
  return { ok: true, actualSha256 };
}

function parseSemverTuple(version: string): readonly [number, number, number] {
  const match = SEMVER_RE.exec(version.trim());
  if (!match?.[1] || !match[2] || !match[3]) {
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, `Invalid semver "${version}"`, {
      version,
      problemCode: 'plugin.invalid_semver',
    });
  }
  return [Number.parseInt(match[1], 10), Number.parseInt(match[2], 10), Number.parseInt(match[3], 10)];
}

function compareSemver(a: readonly [number, number, number], b: readonly [number, number, number]): number {
  if (a[0] !== b[0]) return a[0] - b[0];
  if (a[1] !== b[1]) return a[1] - b[1];
  return a[2] - b[2];
}

/** Evaluates simple SemVer ranges (`>=1.0.0 <2.0.0`, `^1.2.0`, `1.4.0`). */
export function isVersionCompatible(currentVersion: string, range: string): boolean {
  const current = parseSemverTuple(currentVersion);
  const tokens = range
    .trim()
    .split(/\s+/)
    .filter((t) => t.length > 0);
  if (tokens.length === 0) return false;
  for (const token of tokens) {
    if (token.startsWith('>=')) {
      if (compareSemver(current, parseSemverTuple(token.slice(2))) < 0) return false;
    } else if (token.startsWith('<=')) {
      if (compareSemver(current, parseSemverTuple(token.slice(2))) > 0) return false;
    } else if (token.startsWith('>')) {
      if (compareSemver(current, parseSemverTuple(token.slice(1))) <= 0) return false;
    } else if (token.startsWith('<')) {
      if (compareSemver(current, parseSemverTuple(token.slice(1))) >= 0) return false;
    } else if (token.startsWith('^')) {
      const base = parseSemverTuple(token.slice(1));
      if (compareSemver(current, base) < 0) return false;
      if (current[0] !== base[0]) return false;
    } else {
      if (compareSemver(current, parseSemverTuple(token)) !== 0) return false;
    }
  }
  return true;
}

export interface PluginPermissionDiff {
  readonly hasAddedPermissions: boolean;
  readonly addedPlatformServices: readonly string[];
  readonly addedOutboundDomains: readonly string[];
  readonly addedDataCategories: readonly string[];
  readonly addedPublishEvents: readonly string[];
  readonly addedSubscribeEvents: readonly string[];
  readonly addedPermissionPoints: readonly string[];
}

function addedItems(prev: readonly string[], next: readonly string[]): readonly string[] {
  const prevSet = new Set(prev);
  return next.filter((item) => !prevSet.has(item));
}

/** Computes newly requested permissions between an installed manifest (or null for fresh install) and a target manifest. */
export function diffPluginPermissions(
  previous: Pick<PluginManifest, 'permissions' | 'permissionPoints'> | null,
  next: Pick<PluginManifest, 'permissions' | 'permissionPoints'>,
): PluginPermissionDiff {
  const emptyPerms: PluginPermissionsDeclaration = {
    platformServices: [],
    dataCategories: [],
    dataLabels: [],
    outboundDomains: [],
    fileStorageQuotaBytes: 0,
    publishEvents: [],
    subscribeEvents: [],
    registeredSteps: [],
    extensionPoints: [],
  };
  const prevPerms = previous?.permissions ?? emptyPerms;
  const prevPoints = previous?.permissionPoints.map((p) => p.code) ?? [];
  const nextPoints = next.permissionPoints.map((p) => p.code);

  const addedPlatformServices = addedItems(prevPerms.platformServices, next.permissions.platformServices);
  const addedOutboundDomains = addedItems(prevPerms.outboundDomains, next.permissions.outboundDomains);
  const addedDataCategories = addedItems(prevPerms.dataCategories, next.permissions.dataCategories);
  const addedPublishEvents = addedItems(prevPerms.publishEvents, next.permissions.publishEvents);
  const addedSubscribeEvents = addedItems(prevPerms.subscribeEvents, next.permissions.subscribeEvents);
  const addedPermissionPoints = addedItems(prevPoints, nextPoints);

  const hasAddedPermissions =
    addedPlatformServices.length > 0 ||
    addedOutboundDomains.length > 0 ||
    addedDataCategories.length > 0 ||
    addedPublishEvents.length > 0 ||
    addedSubscribeEvents.length > 0 ||
    addedPermissionPoints.length > 0 ||
    next.permissions.fileStorageQuotaBytes > prevPerms.fileStorageQuotaBytes;

  return {
    hasAddedPermissions,
    addedPlatformServices,
    addedOutboundDomains,
    addedDataCategories,
    addedPublishEvents,
    addedSubscribeEvents,
    addedPermissionPoints,
  };
}
