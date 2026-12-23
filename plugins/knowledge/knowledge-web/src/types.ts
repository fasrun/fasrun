import type { RepositoryProvider } from './repository-address.js';
// View models for B9 Knowledge & Processes and B10 Repository Settings (SF-8 T010, D-9, R-knowledge-001, TC-UI-005).
import type { KnowledgeAutonomyLevel, KnowledgeWorkType, SpecTemplateLayer } from '@fasrun/plugin-knowledge-common';

export interface OrgGuidelineView {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly category: string;
  readonly contentMarkdown: string;
  readonly updatedAt: string;
}

export interface ProcessTemplateView {
  readonly id: string;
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
  readonly rawYaml: string;
  readonly syncedAt: string;
}

export interface RepoSettingView {
  readonly provider?: RepositoryProvider;
  readonly teamId?: string;
  readonly defaultProcessTemplateId?: string;
  readonly defaultEnvTemplateId?: string;
  readonly repo: string;
  readonly teamName: string;
  readonly defaultProcessTemplateKey: string;
  readonly defaultEnvTemplateName: string;
  readonly autonomyLevel: KnowledgeAutonomyLevel;
  readonly activeWorksCount: number;
  readonly updatedAt: string;
}

export interface KnowledgeWebStateSnapshot {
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
  readonly saveGuideline?: (guideline: {
    readonly title: string;
    readonly category: string;
    readonly contentMarkdown: string;
  }) => void;
  readonly updateRepoSetting?: (next: {
    readonly repo: string;
    readonly defaultProcessTemplateKey: string;
    readonly defaultEnvTemplateName: string;
    readonly autonomyLevel: KnowledgeAutonomyLevel;
  }) => void;
}

export interface RepositoryConfiguration {
  provider?: RepositoryProvider;
  repo: string;
  teamId: string;
  defaultProcessTemplateId?: string;
  defaultEnvTemplateId?: string;
  integrationId?: string;
  autonomyLevel: KnowledgeAutonomyLevel;
}

export interface RepositoryManagement {
  busy: boolean;
  teams: readonly { teamId: string; name: string }[];
  environments: readonly { id: string; name: string }[];
  integrations: readonly { provider?: string; id: string; name: string; scope: readonly string[] }[];
  onValidationError?: (message: string) => void;
  save: (input: RepositoryConfiguration, editing: boolean, done: () => void) => void;
  sync: (repo: string, done: () => void) => void;
}
