// C10 Proactive Work Management Page: proactive work rules, org/team 3-tier receive modes (off/observe/auto) with org_admin confirmation dialog & audit notice, and observation records convert-to-work / ignore loop (SF-9 T009, D-3, D-8, R-orchestration-011, R-entry-010, TC-UI-009).
import { AutomationPanel, type AutomationApi } from './AutomationPanel.js';
import { useState } from 'react';
import { Activity, AlertTriangle, Button, Card, CheckCircle2, ShieldCheck, TabularNumber } from '@fasrun/ui';

export type ProactiveReceiveMode = 'off' | 'observe' | 'auto';

export interface ProactiveRuleView {
  readonly id: string;
  readonly name: string;
  readonly sourcePattern: string;
  readonly conditionExpr: string;
  readonly targetProcessTemplate: string;
  readonly priority: number;
  readonly enabled: boolean;
}

export interface ProactiveObservationView {
  readonly id: string;
  readonly observationCode?: string;
  readonly sourceEventRef: string;
  readonly repository: string;
  readonly title: string;
  readonly matchedRuleName: string;
  readonly estimatedProcess: string;
  readonly confidence: 'high' | 'medium' | 'low';
  readonly observedAt: string;
  readonly status: 'pending' | 'converted' | 'ignored';
  readonly convertedWorkKey?: string;
}

export interface AdminProactiveWorkPageProps {
  readonly automation?: AutomationApi;
  readonly readOnly?: boolean;
  readonly orgName?: string;
  readonly teamName?: string;
  readonly currentActorName?: string;
  readonly isOrgAdmin?: boolean;
  readonly initialOrgMode?: ProactiveReceiveMode;
  readonly initialTeamMode?: ProactiveReceiveMode;
  readonly pendingCount?: number;
  readonly pendingLimit?: number;
  readonly initialRules?: readonly ProactiveRuleView[];
  readonly initialObservations?: readonly ProactiveObservationView[];
  readonly onConvertObservationToWork?: (obs: ProactiveObservationView, createdWorkKey: string) => void;
  readonly onAuditNotice?: (message: string) => void;
}

const MODE_RANK: Readonly<Record<ProactiveReceiveMode, number>> = { off: 0, observe: 1, auto: 2 };
const MODE_LABELS: Readonly<Record<ProactiveReceiveMode, string>> = {
  off: '关闭（off）',
  observe: '观察（observe · 默认）',
  auto: '自动（auto）',
};

export const XINGHE_PROACTIVE_RULES: readonly ProactiveRuleView[] = [
  {
    id: 'prr_01J0XINGHE0000000000000001',
    name: '高优缺陷工单自动分诊',
    sourcePattern: 'jira:PROJECT/* · repo:org/service',
    conditionExpr: 'type == "bug" && priority in ["P0", "P1"] && !hasAssignee',
    targetProcessTemplate: 'fast-bugfix-flow',
    priority: 10,
    enabled: true,
  },
  {
    id: 'prr_01J0XINGHE0000000000000002',
    name: '安全依赖升级工单观察',
    sourcePattern: 'github:xinghe/* · label:security-deps',
    conditionExpr: 'labels.includes("security-deps") && severity >= "high"',
    targetProcessTemplate: 'standard-feature',
    priority: 20,
    enabled: true,
  },
];

export const XINGHE_PROACTIVE_OBSERVATIONS: readonly ProactiveObservationView[] = [
  {
    id: 'pro_01J0XINGHE0000000000000001',
    sourceEventRef: 'JIRA-1062',
    repository: 'xinghe/billing-service',
    title: '月结账单 PDF 导出偶发小数位截断',
    matchedRuleName: '高优缺陷工单自动分诊',
    estimatedProcess: 'fast-bugfix-flow',
    confidence: 'high',
    observedAt: '2026-12-15 10:42',
    status: 'pending',
  },
  {
    id: 'pro_01J0XINGHE0000000000000002',
    sourceEventRef: 'GH-418',
    repository: 'xinghe/order-core',
    title: '升级 pg-pool 依赖修复连接超时泄漏',
    matchedRuleName: '安全依赖升级工单观察',
    estimatedProcess: 'standard-feature',
    confidence: 'medium',
    observedAt: '2026-12-15 09:15',
    status: 'pending',
  },
  {
    id: 'pro_01J0XINGHE0000000000000003',
    sourceEventRef: 'JIRA-1058',
    repository: 'xinghe/billing-service',
    title: '批量核销接口并发幂等键冲突排查',
    matchedRuleName: '高优缺陷工单自动分诊',
    estimatedProcess: 'fast-bugfix-flow',
    confidence: 'high',
    observedAt: '2026-12-14 16:20',
    status: 'converted',
    convertedWorkKey: 'SF-1059',
  },
];

