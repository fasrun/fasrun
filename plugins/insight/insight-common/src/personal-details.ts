// Additional fields are opt-in and permission filtered at the control plane.
export interface InsightRun {
  nodeCode?: string | null;
  executionCode?: string;
  id: string;
  attempt: number;
  executor: string;
  started: string;
  finished?: string;
  queuedOnly?: boolean;
  status: string;
  subscription: boolean;
  calls: { model: string; date: string; input: number; output: number; usd: number | null }[];
}
export interface InsightTask {
  todoCode?: string | undefined;
  id: string;
  kind: string;
  activityType?: ActivityType;
  title: string;
  time: string;
  end: string | null;
  status: string;
  action?: {
    reason: string;
    freeText: boolean;
    options: { id: string; value: string; label: string; danger: boolean; requireNote: boolean }[];
  };
}
export interface InsightWork {
  processName?: string;
  workKey?: string;
  id: string;
  title: string;
  repo: string;
  team: string;
  actor: string;
  mine: boolean;
  status: string;
  created: string;
  updated: string;
  steps: { activityType?: ActivityType; key: string; status: string; start: string; end: string }[];
  tasks: InsightTask[];
  runs: InsightRun[];
}
export interface InsightBudget {
  scopeType: 'member' | 'team';
  scopeRefId: string;
  currency: string;
  monthlyLimit: number;
  mode: 'warn_only' | 'hard_limit';
  warnThresholdPct: number;
  hardThresholdPct: number;
  parentPolicyId: string | null;
  downgradeModelProfile: string | null;
}
export interface PersonalDetails {
  teams: { id: string; name: string; leadName?: string }[];
  works: InsightWork[];
  budgets: { policy: InsightBudget; spend: number; editable: boolean }[];
}

export const ACTIVITY_TYPES = ['执行', '评审', '部署', '规格', '规则放行'] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export function activityTypeForKind(kind: string): ActivityType {
  if (/policy|rule|gate/.test(kind)) return '规则放行';
  if (/deploy|accept|release/.test(kind)) return '部署';
  if (/spec|design|plan|clarif|triage/.test(kind)) return '规格';
  if (/review|approval|pr_merged|feedback|merge/.test(kind)) return '评审';
  return '执行';
}
