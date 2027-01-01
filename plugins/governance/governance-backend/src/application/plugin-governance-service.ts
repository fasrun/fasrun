import type { PluginInstallationRecord } from '@fasrun/plugin-governance-common';
// Application service for third-party plugin distribution, compatibility check, permission diff,
// security-review SoD, approval, lifecycle transitions, config hierarchy, and trusted publishers (SF-9 T001, D-1, R-platform-023).
import { configFields, validateConfig } from './plugin-config.js';
import { isDeepStrictEqual } from 'node:util';
import { builtIns, catalog, OFFICIAL_PUBLISHER, SYSTEM_ACTOR, PUBLIC_KEY_REF } from './plugin-catalog.js';
import type { PluginReviewRequestRecord } from '@fasrun/plugin-governance-common';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type {
  PluginGovernanceRuntimeMode,
  PluginInstallationStatus,
  PluginPermissionDiffSummary,
  PluginPermissionGrant,
} from '@fasrun/plugin-governance-common';
import { PLATFORM_AUDIT_ORG_ID } from '@fasrun/plugin-governance-common';
import type { PluginGovernanceService } from '@fasrun/plugin-governance-node';
import type { PluginGovernanceRepository } from '../infrastructure/plugin-governance-repository.js';

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?$/;
const SHA256_RE = /^[a-f0-9]{64}$/i;

function parseSemver(v: string): readonly [number, number, number] {
  const m = SEMVER_RE.exec(v.trim());
  if (!m?.[1] || !m[2] || !m[3]) {
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, `Invalid SemVer "${v}"`, {
      problemCode: 'governance.plugin_invalid_semver',
    });
  }
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function cmpSemver(a: readonly [number, number, number], b: readonly [number, number, number]): number {
  if (a[0] !== b[0]) return a[0] - b[0];
  if (a[1] !== b[1]) return a[1] - b[1];
  return a[2] - b[2];
}

function isCompatibleRange(currentVersion: string, range: string): boolean {
  const cur = parseSemver(currentVersion);
  const tokens = range.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;
  for (const tok of tokens) {
    if (tok.startsWith('>=')) {
      if (cmpSemver(cur, parseSemver(tok.slice(2))) < 0) return false;
    } else if (tok.startsWith('<=')) {
      if (cmpSemver(cur, parseSemver(tok.slice(2))) > 0) return false;
    } else if (tok.startsWith('>')) {
      if (cmpSemver(cur, parseSemver(tok.slice(1))) <= 0) return false;
    } else if (tok.startsWith('<')) {
      if (cmpSemver(cur, parseSemver(tok.slice(1))) >= 0) return false;
    } else if (tok.startsWith('^')) {
      const base = parseSemver(tok.slice(1));
      if (cmpSemver(cur, base) < 0 || cur[0] !== base[0]) return false;
    } else if (cmpSemver(cur, parseSemver(tok)) !== 0) {
      return false;
    }
  }
  return true;
}

function extractStringArray(obj: unknown, key: string): readonly string[] {
  if (!obj || typeof obj !== 'object') return [];
  const raw = (obj as Record<string, unknown>)[key];
  return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : [];
}

function extractPermissionCodes(manifest: Readonly<Record<string, unknown>>): readonly string[] {
  const raw = manifest['permissionPoints'];
  if (!Array.isArray(raw)) return [];
  return raw
    .map((p) => (p && typeof p === 'object' ? (p as Record<string, unknown>)['code'] : undefined))
    .filter((v): v is string => typeof v === 'string');
}

