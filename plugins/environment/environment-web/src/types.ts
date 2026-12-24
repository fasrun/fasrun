// View models for @fasrun/plugin-environment-web C3 Machine & Execution Nodes (SF-7 T009, D-8, TC-UI-004).
export type ManagedNodeStatus = 'online' | 'busy' | 'offline' | 'incompatible' | 'revoked';

export interface ManagedNodeItem {
  readonly nodeId: string;
  readonly orgId: string;
  readonly teamIds: readonly string[];
  readonly teamNames: readonly string[];
  readonly nodeCode?: string;
  readonly hostname: string;
  readonly ownerName: string;
  readonly osArch: string;
  readonly status: ManagedNodeStatus;
  readonly version: string;
  readonly compatible: boolean;
  readonly upgradeHint?: string;
  readonly callMode: 'personal_subscription' | 'team_api';
  readonly activeSlots: number;
  readonly maxSlots: number;
  readonly lastHeartbeatAt: string;
  readonly mtlsCertExpiresAt: string;
  readonly offlineSpoolPendingCount: number | null;
}

export interface NodeVersionPolicyView {
  readonly recommendedVersion?: string;
  readonly minSupportedVersion: string;
  readonly maxSupportedVersion: string;
}

export interface EnvironmentNodesStateSnapshot {
  readonly controlPlane?: string;
  readonly orgId: string;
  readonly orgName: string;
  readonly teamId: string | null;
  readonly teamName: string;
  readonly versionPolicy: NodeVersionPolicyView;
  readonly nodes: readonly ManagedNodeItem[];
}
