import { useState, useEffect } from 'react';
import { Alert, Button, Checkbox, ConfirmDialog, Input, Select, Switch, Drawer, Tag, Textarea } from '@fasrun/ui';
import {
  CreateAssistantEmployeeSchema,
  type AssistantShortcutTask,
  type CustomAssistantEmployee,
} from '@fasrun/plugin-entry-common';
import type { EmployeeTool, portalApi } from './api/portal-api.js';

export type TeamOption = { teamId: string; name: string };
type Draft = Omit<CustomAssistantEmployee, 'id' | 'version'>;
const split = (value: string) =>
  value
    .split(/[,，]/)
    .map((s) => s.trim())
    .filter(Boolean);
const sources = { builtin: '内置', plugin: '插件', mcp: 'MCP', workflow: '工作流' };
const write = (tool: EmployeeTool) => !tool.readOnly || tool.requiresSecondApprover === true;
function removeTools(data: Draft, names: string[]): Draft {
  return {
    ...data,
    allowedToolNames: data.allowedToolNames.filter((n) => !names.includes(n)),
    skillPolicies: Object.fromEntries(Object.entries(data.skillPolicies).filter(([n]) => !names.includes(n))),
    shortcutTasks: data.shortcutTasks.map((t) =>
      t.toolHint && names.includes(t.toolHint) ? { ...t, toolHint: undefined } : t,
    ),
  };
}
export function ShortcutEditor({
  tasks,
  set,
  tools,
}: {
  tasks: AssistantShortcutTask[];
  set: (v: AssistantShortcutTask[]) => void;
  tools?: string[];
}) {
  return (
    <fieldset className="ai-grid">
      <legend>快捷任务</legend>
      {tasks.map((t, i) => {
        const patch = (delta: Partial<AssistantShortcutTask>) =>
          set(tasks.map((task, j) => (i === j ? { ...task, ...delta } : task)));
        return (
          <div className="ai-grid" key={i}>
            <label>
              任务 ID
              <Input value={t.id} maxLength={80} onChange={(e) => patch({ id: e.target.value })} />
            </label>
            <label>
              任务名称
              <Input value={t.label} maxLength={60} onChange={(e) => patch({ label: e.target.value })} />
            </label>
            <label>
              任务提示词
              <Textarea value={t.prompt} maxLength={1000} onChange={(e) => patch({ prompt: e.target.value })} />
            </label>
            <PagesInput pages={t.pages} set={(pages) => patch({ pages })} />
            {tools ? (
              <Select
                aria-label="优先工具"
                options={[{ value: '', label: '自动选择工具' }, ...tools.map((value) => ({ value, label: value }))]}
                value={t.toolHint ?? ''}
                onChange={(v) => patch({ toolHint: v || undefined })}
              />
            ) : (
              <label>
                优先工具（可选）
                <Input value={t.toolHint ?? ''} onChange={(e) => patch({ toolHint: e.target.value || undefined })} />
              </label>
            )}
            <Button onClick={() => set(tasks.filter((_, j) => i !== j))}>移除任务</Button>
          </div>
        );
      })}
      <Button
        disabled={tasks.length >= 32}
        onClick={() => set([...tasks, { id: 'task_' + Date.now(), label: '', prompt: '', pages: [] }])}
      >
        添加快捷任务
      </Button>
    </fieldset>
  );
}
function PagesInput({ pages, set }: { pages: string[]; set: (list: string[]) => void }) {
  const [raw, input] = useState(pages.join(', '));
  return (
    <label>
      适用页面（逗号分隔）
      <Input
        placeholder="/works/detail, /todos"
        value={JSON.stringify(split(raw)) === JSON.stringify(pages) ? raw : pages.join(', ')}
        onChange={(e) => {
          input(e.target.value);
          set(split(e.target.value));
        }}
      />
    </label>
  );
}
export function EmployeeManager({ api, teams }: { api: typeof portalApi; teams: readonly TeamOption[] }) {
  const [rows, list] = useState<CustomAssistantEmployee[]>([]),
    [tools, catalog] = useState<EmployeeTool[]>([]);
  const [edit, show] = useState<{ id?: string; data: Draft }>(),
    [remove, ask] = useState<CustomAssistantEmployee>();
  const [busy, mark] = useState(false),
    [error, fail] = useState(''),
    [version, refresh] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    mark(true);
    fail('');
    void Promise.all([api.employees(ctrl.signal), api.employeeTools(ctrl.signal)])
      .then(([items, specs]) => {
        if (!ctrl.signal.aborted) {
          list(items);
          catalog(specs);
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted) fail('无法加载员工和技能目录，请刷新重试。');
      })
      .finally(() => {
        if (!ctrl.signal.aborted) mark(false);
      });
    return () => ctrl.abort();
  }, [api, version]);
  const d = edit?.data;
  function patch(delta: Partial<Draft>) {
    if (edit) show({ ...edit, data: { ...edit.data, ...delta } });
  }
  function close() {
    fail('');
    show(undefined);
    ask(undefined);
  }
  async function submit() {
    if (busy) return;
    mark(true);
    fail('');
    try {
      if (remove) await api.deleteEmployee(remove.id);
      else if (edit) {
        const result = CreateAssistantEmployeeSchema.safeParse(edit.data);
        if (!result.success)
          throw Error('请检查员工标识、名称、模型及快捷任务。字段 ' + result.error.issues[0]?.path.join('.'));
        if (
          tools.some(
            (t) =>
              write(t) &&
              edit.data.allowedToolNames.includes(t.name) &&
              (edit.data.readOnlyOnly || edit.data.skillPolicies[t.name] === 'allow'),
          )
        )
          throw Error('写操作强制需人工确认（Ask）');
        await api.saveEmployee(result.data, edit.id);
      }
      close();
      refresh((x) => x + 1);
    } catch (err) {
      fail(err instanceof Error ? err.message : '员工配置保存失败');
    } finally {
      mark(false);
    }
  }
  const alert = error && <Alert tone="danger">{error}</Alert>;
  return (
    <section className="pa-panel ai-grid">
      <h3>自定义 AI 专职员工管理</h3>
      <div className="ai-line">
        <Button
          variant="primary"
          disabled={busy}
          onClick={() => {
            close();
            show({
              data: {
                ...CreateAssistantEmployeeSchema.parse({ slug: 'new_employee', name: '新员工' }),
                slug: '',
                name: '',
              },
            });
          }}
        >
          新建员工
        </Button>
        <Button disabled={busy} onClick={() => refresh((x) => x + 1)}>
          刷新
        </Button>
      </div>
      {!edit && !remove && alert}
      {!busy && !error && !rows.length && <p>暂无自定义员工</p>}
      {rows.map(({ id, version: rev, ...data }) => (
        <div key={id} className="ai-line">
          <strong>{data.name}</strong>
          <code>{data.slug}</code>
          <Tag>{data.enabled ? '启用' : '停用'}</Tag>
          <Tag>{data.readOnlyOnly ? '只读' : '受控执行'}</Tag>
          <span>
            {data.visibleTeamIds.map((t) => teams.find((x) => x.teamId === t)?.name ?? t).join('、') || '全组织'}
          </span>
          <span>
            {data.allowedToolNames.length} 项技能 · {data.shortcutTasks.length} 个快捷任务
          </span>
          <Button
            disabled={busy}
            onClick={() => {
              close();
              show({ id, data });
            }}
          >
            编辑
          </Button>
          <Button
            disabled={busy}
            danger
            onClick={() => {
              close();
              ask({ id, version: rev, ...data });
            }}
          >
            删除
          </Button>
        </div>
      ))}
      {remove && (
        <ConfirmDialog title="删除员工" onClose={close} onConfirm={() => void submit()} danger closeDisabled={busy}>
          确认删除「{remove.name}」？{alert}
        </ConfirmDialog>
      )}
      {d && (
        <Drawer
          mask
          footer={null}
          size="md"
          title={edit?.id ? '编辑员工' : '新建员工'}
          onClose={close}
          closeDisabled={busy}
        >
          <fieldset disabled={busy} className="ai-grid">
            <label>
              员工标识（slug）
              <Input
                value={d.slug}
                placeholder="以小写字母开头，2–64 位"
                onChange={(e) => patch({ slug: e.target.value })}
              />
            </label>
            <label>
              员工名称
              <Input value={d.name} maxLength={80} onChange={(e) => patch({ name: e.target.value })} />
            </label>
            <label>
              描述
              <Input value={d.description} maxLength={500} onChange={(e) => patch({ description: e.target.value })} />
            </label>
            <div className="ai-line">
              <Switch aria-label="启用员工" checked={d.enabled} onCheckedChange={(enabled) => patch({ enabled })} />
              启用
              <Switch
                aria-label="只读模式"
                checked={d.readOnlyOnly}
                onCheckedChange={(readOnlyOnly) =>
                  patch({
                    ...(readOnlyOnly
                      ? removeTools(
                          d,
                          tools.filter(write).map((t) => t.name),
                        )
                      : d),
                    readOnlyOnly,
                  })
                }
              />
              只读模式
            </div>
            <fieldset className="ai-line">
              <legend>可见团队（留空为全组织）</legend>
              {teams.map((t) => (
                <Checkbox
                  key={t.teamId}
                  checked={d.visibleTeamIds.includes(t.teamId)}
                  onChange={(e) =>
                    patch({
                      visibleTeamIds: e.target.checked
                        ? [...d.visibleTeamIds, t.teamId]
                        : d.visibleTeamIds.filter((id) => id !== t.teamId),
                    })
                  }
                >
                  {t.name}
                </Checkbox>
              ))}
            </fieldset>
            <PagesInput pages={d.recommendedPages} set={(recommendedPages) => patch({ recommendedPages })} />
            <label>
              默认指令
              <Textarea
                value={d.instructions}
                maxLength={4000}
                onChange={(e) => patch({ instructions: e.target.value })}
              />
            </label>
            <label>
              模型提供方
              <Input
                value={d.model?.provider ?? ''}
                onChange={(e) =>
                  patch({
                    model:
                      e.target.value || d.model?.modelId
                        ? { provider: e.target.value, modelId: d.model?.modelId ?? '' }
                        : null,
                  })
                }
              />
            </label>
            <label>
              模型 ID
              <Input
                value={d.model?.modelId ?? ''}
                onChange={(e) =>
                  patch({
                    model:
                      e.target.value || d.model?.provider
                        ? { modelId: e.target.value, provider: d.model?.provider ?? '' }
                        : null,
                  })
                }
              />
            </label>
            <h4>技能边界与权限</h4>
            <small>写操作强制需人工确认（Ask）</small>
            {tools.map((t) => {
              const checked = d.allowedToolNames.includes(t.name),
                locked = write(t);
              return (
                <div key={t.name} className="ai-line">
                  <Checkbox
                    checked={checked}
                    disabled={locked && d.readOnlyOnly}
                    onChange={(e) =>
                      patch(
                        e.target.checked
                          ? {
                              allowedToolNames: [...d.allowedToolNames, t.name],
                              skillPolicies: { ...d.skillPolicies, [t.name]: locked ? 'ask' : 'allow' },
                            }
                          : removeTools(d, [t.name]),
                      )
                    }
                  >
                    {t.title || t.name}
                  </Checkbox>
                  <Tag>{sources[t.source] + ' · ' + (locked ? '需确认' : '只读')}</Tag>
                  <Select
                    aria-label={t.name + ' 权限'}
                    disabled={!checked}
                    value={d.skillPolicies[t.name] ?? 'ask'}
                    options={[
                      { value: 'allow', label: 'Allow · 自动', disabled: locked },
                      { value: 'ask', label: 'Ask · 确认' },
                      { value: 'deny', label: 'Deny · 拒绝' },
                    ]}
                    onChange={(value) => {
                      if (value === 'ask' || value === 'deny' || (value === 'allow' && !locked))
                        patch({ skillPolicies: { ...d.skillPolicies, [t.name]: value } });
                    }}
                  />
                </div>
              );
            })}
            {d.allowedToolNames
              .filter((n) => !tools.some((t) => t.name === n))
              .map((n) => (
                <Button key={n} onClick={() => patch(removeTools(d, [n]))}>
                  移除不可用工具 {n}
                </Button>
              ))}
            <ShortcutEditor
              tasks={d.shortcutTasks}
              tools={d.allowedToolNames}
              set={(shortcutTasks) => patch({ shortcutTasks })}
            />
            {alert}
            <Button variant="primary" disabled={busy} onClick={() => void submit()}>
              保存员工
            </Button>
          </fieldset>
        </Drawer>
      )}
    </section>
  );
}
