// C11 Execution Environments & Templates Admin Page (SF-8 T011, D-9, R-entry-009, TC-UI-006).
import { useState } from 'react';
import { Input, Button, Card, CostDisplay, Alert, ShieldCheck, TabularNumber, Terminal } from '@fasrun/ui';

type ModelConfig = {
  executorChain: { executor: string; maxAttempts: number; model?: string; reasoningEffort?: string }[];
  allowedModels: string[];
  modelRouting: { mode: string; tiers?: Record<string, unknown> };
};
function TemplateModels({
  config,
  save,
}: {
  config: ModelConfig;
  save?: ((config: ModelConfig) => Promise<void>) | undefined;
}) {
  const [mode, setMode] = useState(config.modelRouting.mode);
  const [status, setStatus] = useState('');
  return (
    <form
      style={{ display: 'grid', gap: 10 }}
      onSubmit={(e) => {
        e.preventDefault();
        const fields = new FormData(e.currentTarget);
        const value = (key: string) => {
          const field = fields.get(key);
          return typeof field === 'string' ? field.trim() : '';
        };
        try {
          const executorChain = config.executorChain.map(({ executor, maxAttempts }, idx) => ({
            executor,
            maxAttempts,
            ...(value('model' + idx) ? { model: value('model' + idx) } : {}),
            ...(value('effort' + idx) ? { reasoningEffort: value('effort' + idx) } : {}),
          }));
          const allowedModels = value('allow')
            .split(/[，,\s]+/)
            .filter(Boolean);
          const tiers = JSON.parse(value('tiers') || '{}') as Record<string, unknown>;
          if (!tiers || typeof tiers !== 'object' || Array.isArray(tiers)) throw Error();
          setStatus('保存中');
          void save?.({ executorChain, modelRouting: { mode, tiers }, allowedModels })
            .then(() => setStatus('已保存'))
            .catch(() => setStatus('保存失败，请检查权限、模型白名单和模板版本。'));
        } catch {
          setStatus('档位配置需要有效的 JSON。');
        }
      }}
    >
      <label>
        模型路由{' '}
        <select value={mode} onChange={(e) => setMode(e.target.value)}>
          <option value="auto">按复杂度自动选择</option>
          <option value="fixed">固定模型</option>
        </select>
      </label>
      {config.executorChain.map((entry, index) => (
        <label key={index}>
          {entry.executor}{' '}
          <Input
            aria-label={entry.executor + ' 模型'}
            placeholder="留空自动选择"
            required={mode === 'fixed'}
            name={'model' + index}
            defaultValue={entry.model}
          />
          <select
            aria-label={entry.executor + ' 推理强度'}
            name={'effort' + index}
            defaultValue={entry.reasoningEffort ?? ''}
          >
            <option value="">默认强度</option>
            <option value="low">低</option>
            <option value="medium">中</option>
            <option value="high">高</option>
            <option value="xhigh">超高</option>
          </select>
        </label>
      ))}
      <label>
        模型白名单{' '}
        <Input name="allow" placeholder="逗号分隔，留空遵循组织策略" defaultValue={config.allowedModels.join(', ')} />
      </label>
      <details>
        <summary>自定义档位（fast / balanced / frontier）</summary>
        <small>
          按档位和执行器填写，例如{' '}
          {JSON.stringify({ fast: { codex: { model: 'gpt-5-codex-mini', reasoningEffort: 'low' } } })}
        </small>
        <textarea
          name="tiers"
          style={{ width: '100%' }}
          rows={5}
          defaultValue={JSON.stringify(config.modelRouting.tiers ?? {}, null, 2)}
        />
      </details>
      <button disabled={!save || status === '保存中'}>保存模型策略</button>
      <span role="status">{status}</span>
    </form>
  );
}
function localTimestamp(raw: string) {
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? raw : date.toLocaleString('zh-CN', { hour12: false });
}
export interface EnvTemplateAdminItem {
  modelConfig?: ModelConfig;
  saveModels?: (config: ModelConfig) => Promise<void>;
  readonly templateCode?: string;
  readonly id: string;
  readonly name: string;
  readonly version: number;
  readonly executorChain: readonly ('claude-code' | 'codex' | 'agy')[];
  readonly allowedCallModes: readonly ('team_api' | 'personal_subscription')[];
  readonly sandboxMode: 'docker_isolated' | 'seatbelt_worktree' | null;
  readonly networkEgressPolicy: string;
  readonly referencedRepos: readonly string[];
  readonly updatedAt: string;
}

