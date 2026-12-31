import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import type { AuditService } from '@fasrun/backend-plugin-api';
import type { TodoNotificationService } from '@fasrun/plugin-entry-backend';
import {
  createGovernanceRepository,
  requestBudgetRelease,
  type BudgetReleaseRequestedEvent,
} from '@fasrun/plugin-governance-backend';
import type { BudgetUsageSummary } from '@fasrun/plugin-governance-common';
import {
  teamBudgetAction,
  type OrganizationExecutionPolicy,
  type TeamExecutionPolicy,
  type WorkRecord,
} from '@fasrun/plugin-orchestration-common';

export const budgetScopeNames = { organization: '组织', team: '团队', project: '项目', member: '成员' };
export async function createReleaseApproval(
  event: BudgetReleaseRequestedEvent,
  todos: TodoNotificationService,
  approverIds: string[],
  titleSuffix = '达强制上限',
) {
  if (!event.teamId) return;
  if (approverIds.length === 0) return;
  await todos.createTodo({
    orgId: event.orgId,
    workId: event.release.workId,
    gateId: event.release.id,
    teamId: event.teamId,
    kind: 'release_approval',
    title: `超预算放行审批：${budgetScopeNames[event.policy.scopeType]}预算${titleSuffix}`,
    assigneeMemberIds: approverIds,
    decisionCard: {
      blockingReason: event.release.reason ?? '执行预计消耗超出强制上限且未启用降级',
      options: [
        { id: 'approve_release', label: '批准本次超预算放行', value: 'approved', recommended: false },
        { id: 'reject_release', label: '拒绝放行并终止执行', value: 'rejected', recommended: true },
      ],
      recommendedOptionId: 'reject_release',
    },
    actorId: 'system:governance',
    requestId: `budget-release:${event.release.id}`,
  });
}

export function evaluateTeamBudget(
  work: WorkRecord,
  usage: BudgetUsageSummary,
  org: OrganizationExecutionPolicy,
  team: TeamExecutionPolicy | undefined,
  audit: AuditService,
  approvers: () => Promise<string[]>,
) {
  const { orgId, teamId, id: workId, triggerMemberId: actorId } = work;
  if (!teamId || work.callMode === 'personal_subscription') return;
  const { policy, teamApiSpendUsd } = usage;
  const action = teamBudgetAction(work.scheduleRuleId ? undefined : team, teamApiSpendUsd, policy.monthlyLimit, org);
  if (action === 'normal') return;
  const hold = action === 'approval';
  return {
    hold,
    async requestRelease(
      db: OrgScopedDatabaseService,
      executionId: string,
      requestId: string,
      todos: TodoNotificationService,
    ) {
      if (!hold) return;
      await requestBudgetRelease(
        {
          repository: createGovernanceRepository(db),
          audit,
          onBudgetReleaseRequested: async (event) =>
            createReleaseApproval(event, todos, await approvers(), '达到放行阈值'),
        },
        {
          orgId,
          teamId,
          workId,
          executionId,
          actorId,
          requestId,
          policy,
          projectedSpendUsd: teamApiSpendUsd,
          reason: `团队月度预算达到 ${org.budgetDowngradeThresholdPct}%，P1 任务豁免降级，需人工批准放行`,
        },
      );
    },
  };
}
