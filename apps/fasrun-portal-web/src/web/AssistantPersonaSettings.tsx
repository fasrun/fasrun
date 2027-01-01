import { useState } from 'react';
import { ASSISTANT_PERSONAS, type OrganizationPersonas, type TeamPersonas } from '@fasrun/plugin-entry-common';
import { Alert, Button, Input, Switch } from '@fasrun/ui';
import type { portalApi } from './api/portal-api.js';

export function AssistantPersonaSettings({ api, scope }: { api: typeof portalApi; scope: string }) {
  const [settings, set] = useState<OrganizationPersonas | TeamPersonas>();
  const [busy, mark] = useState(false),
    [error, fail] = useState(false),
    [saved, done] = useState(false);
  const team = scope !== 'organization';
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
            data[id] = { knowledgePrefix: read(id + '.prefix'), instructions: read(id + '.instructions') };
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
    <section className="pa-panel">
      <Button disabled={busy} aria-expanded={!!settings} onClick={() => (settings ? set(undefined) : void request())}>
        AI 专职助手角色管理
      </Button>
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
              ? '仅使用本团队知识库的目录前缀，留空沿用默认范围。'
              : '模型路由留空时沿用团队选择。覆盖路由须已获团队网关授权。'}
          </p>
          {ASSISTANT_PERSONAS.map(({ id, name, description }) => {
            if (id === 'general') return null;
            const local = (settings as TeamPersonas)[id],
              org = (settings as OrganizationPersonas)[id];
            return (
              <fieldset key={id} className="pa-fields" disabled={busy}>
                <legend>
                  {name} · {description}
                </legend>
                {team ? (
                  <>
                    <label>
                      本团队知识库前缀
                      <Input name={id + '.prefix'} maxLength={180} defaultValue={local?.knowledgePrefix} />
                    </label>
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
  );
}
