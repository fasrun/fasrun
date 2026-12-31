// Application service for execution environment templates, node registration, version policy enforcement, and certificate revocation (SF-6 T001, D-1, R-environment-001).
import type { AuditService, RootConfigService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  DEFAULT_NODE_VERSION_POLICY,
  evaluateNodeVersionPolicy,
  ExecutionEnvTemplateInputSchema,
  ExecutionNodeDeclarationSchema,
  type NodeVersionPolicy,
} from '@fasrun/plugin-environment-common';
import type { NodeRegistryService } from '@fasrun/plugin-environment-node';
import type { EnvironmentRepository } from '../infrastructure/environment-repository.js';
import { assertNoLocalCredentialFields } from './scheduler-policy.js';

export interface NodeRegistryServiceDeps {
  readonly repository: EnvironmentRepository;
  readonly audit?: AuditService;
  readonly versionPolicy?: NodeVersionPolicy;
  readonly resolveOrgVersionPolicy?: (orgId: string) => Promise<NodeVersionPolicy>;
  readonly clock?: () => Date;
}

/** Resolves node semantic version policy from host config (`FASRUN_CORE_MIN_NODE_VERSION` / `FASRUN_CORE_MAX_NODE_VERSION`). */
export function resolveNodeVersionPolicy(config: RootConfigService): NodeVersionPolicy {
  const minSupportedVersion = config.get('MIN_NODE_VERSION') ?? DEFAULT_NODE_VERSION_POLICY.minSupportedVersion;
  const maxSupportedVersion = config.get('MAX_NODE_VERSION') ?? DEFAULT_NODE_VERSION_POLICY.maxSupportedVersion;
  return {
    minSupportedVersion,
    ...(maxSupportedVersion ? { maxSupportedVersion } : {}),
  };
}

export function createNodeRegistryService(deps: NodeRegistryServiceDeps): NodeRegistryService {
  const versionPolicy = deps.versionPolicy ?? DEFAULT_NODE_VERSION_POLICY;
  const now = deps.clock ?? (() => new Date());

  return {
    async createEnvTemplate(input) {
      const parsed = ExecutionEnvTemplateInputSchema.safeParse(input.template);
      if (!parsed.success) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Invalid execution environment template', {
          problemCode: 'environment.invalid_template',
          issues: parsed.error.issues,
        });
      }

      const record = await deps.repository.createEnvTemplate({
        orgId: input.orgId,
        template: parsed.data,
        createdBy: input.actorId,
      });

      if (deps.audit) {
        await deps.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'environment.template.created',
          {
            templateId: record.id,
            name: record.name,
            templateVersion: record.templateVersion,
            executors: record.executorChain.map((e) => e.executor),
          },
        );
      }

      return record;
    },

    async getEnvTemplate(orgId, templateId) {
      return deps.repository.findEnvTemplateById(orgId, templateId);
    },

    async listEnvTemplates(orgId) {
      return deps.repository.listEnvTemplates(orgId);
    },

    async registerOrUpdateNode(input) {
      assertNoLocalCredentialFields(input.declaration, 'declaration');
      const parsed = ExecutionNodeDeclarationSchema.safeParse(input.declaration);
      if (!parsed.success) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Invalid execution node declaration', {
          problemCode: 'environment.invalid_node_declaration',
          issues: parsed.error.issues,
        });
      }

      const revoked = await deps.repository.isCertificateRevoked(input.orgId, parsed.data.certFingerprint);
      if (revoked) {
        if (deps.audit) {
          await deps.audit.record(
            { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
            'environment.node.rejected_revoked_certificate',
            {
              nodeName: parsed.data.name,
              certFingerprint: parsed.data.certFingerprint,
            },
          );
        }
        throw new FasrunError(ErrorCodes.FORBIDDEN, 'Node certificate has been revoked and cannot connect', {
          problemCode: 'environment.node_cert_revoked',
          certFingerprint: parsed.data.certFingerprint,
        });
      }

      const versionCheck = evaluateNodeVersionPolicy(
        parsed.data.nodeVersion,
        (await deps.resolveOrgVersionPolicy?.(input.orgId)) ?? versionPolicy,
      );
      const status = versionCheck.compatible ? 'online' : 'incompatible';
      const node = await deps.repository.upsertNodeByCertFingerprint({
        orgId: input.orgId,
        declaration: parsed.data,
        ...(input.certExpiresAt && { certExpiresAt: input.certExpiresAt }),
        status,
        createdBy: input.actorId,
        now: now(),
      });

      if (!versionCheck.compatible) {
        if (deps.audit) {
          await deps.audit.record(
            { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
            'environment.node.version_incompatible',
            {
              nodeId: node.id,
              nodeVersion: versionCheck.nodeVersion,
              reason: versionCheck.reason,
              upgradeHint: versionCheck.upgradeHint,
            },
          );
        }
        return { node, versionCheck, accepted: false };
      }

      if (deps.audit) {
        await deps.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'environment.node.registered',
          {
            nodeId: node.id,
            nodeVersion: node.nodeVersion,
            executors: node.executors.map((e) => e.executor),
            enabledCallModes: node.enabledCallModes,
          },
        );
      }

      return { node, versionCheck, accepted: true };
    },

    async getNode(orgId, nodeId) {
      return deps.repository.findNodeById(orgId, nodeId);
    },

    async listEligibleOnlineNodes(orgId) {
      const onlineNodes = await deps.repository.listEligibleOnlineNodes(orgId);
      // Re-validate against active version policy in case the control plane upgraded its policy after registration.
      const current = (await deps.resolveOrgVersionPolicy?.(orgId)) ?? versionPolicy;
      return onlineNodes.filter((node) => evaluateNodeVersionPolicy(node.nodeVersion, current).compatible);
    },

    async revokeNodeCertificate(input) {
      const reason = input.reason.trim();
      if (reason.length === 0 || reason.length > 500) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Certificate revocation reason must be 1..500 characters', {
          problemCode: 'environment.invalid_revocation_reason',
        });
      }

      const node = await deps.repository.findNodeById(input.orgId, input.nodeId);
      if (!node) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Execution node "${input.nodeId}" not found`, {
          problemCode: 'environment.node_not_found',
          nodeId: input.nodeId,
        });
      }

      const revocation = await deps.repository.revokeNodeCertificate({
        orgId: input.orgId,
        nodeId: node.id,
        certFingerprint: node.certFingerprint,
        reason,
        revokedBy: input.actorId,
        ...(input.clearTeamIds ? { clearTeamIds: true } : {}),
        now: now(),
      });

      if (deps.audit) {
        await deps.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'environment.node.certificate_revoked',
          {
            revocationId: revocation.id,
            nodeId: node.id,
            certFingerprint: node.certFingerprint,
            reason,
          },
        );
      }

      return revocation;
    },
  };
}
