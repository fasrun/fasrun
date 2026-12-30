import { useState } from 'react';
import { Button, Input, Select, SlideOverDrawer } from '@fasrun/ui';
import type { ProactiveRuleRecord, ScheduleRuleRecord } from '@fasrun/plugin-orchestration-common';
import type { AutomationApi, Catalog } from './AutomationPanel.js';
import type { Run } from './proactive-shared.js';

export type Editor =
  | { kind: 'hook'; item?: ProactiveRuleRecord }
  | { kind: 'cron'; item?: ScheduleRuleRecord }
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
  result,
}: {
  editor: Editor;
  api: AutomationApi;
  data: Catalog;
  zone: string;
  run: Run;
  busy: boolean;
  error: string;
  close: () => void;
  result: (s: string) => void;
}) {
  const { item } = editor;
  const test = editor.kind === 'test';
  const rule = editor.kind === 'cron' ? undefined : editor.item;
  const cron = editor.kind === 'cron' ? editor.item : undefined;
  const [project, setProject] = useState(item?.projectId ?? data.repos[0]?.id ?? '');
  const repo = data.repos.find((r) => r.id === project)?.repo;
  const accounts = data.accounts.filter((a) => !a.deactivatedAt);
  const [account, setAccount] = useState(cron?.serviceAccountId ?? accounts[0]?.id ?? '');
  const [keys, setKeys] = useState(() => Object.keys(rule?.matchFields ?? {}).map((_, i) => i));
  const entries = Object.entries(rule?.matchFields ?? {});
  const title = test ? '模拟事件' : (item ? '编辑' : '新建') + (editor.kind === 'cron' ? '定时规则' : '主动工作规则');
  const submit = async (form: FormData) => {
    const text = (key: string) => {
      const value = form.get(key);
      return typeof value === 'string' ? value.trim() : '';
    };
    const name = text('name'),
      processTemplateId = text('flow');
    let notice = '规则已保存';
    const ok = await run(async () => {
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
        throw new Error('请填写完整的字段名和值，字段名不能重复');
      if (editor.kind === 'test') {
        const out = await api.evaluate({
          teamId: api.teamId,
          projectId: project,
          repo: text('repo'),
          sourceSystem: editor.item.sourceSystem,
          externalEventId: 'simulation-' + Date.now(),
          title: name,
          labels,
          fields,
          confidence: 'medium',
          simulate: true,
        });
        notice = out.decision === 'simulated' ? '模拟命中「' + out.ruleName + '」' : '模拟事件未命中启用的规则';
        return;
      }
      const values = {
        name,
        repoPattern: text('repoPattern'),
        priority: Number(text('priority')),
        matchLabels: labels,
        matchFields: fields,
      };
      if (rule)
        return api.update('proactive/rules', rule.id, { ...values, processTemplateId: processTemplateId || null });
      return api.createRule({
        ...values,
        teamId: api.teamId,
        projectId: project,
        sourceSystem: text('source'),
        enabled: true,
        ...(processTemplateId ? { processTemplateId } : {}),
      });
    });
    if (ok) {
      result(notice);
      close();
    }
  };
  return (
    <SlideOverDrawer title={title} layout="panel" size="lg" className="pw-editor" closeDisabled={busy} onClose={close}>
      <form
        data-fasrun-form=""
        className="fr-drawer-form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(new FormData(e.currentTarget));
        }}
      >
        <div className="fr-form-body">
          <div className="pw-form fr-form-card">
            <label>
              {test ? '事件标题' : '规则名称'}
              <Input name="name" required maxLength={200} defaultValue={test ? '模拟事件' : item?.name} />
            </label>
            {test ? (
              <label>
                事件仓库
                <Input required name="repo" defaultValue={repo} maxLength={256} />
              </label>
            ) : (
              <>
                <label>
                  项目仓库
                  <Select value={project} disabled={!!item} onValueChange={setProject}>
                    {data.repos.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.repo}
                      </option>
                    ))}
                  </Select>
                </label>
                {!repo && <p role="alert">请先为当前团队配置仓库</p>}
                <label>
                  工作流程
                  <Select name="flow" defaultValue={item?.processTemplateId ?? ''}>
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
                  <Input name="cronExpr" required defaultValue={cron?.cronExpr ?? '0 3 * * *'} />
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
                    {[...new Set([rule?.sourceSystem ?? 'GitHub', 'GitHub', 'Jira', 'feishu', 'feishu_group'])].map(
                      (s) => (
                        <option key={s} value={s}>
                          {s === 'feishu' ? '飞书' : s === 'feishu_group' ? '飞书群' : s}
                        </option>
                      ),
                    )}
                  </Select>
                </label>
                {!test && (
                  <>
                    <label>
                      仓库通配符
                      <Input
                        key={project}
                        required
                        name="repoPattern"
                        maxLength={256}
                        defaultValue={rule?.repoPattern ?? repo}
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
            {error && <span role="alert">{error}</span>}
          </div>
        </div>
        <footer className="fr-form-footer">
          <Button size="sm" disabled={busy} onClick={close}>
            取消
          </Button>
          <Button
            size="sm"
            variant="primary"
            type="submit"
            disabled={busy || (!test && !repo) || (editor.kind === 'cron' && !accounts.some((a) => a.id === account))}
          >
            {test ? '模拟发送测试事件' : '保存规则'}
          </Button>
        </footer>
      </form>
    </SlideOverDrawer>
  );
}
