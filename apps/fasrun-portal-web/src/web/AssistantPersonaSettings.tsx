import { EmployeeManager, ShortcutEditor, type TeamOption } from './EmployeeManager.js';
import { useState, useEffect } from 'react';
import { ASSISTANT_PERSONAS, type OrganizationPersonas, type TeamPersonas } from '@fasrun/plugin-entry-common';
import { Alert, Button, Input, Switch, Checkbox } from '@fasrun/ui';
import type { portalApi } from './api/portal-api.js';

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
    [error, fail] = useState(false),
    [saved, done] = useState(false);
  const team = scope !== 'organization';
  const [docs, loadDocs] = useState<{ id: string; title: string }[]>([]);
  useEffect(() => {
    const ctl = new AbortController();
    mark(true);
    fail(false);
    done(false);
    set(undefined);
    loadDocs([]);
    void Promise.all([api.personaSettings(scope), team ? api.personaGuidelines(ctl.signal) : Promise.resolve([])])
      .then(([data, items]) => {
        if (ctl.signal.aborted) return;
        set(data);
        loadDocs(items.filter((g) => !g.teamId || g.teamId === scope));
      })
      .catch(() => {
        if (!ctl.signal.aborted) fail(true);
      })
      .finally(() => {
        if (!ctl.signal.aborted) mark(false);
      });
    return () => ctl.abort();
  }, [api, scope, team]);
  async function request(form?: FormData) {
    mark(true);
    fail(false);
    done(false);
    try {
      const read = (key: string) => {
        const v = form?.get(key);
        return typeof v === 'string' ? v.trim() : '';
      };
      const organization: OrganizationPersonas = {},
        local: TeamPersonas = {};
      if (form)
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
      set(await api.personaSettings(scope, form ? (team ? local : organization) : undefined));
      done(!!form);
    } catch {
      fail(true);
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
            onChange={() => done(false)}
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
        {error && <Alert tone="danger">请检查管理权限、知识库前缀及模型路由。</Alert>}
      </section>
      {!team && <EmployeeManager api={api} teams={teams} />}
    </>
  );
}
