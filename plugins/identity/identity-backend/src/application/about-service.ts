// Read-only About Fasrun (B20) metadata service (SF-7 T002, D-2, R-identity-006.S2, TC-PRF-002).
import {
  DEFAULT_NODE_VERSION_POLICY,
  evaluateNodeVersionPolicy,
  type NodeVersionPolicy,
} from '@fasrun/plugin-environment-common';
import type { AboutFasrunResponse, AboutMemberNode, ThirdPartyLicenseEntry } from '@fasrun/plugin-identity-common';
import type { AboutService } from '@fasrun/plugin-identity-node';
import thirdPartyLicenseManifest from '../generated/third-party-licenses.json' with { type: 'json' };

export const DEFAULT_PRODUCT_VERSION = '0.1.0';
export const DEFAULT_SOURCE_REPO_URL = 'https://github.com/fasrun/fasrun';
export const FASRUN_DOCS_URL = 'https://fasrun.dev' as const;

export interface MemberNodeSnapshot {
  readonly id: string;
  readonly name: string;
  readonly status: string;
  readonly version: string;
}

export interface CreateAboutServiceOptions {
  readonly productVersion?: string;
  readonly sourceRef?: string;
  readonly sourceRepoUrl?: string;
  readonly nodeVersionPolicy?: NodeVersionPolicy;
  readonly resolveOrgVersionPolicy?: (orgId: string) => Promise<NodeVersionPolicy>;
  readonly listMemberNodes?: (orgId: string, memberId: string) => Promise<readonly MemberNodeSnapshot[]>;
  readonly thirdPartyLicenses?: readonly ThirdPartyLicenseEntry[];
  readonly thirdPartyLicensesGeneratedAt?: string;
}

interface GeneratedLicenseManifest {
  readonly generatedAt: string;
  readonly packages: readonly ThirdPartyLicenseEntry[];
}

const BUNDLED_MANIFEST = thirdPartyLicenseManifest as GeneratedLicenseManifest;

export function createAboutService(options: CreateAboutServiceOptions = {}): AboutService {
  const productVersion = options.productVersion?.trim() || DEFAULT_PRODUCT_VERSION;
  const sourceRepoUrl = (options.sourceRepoUrl ?? DEFAULT_SOURCE_REPO_URL).replace(/\/+$/, '');
  const sourceRef = options.sourceRef?.trim() || `v${productVersion}`;
  const platformPolicy = options.nodeVersionPolicy ?? DEFAULT_NODE_VERSION_POLICY;
  const thirdPartyLicenses = options.thirdPartyLicenses ?? BUNDLED_MANIFEST.packages;
  const thirdPartyLicensesGeneratedAt = options.thirdPartyLicensesGeneratedAt ?? BUNDLED_MANIFEST.generatedAt;

  return {
    async getAbout(input): Promise<AboutFasrunResponse> {
      const nodeVersionPolicy =
        (input.orgId ? await options.resolveOrgVersionPolicy?.(input.orgId) : undefined) ?? platformPolicy;
      const rawNodes = (await options.listMemberNodes?.(input.orgId, input.memberId)) ?? [];
      const memberNodes: AboutMemberNode[] = rawNodes.map((node) => {
        const evaluated = evaluateNodeVersionPolicy(node.version, nodeVersionPolicy);
        return {
          nodeId: node.id,
          name: node.name,
          status: node.status,
          version: node.version,
          compatible: evaluated.compatible,
          ...(!evaluated.compatible ? { upgradeHint: evaluated.upgradeHint } : {}),
        };
      });

      return {
        productName: 'Fasrun 帆驭',
        productVersion,
        license: 'AGPL-3.0-only',
        sourceCodeUrl: `${sourceRepoUrl}/tree/${encodeURIComponent(sourceRef)}`,
        docsUrl: FASRUN_DOCS_URL,
        nodeVersionPolicy: {
          minSupportedVersion: nodeVersionPolicy.minSupportedVersion,
          ...(nodeVersionPolicy.maxSupportedVersion
            ? { maxSupportedVersion: nodeVersionPolicy.maxSupportedVersion }
            : {}),
        },
        memberNodes,
        thirdPartyLicenses,
        thirdPartyLicensesGeneratedAt,
      };
    },
  };
}
