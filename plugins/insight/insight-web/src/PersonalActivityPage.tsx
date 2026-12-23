// B15 Personal Workbench Activity Timeline Page: personal & own-team recent work, PR merge, handoff, and feedback activity feed (SF-9 T008, D-8, R-entry-010, R-insight-005, TC-UI-008).
import { useMemo, useState } from 'react';
import {
  computePersonalActivity,
  type PersonalActivityItem,
  type UsageAttributionDailyRecord,
  type WorkFeedbackRecord,
} from '@fasrun/plugin-insight-common';
import { Activity, Button, Card, CheckCircle2, GitPullRequest, TabularNumber } from '@fasrun/ui';
import {
  XINGHE_INITIAL_WORK_FEEDBACKS,
  XINGHE_M5_ATTRIBUTION_DAILY_RECORDS,
  XINGHE_MEMBER_DISPLAY_NAMES,
  XINGHE_PORTAL_MEMBER_IDS,
  XINGHE_TEAM_DISPLAY_NAMES,
} from './xinghe-personal-insights-data.js';
import { XINGHE_USAGE_ORG_ID, XINGHE_USAGE_TEAM_IDS } from './xinghe-usage-data.js';

export interface PersonalActivityPageProps {
  readonly report?: ReturnType<typeof computePersonalActivity>;
  readonly orgId?: string;
  readonly teamNames?: ReadonlyMap<string, string>;
  readonly orgName?: string;
  readonly memberId?: string;
  readonly memberDisplayName?: string;
  readonly scopeMode?: 'member' | 'team' | 'organization';
  readonly allowedTeamIds?: readonly string[] | null;
  readonly scopeLabel?: string;
  readonly attributionRows?: readonly UsageAttributionDailyRecord[];
  readonly feedbacks?: readonly WorkFeedbackRecord[];
  readonly onOpenWorkDetail?: (workId: string) => void;
}

type ActivityFilter = 'all' | 'personal' | 'merged' | 'feedback';

const KIND_BADGE: Readonly<Record<PersonalActivityItem['kind'], { label: string; bg: string; color: string }>> = {
  pr_merged: {
    label: 'PR 合并',
    bg: 'var(--fasrun-color-success-bg)',
    color: 'var(--fasrun-color-success)',
  },
  work_completed: {
    label: '工作完成',
    bg: 'var(--fasrun-color-success-bg)',
    color: 'var(--fasrun-color-success)',
  },
  work_needs_human: {
    label: '需人工处理',
    bg: 'var(--fasrun-color-warning-bg)',
    color: 'var(--fasrun-color-warning)',
  },
  work_received: {
    label: '工作受理',
    bg: 'var(--fasrun-color-info-bg)',
    color: 'var(--fasrun-color-info)',
  },
  feedback_submitted: {
    label: '工作反馈',
    bg: 'var(--fasrun-color-info-bg)',
    color: 'var(--fasrun-color-info)',
  },
};

