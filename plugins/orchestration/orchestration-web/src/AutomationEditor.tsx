import { TraceSteps } from './RuleRuns.js';
import { RuleConditions } from './RuleConditions.js';
import { ScheduleTemplates, type ScheduleTemplate } from './ScheduleTemplates.js';
import { TEAM_ALL_PROJECTS_ID, ConditionGroupSchema } from '@fasrun/plugin-orchestration-common';
import type {
  ProactiveConditionGroup,
  ProactiveDryRun,
  CreateProactiveRulePayload,
} from '@fasrun/plugin-orchestration-common';
import { type ReactNode, useId, useState } from 'react';
import { FormError, Button, Dialog, Input, Select, Drawer } from '@fasrun/ui';
import type { ProactiveRuleRecord, ScheduleRuleRecord } from '@fasrun/plugin-orchestration-common';
import type { AutomationApi, Catalog } from './AutomationPanel.js';
import { degradationLabel, RuleValidationError, type ActionNotice, type Run } from './proactive-shared.js';

function EditorGroup({ title, children }: { title: string | null; children: ReactNode }) {
  if (!title) return <div className="pw-form fr-form-card">{children}</div>;
  return (
    <fieldset className="pw-event-group">
      <legend>{title}</legend>
      <div className="pw-form">{children}</div>
    </fieldset>
  );
}

export type Editor =
  | { kind: 'hook'; item?: ProactiveRuleRecord }
  | { kind: 'cron'; item?: ScheduleRuleRecord; template?: ScheduleTemplate }
  | { kind: 'test'; item: ProactiveRuleRecord };
