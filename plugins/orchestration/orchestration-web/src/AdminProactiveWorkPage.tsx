import { AutomationPanel } from './AutomationPanel.js';
import { proactiveStyles } from './proactive-styles.js';
import {
  ModeSelector,
  modes,
  formatTime,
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
  return (
    <>
      {feedback}
      <div className="pw-line pw-org-policy">
        <ModeSelector value={data.ceiling} api={api} {...actions} />
        <small>
          最近自动接收确认 {data.confirmedBy ?? '暂无'} {formatTime(data.confirmedAt, zone)}
        </small>
      </div>
      <h2>团队策略</h2>
      <div className="config-data-list pw-team-summary">
        <table aria-label="团队策略">
          <thead>
            <tr>
              {['团队', '团队设置', '实际生效', '启用规则', '待决定上限'].map((label) => (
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
                <td>{t.maxPendingDecisions}</td>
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
      {governance && (
        <a
          href="/works?tab=proactive"
          onClick={(e) => {
            if (onNavigate) {
              e.preventDefault();
              onNavigate('/works?tab=proactive');
            }
          }}
        >
          前往工作台查看主动发现 ↗
        </a>
      )}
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
