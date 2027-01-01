import type {
  WorkflowDefinition,
  WorkflowTrigger,
  WorkflowNodeExecution,
  SingleNodeDebugResult,
  ExecutableGraph,
} from '@fasrun/plugin-workflow-common';
export type StudioDefinition = WorkflowDefinition & { published: WorkflowDefinition | null };
export type CatalogStep = { key: string; version: string; resumable: boolean; supportsDryRun?: boolean };
export type StudioRun = {
  id: string;
  definitionId: string;
  definitionVersion: number;
  teamId: string;
  triggerKind: string;
  durationMs: number;
  status: 'running' | 'waiting' | 'resolved' | 'failed' | 'aborted';
  commandState: 'running' | 'paused' | 'aborted';
};
export type RunDetail = StudioRun & { nodes: WorkflowNodeExecution[] };
export type StudioTeam = { teamId: string; name: string };
export interface WorkflowStudioApi {
  definitions(signal: AbortSignal): Promise<StudioDefinition[]>;
  steps(signal: AbortSignal): Promise<CatalogStep[]>;
  create(payload: { teamId: string; name: string; graph: ExecutableGraph }): Promise<StudioDefinition>;
  save(id: string, graph: ExecutableGraph): Promise<StudioDefinition>;
  publish(id: string): Promise<StudioDefinition>;
  debug(id: string, nodeId: string, variables: Record<string, unknown>): Promise<SingleNodeDebugResult>;
  start(id: string, inputs: Record<string, unknown>): Promise<StudioRun>;
  triggers(signal: AbortSignal): Promise<WorkflowTrigger[]>;
  createTrigger(input: Omit<WorkflowTrigger, 'id'>): Promise<WorkflowTrigger & { secret?: string }>;
  toggle(id: string, enabled: boolean): Promise<WorkflowTrigger>;
  removeTrigger(id: string): Promise<void>;
  runs(signal: AbortSignal): Promise<StudioRun[]>;
  detail(id: string, signal: AbortSignal): Promise<RunDetail>;
  command(id: string, type: 'pause' | 'resume' | 'abort'): Promise<StudioRun>;
  subscribe(id: string, refresh: () => void, onError?: (message: string) => void): () => void;
}
