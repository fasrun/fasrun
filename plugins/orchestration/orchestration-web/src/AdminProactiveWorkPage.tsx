import { AutomationPanel } from './AutomationPanel.js';
import { proactiveStyles } from './proactive-styles.js';
import {
  Metrics,
  ModeSelector,
  modes,
  formatTime,
  estimatedUsd,
  useProactiveData,
  type OrganizationApi,
  type ProactiveNotify,
  type AdminProactiveWorkPageProps,
} from './proactive-shared.js';
export type { AdminProactiveWorkPageProps } from './proactive-shared.js';
function Governance({
  api,
  zone,
  notify,
}: {
  api: OrganizationApi;
  zone: string;
  notify: ProactiveNotify | undefined;
}) {
  const { data, feedback, ...actions } = useProactiveData(api.summary, notify);
  if (!data) return feedback;
  const count = (key: 'hits' | 'manual' | 'converted' | 'ignored' | 'pending') =>
    data.teams.reduce((n, t) => n + t[key], 0);
  const decided = count('manual') + count('ignored');
  return (
    <>
      {feedback}
      <div className="pw-line pw-org-policy">
        <ModeSelector value={data.ceiling} api={api} {...actions} />
        <small>
          最近自动接收确认 {data.confirmedBy ?? '暂无'} {formatTime(data.confirmedAt, zone)}
        </small>
      </div>
      <h2>近 7 天运行概况</h2>
      <Metrics
        items={[
          ['命中', count('hits')],
          ['当前待研判', count('pending')],
          ['已转为工作', count('converted')],
          ['已忽略', count('ignored')],
          ['人工采纳率', decided ? Math.round((count('manual') * 100) / decided) + '%' : '—'],
        ]}
      />
      <h2>团队运行情况</h2>
      <div className="config-data-list pw-team-summary">
        <table aria-label="团队运行情况">
          <thead>
            <tr>
              {[
                '团队',
                '团队设置',
                '实际生效',
                '启用规则',
                '近 7 天命中',
                '已转工作',
                '已忽略',
                '人工采纳率',
                '放权建议',
                '预计周费用',
                '待决定 / 上限',
              ].map((label) => (
                <th scope="col" key={label}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.teams.map((t) => (
              <tr key={t.teamId}>
                <td title={t.name}>{t.name}</td>
                <td>{modes[t.mode]}</td>
                <td>{modes[t.effectiveMode]}</td>
                <td>{t.enabledRules}</td>
                <td>{t.hits}</td>
                <td>{t.converted}</td>
                <td>{t.ignored}</td>
                <td>{t.adoptionRate === null ? '—' : t.adoptionRate + '%'}</td>
                <td>
                  <span
                    className="pw-badge"
                    data-tone={
                      t.effectiveMode === 'auto' ? 'info' : t.calibration?.readyForAuto ? 'success' : 'neutral'
                    }
                    title={t.calibration?.recommendation}
                  >
                    {t.effectiveMode === 'auto' ? '已自动接收' : t.calibration?.readyForAuto ? '已达标' : '未达标'}
                  </span>
                </td>
                <td>{estimatedUsd(t.calibration?.estimatedWeeklyCostUsd)}</td>
                <td data-full={t.pendingCount >= t.maxPendingDecisions}>
                  {t.pendingCount} / {t.maxPendingDecisions}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!data.teams.length && <p>暂无团队</p>}
      </div>
    </>
  );
}
export function AdminProactiveWorkPage({
  automation,
  notify,
  onNavigate,
  organization,
  governance,
  organizationTimezone = 'Asia/Shanghai',
}: AdminProactiveWorkPageProps) {
  return (
    <section className="pw-page" data-testid="page-admin-proactive">
      <style>{proactiveStyles}</style>
      {(governance || !automation?.teamId) && <h1>{governance ? '主动工作治理' : '主动工作'}</h1>}
      {governance ? (
        organization ? (
          <Governance notify={notify} key={organization.orgId} api={organization} zone={organizationTimezone} />
        ) : (
          <p>仅组织管理员可管理主动工作治理。</p>
        )
      ) : automation?.teamId ? (
        <AutomationPanel
          notify={notify}
          onNavigate={onNavigate}
          key={automation.scope}
          api={automation}
          zone={organizationTimezone}
        />
      ) : (
        <p>请在配置中心选择有管理权限的团队。</p>
      )}
    </section>
  );
}