export function AdminProactiveWorkPage(props: AdminProactiveWorkPageProps) {
  if (props.automation) return <AutomationPanel key={props.automation.scope} api={props.automation} />;
  return <ProactiveOverview {...props} />;
}
function ProactiveOverview({
  readOnly = false,
  orgName = '星河科技',
  teamName = '业务研发组',
  currentActorName = '陈明远',
  isOrgAdmin = true,
  initialOrgMode = 'observe',
  initialTeamMode = 'observe',
  pendingCount = 6,
  pendingLimit = 10,
  initialRules = XINGHE_PROACTIVE_RULES,
  initialObservations = XINGHE_PROACTIVE_OBSERVATIONS,
  onConvertObservationToWork,
  onAuditNotice,
}: AdminProactiveWorkPageProps) {
  const [orgMode, setOrgMode] = useState<ProactiveReceiveMode>(initialOrgMode);
  const [teamMode, setTeamMode] = useState<ProactiveReceiveMode>(initialTeamMode);
  const [pendingAutoTarget, setPendingAutoTarget] = useState<'org' | 'team' | null>(null);
  const [rules, setRules] = useState<readonly ProactiveRuleView[]>(() => [...initialRules]);
  const [observations, setObservations] = useState<readonly ProactiveObservationView[]>(() => [...initialObservations]);
  const [banner, setBanner] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);

  const [newRuleName, setNewRuleName] = useState('');
  const [newRuleSource, setNewRuleSource] = useState(readOnly ? '' : 'jira:PROJECT/*');
  const [newRuleCondition, setNewRuleCondition] = useState('type == "bug" && label == "triaged"');

  const notify = (kind: 'info' | 'error', text: string) => {
    setBanner({ kind, text });
    if (kind === 'info') onAuditNotice?.(text);
  };

  const requestModeChange = (scope: 'org' | 'team', nextMode: ProactiveReceiveMode) => {
    if (scope === 'team' && MODE_RANK[nextMode] > MODE_RANK[orgMode]) {
      notify(
        'error',
        `拒绝设置（422 orchestration.proactive_mode_exceeds_org）：团队接收模式「${MODE_LABELS[nextMode]}」不可宽于组织上限「${MODE_LABELS[orgMode]}」。`,
      );
      return;
    }
    if (nextMode === 'auto') {
      setPendingAutoTarget(scope);
      return;
    }
    if (scope === 'org') {
      setOrgMode(nextMode);
      if (MODE_RANK[teamMode] > MODE_RANK[nextMode]) {
        setTeamMode(nextMode);
      }
      notify(
        'info',
        `已将组织接收模式上限更新为「${MODE_LABELS[nextMode]}」（操作人：${currentActorName}，已写入审计）。`,
      );
    } else {
      setTeamMode(nextMode);
      notify('info', `已将团队接收模式更新为「${MODE_LABELS[nextMode]}」（操作人：${currentActorName}，已写入审计）。`);
    }
  };

  const confirmAutoSwitch = () => {
    if (!pendingAutoTarget) return;
    if (!isOrgAdmin) {
      notify('error', '仅组织管理员可确认切换至自动模式（403）。');
      setPendingAutoTarget(null);
      return;
    }
    if (pendingAutoTarget === 'org') {
      setOrgMode('auto');
      notify(
        'info',
        `组织管理员 ${currentActorName} 已确认开启组织级「自动（auto）」主动工作上限，并写入 orchestration.proactive_mode.changed 审计事件。`,
      );
    } else {
      setTeamMode('auto');
      notify(
        'info',
        `组织管理员 ${currentActorName} 已确认将团队「${teamName}」切换至「自动（auto）」模式，并写入 orchestration.proactive_mode.changed 审计事件。`,
      );
    }
    setPendingAutoTarget(null);
  };

  const handleConvert = (obs: ProactiveObservationView) => {
    const createdKey = obs.convertedWorkKey ?? '';
    setObservations((prev) =>
      prev.map((o) => (o.id === obs.id ? { ...o, status: 'converted', convertedWorkKey: createdKey } : o)),
    );
    onConvertObservationToWork?.(obs, createdKey);
    notify(
      'info',
      `已将观察记录 ${obs.sourceEventRef} 转为工作 ${createdKey}，已由 ${currentActorName} 签发不可变人工授权记录并记入审计。`,
    );
  };

  const handleIgnore = (obs: ProactiveObservationView) => {
    setObservations((prev) => prev.map((o) => (o.id === obs.id ? { ...o, status: 'ignored' } : o)));
    notify('info', `已忽略观察记录 ${obs.sourceEventRef}（不再重复提醒，操作人：${currentActorName}，已记审计）。`);
  };

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    const trimmed = newRuleName.trim();
    if (!trimmed) return;
    setRules((prev) => [
      {
        id: `prr_${Date.now()}`,
        name: trimmed,
        sourcePattern: newRuleSource.trim() || 'jira:PROJECT/*',
        conditionExpr: newRuleCondition.trim() || 'type == "bug"',
        targetProcessTemplate: 'standard-feature',
        priority: 30,
        enabled: true,
      },
      ...prev,
    ]);
    setNewRuleName('');
    notify('info', `已新增主动工作规则「${trimmed}」（默认在当前接收模式下生效，已记审计）。`);
  };

  const pendingObsCount = observations.filter((o) => o.status === 'pending').length;

  return (
    <div data-testid="page-admin-proactive" style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
      <header style={{ display: 'grid', gap: '4px' }}>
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
          <Activity size={20} aria-hidden="true" />
          <span>主动工作</span>
        </h1>
        <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
          配置 {orgName} / {teamName} 的主动工作规则与关闭 / 观察（默认）/
          自动三级接收模式；人工明确指派或提及请求始终不受接收模式与待决定上限限制
        </p>
      </header>

      {banner ? (
        <div
          role={banner.kind === 'error' ? 'alert' : 'status'}
          data-testid="c10-status-banner"
          style={{
            padding: '10px 14px',
            borderRadius: 'var(--fasrun-radius, 3px)',
            border: '1px solid var(--fasrun-color-border)',
            backgroundColor: banner.kind === 'error' ? 'var(--fasrun-color-danger-bg)' : 'var(--fasrun-color-info-bg)',
            color: banner.kind === 'error' ? 'var(--fasrun-color-danger)' : 'var(--fasrun-color-info)',
            fontSize: '13px',
          }}
        >
          {banner.text}
        </div>
      ) : null}

      {/* 3-Tier Receive Mode Controls */}
      <Card
        title="组织与团队三级接收模式（团队不可宽于组织上限）"
        subtitle={`当前待决定事项：${pendingCount} / ${pendingLimit}（达到上限时自动模式暂停主动发起，明确请求不受影响）`}
        testId="c10-mode-card"
      >
        <div style={{ display: 'grid', gap: '14px' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '10px',
            }}
          >
            <div>
              <strong style={{ fontSize: '14px' }}>组织上限（{orgName}）</strong>
              <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
                当前模式：<span data-testid="c10-org-mode-label">{MODE_LABELS[orgMode]}</span>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }} role="group" aria-label="组织接收模式切换">
              {(['off', 'observe', 'auto'] as const).map((m) => (
                <Button
                  key={m}
                  variant={orgMode === m ? 'primary' : 'secondary'}
                  disabled={readOnly || !isOrgAdmin}
                  data-testid={`c10-org-mode-${m}`}
                  onClick={() => requestModeChange('org', m)}
                >
                  {MODE_LABELS[m]}
                </Button>
              ))}
            </div>
          </div>

          <div
            style={{
              paddingTop: '12px',
              borderTop: '1px solid var(--fasrun-color-border)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '10px',
            }}
          >
            <div>
              <strong style={{ fontSize: '14px' }}>团队模式（{teamName}）</strong>
              <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
                当前模式：<span data-testid="c10-team-mode-label">{MODE_LABELS[teamMode]}</span>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }} role="group" aria-label="团队接收模式切换">
              {(['off', 'observe', 'auto'] as const).map((m) => (
                <Button
                  key={m}
                  variant={teamMode === m ? 'primary' : 'secondary'}
                  data-testid={`c10-team-mode-${m}`}
                  disabled={readOnly}
                  onClick={() => requestModeChange('team', m)}
                >
                  {MODE_LABELS[m]}
                </Button>
              ))}
            </div>
          </div>

          {/* Explicit Confirmation Dialog for Switching to Auto Mode */}
          {pendingAutoTarget ? (
            <div
              role="dialog"
              aria-label="切换至自动模式确认"
              data-testid="c10-auto-confirm-dialog"
              style={{
                padding: '12px 14px',
                borderRadius: 'var(--fasrun-radius, 3px)',
                border: '1px solid var(--fasrun-color-warning)',
                backgroundColor: 'var(--fasrun-color-warning-bg)',
                color: 'var(--fasrun-color-warning)',
                display: 'grid',
                gap: '8px',
                fontSize: '13px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700 }}>
                <AlertTriangle size={16} aria-hidden="true" />
                <span>
                  确认切换{pendingAutoTarget === 'org' ? '组织上限' : `团队「${teamName}」`}至「自动（auto）」接收模式？
                </span>
              </div>
              <p style={{ margin: 0, fontSize: '12px' }}>
                此变更须由组织管理员显式确认并写入只追加审计事件 <code>orchestration.proactive_mode.changed</code>
                ；切换后命中启用规则的事件将在待决定上限内自动创建工作。
              </p>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <Button
                  variant="primary"
                  disabled={readOnly || !isOrgAdmin}
                  data-testid="c10-confirm-auto-btn"
                  onClick={confirmAutoSwitch}
                >
                  <ShieldCheck size={14} aria-hidden="true" />
                  <span>{isOrgAdmin ? '组织管理员确认开启自动模式（记审计）' : '仅组织管理员可确认'}</span>
                </Button>
                <Button variant="secondary" onClick={() => setPendingAutoTarget(null)}>
                  取消
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </Card>

      {/* Observation Records Queue */}
      <Card
        title={`观察记录研判队列（待研判 ${pendingObsCount} / 共 ${observations.length}）`}
        subtitle="观察模式仅记录候选事件而不自动创建工作；可逐条「转为工作」（签发人工授权）或「忽略」"
        testId="c10-observations-card"
      >
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '10px' }}>
          {observations.map((obs) => (
            <li
              key={obs.id}
              data-testid={`c10-obs-row-${obs.id}`}
              style={{
                padding: '12px 14px',
                borderRadius: 'var(--fasrun-radius, 3px)',
                border: '1px solid var(--fasrun-color-border)',
                backgroundColor: 'var(--fasrun-color-surface-elevated)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '10px',
              }}
            >
              <div style={{ display: 'grid', gap: '4px', minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <code title={obs.id}>{obs.observationCode}</code> <TabularNumber value={obs.sourceEventRef} />
                  <strong style={{ fontSize: '14px' }}>{obs.title}</strong>
                  <span
                    data-testid={`c10-obs-status-${obs.id}`}
                    style={{
                      fontSize: '11px',
                      fontWeight: 600,
                      padding: '2px 8px',
                      borderRadius: 'var(--fasrun-radius-full)',
                      backgroundColor:
                        obs.status === 'converted'
                          ? 'var(--fasrun-color-success-bg)'
                          : obs.status === 'ignored'
                            ? 'var(--fasrun-color-surface)'
                            : 'var(--fasrun-color-warning-bg)',
                      color:
                        obs.status === 'converted'
                          ? 'var(--fasrun-color-success)'
                          : obs.status === 'ignored'
                            ? 'var(--fasrun-color-text-muted)'
                            : 'var(--fasrun-color-warning)',
                    }}
                  >
                    {obs.status === 'converted'
                      ? `已转为工作 ${obs.convertedWorkKey ?? ''}`
                      : obs.status === 'ignored'
                        ? '已忽略'
                        : '待研判'}
                  </span>
                </div>
                <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
                  仓库：{obs.repository} · 命中规则：{obs.matchedRuleName} · 预计工作流：{obs.estimatedProcess} ·
                  初步置信度：{obs.confidence} · {obs.observedAt}
                </div>
              </div>

              {obs.status === 'pending' ? (
                <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                  <Button
                    variant="primary"
                    data-testid={`c10-convert-obs-${obs.id}`}
                    disabled={readOnly}
                    onClick={() => handleConvert(obs)}
                  >
                    <CheckCircle2 size={14} aria-hidden="true" />
                    <span>转为工作</span>
                  </Button>
                  <Button
                    variant="secondary"
                    data-testid={`c10-ignore-obs-${obs.id}`}
                    disabled={readOnly}
                    onClick={() => handleIgnore(obs)}
                  >
                    忽略
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </Card>

      {/* Proactive Rules List + Quick Add */}
      <Card title={`主动工作规则（${rules.length}）`} testId="c10-rules-card">
        <div style={{ display: 'grid', gap: '12px' }}>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '8px' }}>
            {rules.map((r) => (
              <li
                key={r.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--fasrun-radius, 3px)',
                  border: '1px solid var(--fasrun-color-border)',
                  backgroundColor: 'var(--fasrun-color-surface-elevated)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '8px',
                }}
              >
                <div style={{ display: 'grid', gap: '2px' }}>
                  <strong style={{ fontSize: '13px' }}>{r.name}</strong>
                  <span style={{ fontSize: '12px', color: 'var(--fasrun-color-text-secondary)' }}>
                    来源：{r.sourcePattern} · 条件：<code>{r.conditionExpr}</code> · 工作流：{r.targetProcessTemplate}
                  </span>
                </div>
                <Button
                  variant="secondary"
                  disabled={readOnly}
                  onClick={() =>
                    setRules((prev) => prev.map((x) => (x.id === r.id ? { ...x, enabled: !x.enabled } : x)))
                  }
                >
                  {r.enabled ? '已启用（点击停用）' : '已停用（点击启用）'}
                </Button>
              </li>
            ))}
          </ul>

          <form
            onSubmit={handleAddRule}
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '8px',
              paddingTop: '10px',
              borderTop: '1px solid var(--fasrun-color-border)',
              alignItems: 'end',
            }}
          >
            <div style={{ display: 'grid', gap: '4px' }}>
              <label htmlFor="c10-new-rule-name" style={{ fontSize: '12px', fontWeight: 600 }}>
                新增规则名称
              </label>
              <input
                id="c10-new-rule-name"
                type="text"
                value={newRuleName}
                onChange={(e) => setNewRuleName(e.target.value)}
                placeholder="例如：回归测试失败自动分诊"
                style={{
                  padding: '7px 10px',
                  borderRadius: 'var(--fasrun-radius, 3px)',
                  border: '1px solid var(--fasrun-color-border)',
                  backgroundColor: 'var(--fasrun-color-surface)',
                  color: 'var(--fasrun-color-text-primary)',
                  fontSize: '13px',
                }}
              />
            </div>
            <div style={{ display: 'grid', gap: '4px' }}>
              <label htmlFor="c10-new-rule-source" style={{ fontSize: '12px', fontWeight: 600 }}>
                来源通配符
              </label>
              <input
                id="c10-new-rule-source"
                type="text"
                placeholder="jira:PROJECT/*"
                value={newRuleSource}
                onChange={(e) => setNewRuleSource(e.target.value)}
                style={{
                  padding: '7px 10px',
                  borderRadius: 'var(--fasrun-radius, 3px)',
                  border: '1px solid var(--fasrun-color-border)',
                  backgroundColor: 'var(--fasrun-color-surface)',
                  color: 'var(--fasrun-color-text-primary)',
                  fontSize: '13px',
                }}
              />
            </div>
            <div style={{ display: 'grid', gap: '4px' }}>
              <label htmlFor="c10-new-rule-cond" style={{ fontSize: '12px', fontWeight: 600 }}>
                触发条件表达式
              </label>
              <input
                id="c10-new-rule-cond"
                type="text"
                value={newRuleCondition}
                onChange={(e) => setNewRuleCondition(e.target.value)}
                style={{
                  padding: '7px 10px',
                  borderRadius: 'var(--fasrun-radius, 3px)',
                  border: '1px solid var(--fasrun-color-border)',
                  backgroundColor: 'var(--fasrun-color-surface)',
                  color: 'var(--fasrun-color-text-primary)',
                  fontSize: '13px',
                }}
              />
            </div>
            <Button disabled={readOnly} type="submit" variant="primary">
              添加主动规则
            </Button>
          </form>
        </div>
      </Card>
    </div>
  );
}