function computePermissionDiff(
  prevManifest: Readonly<Record<string, unknown>> | null,
  nextManifest: Readonly<Record<string, unknown>>,
): PluginPermissionDiffSummary {
  const prevPerms = prevManifest?.['permissions'];
  const nextPerms = nextManifest['permissions'];
  const diff = (prev: readonly string[], next: readonly string[]) => {
    const s = new Set(prev);
    return next.filter((v) => !s.has(v));
  };
  const addedPlatformServices = diff(
    extractStringArray(prevPerms, 'platformServices'),
    extractStringArray(nextPerms, 'platformServices'),
  );
  const addedOutboundDomains = diff(
    extractStringArray(prevPerms, 'outboundDomains'),
    extractStringArray(nextPerms, 'outboundDomains'),
  );
  const addedDataCategories = diff(
    extractStringArray(prevPerms, 'dataCategories'),
    extractStringArray(nextPerms, 'dataCategories'),
  );
  const addedPublishEvents = diff(
    extractStringArray(prevPerms, 'publishEvents'),
    extractStringArray(nextPerms, 'publishEvents'),
  );
  const addedSubscribeEvents = diff(
    extractStringArray(prevPerms, 'subscribeEvents'),
    extractStringArray(nextPerms, 'subscribeEvents'),
  );
  const addedPermissionPoints = diff(
    prevManifest ? extractPermissionCodes(prevManifest) : [],
    extractPermissionCodes(nextManifest),
  );
  const prevQuota =
    prevPerms && typeof prevPerms === 'object'
      ? Number((prevPerms as Record<string, unknown>)['fileStorageQuotaBytes'] ?? 0)
      : 0;
  const nextQuota =
    nextPerms && typeof nextPerms === 'object'
      ? Number((nextPerms as Record<string, unknown>)['fileStorageQuotaBytes'] ?? 0)
      : 0;

  const hasAddedPermissions =
    addedPlatformServices.length > 0 ||
    addedOutboundDomains.length > 0 ||
    addedDataCategories.length > 0 ||
    addedPublishEvents.length > 0 ||
    addedSubscribeEvents.length > 0 ||
    addedPermissionPoints.length > 0 ||
    nextQuota > prevQuota;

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

function extractManifestHeader(manifest: Readonly<Record<string, unknown>>): {
  readonly pluginName: string;
  readonly version: string;
  readonly publisher: string;
  readonly runtimeMode: PluginGovernanceRuntimeMode;
  readonly contentSha256: string;
  readonly fasrunVersionRange: string;
} {
  const pluginName = typeof manifest['name'] === 'string' ? manifest['name'].trim() : '';
  const version = typeof manifest['version'] === 'string' ? manifest['version'].trim() : '';
  const publisher = typeof manifest['publisher'] === 'string' ? manifest['publisher'].trim() : '';
  const runtimeMode = manifest['runtimeMode'];
  const integrity = manifest['integrity'] as Record<string, unknown> | undefined;
  const contentSha256 = typeof integrity?.['contentSha256'] === 'string' ? integrity['contentSha256'].trim() : '';
  const compatibility = manifest['compatibility'] as Record<string, unknown> | undefined;
  const fasrunVersionRange =
    typeof compatibility?.['fasrunVersionRange'] === 'string' ? compatibility['fasrunVersionRange'].trim() : '';

  if (!pluginName || !version || !publisher || !fasrunVersionRange) {
    throw new FasrunError(
      ErrorCodes.VALIDATION_FAILED,
      'Plugin manifest requires name, version, publisher, and compatibility.fasrunVersionRange',
      { problemCode: 'governance.plugin_manifest_invalid' },
    );
  }
  parseSemver(version);
  if (runtimeMode !== 'in_process' && runtimeMode !== 'wasm_sandbox' && runtimeMode !== 'container') {
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Invalid plugin runtimeMode', {
      problemCode: 'governance.plugin_runtime_mode_invalid',
    });
  }
  if (!SHA256_RE.test(contentSha256)) {
    throw new FasrunError(
      ErrorCodes.VALIDATION_FAILED,
      'Plugin manifest integrity.contentSha256 must be 64-hex SHA-256',
      {
        problemCode: 'governance.plugin_integrity_invalid',
      },
    );
  }
  return { pluginName, version, publisher, runtimeMode, contentSha256, fasrunVersionRange };
}

function mergePermissionGrantsAdditively(
  existing: readonly PluginPermissionGrant[],
  incoming: readonly PluginPermissionGrant[],
): readonly PluginPermissionGrant[] {
  const map = new Map<string, Set<string>>();
  for (const grant of existing) {
    map.set(grant.permissionCode, new Set(grant.roles));
  }
  for (const grant of incoming) {
    const roles = map.get(grant.permissionCode) ?? new Set<string>();
    for (const r of grant.roles) roles.add(r);
    map.set(grant.permissionCode, roles);
  }
  return [...map.entries()].map(([permissionCode, roles]) => ({ permissionCode, roles: [...roles] }));
}

