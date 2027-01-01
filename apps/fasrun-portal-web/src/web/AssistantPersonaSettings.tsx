import { EmployeeManager, ShortcutEditor, type TeamOption } from './EmployeeManager.js';
import { useState, useEffect } from 'react';
import {
  ASSISTANT_PERSONAS,
  OrganizationPersonasSchema,
  TeamPersonasSchema,
  type OrganizationPersonas,
  type TeamPersonas,
} from '@fasrun/plugin-entry-common';
import { Alert, Button, Input, Switch, Checkbox, Tag } from '@fasrun/ui';
import type { portalApi } from './api/portal-api.js';

function validationMessage(path: readonly PropertyKey[]) {
  const [id, field, index, key] = path;
  const persona = ASSISTANT_PERSONAS.find((p) => p.id === id)?.name ?? '分身设置';
  if (field === 'model') return persona + '的模型提供方与模型 ID 需成对填写，分别最多 80 和 120 个字符。';
  if (field === 'knowledgePrefix')
    return persona + '的目录前缀不能以 / 开头或包含 ..，请使用文字、数字、下划线、点、斜杠或短横线。';
  if (field === 'knowledgeDocumentIds') return persona + '最多可绑定 50 份有效文档。';
  if (field === 'instructions') return persona + '的默认规范说明不能超过 2000 个字符。';
  if (field === 'shortcutTasks') {
    if (typeof index !== 'number') return persona + '最多可添加 32 个快捷任务。';
    const task = persona + '第 ' + (index + 1) + ' 个快捷任务';
    switch (key) {
      case 'label':
        return task + '的任务名称需填写 1 至 60 个字符。';
      case 'prompt':
        return task + '的任务提示词需填写 1 至 1000 个字符。';
      case 'pages':
        return task + '的适用页面必须以单个 / 开头，每条路径最多 256 个字符，最多 40 条。';
      case 'toolHint':
        return task + '的优先工具标识无效。';
      default:
        return task + '的任务 ID 需填写 1 至 80 个字符。';
    }
  }
  return persona + '的配置格式无效。';
}
export function AssistantPersonaSettings({
  api,
  scope,
  teams = [],
}: {
  api: typeof portalApi;
  scope: string;
  teams?: readonly TeamOption[];
}) {
  const [settings, set] = useState<OrganizationPersonas | TeamPersonas>();
  const [busy, mark] = useState(false),
    [error, fail] = useState(''),
    [saved, done] = useState(false);
  const team = scope !== 'organization';
  const [docs, loadDocs] = useState<{ id: string; title: string }[]>([]);
  useEffect(() => {
    const ctl = new AbortController();
    mark(true);
    fail('');
    done(false);
    set(undefined);
    loadDocs([]);
    void Promise.all([
      api.personaSettings(scope, undefined, ctl.signal),
      team ? api.personaGuidelines(ctl.signal) : Promise.resolve([]),
    ])
      .then(([data, items]) => {
        if (ctl.signal.aborted) return;
        set(data);
        loadDocs(items.filter((g) => !g.teamId || g.teamId === scope));
      })
      .catch(() => {
        if (!ctl.signal.aborted) fail('无法加载分身设置，请检查访问权限后刷新页面。');
      })
      .finally(() => {
        if (!ctl.signal.aborted) mark(false);
      });
    return () => ctl.abort();
  }, [api, scope, team]);
  async function request(form: FormData) {
    mark(true);
    fail('');
    done(false);
    try {
      const read = (key: string) => {
        const v = form.get(key);
        return typeof v === 'string' ? v.trim() : '';
      };
      const organization: OrganizationPersonas = {},
        local: TeamPersonas = {};
      for (const { id } of ASSISTANT_PERSONAS) {
        if (id === 'general') continue;
        if (team) {
          const data = local;
          data[id] = {
            ...(settings as TeamPersonas)[id],
            knowledgePrefix: read(id + '.prefix'),
            instructions: read(id + '.instructions'),
          };
        } else {
          const data = organization;
          const provider = read(id + '.provider'),
            modelId = read(id + '.model');
          data[id] = {
            enabled: form.has(id + '.enabled'),
            ...(provider || modelId ? { model: { provider, modelId } } : {}),
          };
        }
      }
      const parsed = team ? TeamPersonasSchema.safeParse(local) : OrganizationPersonasSchema.safeParse(organization);
      if (!parsed.success) {
        fail(validationMessage(parsed.error.issues[0]?.path ?? []));
        return;
      }
      set(await api.personaSettings(scope, parsed.data));
      done(true);
    } catch {
      fail('分身设置未保存，请检查权限及服务连接后重试。');
    } finally {
      mark(false);
    }
  }
  return (
    <>
      <section className="pa-panel ai-grid">
        <h3>AI 专职助手角色管理 · {team ? '团队知识绑定' : '内置专职分身配置'}</h3>
        {settings && (
          <form
            className="pa-form"
            onChange={() => {
              done(false);
              fail('');
            }}
            onSubmit={(e) => {
              e.preventDefault();
              void request(new FormData(e.currentTarget));
            }}
          >
            <p>
              {team
                ? '优先使用所选文档，未选择时按目录前缀检索。每个分身最多绑定 50 份文档。'
                : '模型路由留空时沿用团队选择。覆盖路由须已获团队网关授权。'}
            </p>
            {ASSISTANT_PERSONAS.map(({ id, name, description }) => {
              if (id === 'general') return null;
              const local = (settings as TeamPersonas)[id],
                org = (settings as OrganizationPersonas)[id];
              const change = (delta: Partial<NonNullable<TeamPersonas[typeof id]>>) => {
                done(false);
                fail('');
                set({ ...settings, [id]: { knowledgePrefix: '', instructions: '', ...local, ...delta } });
              };
              const selected = local?.knowledgeDocumentIds ?? [];
              return (
                <fieldset key={id} className="pa-fields" disabled={busy}>
                  <legend>
                    {name} · {description}
                  </legend>
                  {team ? (
                    <>
                      <fieldset className="ai-grid">
                        <legend>知识文档 · {selected.length}/50</legend>
                        {docs.length === 0 && <small>暂无可见文档</small>}
                        {selected
                          .filter((item) => !docs.some((doc) => doc.id === item))
                          .map((item) => (
                            <div className="ai-line" key={item}>
                              <Tag color="yellow">已删除文档</Tag>
                              <code>{item}</code>
                              <Button
                                type="button"
                                aria-label={'移除已删除文档 ' + item}
                                onClick={() => change({ knowledgeDocumentIds: selected.filter((x) => x !== item) })}
                              >
                                移除
                              </Button>
                            </div>
                          ))}
                        {docs.map((doc) => (
                          <Checkbox
                            key={doc.id}
                            checked={selected.includes(doc.id)}
                            disabled={selected.length >= 50 && !selected.includes(doc.id)}
                            onChange={(e) =>
                              change({
                                knowledgeDocumentIds: e.target.checked
                                  ? [...selected, doc.id]
                                  : selected.filter((x) => x !== doc.id),
                              })
                            }
                          >
                            {doc.title}
                          </Checkbox>
                        ))}
                      </fieldset>
                      <ShortcutEditor
                        tasks={local?.shortcutTasks ?? []}
                        set={(shortcutTasks) => change({ shortcutTasks })}
                      />
                      <details>
                        <summary>兼容目录前缀</summary>
                        <label>
                          本团队知识库前缀
                          <Input name={id + '.prefix'} maxLength={180} defaultValue={local?.knowledgePrefix} />
                        </label>
                      </details>
                      <label>
                        默认规范说明
                        <Input name={id + '.instructions'} maxLength={2000} defaultValue={local?.instructions} />
                      </label>
                    </>
                  ) : (
                    <>
                      <label>
                        <Switch name={id + '.enabled'} defaultChecked={org?.enabled ?? true} />
                        启用
                      </label>
                      <label>
                        模型提供方
                        <Input name={id + '.provider'} defaultValue={org?.model?.provider} />
                      </label>
                      <label>
                        模型标识
                        <Input name={id + '.model'} defaultValue={org?.model?.modelId} />
                      </label>
                    </>
                  )}
                </fieldset>
              );
            })}
            <Button type="submit" variant="primary" disabled={busy}>
              保存分身设置
            </Button>
            {saved && <span role="status">设置已保存</span>}
          </form>
        )}
        {error && <Alert tone="danger">{error}</Alert>}
      </section>
      {!team && <EmployeeManager api={api} teams={teams} />}
    </>
  );
}
