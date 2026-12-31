import type { CodeMapQueryResult } from '@fasrun/plugin-knowledge-common';
import type { ReactNode } from 'react';
import type { RepositoryProvider } from './repository-address.js';
// View models for B9 Knowledge & Processes and B10 Repository Settings (SF-8 T010, D-9, R-knowledge-001, TC-UI-005).
import type {
  KnowledgeChangeProposalRecord,
  CreateProcessTemplateInput,
  CreateSpecTemplateInput,
  KnowledgeAutonomyLevel,
  KnowledgeWorkType,
  SpecTemplateLayer,
} from '@fasrun/plugin-knowledge-common';

export interface OrgGuidelineView {
  readonly id: string;
  readonly teamId?: string | null;
  readonly version?: number;
  readonly slug: string;
  readonly title: string;
  readonly category: string;
  readonly contentMarkdown: string;
  readonly updatedAt: string;
}

export interface ProcessTemplateView {
  readonly id: string;
  readonly usage30d?: number;
  readonly activeCount?: number;
  readonly maintainer?: string;
  readonly createdAt?: string;
  readonly createdBy?: string;
  readonly frontPhaseDefinition?: Readonly<Record<string, unknown>>;
  readonly templateKey: string;
  readonly templateVersion: number;
  readonly name: string;
  readonly description: string;
  readonly applicableWorkTypes: readonly KnowledgeWorkType[];
  readonly gateTimeoutHours: number;
  readonly maxReplans: number;
  readonly isBuiltinDefault: boolean;
}

export interface SpecTemplateView {
  readonly createdBy?: string;
  readonly createdAt?: string;
  readonly id: string;
  readonly layer: SpecTemplateLayer;
  readonly templateVersion: number;
  readonly name: string;
  readonly sections: readonly string[];
  readonly bodyMarkdown: string;
}

export interface FasfileCacheView {
  readonly repo: string;
  readonly branch: string;
  readonly commitSha: string;
  readonly reviewPrUrl: string;
  readonly parsedSummary?: Record<string, unknown>;
  readonly rawYaml: string;
  readonly syncedAt: string;
}

export interface RepoConnector {
  name: string;
  connectorCode?: string | undefined;
  authKind?: string | undefined;
  scope: readonly string[];
  healthStatus: string;
  webhook?: boolean | undefined;
  lastSyncedAt?: string | null | undefined;
  lastSyncSummary?: string | null | undefined;
}
export interface RepositoryTools {
  loadMap?: (repo: string, signal: AbortSignal) => Promise<CodeMapQueryResult | null>;
  updateMap?: (repo: string) => Promise<unknown>;
  onboard?: (
    repo: string,
    gateTimeoutHours: number,
  ) => Promise<{ workKey: string; onboarding: { capabilityCount: number } }>;
  unbind?: (repo: string) => Promise<void>;
  verify?: (repo: string) => Promise<unknown>;
}
export interface RepoSettingView {
  readonly connector?: RepoConnector | undefined;
  readonly activeWorksSample?: readonly { workKey: string; title: string; phase: string }[];
  readonly specHealth?:
    | {
        specCount: number;
        scenarioCount: number;
        passingScenarios: number;
        failingScenarios: number;
        openDriftCount: number;
        traceVerified: boolean;
        mainlineFailed?: boolean | undefined;
      }
    | undefined;

  readonly provider?: RepositoryProvider;
  readonly teamId?: string;
  readonly defaultProcessTemplateId?: string | null;
  readonly defaultEnvTemplateId?: string | null;
  readonly repo: string;
  readonly teamName: string;
  readonly defaultProcessTemplateKey: string;
  readonly defaultEnvTemplateName: string;
  readonly autoMergeOnExternalApproval?: boolean;
  readonly autonomyLevel: KnowledgeAutonomyLevel;
  readonly activeWorksCount: number;
  readonly updatedAt: string;
}

export interface KnowledgeWebStateSnapshot {
  readonly changeProposals?: readonly KnowledgeChangeProposalRecord[];
  readonly orgId: string;
  readonly orgName: string;
  readonly orgMaxAutonomyLevel: KnowledgeAutonomyLevel;
  readonly guidelines: readonly OrgGuidelineView[];
  readonly processTemplates: readonly ProcessTemplateView[];
  readonly specTemplates: readonly SpecTemplateView[];
  readonly fasfiles: readonly FasfileCacheView[];
  readonly repoSettings: readonly RepoSettingView[];
}

export interface KnowledgeWebActions {
  readonly editSteps?: (value: unknown, change: (next: unknown) => void) => ReactNode;
  readonly saveProcess?: (input: CreateProcessTemplateInput) => Promise<void>;
  readonly saveTemplate?: (input: CreateSpecTemplateInput) => Promise<void>;
  readonly reviewProposal?: (id: string, decision: 'approve' | 'reject', reviewNote: string) => Promise<void>;
  readonly saveGuideline?: (guideline: {
    readonly expectedVersion?: number | undefined;
    readonly slug: string;
    readonly teamId: string | null;
    readonly title: string;
    readonly category: string;
    readonly contentMarkdown: string;
  }) => void | Promise<void>;
  readonly updateRepoSetting?: (next: {
    readonly repo: string;
    readonly defaultProcessTemplateKey: string;
    readonly defaultEnvTemplateName: string;
    readonly autoMergeOnExternalApproval?: boolean;
    readonly autonomyLevel: KnowledgeAutonomyLevel;
  }) => void;
}

export interface RepositoryConfiguration {
  provider?: RepositoryProvider;
  repo: string;
  teamId: string;
  defaultProcessTemplateId?: string | null;
  defaultEnvTemplateId?: string | null;
  integrationId?: string;
  autoMergeOnExternalApproval?: boolean;
  autonomyLevel: KnowledgeAutonomyLevel;
}

export interface RepositoryManagement {
  busy: boolean;
  teams: readonly { teamId: string; name: string }[];
  environments: readonly { id: string; name: string }[];
  integrations: readonly {
    provider?: string;
    id: string;
    healthStatus?: string;
    connectorCode?: string;
    name: string;
    scope: readonly string[];
  }[];
  onValidationError?: (message: string) => void;
  save: (input: RepositoryConfiguration, editing: boolean, done: () => void) => void;
  sync: (repo: string, done: () => void) => void;
}
