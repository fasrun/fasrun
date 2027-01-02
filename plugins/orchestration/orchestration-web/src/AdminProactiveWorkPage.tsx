import { PageHeader, DataTable, Button, Input, Switch } from '@fasrun/ui';
import proactive from './Proactive.module.css';
import { AutomationPanel } from './AutomationPanel.js';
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
      <form
        className="pw-line"
        key={JSON.stringify([data.quietHours, data.maxAutoTriggersPerHour])}
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const max = Number(f.get('max'));
          void actions.run(() =>
            api.policy({
              scopeType: 'organization',
              scopeRefId: api.orgId,
              mode: data.ceiling,
              maxAutoTriggersPerHour: max || null,
              quietHours: {
                enabled: f.has('quiet'),
                startHour: Number(f.get('start')),
                endHour: Number(f.get('end')),
                timeZone: (f.get('zone') as string | null) ?? '',
              },
            }),
          );
        }}
      >
        <label>
          组织静默时段 <Switch name="quiet" defaultChecked={data.quietHours?.enabled ?? false} />
        </label>
        <label>
          开始小时
          <Input required type="number" min={0} max={23} name="start" defaultValue={data.quietHours?.startHour ?? 22} />
        </label>
        <label>
          结束小时
          <Input required type="number" min={0} max={23} name="end" defaultValue={data.quietHours?.endHour ?? 8} />
        </label>
        <label>
          时区
          <Input name="zone" required defaultValue={data.quietHours?.timeZone ?? zone} />
        </label>
        <label>
          每小时自动接收上限
          <Input
            type="number"
            name="max"
            min={1}
            max={500}

            defaultValue={data.maxAutoTriggersPerHour}
            placeholder="未限制"
          />
        </label>
        <Button type="submit" disabled={actions.busy}>
          保存组织熔断规则
        </Button>
      </form>
      <div className="pw-line pw-org-policy">
        <ModeSelector value={data.ceiling} api={api} {...actions} />
        <small>
          最近自动接收确认 {data.confirmedBy ?? '暂无'} {formatTime(data.confirmedAt, zone)}
        </small>
      </div>
      <h2>团队策略</h2>
      <div className="config-data-list pw-team-summary">
        <DataTable aria-label="团队策略">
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
        </DataTable>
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
    <section className={['pw-page', proactive['page']].join(' ')} data-testid="page-admin-proactive">
      {(governance || !automation?.teamId) && (
        <PageHeader.Title>{governance ? '主动工作治理' : '主动工作'}</PageHeader.Title>
      )}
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
