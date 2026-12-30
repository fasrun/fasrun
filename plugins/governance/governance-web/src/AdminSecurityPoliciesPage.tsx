import { Input, Select } from '@fasrun/ui';
// C8 Security Policies Page: 4-category security policies with mandatory dual-control SoD (propose / confirm) (SF-8 T011, D-9, R-governance-002, TC-UI-006).
import { useState, type FormEvent } from 'react';
import type { SecurityPolicyCategory } from '@fasrun/plugin-governance-common';
import { AlertTriangle, Button, Card, CheckCircle2, Plus, ShieldCheck, TabBar, TabularNumber } from '@fasrun/ui';
import type { SecurityPolicyProposalView, SecurityPolicyView } from './types.js';
import { XINGHE_SECURITY_POLICIES, XINGHE_SECURITY_PROPOSALS } from './xinghe-governance-data.js';

export interface AdminSecurityPoliciesPageProps {
  readonly orgId?: string;
  readonly orgName?: string;
  readonly autonomy?: React.ReactNode;
  readonly policies?: readonly SecurityPolicyView[];
  readonly proposals?: readonly SecurityPolicyProposalView[];
  readonly currentActorName?: string;
  readonly canPropose?: boolean;
  readonly canConfirm?: boolean;
  readonly onProposePolicy?: (proposal: SecurityPolicyProposalView) => void;
  readonly onDecideProposal?: (proposalId: string, decision: 'confirmed' | 'rejected') => void;
}

const CATEGORY_LABELS: Readonly<Record<SecurityPolicyCategory, string>> = {
  content_exclusion: '内容排除',
  model_provider: '模型供应商',
  mcp_tool: 'MCP 工具',
  network_egress: '外网出站',
};

type CategoryFilter = 'all' | SecurityPolicyCategory;

