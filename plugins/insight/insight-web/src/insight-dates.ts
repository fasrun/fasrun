import type { UsageAttributionDailyRecord, WorkFeedbackRecord } from '@fasrun/plugin-insight-common';
import type { DateRange } from '@fasrun/ui';

// Calendar days are interpreted locally, including weeks and months spanning New Year.
export function insightDates(page: string, offset: number, now = new Date()): DateRange {
  const end = new Date(now);
  const start = new Date(now);
  if (page === 'analytics') {
    start.setDate(1);
    start.setMonth(start.getMonth() + offset);
    if (offset < 0) end.setFullYear(start.getFullYear(), start.getMonth() + 1, 0);
  } else if (page === 'activity') {
    start.setDate(start.getDate() - (offset || 2) + 1);
  } else {
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7) + offset * 7);
    if (offset < 0) {
      end.setTime(start.getTime());
      end.setDate(end.getDate() + 6);
    }
  }
  const day = (date: Date) =>
    [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join(
      '-',
    );
  return [day(start), day(end)];
}

// Apply the same inclusive dates and team boundary to the local sample reports.
export function sampleInputs(
  page: string,
  period: number | DateRange | undefined,
  input: {
    orgId: string;
    memberId: string;
    scopeMode: 'member' | 'team' | 'organization';
    allowedTeamIds: readonly string[] | null;
    attributionRows: readonly UsageAttributionDailyRecord[];
    feedbacks?: readonly WorkFeedbackRecord[];
  },
) {
  const { orgId, memberId, scopeMode, allowedTeamIds, attributionRows, feedbacks = [] } = input;
  function permitted(row: { orgId: string; teamId: string }) {
    return row.orgId === orgId && (!allowedTeamIds || allowedTeamIds.includes(row.teamId));
  }
  const visibleFeedbacks = feedbacks.filter(permitted);
  // The sample workspace also accepts freshly submitted feedback. Include it on first load.
  const [fromDate, toDate] =
    typeof period === 'number'
      ? insightDates(page, period, new Date('2026-12-15T12:00:00'))
      : (period ?? [
          '2026-12-13',
          visibleFeedbacks.reduce(
            (last, f) => (f.updatedAt.slice(0, 10) > last ? f.updatedAt.slice(0, 10) : last),
            '2026-12-15',
          ),
        ]);
  const included = (date: string) => date >= fromDate && date <= toDate;
  return {
    orgId,
    scope: { mode: scopeMode, memberId, teamIds: allowedTeamIds ? [...allowedTeamIds] : null, fromDate, toDate },
    teamRows: attributionRows.filter((r) => permitted(r) && included(r.metricDate)),
    teamFeedbacks: visibleFeedbacks.filter((f) => included(f.updatedAt.slice(0, 10))),
  };
}
