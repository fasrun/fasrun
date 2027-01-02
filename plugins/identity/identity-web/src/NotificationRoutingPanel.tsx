import { useState } from 'react';
import { PageHeader, Alert, Button, Input, Select, Switch } from '@fasrun/ui';
import type { OrganizationInfoProps } from './ScopeInfoPage.js';
import { NotificationTools } from './NotificationTools.js';
const channels = [
  ['in_app', '站内'],
  ['email', '邮件'],
  ['feishu', '飞书'],
] as const;
interface Policy {
  rules: { topic: string; severity: string; channels: string[] }[];
  quietHours?: { enabled: boolean; startHour: number; endHour: number; timeZone: string };
  dutyChatId?: string;
}
export function NotificationRoutingPanel({
  api,
  team,
}: {
  api: Pick<NonNullable<OrganizationInfoProps['api']>, 'read' | 'write'>;
  team?: string;
}) {
  const [policy, set] = useState<Policy>(),
    [busy, mark] = useState(false),
    [error, fail] = useState(false),
    [saved, done] = useState(false);
  const path = 'notification-routing/' + encodeURIComponent(team ?? 'organization');
  async function request(value?: Policy) {
    mark(true);
    fail(false);
    done(false);
    try {
      if (value) {
        await api.write(path, value, 'PUT');
        set(value);
        done(true);
      } else if (api.read) set(await api.read<Policy>(path, new AbortController().signal));
    } catch {
      fail(true);
    } finally {
      mark(false);
    }
  }
  const quiet = policy?.quietHours;
  return (
    <>
      <section className="pa-panel">
        <PageHeader
          level={3}
          density="compact"
          title="通知渠道路由规则"
          actions={
            <>
              <Button disabled={busy} onClick={() => (policy ? set(undefined) : void request())}>
                {policy ? '收起规则' : '配置路由'}
              </Button>
            </>
          }
        />
        {error && <Alert tone="danger">无法读取或保存，请检查权限、主题、静默时段和值班群授权。</Alert>}
        {policy && (
          <form
            className="pa-form"
            onChange={() => done(false)}
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const chat = ((form.get('chat') as string | null) ?? '').trim();
              void request({
                rules: policy.rules,
                quietHours: {
                  enabled: form.has('quiet'),
                  startHour: Number(form.get('start')),
                  endHour: Number(form.get('end')),
                  timeZone: (form.get('zone') as string | null) ?? '',
                },
                ...(team && chat ? { dutyChatId: chat } : {}),
              });
            }}
          >
            <p>主题可用 * 匹配全部，或输入事件前缀。静默时段保留站内记录。安全审批、预算硬限和紧急升级不可静默。</p>
            {policy.rules.map((r, index) => {
              function patch(value: Partial<typeof r>) {
                done(false);
                set({ ...policy!, rules: policy!.rules.map((v, i) => (index === i ? { ...v, ...value } : v)) });
              }
              return (
                <div key={index} className="pa-actions">
                  <Input
                    required
                    aria-label="通知主题"
                    value={r.topic}
                    onChange={(e) => patch({ topic: e.target.value })}
                  />
                  <Select
                    aria-label="严重级"
                    value={r.severity}
                    onValueChange={(severity) => patch({ severity })}
                    options={[
                      { label: '全部', value: '*' },
                      { label: '提示', value: 'info' },
                      { label: '警告', value: 'warning' },
                      { label: '错误', value: 'error' },
                    ]}
                  />
                  {channels.map(([id, label]) => (
                    <label key={id}>
                      {label}{' '}
                      <Switch
                        checked={r.channels.includes(id)}
                        onCheckedChange={(on) =>
                          patch({ channels: on ? [...r.channels, id] : r.channels.filter((c) => c !== id) })
                        }
                      />
                    </label>
                  ))}
                  <Button
                    onClick={() => {
                      done(false);
                      set({ ...policy, rules: policy.rules.filter((_, i) => i !== index) });
                    }}
                  >
                    移除
                  </Button>
                </div>
              );
            })}
            <Button
              onClick={() => {
                done(false);
                set({ ...policy, rules: [...policy.rules, { topic: '*', severity: '*', channels: ['in_app'] }] });
              }}
            >
              添加规则
            </Button>
            {team && (
              <label>
                飞书值班群 ID
                <Input name="chat" placeholder="oc_…" defaultValue={policy.dutyChatId ?? ''} />
              </label>
            )}
            <label>
              启用静默时段 <Switch name="quiet" defaultChecked={quiet?.enabled ?? false} />
            </label>
            <div className="pa-fields">
              <label>
                开始小时
                <Input name="start" type="number" min={0} max={23} required defaultValue={quiet?.startHour ?? 22} />
              </label>
              <label>
                结束小时
                <Input name="end" type="number" min={0} max={23} required defaultValue={quiet?.endHour ?? 8} />
              </label>
              <label>
                时区
                <Input
                  name="zone"
                  required
                  defaultValue={quiet?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone}
                />
              </label>
            </div>
            <Button variant="primary" htmlType="submit" loading={busy}>
              保存路由规则
            </Button>
            {saved && <span role="status">已保存通知渠道路由规则</span>}
          </form>
        )}
      </section>
      <NotificationTools api={api} path={path} key={path} organization={!team} />
    </>
  );
}