export function AdminSecurityPoliciesPage({
  orgId,
  orgName,
  autonomy,
  policies: initialPolicies,
  proposals: initialProposals,
  currentActorName = '许知微',
  canPropose = true,
  canConfirm = true,
  onProposePolicy,
  onDecideProposal,
}: AdminSecurityPoliciesPageProps) {
  const [localPolicies, setLocalPolicies] = useState<readonly SecurityPolicyView[]>(
    initialPolicies ?? XINGHE_SECURITY_POLICIES,
  );
  const [localProposals, setLocalProposals] = useState<readonly SecurityPolicyProposalView[]>(
    initialProposals ?? XINGHE_SECURITY_PROPOSALS,
  );
  const policies = initialPolicies ?? localPolicies;
  const proposals = initialProposals ?? localProposals;

  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [draftCategory, setDraftCategory] = useState<SecurityPolicyCategory>('content_exclusion');
  const [draftName, setDraftName] = useState('');
  const [draftRuleSummary, setDraftRuleSummary] = useState('');
  const [feedback, setFeedback] = useState<{ readonly kind: 'ok' | 'error'; readonly text: string } | null>(null);

  const visiblePolicies = categoryFilter === 'all' ? policies : policies.filter((p) => p.category === categoryFilter);
  const visibleProposals =
    categoryFilter === 'all' ? proposals : proposals.filter((p) => p.category === categoryFilter);
  const pendingCount = proposals.filter((p) => p.status === 'proposed').length;

  const handlePropose = (event: FormEvent) => {
    event.preventDefault();
    if (!onProposePolicy || !canPropose || !orgId) return;
    const trimmedName = draftName.trim();
    const trimmedRule = draftRuleSummary.trim();
    if (!trimmedName || !trimmedRule) {
      setFeedback({ kind: 'error', text: '请完整填写安全策略名称与规则摘要。' });
      return;
    }
    const created: SecurityPolicyProposalView = {
      id: `sprop_${Date.now().toString(36)}`,
      orgId,
      category: draftCategory,
      scopeType: 'organization',
      scopeLabel: (orgName ?? orgId) + '（组织级）',
      name: trimmedName,
      ruleSummary: trimmedRule,
      status: 'proposed',
      proposedBy: currentActorName,
      proposedAt: '刚刚',
      confirmedBy: null,
      decisionReason: null,
    };
    if (!initialProposals) {
      setLocalProposals((prev) => [created, ...prev]);
    }
    onProposePolicy?.(created);
    setDraftName('');
    setDraftRuleSummary('');
    setFeedback({
      kind: 'ok',
      text: `已提交安全策略提议「${created.name}」（提出人：${currentActorName}），按双人确认规则须由另一位安全管理员确认后方可生效。`,
    });
  };

  const handleDecision = (proposal: SecurityPolicyProposalView, decision: 'confirmed' | 'rejected') => {
    if (!canConfirm || !onDecideProposal) return;
    if (decision === 'confirmed' && proposal.proposedBy === currentActorName) {
      setFeedback({
        kind: 'error',
        text: `职责分离（SoD）403 拦截：提出人「${proposal.proposedBy}」严禁确认自己提出的安全策略变更！`,
      });
      return;
    }
    if (!initialProposals) {
      setLocalProposals((prev) =>
        prev.map((p) =>
          p.id === proposal.id
            ? {
                ...p,
                status: decision,
                confirmedBy: currentActorName,
                decisionReason: decision === 'confirmed' ? '经双人独立复核确认生效' : '复核未通过已拒绝',
              }
            : p,
        ),
      );
    }
    if (decision === 'confirmed' && !initialPolicies) {
      const nextPolicy: SecurityPolicyView = {
        id: `spol_${Date.now().toString(36)}`,
        orgId: proposal.orgId,
        category: proposal.category,
        scopeType: proposal.scopeType,
        scopeLabel: proposal.scopeLabel,
        name: proposal.name,
        ruleSummary: proposal.ruleSummary,
        status: 'active',
        proposedBy: proposal.proposedBy,
        confirmedBy: currentActorName,
        confirmedAt: '刚刚',
        version: 1,
      };
      setLocalPolicies((prev) => [nextPolicy, ...prev]);
    }
    onDecideProposal?.(proposal.id, decision);
    setFeedback({
      kind: 'ok',
      text:
        decision === 'confirmed'
          ? `安全策略「${proposal.name}」已由 ${currentActorName} 独立确认并生效（提出人：${proposal.proposedBy}）。`
          : `已拒绝安全策略提议「${proposal.name}」。`,
    });
  };

  return (
    <div data-testid="page-admin-security-policies" style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
      {(!onProposePolicy || !orgId || !onDecideProposal) && (
        <p role="status">
          安全策略{[(!onProposePolicy || !orgId) && '提案', !onDecideProposal && '审批'].filter(Boolean).join('与')}
          服务尚未接入，对应操作只读。
        </p>
      )}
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
            <ShieldCheck size={20} aria-hidden="true" />
            <span>安全策略</span>
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
            四类安全边界策略（内容排除 / 模型供应商 / MCP 工具 / 外网出站）；强制实行「提出 →
            另一位安全管理员独立确认」双人控制
          </p>
        </div>
        <span style={pillStyle}>当前操作人：{currentActorName}</span>
      </header>

      {autonomy}
      <TabBar
        label="安全策略四分类筛选"
        activeKey={categoryFilter}
        onSelect={(key) => setCategoryFilter(key as CategoryFilter)}
        tabs={[
          { key: 'all', label: '全部策略', badgeCount: policies.length },
          { key: 'content_exclusion', label: '内容排除' },
          { key: 'model_provider', label: '模型供应商' },
          { key: 'mcp_tool', label: 'MCP 工具' },
          { key: 'network_egress', label: '外网出站' },
        ]}
      />

      {feedback ? (
        <div
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          data-testid="c8-feedback"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '10px 12px',
            borderRadius: 'var(--fasrun-radius, 3px)',
            backgroundColor:
              feedback.kind === 'error' ? 'var(--fasrun-color-danger-bg)' : 'var(--fasrun-color-success-bg)',
            color: feedback.kind === 'error' ? 'var(--fasrun-color-danger)' : 'var(--fasrun-color-success)',
            fontSize: '13px',
            fontWeight: 600,
          }}
        >
          {feedback.kind === 'error' ? (
            <AlertTriangle size={15} aria-hidden="true" />
          ) : (
            <CheckCircle2 size={15} aria-hidden="true" />
          )}
          <span>{feedback.text}</span>
        </div>
      ) : null}

      <Card
        title={`待双人确认的安全策略提议（待确认 ${pendingCount} 项）`}
        subtitle={
          pendingCount
            ? '提出人不可确认自己的变更。待确认提议也已同步至工作台收件箱，可由另一位安全管理员快捷处理'
            : '严格执行职责分离（SoD）：提出人不可确认自己提出的变更，须由另一位安全管理员独立批准'
        }
        testId="c8-proposals-card"
      >
        <div style={{ display: 'grid', gap: '10px' }}>
          {visibleProposals.map((proposal) => {
            const isSelfProposed = proposal.proposedBy === currentActorName;
            const isPending = proposal.status === 'proposed';
            return (
              <div
                key={proposal.id}
                data-testid={`c8-proposal-row-${proposal.id}`}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '12px',
                  padding: '12px',
                  borderRadius: 'var(--fasrun-radius, 3px)',
                  border: '1px solid var(--fasrun-color-border)',
                  backgroundColor: 'var(--fasrun-color-surface)',
                }}
              >
                <div style={{ display: 'grid', gap: '4px', maxWidth: '720px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span style={categoryBadgeStyle}>{CATEGORY_LABELS[proposal.category]}</span>
                    <strong style={{ fontSize: '14px' }}>{proposal.name}</strong>{' '}
                    <code title={proposal.id}>{proposal.proposalCode}</code>
                    <span style={pillStyle}>{proposal.scopeLabel}</span>
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-secondary)' }}>
                    {proposal.ruleSummary}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}>
                    提出人：{proposal.proposedBy}（{proposal.proposedAt}）
                    {proposal.confirmedBy ? ` · 复核人：${proposal.confirmedBy}` : ''}
                  </div>
                </div>

                {isPending && autonomy ? (
                  <span>待确认</span>
                ) : isPending ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    {!canConfirm ? (
                      <span
                        data-testid={`c8-confirm-role-note-${proposal.id}`}
                        style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}
                      >
                        仅安全管理员可确认生效
                      </span>
                    ) : isSelfProposed ? (
                      <span
                        data-testid={`c8-sod-blocked-${proposal.id}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '4px 10px',
                          borderRadius: 'var(--fasrun-radius, 3px)',
                          backgroundColor: 'var(--fasrun-color-warning-bg)',
                          color: 'var(--fasrun-color-warning)',
                          fontSize: '12px',
                          fontWeight: 600,
                        }}
                      >
                        <AlertTriangle size={13} aria-hidden="true" />
                        <span>职责分离限制：本人不可确认自己提交的提议</span>
                      </span>
                    ) : (
                      <>
                        <Button
                          variant="primary"
                          disabled={!onDecideProposal}
                          data-testid={`c8-confirm-btn-${proposal.id}`}
                          onClick={() => handleDecision(proposal, 'confirmed')}
                        >
                          确认并生效
                        </Button>
                        <Button
                          variant="danger"
                          disabled={!onDecideProposal}
                          data-testid={`c8-reject-btn-${proposal.id}`}
                          onClick={() => handleDecision(proposal, 'rejected')}
                        >
                          拒绝
                        </Button>
                      </>
                    )}
                  </div>
                ) : (
                  <span
                    data-testid={`c8-proposal-status-${proposal.id}`}
                    style={{
                      fontSize: '12px',
                      fontWeight: 600,
                      color:
                        proposal.status === 'confirmed' ? 'var(--fasrun-color-success)' : 'var(--fasrun-color-danger)',
                    }}
                  >
                    {proposal.status === 'confirmed' ? '已双人确认生效' : '已拒绝'}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {canPropose && !autonomy ? (
        <Card title="草拟新安全策略提议" subtitle="提交后进入待双人确认队列，不会绕过独立复核直接生效">
          <form onSubmit={handlePropose} style={{ display: 'grid', gap: '10px' }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '200px minmax(0, 1fr)',
                gap: '10px',
              }}
            >
              <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
                <span>策略类别</span>
                <Select
                  aria-label="安全策略类别"
                  data-testid="c8-propose-category"
                  value={draftCategory}
                  onValueChange={(selectedValue) => setDraftCategory(selectedValue as SecurityPolicyCategory)}
                  style={inputStyle}
                >
                  <option value="content_exclusion">内容排除</option>
                  <option value="model_provider">模型供应商</option>
                  <option value="mcp_tool">MCP 工具</option>
                  <option value="network_egress">外网出站</option>
                </Select>
              </label>
              <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
                <span>策略名称</span>
                <Input
                  type="text"
                  aria-label="安全策略名称"
                  data-testid="c8-propose-name"
                  placeholder="例如：禁止访问未审批外部代码托管域名"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                />
              </label>
            </div>
            <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
              <span>规则详情摘要</span>
              <Input
                type="text"
                aria-label="安全策略规则摘要"
                data-testid="c8-propose-rule"
                placeholder="例如：deniedHosts: ['paste.example.com']"
                value={draftRuleSummary}
                onChange={(e) => setDraftRuleSummary(e.target.value)}
              />
            </label>
            <div>
              <Button
                disabled={!onProposePolicy || !orgId}
                type="submit"
                variant="primary"
                data-testid="c8-propose-submit"
              >
                <Plus size={14} aria-hidden="true" />
                <span>提交策略变更提议</span>
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      <Card
        title={`已生效安全策略（${visiblePolicies.length} 条）`}
        subtitle="所有生效策略均附带提出人与独立确认人双人追溯记录"
      >
        <div style={{ display: 'grid', gap: '10px' }}>
          {visiblePolicies.map((pol) => (
            <div
              key={pol.id}
              data-testid={`c8-active-policy-${pol.id}`}
              style={{
                padding: '12px',
                borderRadius: 'var(--fasrun-radius, 3px)',
                border: '1px solid var(--fasrun-color-border)',
                display: 'grid',
                gap: '4px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={categoryBadgeStyle}>{CATEGORY_LABELS[pol.category]}</span>
                <strong style={{ fontSize: '14px' }}>{pol.name}</strong>
                <span style={pillStyle}>{pol.scopeLabel}</span>
                <span style={pillStyle}>
                  v<TabularNumber value={pol.version} />
                </span>
              </div>
              <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-secondary)' }}>{pol.ruleSummary}</div>
              <div style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}>
                提出人：{pol.proposedBy} · 独立确认人：{pol.confirmedBy}（{pol.confirmedAt}）
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

const pillStyle: React.CSSProperties = {
  padding: '2px 8px',
  borderRadius: 'var(--fasrun-radius-full)',
  border: '1px solid var(--fasrun-color-border)',
  backgroundColor: 'var(--fasrun-color-surface-elevated)',
  fontSize: '11px',
  color: 'var(--fasrun-color-text-secondary)',
};

const categoryBadgeStyle: React.CSSProperties = {
  padding: '2px 8px',
  borderRadius: 'var(--fasrun-radius-full)',
  backgroundColor: 'var(--fasrun-color-accent-soft)',
  color: 'var(--fasrun-color-accent)',
  fontSize: '11px',
  fontWeight: 600,
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '7px 10px',
  borderRadius: 'var(--fasrun-radius, 3px)',
  border: '1px solid var(--fasrun-color-border)',
  backgroundColor: 'var(--fasrun-color-surface)',
  color: 'var(--fasrun-color-text-primary)',
  fontSize: '13px',
};