export function AutomationEditor({
  editor,
  api,
  data,
  zone,
  run,
  busy,
  error,
  close,
}: {
  editor: Editor;
  api: AutomationApi;
  data: Catalog;
  zone: string;
  run: Run;
  busy: boolean;
  error: string;
  close: () => void;
}) {
  const { item } = editor;
  const test = editor.kind === 'test';
  const rule = editor.kind === 'cron' ? undefined : editor.item;
  const cron = editor.kind === 'cron' ? editor.item : undefined;
  const [group, setGroup] = useState<ProactiveConditionGroup>(
    rule?.conditionGroup ?? { must: [], should: [], mustNot: [] },
  );
  const [preview, setPreview] = useState<ProactiveDryRun>();
  const [testing, setTesting] = useState(false);
  const [problem, setProblem] = useState('');
  const eventRule = editor.kind === 'hook';
  const eventDialog = editor.kind !== 'cron';
  const formId = useId();
  const [template, setTemplate] = useState(editor.kind === 'cron' ? editor.template : undefined);
  const recommendedFlow = template && data.flows.find((f) => f.templateKey === template.templateKey);
  const [project, setProject] = useState(
    eventRule
      ? (item?.projectId ?? TEAM_ALL_PROJECTS_ID)
      : item?.projectId && item.projectId !== TEAM_ALL_PROJECTS_ID
        ? item.projectId
        : (data.repos[0]?.id ?? ''),
  );
  const [patterns, setPatterns] = useState(() => new Map(rule ? [[rule.projectId, rule.repoPattern]] : []));
  const all = eventRule && project === TEAM_ALL_PROJECTS_ID;
  const repo = data.repos.find((r) => r.id === project)?.repo;
  const unbound = eventRule && !all && !repo;
  const pending = busy || testing;
  const accounts = data.accounts.filter((a) => !a.deactivatedAt);
  const [account, setAccount] = useState(cron?.serviceAccountId ?? accounts[0]?.id ?? '');
  const [keys, setKeys] = useState(() =>
    !test && rule?.conditionGroup ? [] : Object.keys(rule?.matchFields ?? {}).map((_, i) => i),
  );
  const entries = Object.entries(rule?.matchFields ?? {});
  const title = test ? '模拟事件' : (item ? '编辑' : '新建') + (editor.kind === 'cron' ? '定时任务' : '事件规则');
  const submit = async (form: FormData, dry = false) => {
    const text = (key: string) => {
      const value = form.get(key);
      return typeof value === 'string' ? value.trim() : '';
    };
    const name = text('name'),
      processTemplateId = text('flow');
    let notice: ActionNotice = '规则已保存';
    setProblem('');
    const execute = async () => {
      if (editor.kind === 'cron') {
        const values = {
          name,
          cronExpr: text('cronExpr'),
          timezone: text('timezone'),
          serviceAccountId: account,
          processTemplateId: processTemplateId || null,
        };
        if (cron) return api.update('schedules', cron.id, values);
        if (!repo) throw new Error('请先为当前团队配置仓库');
        return api.createSchedule({ ...values, teamId: api.teamId, projectId: project, repo, enabled: true });
      }
      const labels = text('labels')
        .split(/[,，]/)
        .map((l) => l.trim())
        .filter(Boolean);
      const fields = Object.fromEntries(keys.map((k) => [text('key' + k), text('value' + k)]));
      if (Object.keys(fields).length !== keys.length || Object.entries(fields).some(([k, v]) => !k || !v))
        throw new RuleValidationError('请填写完整的字段名和值，字段名不能重复');
      if (editor.kind === 'test') {
        const out = await api.evaluate({
          teamId: api.teamId,
          projectId: project,
          repo: repo!,
          sourceSystem: editor.item.sourceSystem,
          externalEventId: 'simulation-' + Date.now(),
          title: name,
          labels,
          fields,
          confidence: 'medium',
          simulate: true,
        });
        notice =
          out.decision === 'simulated'
            ? '模拟命中「' + out.ruleName + '」'
            : { message: '模拟事件未命中启用的规则', tone: 'info' };
        return;
      }
      const grouped = rule?.conditionGroup || group.must.length + group.should.length + group.mustNot.length > 0;
      const conditionGroup = grouped
        ? {
            ...group,
            must: [
              ...group.must,
              ...labels.map((value) => ({ field: 'labels', operator: 'contains' as const, value })),
              ...Object.entries(fields).map(([field, value]) => ({ field, operator: 'eq' as const, value })),
            ],
          }
        : null;
      if (conditionGroup && conditionGroup.must.length + group.should.length + group.mustNot.length > 32)
        throw new RuleValidationError('标签、字段及条件总数不能超过 32');
      if (conditionGroup && !ConditionGroupSchema.safeParse(conditionGroup).success)
        throw new RuleValidationError('请填写有效的条件字段和匹配值，匹配值不能为纯空格或超过 500 个字符');
      const values = {
        name,
        conditionGroup,
        autoMinConfidence: text('confidence') === 'medium' ? ('medium' as const) : ('high' as const),
        cooldownMinutes: Math.round(Number(text('hours')) * 60),
        dailyLimit: Number(text('dailyLimit')),
        repoPattern: text('repoPattern'),
        priority: Number(text('priority')),
        matchLabels: grouped ? [] : labels,
        matchFields: grouped ? {} : fields,
      };
      const draft: CreateProactiveRulePayload = {
        ...values,
        teamId: api.teamId,
        projectId: project,
        sourceSystem: rule?.sourceSystem ?? text('source'),
        enabled: true,
        ...(processTemplateId ? { processTemplateId } : {}),
      };
      if (dry) {
        if (!api.dryRun) throw new RuleValidationError('当前无法回放试跑');
        setPreview(await api.dryRun(draft));
        return;
      }
      if (rule)
        return api.update('proactive/rules', rule.id, {
          ...values,
          projectId: project,
          processTemplateId: processTemplateId || null,
        });
      return api.createRule(draft);
    };
    if (dry) {
      setTesting(true);
      try {
        await execute();
      } catch (error) {
        setProblem(error instanceof RuleValidationError ? error.message : '回放失败，请检查规则条件与团队权限后重试。');
      } finally {
        setTesting(false);
      }
      return;
    }
    if (await run(execute, () => notice)) close();
  };
  const buttons = (
    <>
      <Button size="sm" disabled={pending} onClick={close}>
        取消
      </Button>
      {editor.kind === 'hook' && api.dryRun && (
        <Button
          size="sm"
          form={formId}
          type="button"
          disabled={pending || (!all && !repo)}
          onClick={(e) => {
            const form = e.currentTarget.form;
            if (form?.reportValidity()) void submit(new FormData(form), true);
          }}
        >
          {testing ? '回放中…' : 'Dry-Run 回放试跑'}
        </Button>
      )}
      <Button
        size="sm"
        variant="primary"
        form={formId}
        type="submit"
        disabled={pending || (!all && !repo) || (editor.kind === 'cron' && !accounts.some((a) => a.id === account))}
      >
        {test ? '模拟发送测试事件' : '保存规则'}
      </Button>
    </>
  );
  const fields = (
    <>
      <form
        id={formId}
        data-fasrun-form=""
        className={eventDialog ? 'pw-event-editor' : 'fr-drawer-form'}
        onSubmit={(e) => {
          e.preventDefault();
          if (!pending && (all || repo)) void submit(new FormData(e.currentTarget));
        }}
      >
        <div className={eventDialog ? 'pw-event-columns' : 'fr-form-body'}>
          <EditorGroup title={test ? '事件信息' : eventRule ? '基本设置' : null}>
            {editor.kind === 'cron' && !item && (
              <ScheduleTemplates disabled={busy} choose={setTemplate} selected={template} />
            )}
            <label>
              {test ? '事件标题' : '规则名称'}
              <Input
                key={'name-' + template?.templateKey}
                data-initial-focus={eventDialog || undefined}
                name="name"
                required
                maxLength={200}
                defaultValue={test ? '模拟事件' : (item?.name ?? template?.name)}
              />
            </label>
            <label>
              {test ? '事件仓库' : '项目仓库'}
              <Select
                aria-label={test ? '事件仓库' : '项目仓库'}
                value={project}
                disabled={!!cron || (test && rule?.projectId !== TEAM_ALL_PROJECTS_ID)}
                onValueChange={setProject}
              >
                {eventRule && <option value={TEAM_ALL_PROJECTS_ID}>全部团队仓库（按通配符匹配）</option>}
                {unbound && (
                  <option value={project} disabled>
                    已解绑仓库（{project}）
                  </option>
                )}
                {data.repos.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.repo}
                  </option>
                ))}
              </Select>
            </label>
            {!all && !repo && (
              <FormError as="p">
                {unbound ? '原仓库已解绑，请选择其他仓库或全部团队仓库。' : '请先为当前团队配置仓库'}
              </FormError>
            )}
            {!test && (
              <>
                <label>
                  工作流程
                  <Select
                    key={'flow-' + template?.templateKey}
                    name="flow"
                    defaultValue={item?.processTemplateId ?? recommendedFlow?.id ?? ''}
                  >
                    <option value="">默认流程</option>
                    {data.flows.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </Select>
                </label>
              </>
            )}
            {editor.kind === 'cron' ? (
              <>
                <label>
                  Cron 表达式
                  <Input
                    key={'cron-' + template?.templateKey}
                    name="cronExpr"
                    required
                    defaultValue={cron?.cronExpr ?? template?.cronExpr ?? '0 3 * * *'}
                  />
                </label>
                <label>
                  时区
                  <Input name="timezone" required defaultValue={cron?.timezone ?? zone} />
                </label>
                <label>
                  服务账号
                  <Select value={account} onValueChange={setAccount}>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </Select>
                </label>
                {api.canCreate && (
                  <div>
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => setAccount(await api.createAccount(api.teamId)), '已生成服务账号')
                      }
                    >
                      一键生成默认服务账号
                    </Button>
                  </div>
                )}
              </>
            ) : (
              <>
                <label>
                  事件来源
                  <Select name="source" defaultValue={rule?.sourceSystem ?? 'GitHub'} disabled={!!rule}>
                    {[
                      ...new Set([rule?.sourceSystem ?? 'GitHub', 'GitHub', 'Jira', 'alert', 'feishu', 'feishu_group']),
                    ].map((s) => (
                      <option key={s} value={s}>
                        {s === 'alert' ? '告警 Webhook' : s === 'feishu' ? '飞书' : s === 'feishu_group' ? '飞书群' : s}
                      </option>
                    ))}
                  </Select>
                </label>
                {!test && (
                  <>
                    <label>
                      仓库通配符
                      <Input
                        required
                        name="repoPattern"
                        maxLength={256}
                        value={patterns.get(project) ?? (all ? '*' : (repo ?? ''))}
                        onChange={(event) => setPatterns(new Map(patterns).set(project, event.currentTarget.value))}
                        placeholder="例如 fasrun/*"
                      />
                    </label>
                    <label>
                      优先级（数值越大越优先）
                      <Input
                        name="priority"
                        required
                        type="number"
                        min={0}
                        max={1000}
                        defaultValue={rule?.priority ?? 50}
                      />
                    </label>
                  </>
                )}
                {!test && (
                  <>
                    <strong>自动接收护栏</strong>
                    <div className="pw-guards">
                      <label>
                        最低置信度
                        <Select name="confidence" defaultValue={rule?.autoMinConfidence ?? 'high'}>
                          <option value="high">高</option>
                          <option value="medium">中</option>
                        </Select>
                      </label>
                      <label>
                        冷却时间（小时）
                        <Input
                          name="hours"
                          type="number"
                          min={0}
                          max={720}
                          step="any"
                          defaultValue={(rule?.cooldownMinutes ?? 1440) / 60}
                          required
                        />
                      </label>
                      <label>
                        24 小时自动上限
                        <Input
                          name="dailyLimit"
                          type="number"
                          min={1}
                          max={500}
                          defaultValue={rule?.dailyLimit ?? 20}
                          required
                        />
                      </label>
                    </div>
                    <small>冷却时间为 0 时关闭指纹去重。预算达到硬上限时，事件进入观察队列。</small>
                  </>
                )}
              </>
            )}
          </EditorGroup>
          {eventDialog && (
            <EditorGroup title="匹配条件">
              {(test || !rule?.conditionGroup) && (
                <>
                  <label>
                    匹配标签
                    <Input name="labels" placeholder="多个标签以逗号分隔" defaultValue={rule?.matchLabels.join(', ')} />
                  </label>
                  <div className="pw-line">
                    匹配字段
                    <Button size="sm" onClick={() => setKeys([...keys, Math.max(entries.length - 1, ...keys) + 1])}>
                      添加字段
                    </Button>
                  </div>
                  {keys.map((k) => (
                    <div key={k} className="pw-fields">
                      <Input
                        aria-label="字段名"
                        placeholder="字段名"
                        name={'key' + k}
                        defaultValue={entries[k]?.[0]}
                        required
                      />
                      <Input
                        aria-label="字段值"
                        placeholder="字段值"
                        name={'value' + k}
                        defaultValue={entries[k]?.[1]}
                        required
                      />
                      <Button size="sm" onClick={() => setKeys(keys.filter((i) => i !== k))}>
                        移除
                      </Button>
                    </div>
                  ))}
                </>
              )}

              {eventRule && <RuleConditions group={group} change={setGroup} />}
            </EditorGroup>
          )}
          {problem && <FormError as="span">{problem}</FormError>}
          {error && <FormError as="span">{error}</FormError>}
        </div>

        {!eventDialog && <footer className="fr-form-footer">{buttons}</footer>}
      </form>
      {preview && (
        <Dialog
          title="近 7 天回放试跑"
          onClose={() => setPreview(undefined)}
          footer={
            <Button size="sm" onClick={() => setPreview(undefined)}>
              返回编辑
            </Button>
          }
        >
          <div className="pw-form">
            <p>按自动模式和当前预算估算，最多取 200 条样本。试跑不会创建工作。</p>
            <strong>
              样本 {preview.sampleCount} · 命中 {preview.matchCount} · 自动建单 {preview.autoCount} · 观察{' '}
              {preview.observationCount} · 去重 {preview.dedupedCount}
            </strong>
            {preview.details.map((item, index) => (
              <details key={index}>
                <summary>
                  {item.title}
                  <small>
                    {item.repo} ·{' '}
                    {degradationLabel(item.reason) ??
                      item.reason ??
                      { auto: '自动建单', observe: '进入观察', deduped: '已去重', unmatched: '未命中' }[item.decision]}
                  </small>
                </summary>
                <p>
                  {item.at} ·{' '}
                  {item.predictedDecision === 'converted'
                    ? '预计转为工作'
                    : item.predictedDecision === 'observed'
                      ? '预计仅观察'
                      : '未命中'}
                </p>
                <TraceSteps value={item.steps} />
              </details>
            ))}
          </div>
        </Dialog>
      )}
    </>
  );
  return eventDialog ? (
    <Dialog title={title} size="wide" className="pw-editor" closeDisabled={pending} onClose={close} footer={buttons}>
      {fields}
    </Dialog>
  ) : (
    <Drawer
      mask
      footer={null}
      title={title}
      layout="panel"
      size="lg"
      className="pw-editor"
      closeDisabled={pending}
      onClose={close}
    >
      {fields}
    </Drawer>
  );
}