export interface CreatePluginGovernanceServiceOptions {
  readonly repository: PluginGovernanceRepository;
  readonly audit: AuditService;
  readonly currentFasrunVersion?: string;
  readonly validateManifest?: (manifest: Readonly<Record<string, unknown>>) => void;
  readonly checkDependencies?: (
    installed: readonly PluginInstallationRecord[],
    manifest: Readonly<Record<string, unknown>>,
    action: string,
  ) => void;
  readonly getHealth?: (orgId: string, name: string) => 'closed' | 'half_open' | 'open';
  readonly withLock?: <T>(
    orgId: string,
    key: string,
    run: (repo: PluginGovernanceRepository) => Promise<T>,
  ) => Promise<T>;
  readonly onPluginRequestSubmitted?: (request: PluginReviewRequestRecord) => Promise<void>;
  readonly onPluginSecurityReviewed?: (request: PluginReviewRequestRecord) => Promise<void>;
  readonly onPluginDecisionFinalized?: (request: PluginReviewRequestRecord) => Promise<void>;
}

export function createPluginGovernanceService(options: CreatePluginGovernanceServiceOptions): PluginGovernanceService {
  const { repository, audit } = options;
  const currentFasrunVersion = options.currentFasrunVersion ?? '1.0.0';

  async function decide(
    repository: PluginGovernanceRepository,
    input: Parameters<PluginGovernanceService['approveRequest']>[0],
  ) {
    const found = await repository.getReviewRequestById(input.orgId, input.reviewRequestId);
    if (!found) {
      throw new FasrunError(ErrorCodes.NOT_FOUND, `Plugin review request "${input.reviewRequestId}" not found`, {
        problemCode: 'governance.plugin_request_not_found',
      });
    }
    const req = found.record;
    if (req.status === 'approved' || req.status === 'rejected') {
      throw new FasrunError(ErrorCodes.CONFLICT, `Plugin request is already finalized (${req.status})`, {
        problemCode: 'governance.plugin_request_finalized',
      });
    }
    if (req.securityReviewedBy === input.approverId)
      throw new FasrunError(ErrorCodes.FORBIDDEN, '安全审查人与批准人必须不同');
    if (req.status !== 'security_reviewed') {
      await audit.record(
        { orgId: input.orgId, actorId: input.approverId, requestId: input.requestId },
        'governance.plugin.approve_blocked_unreviewed',
        { reviewRequestId: req.id, pluginName: req.pluginName },
      );
      throw new FasrunError(
        ErrorCodes.FORBIDDEN,
        'Plugin request adds permissions or runs in_process and MUST pass security review before approval',
        { problemCode: 'governance.plugin_security_review_required' },
      );
    }

    const codes = new Set(extractPermissionCodes(req.manifest));
    if (input.payload.permissionGrants?.some((g) => !codes.has(g.permissionCode)))
      throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '授权点必须来自申请清单');
    if (input.payload.decision === 'approve') {
      options.validateManifest?.(req.manifest);
      options.checkDependencies?.(await repository.listInstallations(input.orgId), req.manifest, req.kind);
    }
    const decided = await repository.recordApprovalDecision({
      orgId: input.orgId,
      id: req.id,
      approverId: input.approverId,
      status: input.payload.decision === 'approve' ? 'approved' : 'rejected',
      reason: input.payload.reason ?? null,
    });
    if (!decided) throw new FasrunError(ErrorCodes.CONFLICT, '申请已处理');
    if (input.payload.decision === 'reject') {
      await audit.record(
        { orgId: input.orgId, actorId: input.approverId, requestId: input.requestId },
        'governance.plugin.rejected',
        { reviewRequestId: req.id, pluginName: req.pluginName, reason: input.payload.reason ?? null },
      );

      return { request: decided };
    }

    const header = extractManifestHeader(req.manifest);
    const existing = await repository.getInstallationByName(input.orgId, req.pluginName);
    const mergedGrants = mergePermissionGrantsAdditively(
      existing?.grantedPermissions ?? [],
      input.payload.permissionGrants ?? [],
    );
    const nextStatus: PluginInstallationStatus =
      req.kind === 'uninstall' ? 'uninstalled' : req.kind === 'disable' ? 'disabled' : 'installed';

    const installation = await repository.upsertInstallation({
      orgId: input.orgId,
      pluginName: req.pluginName,
      pluginVersion: req.targetVersion,
      previousVersion:
        existing && existing.version !== req.targetVersion ? existing.version : (existing?.previousVersion ?? null),
      publisher: req.publisher,
      runtimeMode: req.runtimeMode,
      source: req.source,
      artifactRef: req.artifactRef,
      contentSha256: header.contentSha256,
      status: nextStatus,
      manifest: { ...req.manifest },
      grantedPermissions: mergedGrants,
      targetTeamIds: found.targetTeamIds.length > 0 ? found.targetTeamIds : (existing?.targetTeamIds ?? []),
      targetProjectIds: found.targetProjectIds.length > 0 ? found.targetProjectIds : (existing?.targetProjectIds ?? []),
      businessDataPreserved: true,
      actorId: input.approverId,
    });

    await audit.record(
      { orgId: input.orgId, actorId: input.approverId, requestId: input.requestId },
      'governance.plugin.approved',
      {
        reviewRequestId: req.id,
        installationId: installation.id,
        pluginName: installation.pluginName,
        version: installation.version,
        kind: req.kind,
        grantedPermissions: mergedGrants.map((g) => g.permissionCode),
      },
    );

    return { request: decided, installation };
  }
  const seeded = new Map<string, Promise<void>>();
  async function seedBuiltInPlugins(orgId: string) {
    await repository.seedPublisher(OFFICIAL_PUBLISHER, PUBLIC_KEY_REF, SYSTEM_ACTOR);
    const insert = (repo: PluginGovernanceRepository) => repo.seedInstallations(orgId, builtIns, SYSTEM_ACTOR);
    if (options.withLock) await options.withLock(orgId, 'builtin-plugins', insert);
    else await insert(repository);
  }
  function ensureDefaults(orgId: string) {
    let job = seeded.get(orgId);
    if (!job) {
      job = seedBuiltInPlugins(orgId).catch((error) => {
        seeded.delete(orgId);
        throw error;
      });
      seeded.set(orgId, job);
    }
    return job;
  }
  return {
    seedBuiltInPlugins,
    async listCatalog(orgId) {
      await ensureDefaults(orgId);
      const installed = new Set(
        (await repository.listInstallations(orgId)).filter((p) => p.status !== 'uninstalled').map((p) => p.pluginName),
      );
      return [...catalog, ...builtIns].map((item) => ({ ...item, installed: installed.has(item.manifest.name) }));
    },
    async listInstallations(orgId) {
      await ensureDefaults(orgId);
      const [rows, publishers] = await Promise.all([
        repository.listInstallations(orgId),
        repository.listTrustedPublishers(),
      ]);
      const trusted = new Set(publishers.map((p) => p.publisher));
      return rows.map((row) => ({
        ...row,
        ...(options.getHealth ? { circuitState: options.getHealth(orgId, row.pluginName) } : {}),
        trustedPublisher: trusted.has(row.publisher),
      }));
    },
    listReviewRequests: (orgId) => repository.listReviewRequests(orgId),
    listTrustedPublishers: () => repository.listTrustedPublishers(),

    async submitRequest(input) {
      const header = extractManifestHeader(input.payload.manifest);
      if (
        header.pluginName.startsWith('fasrun.builtin.') ||
        input.payload.manifest['builtIn'] ||
        (header.publisher === OFFICIAL_PUBLISHER &&
          !catalog.some(
            (item) =>
              item.source === input.payload.source &&
              item.artifactRef === input.payload.artifactRef &&
              isDeepStrictEqual(item.manifest, input.payload.manifest),
          ))
      ) {
        throw new FasrunError(ErrorCodes.FORBIDDEN, '内置插件和官方发布者标识仅限系统目录使用');
      }
      configFields(input.payload.manifest);
      options.validateManifest?.(input.payload.manifest);
      if (!isCompatibleRange(currentFasrunVersion, header.fasrunVersionRange)) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Plugin "${header.pluginName}@${header.version}" requires Fasrun ${header.fasrunVersionRange}, incompatible with ${currentFasrunVersion}`,
          { problemCode: 'governance.plugin_incompatible_version' },
        );
      }

      const existing = await repository.getInstallationByName(input.orgId, header.pluginName);
      if (input.payload.kind === 'install' && existing && existing.status !== 'uninstalled')
        throw new FasrunError(ErrorCodes.CONFLICT, '插件已安装，请改用升级申请');
      if (
        input.payload.kind !== 'install' &&
        (!existing || existing.status === 'uninstalled' || existing.publisher !== header.publisher)
      )
        throw new FasrunError(ErrorCodes.CONFLICT, '找不到与发布者匹配的已安装插件');
      if (header.runtimeMode === 'in_process') {
        const trusted = await repository.isTrustedPublisher(header.publisher);
        if (!trusted) {
          throw new FasrunError(
            ErrorCodes.FORBIDDEN,
            `Publisher "${header.publisher}" is not a trusted publisher; in_process mode is forbidden`,
            { publisher: header.publisher, problemCode: 'governance.plugin_in_process_untrusted' },
          );
        }
      }

      const permissionDiff = computePermissionDiff(existing ? existing.manifest : null, input.payload.manifest);
      const requiresSecurityReview =
        input.payload.kind === 'install' ||
        (input.payload.kind === 'upgrade' && permissionDiff.hasAddedPermissions) ||
        header.runtimeMode === 'in_process';

      const created = await repository.createReviewRequest({
        orgId: input.orgId,
        pluginName: header.pluginName,
        targetVersion: header.version,
        publisher: header.publisher,
        runtimeMode: header.runtimeMode,
        kind: input.payload.kind,
        source: input.payload.source,
        artifactRef: input.payload.artifactRef,
        manifest: input.payload.manifest,
        permissionDiff,
        requiresSecurityReview,
        status: requiresSecurityReview ? 'pending_security_review' : 'security_reviewed',
        requestedBy: input.requestedBy,
        targetTeamIds: input.payload.targetTeamIds ?? [],
        targetProjectIds: input.payload.targetProjectIds ?? [],
      });

      await audit.record(
        { orgId: input.orgId, actorId: input.requestedBy, requestId: input.requestId },
        'governance.plugin.requested',
        {
          requestId: created.id,
          pluginName: created.pluginName,
          targetVersion: created.targetVersion,
          kind: created.kind,
          requiresSecurityReview,
        },
      );
      await options.onPluginRequestSubmitted?.(created);
      return created;
    },

    async securityReviewRequest(input) {
      const found = await repository.getReviewRequestById(input.orgId, input.reviewRequestId);
      if (!found) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Plugin review request "${input.reviewRequestId}" not found`, {
          problemCode: 'governance.plugin_request_not_found',
        });
      }
      const req = found.record;
      if (req.status !== 'pending_security_review') {
        throw new FasrunError(ErrorCodes.CONFLICT, `Plugin request is already in status "${req.status}"`, {
          problemCode: 'governance.plugin_request_not_pending_review',
        });
      }
      // Strict separation of duties: security reviewer MUST NOT be the requester!
      if (input.reviewerId === req.requestedBy) {
        await audit.record(
          { orgId: input.orgId, actorId: input.reviewerId, requestId: input.requestId },
          'governance.plugin.security_review_sod_blocked',
          { reviewRequestId: req.id, pluginName: req.pluginName },
        );
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          'Separation of duties violation: security reviewer cannot be the same user who requested the plugin',
          { problemCode: 'governance.plugin_security_review_sod_violation' },
        );
      }

      const nextStatus = input.payload.decision === 'approve' ? 'security_reviewed' : 'rejected';
      const updated = await repository.recordSecurityReview({
        orgId: input.orgId,
        id: req.id,
        reviewerId: input.reviewerId,
        status: nextStatus,
        notes: input.payload.notes ?? null,
      });

      if (!updated) throw new FasrunError(ErrorCodes.CONFLICT, '申请已审查');
      await audit.record(
        { orgId: input.orgId, actorId: input.reviewerId, requestId: input.requestId },
        nextStatus === 'security_reviewed'
          ? 'governance.plugin.security_reviewed'
          : 'governance.plugin.security_rejected',
        { reviewRequestId: req.id, pluginName: req.pluginName, decision: input.payload.decision },
      );
      await options.onPluginSecurityReviewed?.(updated);
      return updated;
    },

    async approveRequest(input) {
      // Commit the decision and corresponding installation together before notifying the applicant.
      const result = options.withLock
        ? await options.withLock(input.orgId, 'plugin-approval', (repo) => decide(repo, input))
        : await decide(repository, input);
      await options.onPluginDecisionFinalized?.(result.request);
      return result;
    },

    async transitionLifecycle(input) {
      // Serialize the dependency snapshot and state transition with installation approvals.
      if (options.withLock) {
        const { withLock, ...unlocked } = options;
        return withLock(input.orgId, 'plugin-approval', (repo) =>
          createPluginGovernanceService({ ...unlocked, repository: repo }).transitionLifecycle(input),
        );
      }
      const existing = await repository.getInstallationById(input.orgId, input.installationId);
      if (!existing) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Plugin installation "${input.installationId}" not found`, {
          problemCode: 'governance.plugin_installation_not_found',
        });
      }
      if (existing.status === 'uninstalled' || (existing.manifest['builtIn'] && input.payload.action === 'uninstall'))
        throw new FasrunError(ErrorCodes.CONFLICT, '已卸载插件不可操作，内置插件仅可停用');
      if (
        existing.pluginName === 'fasrun.builtin.feishu-bitable' &&
        ['start', 'enable'].includes(input.payload.action)
      ) {
        const { effectiveValues: v } = await this.resolveEffectiveConfig(input);
        if (!v['appToken'] || !v['tableId'] || !v['credentialRef'])
          throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '请先配置多维表格、数据表 ID 和凭据引用名');
      }
      if (
        existing.pluginName === 'fasrun.builtin.linear-ticket' &&
        ['start', 'enable'].includes(input.payload.action)
      ) {
        const { effectiveValues: v } = await this.resolveEffectiveConfig(input);
        if (!v['workspaceKey'] || !v['apiKeyRef'])
          throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '请先配置 Linear 工作区和凭据引用名');
      }
      if (
        existing.pluginName === 'fasrun.builtin.external-quality-gate' &&
        ['start', 'enable'].includes(input.payload.action)
      ) {
        const { effectiveValues: v } = await this.resolveEffectiveConfig(input);
        if (!v['endpointUrl'] || !v['apiTokenRef'])
          throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '请先配置门禁服务地址和凭据引用名');
      }
      if (input.payload.action === 'rollback') {
        if (!existing.previousVersion) {
          throw new FasrunError(ErrorCodes.CONFLICT, 'No previous plugin version available to roll back to', {
            problemCode: 'governance.plugin_no_previous_version',
          });
        }
        const prior = (await repository.listReviewRequests(input.orgId))
          .filter(
            (r) =>
              r.status === 'approved' &&
              r.pluginName === existing.pluginName &&
              r.targetVersion === existing.previousVersion &&
              (r.kind === 'upgrade' || r.kind === 'install'),
          )
          .sort((a, b) => Date.parse(b.approvedAt!) - Date.parse(a.approvedAt!))[0];
        if (!prior) throw new FasrunError(ErrorCodes.CONFLICT, '找不到上一版本的已批准清单');
        options.checkDependencies?.(await repository.listInstallations(input.orgId), prior.manifest, 'rollback');
        const grants = new Set(extractPermissionCodes(prior.manifest));
        const rolled = await repository.upsertInstallation({
          orgId: input.orgId,
          pluginName: existing.pluginName,
          status: 'running',
          pluginVersion: prior.targetVersion,
          previousVersion: existing.version,
          manifest: { ...prior.manifest },
          publisher: prior.publisher,
          runtimeMode: prior.runtimeMode,
          source: prior.source,
          artifactRef: prior.artifactRef,
          contentSha256: extractManifestHeader(prior.manifest).contentSha256,
          actorId: input.actorId,
          grantedPermissions: existing.grantedPermissions.filter((g) => grants.has(g.permissionCode)),
          targetTeamIds: existing.targetTeamIds,
          targetProjectIds: existing.targetProjectIds,
          businessDataPreserved: true,
        });
        await audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'governance.plugin.rolled_back',
          { installationId: existing.id, pluginName: existing.pluginName, toVersion: rolled.version },
        );
        return rolled;
      }

      const statusMap: Record<'enable' | 'start' | 'stop' | 'disable' | 'uninstall', PluginInstallationStatus> = {
        enable: 'enabled',
        start: 'running',
        stop: 'stopped',
        disable: 'disabled',
        uninstall: 'uninstalled',
      };
      options.checkDependencies?.(
        await repository.listInstallations(input.orgId),
        existing.manifest,
        input.payload.action,
      );
      const targetStatus = statusMap[input.payload.action];
      const updated = (await repository.updateInstallationStatus({
        orgId: input.orgId,
        id: existing.id,
        status: targetStatus,
        businessDataPreserved: true,
      }))!;

      await audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        `governance.plugin.${input.payload.action}`,
        { installationId: existing.id, pluginName: existing.pluginName, status: targetStatus },
      );
      return updated;
    },

    async upsertConfig(input) {
      const existing = await repository.getInstallationById(input.orgId, input.installationId);
      if (!existing) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Plugin installation "${input.installationId}" not found`, {
          problemCode: 'governance.plugin_installation_not_found',
        });
      }
      validateConfig(existing.manifest, input.orgId, input.payload);
      const saved = await repository.upsertConfig({
        orgId: input.orgId,
        installationId: input.installationId,
        scopeType: input.payload.scopeType,
        scopeRefId: input.payload.scopeRefId,
        values: input.payload.values,
        actorId: input.actorId,
      });
      await audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'governance.plugin.config_updated',
        {
          installationId: input.installationId,
          scopeType: input.payload.scopeType,
          scopeRefId: input.payload.scopeRefId,
        },
      );
      return saved;
    },

    async resolveEffectiveConfig(input) {
      const existing = await repository.getInstallationById(input.orgId, input.installationId);
      if (!existing) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Plugin installation "${input.installationId}" not found`, {
          problemCode: 'governance.plugin_installation_not_found',
        });
      }
      const records = await repository.listConfigsForInstallation(input.orgId, input.installationId);
      const schemaRaw = existing.manifest['configSchema'];
      const overridableMap = new Map<string, boolean>();
      const effective: Record<string, unknown> = {};
      if (Array.isArray(schemaRaw)) {
        for (const item of schemaRaw) {
          if (item && typeof item === 'object') {
            const f = item as Record<string, unknown>;
            if (typeof f['key'] === 'string') {
              overridableMap.set(f['key'], f['overridable'] === true);
              if (f['defaultValue'] !== undefined) effective[f['key']] = f['defaultValue'];
            }
          }
        }
      }
      const orgRec = records.find((r) => r.scopeType === 'organization' && r.scopeRefId === input.orgId);
      if (orgRec) Object.assign(effective, orgRec.values);
      if (input.teamId) {
        const teamRec = records.find((r) => r.scopeType === 'team' && r.scopeRefId === input.teamId);
        if (teamRec) {
          for (const [k, v] of Object.entries(teamRec.values)) {
            if (overridableMap.get(k) !== false) effective[k] = v;
          }
        }
      }
      if (input.projectId) {
        const projRec = records.find((r) => r.scopeType === 'project' && r.scopeRefId === input.projectId);
        if (projRec) {
          for (const [k, v] of Object.entries(projRec.values)) {
            if (overridableMap.get(k) !== false) effective[k] = v;
          }
        }
      }
      return {
        effectiveValues: effective,
        records: records.filter(
          (r) =>
            r.scopeRefId ===
            (r.scopeType === 'organization' ? input.orgId : r.scopeType === 'team' ? input.teamId : input.projectId),
        ),
      };
    },

    async registerTrustedPublisher(input) {
      const saved = await repository.upsertTrustedPublisher({
        publisher: input.payload.publisher,
        signingKeyRef: input.payload.signingKeyRef,
        notes: input.payload.notes ?? null,
        actorId: input.actorId,
      });
      await audit.record(
        { orgId: PLATFORM_AUDIT_ORG_ID, actorId: input.actorId, requestId: input.requestId },
        'governance.platform.trusted_publisher_registered',
        { publisher: saved.publisher, signingKeyRef: saved.signingKeyRef },
      );
      return saved;
    },
  };
}
