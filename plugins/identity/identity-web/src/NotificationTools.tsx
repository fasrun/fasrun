import { useState } from 'react';
import { PageHeader, Alert, Button, Input, Select, Switch, Textarea } from '@fasrun/ui';
import type { OrganizationInfoProps } from './ScopeInfoPage.js';
type Api = Pick<NonNullable<OrganizationInfoProps['api']>, 'read' | 'write'>;
type Simulation = {
  matchedScope: 'mandatory' | 'organization' | 'team' | 'default';
  matchedRule?: { topic: string; severity: string };
  inQuietHours: boolean;
  channels: string[];
  explanation: string;
  dutyChatId?: string;
};
type Template = {
  channel: string;
  scenario: string;
  locale: string;
  overridden: boolean;
  enabled: boolean;
  subjectTemplate: string;
  bodyTemplate: string;
};
const choices = (values: string[]) => values.map((value) => ({ label: value, value }));
export function NotificationTools({ api, path, organization }: { api: Api; path: string; organization: boolean }) {
  const [topic, setTopic] = useState('work.completed'),
    [severity, setSeverity] = useState('info'),
    [at, setAt] = useState(''),
    [result, setResult] = useState<Simulation>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false);
  function resetSimulation() {
    setError(false);
    setResult(undefined);
  }
  async function simulate() {
    setBusy(true);
    resetSimulation();
    try {
      const time = at.trim();
      const date = time ? new Date(time.replace(' ', 'T')) : undefined;
      if (date && Number.isNaN(date.getTime())) {
        setError(true);
        return;
      }
      setResult(
        (await api.write(path + '/simulate', {
          topic: topic.trim(),
          severity,
          ...(date ? { atIso: date.toISOString() } : {}),
        })) as unknown as Simulation,
      );
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <section className="pa-panel">
        <h3>路由试跑模拟</h3>
        <div className="pa-actions">
          <Input
            aria-label="试跑主题"
            disabled={busy}
            value={topic}
            list="notification-topics"
            maxLength={101}
            onChange={(e) => {
              resetSimulation();
              setTopic(e.currentTarget.value);
            }}
          />
          <datalist id="notification-topics">
            {['work.completed', 'security.alert', 'budget.hard_limit', 'work.failed'].map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
          <Select
            aria-label="试跑严重级"
            value={severity}
            options={choices(['info', 'warning', 'error'])}
            disabled={busy}
            onValueChange={(value) => {
              resetSimulation();
              setSeverity(value);
            }}
          />
          <Input
            aria-label="模拟时间"
            placeholder="时间可选，如 2027-01-01 12:00"
            value={at}
            disabled={busy}
            onChange={(e) => {
              resetSimulation();
              setAt(e.target.value);
            }}
          />
          <Button disabled={busy} onClick={() => void simulate()}>
            试跑模拟
          </Button>
        </div>
        {error && <Alert tone="danger">试跑失败，请检查时间与权限。</Alert>}
        {result && (
          <p role="status">
            {
              { mandatory: '必达兜底', team: '团队规则', organization: '组织规则', default: '系统默认' }[
                result.matchedScope
              ]
            }{' '}
            {result.matchedRule?.topic} {result.matchedRule?.severity} ·{' '}
            {result.inQuietHours ? '静默时段' : '非静默时段'} ·{' '}
            {result.channels
              .map((c) => (({ in_app: '站内', email: '邮件', feishu: '飞书' }) as Record<string, string>)[c] ?? c)
              .join('、')}{' '}
            {result.dutyChatId}。{result.explanation}
          </p>
        )}
      </section>
      {organization && <Templates api={api} />}
    </>
  );
}
function Templates({ api }: { api: Api }) {
  const [list, setList] = useState<{ items: Template[]; variables: string[] }>(),
    [row, edit] = useState<Template>(),
    [preview, show] = useState<{ subject: string; body: string }>(),
    [busy, mark] = useState(false),
    [error, fail] = useState(false);
  const root = 'notification-templates';
  function select(value?: Template) {
    edit(value);
    show(undefined);
  }
  async function run(op: 'load' | 'preview' | 'save' | 'reset') {
    mark(true);
    fail(false);
    show(undefined);
    try {
      if (row && op !== 'load') {
        const { channel, scenario, locale, subjectTemplate, bodyTemplate, enabled } = row;
        const body = { channel, scenario, locale, subjectTemplate, bodyTemplate, enabled };
        if (op === 'preview') {
          show((await api.write(root + '/preview', body)) as unknown as { subject: string; body: string });
          return;
        }
        if (op === 'save') await api.write(root, body, 'PUT');
        else
          await api.write(
            root + '?' + new URLSearchParams({ channel, scenario, locale }).toString(),
            undefined,
            'DELETE',
          );
      }
      const next = await api.read?.<{ items: Template[]; variables: string[] }>(root, new AbortController().signal);
      setList(next);
      select(
        next?.items.find((t) => t.channel === row?.channel && t.locale === row.locale && t.scenario === row.scenario) ??
          next?.items[0],
      );
    } catch {
      fail(true);
    } finally {
      mark(false);
    }
  }
  return (
    <section className="pa-panel">
      <PageHeader
        level={3}
        density="compact"
        title="通知模板覆盖"
        actions={
          <>
            <Button disabled={busy} onClick={() => (list ? setList(undefined) : void run('load'))}>
              {list ? '收起模板' : '管理模板'}
            </Button>
          </>
        }
      />
      {error && <Alert tone="danger">模板操作失败，请检查变量、长度与管理员权限。</Alert>}
      {list && row && (
        <fieldset disabled={busy} className="pa-form">
          <Select
            aria-label="通知模板"
            value={[row.channel, row.locale, row.scenario].join('/')}
            onValueChange={(id) => select(list.items.find((t) => [t.channel, t.locale, t.scenario].join('/') === id))}
            options={list.items.map((t) => ({
              value: [t.channel, t.locale, t.scenario].join('/'),
              label: [
                t.channel,
                t.locale,
                t.scenario,
                t.overridden ? (t.enabled ? '已覆盖' : '已停用') : '系统默认',
              ].join(' · '),
            }))}
          />
          <label>
            启用覆盖 <Switch checked={row.enabled} onCheckedChange={(enabled) => select({ ...row, enabled })} />
          </label>
          <label>
            标题
            <Input
              value={row.subjectTemplate}
              maxLength={240}
              onChange={(e) => select({ ...row, subjectTemplate: e.target.value })}
            />
          </label>
          <label>
            正文
            <Textarea
              value={row.bodyTemplate}
              maxLength={4000}
              onChange={(e) => select({ ...row, bodyTemplate: e.target.value })}
            />
          </label>
          <small>可用变量 {list.variables.map((v) => '{{' + v + '}}').join(' ')}</small>
          <div className="pa-actions">
            <Button onClick={() => void run('preview')}>渲染预览</Button>
            <Button onClick={() => void run('save')}>保存模板</Button>
            <Button disabled={!row.overridden} onClick={() => void run('reset')}>
              还原系统默认
            </Button>
          </div>
          {preview && (
            <div role="status">
              <strong>{preview.subject}</strong>
              <pre className="pa-template-preview">{preview.body}</pre>
            </div>
          )}
        </fieldset>
      )}
    </section>
  );
}
