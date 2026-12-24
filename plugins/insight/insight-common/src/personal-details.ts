// Additional fields are opt-in and permission filtered at the control plane.
export interface InsightRun {
  id: string;
  attempt: number;
  executor: string;
  started: string;
  status: string;
  subscription: boolean;
  calls: { model: string; date: string; input: number; output: number; usd: number | null }[];
}
export interface InsightTask {
  id: string;
  kind: string;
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
  id: string;
  title: string;
  repo: string;
  team: string;
  actor: string;
  mine: boolean;
  status: string;
  created: string;
  updated: string;
  steps: { key: string; status: string; start: string; end: string }[];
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
  teams: { id: string; name: string }[];
  works: InsightWork[];
  budgets: { policy: InsightBudget; spend: number; editable: boolean }[];
}
