// Cross-plugin node contracts and extension points for the environment plugin (SF-6 T001, D-1, R-environment-001).
import { createExtensionPoint, createServiceRef } from '@fasrun/backend-plugin-api';
import type {
  CallMode,
  ExecutionEnvTemplateInput,
  ExecutionEnvTemplateRecord,
  ExecutionNodeDeclaration,
  ExecutionNodeRecord,
  ExecutionRunRecord,
  ExecutionUsageSummary,
  ExecutorKey,
  NodeCertificateRevocationRecord,
  NodeVersionCheckResult,
} from '@fasrun/plugin-environment-common';

export interface ExecutorInvocationContext {
  readonly maskedValues?: readonly string[];
  readonly customEnv?: Readonly<Record<string, string>>;
  /** Set by the sandbox enforcer only after verifying the outer Seatbelt. */
  readonly stageRole?: 'ai_review' | 'spec_draft' | 'code_execute' | 'ci_repair';
  readonly outerSeatbelt?: boolean;
  readonly outerSandbox?: boolean;
  readonly runId: string;
  readonly workId: string;
  readonly orgId: string;
  readonly executorKey: ExecutorKey;
  readonly callMode: CallMode;
  readonly worktreeDir: string;
  readonly tmpDir: string;
  readonly prompt: string;
  readonly fasfileConstraintsSummary: string;
  readonly mcpEndpointUrl: string;
  readonly agentToken: string;
  readonly reasoningEffort?: 'low' | 'medium' | 'high' | 'xhigh';
  readonly model?: string;
  readonly modelGatewayUrl?: string;
  readonly modelScopedApiKey?: string;
  readonly allowedTools: readonly string[];
  readonly allowedDomains: readonly string[];
  readonly signal: AbortSignal;
}

export type ExecutorStreamEvent =
  | { type: 'model'; model: string }
  | { readonly type: 'status'; readonly status: string; readonly message?: string }
  | { readonly type: 'log'; readonly toolOutput?: boolean; readonly stream: 'stdout' | 'stderr'; readonly text: string }
  | { readonly type: 'question'; readonly questionId: string; readonly prompt: string }
  | { readonly type: 'usage'; readonly usage: ExecutionUsageSummary; readonly cumulative?: boolean }
  | { readonly type: 'quota_exhausted'; readonly retryAfterSeconds?: number; readonly message: string }
  | { readonly type: 'result'; readonly exitCode: number; readonly output: Record<string, unknown> };

export interface ExecutorAdapter {
  readonly executorKey: ExecutorKey;
  readonly displayName: string;
  buildCommand(ctx: ExecutorInvocationContext): {
    readonly command: string;
    readonly args: readonly string[];
    readonly env: Readonly<Record<string, string>>;
    /** Private, one-shot input. Never append this to argv or the environment. */
    readonly stdin?: string;
    readonly tempFiles?: readonly { readonly path: string; readonly content: string }[];
  };
  parseStreamLine(line: string): readonly ExecutorStreamEvent[];
}

export interface ExecutorAdapterExtensionPoint {
  registerExecutorAdapter(adapter: ExecutorAdapter): void;
  getExecutorAdapter(executorKey: ExecutorKey): ExecutorAdapter | undefined;
  listExecutorAdapters(): readonly ExecutorAdapter[];
}

export const executorAdapterExtensionPoint = createExtensionPoint<ExecutorAdapterExtensionPoint>({
  id: 'environment.executorAdapters',
});

export interface ExecutionHookContext {
  readonly runId: string;
  readonly workId: string;
  readonly orgId: string;
  readonly phase: 'pre' | 'post';
  readonly worktreeDir: string;
  readonly tmpDir: string;
  readonly env: Readonly<Record<string, string>>;
  readonly signal: AbortSignal;
}

export interface ExecutionHook {
  readonly name: string;
  readonly phase: 'pre' | 'post';
  run(ctx: ExecutionHookContext): Promise<{ readonly exitCode: number; readonly output?: string }>;
}

export interface ExecutionHookExtensionPoint {
  registerExecutionHook(hook: ExecutionHook): void;
  listExecutionHooks(phase?: 'pre' | 'post'): readonly ExecutionHook[];
}

export const executionHookExtensionPoint = createExtensionPoint<ExecutionHookExtensionPoint>({
  id: 'environment.executionHooks',
});

export interface RegisterNodeResult {
  readonly node: ExecutionNodeRecord;
  readonly versionCheck: NodeVersionCheckResult;
  readonly accepted: boolean;
}

export interface NodeRegistryService {
  createEnvTemplate(input: {
    readonly orgId: string;
    readonly template: ExecutionEnvTemplateInput;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<ExecutionEnvTemplateRecord>;

  getEnvTemplate(orgId: string, templateId: string): Promise<ExecutionEnvTemplateRecord | undefined>;

  listEnvTemplates(orgId: string): Promise<readonly ExecutionEnvTemplateRecord[]>;

  registerOrUpdateNode(input: {
    readonly orgId: string;
    readonly certExpiresAt?: Date;
    readonly declaration: ExecutionNodeDeclaration;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<RegisterNodeResult>;

  getNode(orgId: string, nodeId: string): Promise<ExecutionNodeRecord | undefined>;

  listEligibleOnlineNodes(orgId: string): Promise<readonly ExecutionNodeRecord[]>;

  revokeNodeCertificate(input: {
    readonly orgId: string;
    readonly nodeId: string;
    readonly reason: string;
    readonly actorId: string;
    readonly requestId: string;
    readonly clearTeamIds?: boolean;
  }): Promise<NodeCertificateRevocationRecord>;
}

export const nodeRegistryServiceRef = createServiceRef<NodeRegistryService>({
  id: 'environment.nodeRegistry',
});

export interface ExecutionDispatcherService {
  getRun(orgId: string, runId: string): Promise<ExecutionRunRecord | undefined>;
  listRunsByWork(orgId: string, workId: string): Promise<readonly ExecutionRunRecord[]>;
}

export const executionDispatcherServiceRef = createServiceRef<ExecutionDispatcherService>({
  id: 'environment.executionDispatcher',
});
