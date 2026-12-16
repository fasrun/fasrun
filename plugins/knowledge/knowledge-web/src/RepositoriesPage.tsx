// B10 Repositories & Project Parameters Page with org autonomy ceiling enforcement (SF-8 T010, D-9, R-knowledge-001, TC-UI-005).
import { useState } from 'react';
import { compareAutonomyLevels, type KnowledgeAutonomyLevel } from '@fasrun/plugin-knowledge-common';
import { Button, Card, FolderGit2, ShieldCheck, TabularNumber } from '@fasrun/ui';
import type { KnowledgeWebActions, KnowledgeWebStateSnapshot, RepoSettingView } from './types.js';

export interface RepositoriesPageProps {
  readonly state: KnowledgeWebStateSnapshot;
  readonly actions: KnowledgeWebActions;
  readonly canEditRepoSettings?: boolean;
}

const ENV_TEMPLATES = [
  'Node 24 + PG 17 标准沙箱',
  'Go 1.24 零外网安全沙箱',
  'Node 24 + Chrome 无障碍校验环境',
] as const;

export function RepositoriesPage({ state, actions, canEditRepoSettings = true }: RepositoriesPageProps) {
  const [editingRepo, setEditingRepo] = useState<string | null>(null);
  const [draftProcess, setDraftProcess] = useState('');
  const [draftEnv, setDraftEnv] = useState('');
  const [draftAutonomy, setDraftAutonomy] = useState<KnowledgeAutonomyLevel>('L2');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedRepo, setSavedRepo] = useState<string | null>(null);

  const beginEdit = (item: RepoSettingView) => {
    setEditingRepo(item.repo);
    setDraftProcess(item.defaultProcessTemplateKey);
    setDraftEnv(item.defaultEnvTemplateName);
    setDraftAutonomy(item.autonomyLevel);
    setErrorMsg(null);
    setSavedRepo(null);
  };

  const handleSave = (repo: string) => {
    if (compareAutonomyLevels(draftAutonomy, state.orgMaxAutonomyLevel) > 0) {
      setErrorMsg(`仓库自主等级 ${draftAutonomy} 不可超过组织安全上限 ${state.orgMaxAutonomyLevel}。`);
      return;
    }
    setErrorMsg(null);
    actions.updateRepoSetting?.({
      repo,
      defaultProcessTemplateKey: draftProcess,
      defaultEnvTemplateName: draftEnv,
      autonomyLevel: draftAutonomy,
    });
    setEditingRepo(null);
    setSavedRepo(repo);
  };

  return (
    <div data-testid="page-repositories" style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div>
          <h1
            style={{
              margin: 0,
              fontSize: '20px',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <FolderGit2 size={20} aria-hidden="true" />
            <span>仓库与项目参数</span>
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
            {state.orgName} · 配置仓库默认处理流程、执行环境模板与自主等级（不可超出组织上限 {state.orgMaxAutonomyLevel}
            ）
          </p>
        </div>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '4px 10px',
            borderRadius: 'var(--fasrun-radius-full)',
            backgroundColor: 'var(--fasrun-color-info-bg)',
            color: 'var(--fasrun-color-info)',
            fontSize: '12px',
            fontWeight: 600,
          }}
        >
          <ShieldCheck size={14} aria-hidden="true" />
          <span>组织自主等级上限：{state.orgMaxAutonomyLevel}</span>
        </span>
      </header>

      {savedRepo ? (
        <div
          role="status"
          data-testid="repo-setting-saved"
          style={{
            padding: '10px 12px',
            borderRadius: 'var(--fasrun-radius-md)',
            backgroundColor: 'var(--fasrun-color-success-bg)',
            color: 'var(--fasrun-color-success)',
            fontSize: '13px',
            fontWeight: 600,
          }}
        >
          已更新仓库 {savedRepo} 的默认项目参数。
        </div>
      ) : null}

      <div style={{ display: 'grid', gap: '12px' }}>
        {state.repoSettings.map((item) => {
          const isEditing = editingRepo === item.repo;
          return (
            <Card
              key={item.repo}
              title={item.repo}
              subtitle={`归属团队：${item.teamName} · 活跃工作 ${item.activeWorksCount} 项`}
              testId={`repo-card-${item.repo}`}
              actions={
                canEditRepoSettings && !isEditing ? (
                  <Button
                    variant="secondary"
                    data-testid={`repo-edit-btn-${item.repo}`}
                    onClick={() => beginEdit(item)}
                  >
                    配置参数
                  </Button>
                ) : null
              }
            >
              {!isEditing ? (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                    gap: '12px',
                    fontSize: '13px',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}>默认处理流程</div>
                    <div style={{ fontWeight: 600, marginTop: '2px' }}>{item.defaultProcessTemplateKey}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}>默认执行环境模板</div>
                    <div style={{ fontWeight: 600, marginTop: '2px' }}>{item.defaultEnvTemplateName}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}>自主等级</div>
                    <div style={{ fontWeight: 700, marginTop: '2px' }}>
                      <TabularNumber value={item.autonomyLevel} />
                    </div>
                  </div>
                </div>
              ) : (
                <div data-testid={`repo-editor-${item.repo}`} style={{ display: 'grid', gap: '12px' }}>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                      gap: '10px',
                    }}
                  >
                    <label style={labelStyle}>
                      <span>默认处理流程</span>
                      <select
                        aria-label="默认处理流程"
                        value={draftProcess}
                        onChange={(e) => setDraftProcess(e.target.value)}
                        style={inputStyle}
                      >
                        {state.processTemplates.map((tpl) => (
                          <option key={tpl.templateKey} value={tpl.templateKey}>
                            {tpl.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label style={labelStyle}>
                      <span>默认执行环境模板</span>
                      <select
                        aria-label="默认执行环境模板"
                        value={draftEnv}
                        onChange={(e) => setDraftEnv(e.target.value)}
                        style={inputStyle}
                      >
                        {ENV_TEMPLATES.map((envName) => (
                          <option key={envName} value={envName}>
                            {envName}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label style={labelStyle}>
                      <span>自主等级（上限 {state.orgMaxAutonomyLevel}）</span>
                      <select
                        aria-label="仓库自主等级"
                        data-testid={`repo-autonomy-select-${item.repo}`}
                        value={draftAutonomy}
                        onChange={(e) => setDraftAutonomy(e.target.value as KnowledgeAutonomyLevel)}
                        style={inputStyle}
                      >
                        <option value="L1">L1（最严格）</option>
                        <option value="L2">L2（标准把关）</option>
                        <option value="L3">L3（高自主）</option>
                      </select>
                    </label>
                  </div>

                  {errorMsg ? (
                    <div
                      role="alert"
                      data-testid="repo-autonomy-error"
                      style={{
                        padding: '8px 10px',
                        borderRadius: 'var(--fasrun-radius-sm)',
                        backgroundColor: 'var(--fasrun-color-danger-bg)',
                        color: 'var(--fasrun-color-danger)',
                        fontSize: '12px',
                        fontWeight: 600,
                      }}
                    >
                      {errorMsg}
                    </div>
                  ) : null}

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                    <Button variant="secondary" onClick={() => setEditingRepo(null)}>
                      取消
                    </Button>
                    <Button
                      variant="primary"
                      data-testid={`repo-save-btn-${item.repo}`}
                      onClick={() => handleSave(item.repo)}
                    >
                      保存参数
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}

const labelStyle: React.CSSProperties = {
  display: 'grid',
  gap: '4px',
  fontSize: '12px',
  fontWeight: 500,
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '7px 10px',
  borderRadius: 'var(--fasrun-radius-md)',
  border: '1px solid var(--fasrun-color-border)',
  backgroundColor: 'var(--fasrun-color-surface)',
  color: 'var(--fasrun-color-text-primary)',
  fontSize: '13px',
};