export const XINGHE_ENV_TEMPLATES: readonly EnvTemplateAdminItem[] = [
  {
    id: 'env_01J0XINGHE0000000000000001',
    name: 'Node 24 + PG 17 标准沙箱',
    version: 3,
    executorChain: ['claude-code', 'codex'],
    allowedCallModes: ['team_api', 'personal_subscription'],
    sandboxMode: 'docker_isolated',
    networkEgressPolicy: '仅允许内网 npm 镜像与 TokenHub（禁止公网任意出站）',
    referencedRepos: ['xinghe/trade-core', 'xinghe/portal-web'],
    updatedAt: '2026-06-01T08:00:00.000Z',
  },
  {
    id: 'env_01J0XINGHE0000000000000002',
    name: 'Go 1.24 零外网安全沙箱',
    version: 2,
    executorChain: ['codex', 'agy'],
    allowedCallModes: ['team_api'],
    sandboxMode: 'docker_isolated',
    networkEgressPolicy: '严格零外网（offline proxy + 白名单签名校验）',
    referencedRepos: ['xinghe/pay-gateway'],
    updatedAt: '2026-05-29T17:10:00.000Z',
  },
  {
    id: 'env_01J0XINGHE0000000000000003',
    name: 'Node 24 + Chrome 无障碍校验环境',
    version: 1,
    executorChain: ['agy', 'claude-code'],
    allowedCallModes: ['team_api', 'personal_subscription'],
    sandboxMode: 'seatbelt_worktree',
    networkEgressPolicy: '仅允许 127.0.0.1 回环与本地 Chrome 渲染',
    referencedRepos: ['xinghe/portal-web'],
    updatedAt: '2026-05-25T11:30:00.000Z',
  },
];

export interface AdminEnvTemplatesPageProps {
  readonly orgName: string;
  readonly templates: readonly EnvTemplateAdminItem[];
  readonly onBumpTemplateVersion?: (templateId: string) => void;
}