export function PersonalActivityPage({
  report,
  teamNames,
  orgId = XINGHE_USAGE_ORG_ID,
  orgName = '星河科技',
  memberId = XINGHE_PORTAL_MEMBER_IDS.guXingchen,
  memberDisplayName = '顾星辰',
  scopeMode = 'member',
  allowedTeamIds = [XINGHE_USAGE_TEAM_IDS.product],
  scopeLabel = '业务研发组',
  attributionRows = XINGHE_M5_ATTRIBUTION_DAILY_RECORDS,
  feedbacks = XINGHE_INITIAL_WORK_FEEDBACKS,
  onOpenWorkDetail,
}: PersonalActivityPageProps) {
  const [filter, setFilter] = useState<ActivityFilter>('all');

  const activity = useMemo(() => {
    if (report) return report;
    const teamRows = attributionRows.filter(
      (r) => r.orgId === orgId && (allowedTeamIds === null || allowedTeamIds.includes(r.teamId)),
    );
    const teamFeedbacks = feedbacks.filter(
      (f) => f.orgId === orgId && (allowedTeamIds === null || allowedTeamIds.includes(f.teamId)),
    );
    return computePersonalActivity({
      orgId,
      scope: {
        mode: scopeMode,
        memberId,
        teamIds: allowedTeamIds ? [...allowedTeamIds] : null,
        fromDate: '2026-12-13',
        toDate: '2026-12-15',
      },
      teamRows,
      teamFeedbacks,
      limit: 50,
    });
  }, [report, orgId, memberId, scopeMode, allowedTeamIds, attributionRows, feedbacks]);

  const filteredItems = useMemo(() => {
    return activity.items.filter((item) => {
      if (filter === 'personal') return item.isPersonal;
      if (filter === 'merged') return item.kind === 'pr_merged';
      if (filter === 'feedback') return item.kind === 'feedback_submitted';
      return true;
    });
  }, [activity.items, filter]);

  return (
    <div data-testid="page-personal-activity" style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div>
          <h1
            style={{
              margin: 0,
              fontSize: '20px',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <Activity size={20} aria-hidden="true" />
            <span>活动</span>
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
            {memberDisplayName} 与 {orgName} / {scopeLabel} 近期动态时间线（共{' '}
            <TabularNumber value={activity.totalCount} /> 条）
          </p>
        </div>

        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }} role="group" aria-label="活动筛选">
          {(
            [
              { key: 'all', label: '全部动态' },
              { key: 'personal', label: '仅看本人' },
              { key: 'merged', label: 'PR 合并' },
              { key: 'feedback', label: '工作反馈' },
            ] as const
          ).map((btn) => (
            <Button
              key={btn.key}
              variant={filter === btn.key ? 'primary' : 'secondary'}
              data-testid={`b15-filter-${btn.key}`}
              onClick={() => setFilter(btn.key)}
            >
              {btn.label}
            </Button>
          ))}
        </div>
      </header>

      <Card title={`近期活动记录（${filteredItems.length}）`} testId="b15-timeline-card">
        {filteredItems.length === 0 ? (
          <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-muted)' }}>
            当前筛选条件下暂无活动记录。
          </p>
        ) : (
          <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '10px' }}>
            {filteredItems.map((item) => {
              const badge = KIND_BADGE[item.kind];
              const actorName = report
                ? item.actorId === memberId
                  ? memberDisplayName
                  : item.actorId
                : (XINGHE_MEMBER_DISPLAY_NAMES[item.actorId] ?? item.actorId);
              const teamName = report
                ? (teamNames?.get(item.teamId) ?? item.teamId)
                : (XINGHE_TEAM_DISPLAY_NAMES[item.teamId] ?? item.teamId);
              return (
                <li
                  key={item.id}
                  data-testid={`b15-item-${item.id}`}
                  data-is-personal={String(item.isPersonal)}
                  style={{
                    padding: '12px 14px',
                    borderRadius: 'var(--fasrun-radius-md)',
                    border: '1px solid var(--fasrun-color-border)',
                    backgroundColor: 'var(--fasrun-color-surface-elevated)',
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px',
                  }}
                >
                  <div style={{ display: 'grid', gap: '4px', minWidth: 0 }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                      <span
                        style={{
                          fontSize: '11px',
                          fontWeight: 600,
                          padding: '2px 8px',
                          borderRadius: 'var(--fasrun-radius-full)',
                          backgroundColor: badge.bg,
                          color: badge.color,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        {item.kind === 'pr_merged' ? (
                          <GitPullRequest size={12} aria-hidden="true" />
                        ) : (
                          <CheckCircle2 size={12} aria-hidden="true" />
                        )}
                        <span>{badge.label}</span>
                      </span>
                      {item.isPersonal ? (
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 600,
                            padding: '2px 7px',
                            borderRadius: 'var(--fasrun-radius-full)',
                            backgroundColor: 'var(--fasrun-color-accent)',
                            color: 'var(--fasrun-color-accent-contrast)',
                          }}
                        >
                          本人
                        </span>
                      ) : null}
                      <strong style={{ fontSize: '13px' }}>{item.summary}</strong>
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
                      {actorName} · {teamName}
                      {item.repository ? ` · ${item.repository}` : ''} ·{' '}
                      <TabularNumber value={item.occurredAt.replace('T', ' ').slice(0, 16)} />
                    </div>
                  </div>
                  {onOpenWorkDetail ? (
                    <Button
                      variant="ghost"
                      data-testid={`b15-open-work-${item.id}`}
                      onClick={() => onOpenWorkDetail(item.workId)}
                    >
                      查看工作
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}
      </Card>
    </div>
  );
}
