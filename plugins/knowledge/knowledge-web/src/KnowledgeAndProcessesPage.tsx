// B9 Knowledge & Processes Page: Org Guidelines, Versioned Process & Add-Only Spec Templates, Read-Only Main Fasfile Cache (SF-8 T010, D-9, R-knowledge-001, TC-UI-005).
import { useState, type FormEvent } from 'react';
import { validateSpecTemplateAdditiveOnly } from '@fasrun/plugin-knowledge-common';
import { BookOpen, Button, Card, CheckCircle2, FileText, ShieldCheck, TabBar, TabularNumber } from '@fasrun/ui';
import type { KnowledgeWebActions, KnowledgeWebStateSnapshot } from './types.js';

export interface KnowledgeAndProcessesPageProps {
  readonly state: KnowledgeWebStateSnapshot;
  readonly actions: KnowledgeWebActions;
  readonly canEditKnowledge?: boolean;
}

type KnowledgeTabKey = 'guidelines' | 'processes' | 'spec_templates' | 'fasfile';

export function KnowledgeAndProcessesPage({ state, actions, canEditKnowledge = true }: KnowledgeAndProcessesPageProps) {
  const [activeTab, setActiveTab] = useState<KnowledgeTabKey>('guidelines');
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('engineering');
  const [newContent, setNewContent] = useState('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Add-only validation demo editor for spec templates
  const [selectedTemplateId, setSelectedTemplateId] = useState(state.specTemplates[0]?.id ?? '');
  const selectedTemplate = state.specTemplates.find((t) => t.id === selectedTemplateId) ?? state.specTemplates[0];
  const [draftTemplateBody, setDraftTemplateBody] = useState(selectedTemplate?.bodyMarkdown ?? '');
  const [templateValidationMsg, setTemplateValidationMsg] = useState<string | null>(null);

  const handleCreateGuideline = (event: FormEvent) => {
    event.preventDefault();
    if (!newTitle.trim() || !newContent.trim()) return;
    actions.saveGuideline?.({
      title: newTitle.trim(),
      category: newCategory,
      contentMarkdown: newContent.trim(),
    });
    setSavedNotice(`已保存组织规范「${newTitle.trim()}」`);
    setNewTitle('');
    setNewContent('');
  };

  const handleValidateSpecTemplate = () => {
    if (!selectedTemplate) return;
    const result = validateSpecTemplateAdditiveOnly({
      layer: selectedTemplate.layer,
      sections: selectedTemplate.sections,
      bodyMarkdown: draftTemplateBody,
    });
    if (result.valid) {
      setTemplateValidationMsg('校验通过：保留了全部必填章节与编号规则（只增不删合规）。');
    } else {
      setTemplateValidationMsg(
        `校验失败（禁止删减必填项）：缺失章节 [${result.missingSections.join(', ') || '无'}]，缺失编号规则 [${result.missingIdRules.join(', ') || '无'}]`,
      );
    }
  };

  return (
    <div data-testid="page-knowledge-processes" style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
      <header>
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
          <BookOpen size={20} aria-hidden="true" />
          <span>知识与流程</span>
        </h1>
        <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
          {state.orgName} · 管理组织规范、版本化处理流程、只增不删规格模板，以及主分支只读 Fasfile 缓存
        </p>
      </header>

      <TabBar
        label="知识与流程分区"
        activeKey={activeTab}
        onSelect={(key) => setActiveTab(key as KnowledgeTabKey)}
        tabs={[
          { key: 'guidelines', label: '组织规范', badgeCount: state.guidelines.length },
          { key: 'processes', label: '处理流程模板', badgeCount: state.processTemplates.length },
          { key: 'spec_templates', label: '规格模板（只增不删）', badgeCount: state.specTemplates.length },
          { key: 'fasfile', label: '主分支 Fasfile（只读）', badgeCount: state.fasfiles.length },
        ]}
      />

      {activeTab === 'guidelines' ? (
        <div style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
          <div style={{ display: 'grid', gap: '12px' }}>
            {state.guidelines.map((g) => (
              <Card
                key={g.id}
                title={g.title}
                subtitle={`分类：${g.category} · 标识：${g.slug}`}
                testId={`guideline-card-${g.slug}`}
              >
                <p
                  style={{ margin: 0, fontSize: '13px', lineHeight: 1.6, color: 'var(--fasrun-color-text-secondary)' }}
                >
                  {g.contentMarkdown}
                </p>
              </Card>
            ))}
          </div>

          {canEditKnowledge ? (
            <Card title="新增组织规范" subtitle="新规范立即作为组织上下文对成员与 Agent 生效">
              <form onSubmit={handleCreateGuideline} style={{ display: 'grid', gap: '10px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 180px', gap: '10px' }}>
                  <input
                    type="text"
                    aria-label="规范标题"
                    data-testid="guideline-title-input"
                    placeholder="规范标题"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    style={inputStyle}
                  />
                  <select
                    aria-label="规范分类"
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    style={inputStyle}
                  >
                    <option value="engineering">工程规范</option>
                    <option value="security">安全红线</option>
                    <option value="review">评审标准</option>
                  </select>
                </div>
                <textarea
                  rows={3}
                  aria-label="规范正文"
                  data-testid="guideline-content-input"
                  placeholder="输入 Markdown 格式规范正文…"
                  value={newContent}
                  onChange={(e) => setNewContent(e.target.value)}
                  style={{ ...inputStyle, fontFamily: 'inherit' }}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  {savedNotice ? (
                    <span
                      data-testid="guideline-saved-notice"
                      style={{ fontSize: '12px', color: 'var(--fasrun-color-success)', fontWeight: 600 }}
                    >
                      {savedNotice}
                    </span>
                  ) : (
                    <span />
                  )}
                  <Button type="submit" variant="primary" data-testid="guideline-save-btn">
                    保存规范
                  </Button>
                </div>
              </form>
            </Card>
          ) : null}
        </div>
      ) : null}

      {activeTab === 'processes' ? (
        <div style={{ display: 'grid', gap: '12px' }} data-testid="knowledge-processes-panel">
          {state.processTemplates.map((tpl) => (
            <Card
              key={tpl.id}
              title={`${tpl.name}（v${tpl.templateVersion}）`}
              subtitle={`标识：${tpl.templateKey} · 适用工作类型：${tpl.applicableWorkTypes.join(', ')}`}
              actions={
                tpl.isBuiltinDefault ? (
                  <span style={pillStyle('info')}>2.17 默认内置</span>
                ) : (
                  <span style={pillStyle('neutral')}>组织自定义</span>
                )
              }
            >
              <p style={{ margin: '0 0 8px', fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
                {tpl.description}
              </p>
              <div style={{ display: 'flex', gap: '16px', fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
                <span>
                  门禁超时：
                  <TabularNumber value={`${tpl.gateTimeoutHours} 小时`} />
                </span>
                <span>
                  最大重规划：
                  <TabularNumber value={tpl.maxReplans} /> 次
                </span>
              </div>
            </Card>
          ))}
        </div>
      ) : null}

      {activeTab === 'spec_templates' ? (
        <Card
          title="规格模板只增不删校验"
          subtitle="仅允许新增自定义章节，严禁删减必填章节或 R- / D- / T001 / TC- 编号规则"
          testId="knowledge-spec-templates-panel"
        >
          <div style={{ display: 'grid', gap: '12px' }}>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {state.specTemplates.map((tpl) => (
                <Button
                  key={tpl.id}
                  variant={tpl.id === selectedTemplate?.id ? 'primary' : 'secondary'}
                  onClick={() => {
                    setSelectedTemplateId(tpl.id);
                    setDraftTemplateBody(tpl.bodyMarkdown);
                    setTemplateValidationMsg(null);
                  }}
                >
                  <FileText size={14} aria-hidden="true" />
                  <span>{tpl.name}</span>
                </Button>
              ))}
            </div>
            <textarea
              rows={6}
              aria-label="规格模板内容"
              data-testid="spec-template-editor"
              value={draftTemplateBody}
              onChange={(e) => setDraftTemplateBody(e.target.value)}
              style={{ ...inputStyle, fontFamily: 'var(--fasrun-font-mono)', fontSize: '12px' }}
            />
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '8px',
              }}
            >
              {templateValidationMsg ? (
                <span data-testid="spec-template-validation-msg" style={{ fontSize: '12px', fontWeight: 600 }}>
                  {templateValidationMsg}
                </span>
              ) : (
                <span style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
                  必填章节：{selectedTemplate?.sections.join(' / ')}
                </span>
              )}
              <Button variant="primary" data-testid="spec-template-validate-btn" onClick={handleValidateSpecTemplate}>
                校验并保存新版本
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {activeTab === 'fasfile' ? (
        <div style={{ display: 'grid', gap: '12px' }} data-testid="knowledge-fasfile-panel">
          {state.fasfiles.map((ff) => (
            <Card
              key={ff.repo}
              title={`${ff.repo} · Fasfile（主分支只读缓存）`}
              subtitle={`分支：${ff.branch} · 提交：${ff.commitSha} · 同步时间：${ff.syncedAt}`}
              actions={
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <span style={pillStyle('warning')}>
                    <ShieldCheck size={12} aria-hidden="true" />
                    <span>只读（需经主分支 PR 评审修改）</span>
                  </span>
                  <a
                    href={ff.reviewPrUrl}
                    target="_blank"
                    rel="noreferrer"
                    data-testid={`fasfile-pr-link-${ff.repo}`}
                    style={{ fontSize: '12px', color: 'var(--fasrun-color-info)', fontWeight: 600 }}
                  >
                    前往 GitHub 提交修改 PR
                  </a>
                </span>
              }
            >
              <pre
                data-testid={`fasfile-readonly-code-${ff.repo}`}
                style={{
                  margin: 0,
                  padding: '12px',
                  borderRadius: 'var(--fasrun-radius-md)',
                  backgroundColor: 'var(--fasrun-color-surface-elevated)',
                  border: '1px solid var(--fasrun-color-border)',
                  fontFamily: 'var(--fasrun-font-mono)',
                  fontSize: '12px',
                  overflowX: 'auto',
                }}
              >
                {ff.rawYaml}
              </pre>
            </Card>
          ))}
        </div>
      ) : null}
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '8px 10px',
  borderRadius: 'var(--fasrun-radius-md)',
  border: '1px solid var(--fasrun-color-border)',
  backgroundColor: 'var(--fasrun-color-surface)',
  color: 'var(--fasrun-color-text-primary)',
  fontSize: '13px',
};

function pillStyle(tone: 'info' | 'warning' | 'neutral'): React.CSSProperties {
  const palette = {
    info: { bg: 'var(--fasrun-color-info-bg)', fg: 'var(--fasrun-color-info)' },
    warning: { bg: 'var(--fasrun-color-warning-bg)', fg: 'var(--fasrun-color-warning)' },
    neutral: { bg: 'var(--fasrun-color-surface-elevated)', fg: 'var(--fasrun-color-text-secondary)' },
  }[tone];
  return {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    padding: '3px 9px',
    borderRadius: 'var(--fasrun-radius-full)',
    backgroundColor: palette.bg,
    color: palette.fg,
    fontSize: '12px',
    fontWeight: 600,
  };
}

export { CheckCircle2 };