export function AdminEnvTemplatesPage({ orgName, templates, onBumpTemplateVersion }: AdminEnvTemplatesPageProps) {
  const [selectedId, setSelectedId] = useState<string>(
    () =>
      templates.find((t) => t.id === new URLSearchParams(window.location.search).get('template'))?.id ??
      templates[0]?.id ??
      '',
  );
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const selected = templates.find((t) => t.id === selectedId) ?? templates[0];

  return (
    <div data-testid="page-admin-env-templates" style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <h1 style={{ margin: 0, fontSize: '20px', fontWeight: 700 }}>执行环境与模板</h1>
        <span style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
          共 <TabularNumber value={templates.length} /> 套环境模板
        </span>
      </header>
      <Alert className="ep-note">
        {orgName} · 统一维护 Agent 执行链、模型调用方式、沙箱与出站策略，以及版本引用关系
      </Alert>

      {savedNotice ? (
        <div
          role="status"
          data-testid="env-template-saved-notice"
          style={{
            padding: '10px 12px',
            borderRadius: 'var(--fasrun-radius, 3px)',
            backgroundColor: 'var(--fasrun-color-success-bg)',
            color: 'var(--fasrun-color-success)',
            fontSize: '13px',
            fontWeight: 600,
          }}
        >
          {savedNotice}
        </div>
      ) : null}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(240px, 320px) minmax(0, 1fr)',
          gap: 'var(--fasrun-space-4)',
        }}
      >
        <Card title="环境模板列表" testId="env-templates-list">
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '6px' }}>
            {templates.map((tpl) => {
              const active = tpl.id === selected?.id;
              return (
                <li key={tpl.id}>
                  <button
                    type="button"
                    data-testid={`env-template-select-${tpl.id}`}
                    aria-pressed={active}
                    onClick={() => {
                      setSelectedId(tpl.id);
                      setSavedNotice(null);
                    }}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: 'var(--fasrun-radius, 3px)',
                      border: `1px solid ${active ? 'var(--fasrun-color-accent)' : 'var(--fasrun-color-border)'}`,
                      backgroundColor: active ? 'var(--fasrun-color-surface-elevated)' : 'transparent',
                      color: 'var(--fasrun-color-text-primary)',
                      textAlign: 'left',
                      cursor: 'pointer',
                      display: 'grid',
                      gap: '3px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                      <strong style={{ fontSize: '13px', minWidth: 0, overflowWrap: 'anywhere' }}>{tpl.name}</strong>
                      <span
                        style={{
                          display: 'inline-flex',
                          gap: 6,
                          alignItems: 'baseline',
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                          fontSize: '12px',
                          fontFamily: 'var(--fasrun-font-mono)',
                        }}
                      >
                        <code title={tpl.id}>{tpl.templateCode}</code>v{tpl.version}
                      </span>
                    </div>
                    <span style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}>
                      引用仓库 {tpl.referencedRepos.length} 个 · {tpl.executorChain.join(' → ')}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>

        {selected ? (
          <Card
            title={`${selected.name}（v${selected.version}）`}
            subtitle={`模板标识：${selected.templateCode ?? '—'} · 最近更新：${localTimestamp(selected.updatedAt)}`}
            testId="env-template-detail"
            actions={
              <Button
                variant="primary"
                data-testid="env-template-bump-version"
                disabled={!onBumpTemplateVersion}
                onClick={() => {
                  onBumpTemplateVersion?.(selected.id);
                  setSavedNotice(`已发布环境模板「${selected.name}」新版本 v${selected.version + 1}。`);
                }}
              >
                发布新版本
              </Button>
            }
          >
            <div style={{ display: 'grid', gap: '16px', fontSize: '13px' }}>
              <div>
                <div style={labelStyle}>执行链（Agent 执行器优先级）</div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '6px' }}>
                  {selected.executorChain.map((exec, idx) => (
                    <span key={exec} style={chipStyle}>
                      <Terminal size={12} aria-hidden="true" />
                      <span>
                        {idx + 1}. {exec}
                      </span>
                    </span>
                  ))}
                </div>
              </div>

              {selected.modelConfig && (
                <TemplateModels
                  key={selected.id + selected.version}
                  config={selected.modelConfig}
                  save={selected.saveModels}
                />
              )}
              <div>
                <div style={labelStyle}>允许的模型调用方式</div>
                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '6px' }}>
                  {selected.allowedCallModes.map((mode) => (
                    <span key={mode} style={chipStyle}>
                      {mode === 'team_api' ? (
                        <span>团队 API（TokenHub 预算计费）</span>
                      ) : (
                        <span>
                          个人订阅：
                          <CostDisplay callMode="personal_subscription" quotaLabel="个人配额（不计金额）" />
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <div style={labelStyle}>沙箱隔离与网络出站规则</div>
                <div
                  style={{
                    marginTop: '6px',
                    padding: '10px 12px',
                    borderRadius: 'var(--fasrun-radius, 3px)',
                    backgroundColor: 'var(--fasrun-color-surface-elevated)',
                    border: '1px solid var(--fasrun-color-border)',
                    display: 'grid',
                    gap: '4px',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                    <ShieldCheck size={14} aria-hidden="true" />
                    <span>
                      沙箱模式：
                      {!selected.sandboxMode
                        ? '—'
                        : selected.sandboxMode === 'docker_isolated'
                          ? '容器隔离（禁止宿主机敏感路径）'
                          : 'OS Seatbelt Worktree 隔离'}
                    </span>
                  </span>
                  <span style={{ fontSize: '12px', color: 'var(--fasrun-color-text-secondary)' }}>
                    网络出站：{selected.networkEgressPolicy}
                  </span>
                </div>
              </div>

              <div>
                <div style={labelStyle}>
                  引用此模板的仓库（
                  <TabularNumber value={selected.referencedRepos.length} />）
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '6px' }}>
                  {selected.referencedRepos.map((repo) => (
                    <code key={repo} style={chipStyle}>
                      {repo}
                    </code>
                  ))}
                </div>
              </div>
            </div>
          </Card>
        ) : null}
      </div>
    </div>
  );
}

const labelStyle: React.CSSProperties = {
  fontSize: '12px',
  fontWeight: 600,
  color: 'var(--fasrun-color-text-muted)',
};

const chipStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '6px',
  padding: '4px 10px',
  borderRadius: 'var(--fasrun-radius-full)',
  backgroundColor: 'var(--fasrun-color-surface-elevated)',
  border: '1px solid var(--fasrun-color-border)',
  fontSize: '12px',
  fontWeight: 500,
};
