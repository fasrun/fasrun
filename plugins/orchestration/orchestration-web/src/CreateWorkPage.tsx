import type { PreviewVerification } from '@fasrun/plugin-workflow-react';
import type { AutopilotConfig } from '@fasrun/plugin-workflow-common';
import type { WorkCreateOptions, WorkLaunch } from '@fasrun/plugin-orchestration-common';
import { WorkCreateDrawer } from './WorkCreateDrawer.js';
import { Input, Select } from '@fasrun/ui';
// B6 Create Work Form Page aligned with 1.6 Figma prototype & R-orchestration-010 (SF-8 T010, D-9, TC-UI-005).
import { useState, type FormEvent } from 'react';
import { Button, Card, CostDisplay, Plus, ShieldCheck, TabularNumber } from '@fasrun/ui';
import type { ModelCallMode } from './types.js';

export type CreateWorkTypeOption = 'feature' | 'bug' | 'maintenance' | 'exploration';
export type CreateWorkAutonomyLevel = 'L1' | 'L2' | 'L3';

export interface CreateWorkFormValues {
  readonly autopilot?: AutopilotConfig;
  readonly teamId: string;
  readonly teamName: string;
  readonly repo: string;
  readonly workType: CreateWorkTypeOption;
  readonly title: string;
  readonly goal: string;
  readonly callMode: ModelCallMode;
  readonly processTemplateKey: string;
  readonly autonomyLevel: CreateWorkAutonomyLevel;
  readonly maxReplans: number;
  readonly launch?: WorkLaunch;
}

export interface CreateWorkTeamOption {
  readonly teamId: string;
  readonly teamName: string;
}

export interface CreateWorkRepoOption {
  readonly repo: string;
  readonly teamId?: string;
  readonly defaultProcessKey: string;
  readonly defaultAutonomyLevel: CreateWorkAutonomyLevel;
}

export interface CreateWorkPageProps {
  readonly onPreviewVerification?: PreviewVerification;
  readonly previewError?: string;
  readonly onPreviewStart?: () => void;
  readonly syncTickets?: (
    id: string,
    repo: string,
  ) => Promise<{ accepted: number; pending: number; duplicates: number; reason?: string }>;
  readonly openAssistant?: () => void;
  readonly composer?: 'quick' | 'wizard' | 'edit';
  readonly wizardDefaults?: Partial<Pick<CreateWorkFormValues, 'teamId' | 'repo' | 'callMode'>>;
  readonly seed?: Partial<CreateWorkFormValues> & {
    editorState?: {
      provider?: string;
      direct: boolean;
      kind: WorkCreateOptions['references'][number]['kind'];
      reference: WorkCreateOptions['references'][number] | undefined;
      query: string;
      replans: string;
      choice: string;
      customId: string;
      levelOverride: WorkLaunch['specLevel'] | undefined;
    };
  };
  readonly rememberWizard?: (draft: NonNullable<CreateWorkPageProps['seed']>, dirty?: boolean) => void;
  readonly loadBudget?: (
    teamId: string,
    signal: AbortSignal,
  ) => Promise<
    { used: number; organization: boolean; warning?: boolean | undefined; blocked?: boolean | undefined } | undefined
  >;
  readonly requestKey?: string;
  readonly loadScheduleAccount?: (
    teamId: string,
    repo: string,
    id: string,
    signal: AbortSignal,
  ) => Promise<string | null>;
  readonly loadMachineDetails?: (
    signal: AbortSignal,
  ) => Promise<readonly { nodeId: string; osArch: string; version: string }[]>;
  readonly loadRequiredChecks?: (repo: string, signal: AbortSignal) => Promise<readonly string[] | null>;
  readonly quick?: {
    keepOpen: boolean;
    submitError?: string;
    clearRestored?: () => void;
    savePreference?: (teamId: string, repo: string, mode: CreateWorkFormValues['callMode']) => void;
    toggle: () => void;
    expand: (value: Partial<CreateWorkFormValues>) => void;
    remember: (value: Partial<CreateWorkFormValues>) => void;
  };
  readonly orgName: string;
  readonly inDrawer?: boolean;
  readonly memberName?: string;
  readonly onDraftChange?: (dirty?: boolean) => void;
  readonly loadSpecs?: (repo: string, signal: AbortSignal) => Promise<readonly { id: string; title: string }[]>;
  readonly loadOptions?: (teamId: string, repo: string, signal: AbortSignal) => Promise<WorkCreateOptions>;
  readonly processOptions?: readonly { key: string; label: string }[];
  readonly busy?: boolean;
  readonly teams: readonly CreateWorkTeamOption[];
  readonly repos: readonly CreateWorkRepoOption[];
  readonly edit?: {
    readonly workKey: string;
    readonly repo: string;
    readonly description: string;
    readonly stage?: 'locked' | 'drafted' | 'open';
    readonly stateLabel?: string;
    readonly executing?: boolean;
    readonly save: (values: {
      title: string;
      description: string;
      configuration?: Pick<CreateWorkFormValues, 'workType' | 'callMode' | 'maxReplans' | 'launch'> & {
        processTemplateId: string | null;
      };
    }) => void;
  };
  readonly initialTitle?: string;
  readonly defaultTeamId?: string | null;
  readonly orgMaxAutonomyLevel?: CreateWorkAutonomyLevel;
  readonly onSubmit: (values: CreateWorkFormValues) => void;
  readonly onCancel: () => void;
}

const WORK_TYPE_OPTIONS: readonly {
  readonly value: CreateWorkTypeOption;
  readonly label: string;
  readonly hint: string;
}[] = [
  { value: 'feature', label: '新功能开发', hint: '完整需求、设计、任务三层规格评审' },
  { value: 'bug', label: '缺陷修复', hint: '快速定位根因、补齐回归用例并提交 PR' },
  { value: 'maintenance', label: '维护与漂移修正', hint: '重构、依赖升级或规格漂移修正' },
  { value: 'exploration', label: '技术调研', hint: '生成只读分析报告与可行性建议' },
];

const PROCESS_TEMPLATES: readonly { readonly key: string; readonly label: string }[] = [
  { key: 'std-feature-flow', label: '标准功能交付工作流（2.17 默认）' },
  { key: 'fast-bugfix-flow', label: '快速缺陷修复工作流' },
  { key: 'tech-exploration-flow', label: '只读技术调研工作流' },
];

const AUTONOMY_RANK: Readonly<Record<CreateWorkAutonomyLevel, number>> = { L1: 1, L2: 2, L3: 3 };

export function CreateWorkPage(props: CreateWorkPageProps) {
  return props.inDrawer ? (
    <WorkCreateDrawer {...props} workTypes={WORK_TYPE_OPTIONS} />
  ) : (
    <StandaloneWorkPage {...props} />
  );
}
function StandaloneWorkPage({
  orgName,
  onDraftChange,
  processOptions,
  busy,
  teams,
  repos,
  initialTitle = '',
  defaultTeamId,
  orgMaxAutonomyLevel = 'L2',
  onSubmit,
  onCancel,
}: CreateWorkPageProps) {
  const initialTeam = teams.find((t) => t.teamId === defaultTeamId) ??
    teams[0] ?? {
      teamId: '',
      teamName: '',
    };
  const initialRepo = repos.find((r) => r.teamId === initialTeam.teamId) ??
    repos[0] ?? {
      repo: '',
      defaultProcessKey: 'std-feature-flow',
      defaultAutonomyLevel: 'L2' as const,
    };

  const [teamId, setTeamId] = useState(initialRepo.teamId ?? initialTeam.teamId);
  const [repo, setRepo] = useState(initialRepo.repo);
  const [workType, setWorkType] = useState<CreateWorkTypeOption>('feature');
  const [title, setTitle] = useState(initialTitle.slice(0, 500));
  const [goal, setGoal] = useState('');
  const [callMode, setCallMode] = useState<ModelCallMode>('team_api');
  const [processTemplateKey, setProcessTemplateKey] = useState(initialRepo.defaultProcessKey);
  const [autonomyLevel, setAutonomyLevel] = useState<CreateWorkAutonomyLevel>(initialRepo.defaultAutonomyLevel);
  const [maxReplans, setMaxReplans] = useState(2);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const selectedTeam = teams.find((t) => t.teamId === teamId) ?? initialTeam;
  const autonomyExceedsOrg = AUTONOMY_RANK[autonomyLevel] > AUTONOMY_RANK[orgMaxAutonomyLevel];

  const handleRepoChange = (nextRepo: string, nextTeam = teamId) => {
    const meta = repos.find((r) => r.repo === nextRepo && (!r.teamId || r.teamId === nextTeam));
    setRepo(nextRepo);
    if (meta) {
      setProcessTemplateKey(meta.defaultProcessKey);
      setAutonomyLevel(meta.defaultAutonomyLevel);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const cleanTitle = title.trim();
    const cleanGoal = goal.trim();
    if (!cleanTitle) {
      setErrorMessage('请填写工作标题（例如：结算服务幂等重试优化）。');
      return;
    }
    if (!processOptions && !cleanGoal) {
      setErrorMessage('请填写目标与验收说明，便于 Agent 起草准确规格。');
      return;
    }
    if (autonomyExceedsOrg) {
      setErrorMessage(`所选自主等级 ${autonomyLevel} 超过组织上限 ${orgMaxAutonomyLevel}，请调低后再提交。`);
      return;
    }
    setErrorMessage(null);
    onSubmit({
      teamId: selectedTeam.teamId,
      teamName: selectedTeam.teamName,
      repo,
      workType,
      title: cleanTitle,
      goal: cleanGoal,
      callMode,
      processTemplateKey,
      autonomyLevel,
      maxReplans,
    });
  };

  const typeField = (
    <label className="field-group field-label" style={labelStyle}>
      <span>工作类型</span>
      <Select
        className="field-select"
        aria-label="工作类型"
        data-testid="create-work-type"
        value={workType}
        onValueChange={(selectedValue) => {
          setWorkType(selectedValue as CreateWorkTypeOption);
          onDraftChange?.();
        }}
        style={inputStyle}
      >
        {WORK_TYPE_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </Select>
    </label>
  );
  const settings = (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
        <label className="field-group field-label" style={labelStyle}>
          <span>工作流</span>
          <Select
            className="field-select"
            aria-label="工作流"
            data-testid="create-work-process"
            value={processTemplateKey}
            onValueChange={(selectedValue) => {
              setProcessTemplateKey(selectedValue);
              onDraftChange?.();
            }}
            style={inputStyle}
          >
            {(processOptions ?? PROCESS_TEMPLATES).map((tpl) => (
              <option key={tpl.key} value={tpl.key}>
                {tpl.label}
              </option>
            ))}
          </Select>
        </label>

        <label className="field-group field-label" style={labelStyle}>
          <span>自主等级（组织上限：{orgMaxAutonomyLevel}）</span>
          <Select
            className="field-select"
            aria-label="自主等级"
            data-testid="create-work-autonomy"
            disabled={!!processOptions}
            value={autonomyLevel}
            onValueChange={(selectedValue) => setAutonomyLevel(selectedValue as CreateWorkAutonomyLevel)}
            style={inputStyle}
          >
            <option value="L1">L1 — 每步人工确认</option>
            <option value="L2">L2 — 规格与合并人工把关（推荐）</option>
            <option value="L3">L3 — 全自动执行（受组织上限控制）</option>
          </Select>
        </label>

        <label className="field-group field-label" style={labelStyle}>
          <span>最大重规划次数</span>
          <Input
            type="number"
            min={0}
            max={5}
            data-testid="create-work-max-replans"
            value={maxReplans}
            onChange={(e) => setMaxReplans(Math.max(0, Math.min(5, Number(e.target.value) || 0)))}
            style={{ fontFamily: 'var(--fasrun-font-mono)' }}
          />
        </label>
      </div>

      <fieldset
        style={{
          border: '1px solid var(--fasrun-color-border)',
          borderRadius: 'var(--fasrun-radius, 3px)',
          padding: '12px',
        }}
      >
        <legend
          style={{
            fontSize: '12px',
            fontWeight: 600,
            padding: '0 6px',
            color: 'var(--fasrun-color-text-secondary)',
          }}
        >
          模型调用方式与费用口径
        </legend>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '10px' }}>
          <label style={radioCardStyle(callMode === 'team_api')}>
            <input
              type="radio"
              name="callMode"
              value="team_api"
              data-testid="create-work-callmode-team"
              checked={callMode === 'team_api'}
              onChange={() => setCallMode('team_api')}
            />
            <div>
              <div style={{ fontWeight: 600, fontSize: '13px' }}>团队 API（TokenHub 预算计费）</div>
              <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)', marginTop: '2px' }}>
                按实际用量计费
              </div>
            </div>
          </label>

          <label style={radioCardStyle(callMode === 'personal_subscription')}>
            <input
              type="radio"
              name="callMode"
              value="personal_subscription"
              data-testid="create-work-callmode-personal"
              checked={callMode === 'personal_subscription'}
              onChange={() => setCallMode('personal_subscription')}
            />
            <div>
              <div style={{ fontWeight: 600, fontSize: '13px' }}>本机个人订阅（不计金额）</div>
              <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)', marginTop: '2px' }}>
                费用口径：
                <CostDisplay callMode="personal_subscription" quotaLabel="个人订阅配额" />
              </div>
            </div>
          </label>
        </div>
      </fieldset>
    </>
  );
  const alerts = (
    <>
      {autonomyExceedsOrg ? (
        <div
          role="alert"
          data-testid="create-work-autonomy-warning"
          style={{
            padding: '10px 12px',
            borderRadius: 'var(--fasrun-radius, 3px)',
            backgroundColor: 'var(--fasrun-color-danger-bg)',
            color: 'var(--fasrun-color-danger)',
            fontSize: '13px',
            fontWeight: 500,
          }}
        >
          当前所选自主等级 {autonomyLevel} 超出组织安全上限 {orgMaxAutonomyLevel}，无法提交。
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          data-testid="create-work-error"
          style={{
            padding: '10px 12px',
            borderRadius: 'var(--fasrun-radius, 3px)',
            backgroundColor: 'var(--fasrun-color-danger-bg)',
            color: 'var(--fasrun-color-danger)',
            fontSize: '13px',
          }}
        >
          {errorMessage}
        </div>
      ) : null}
    </>
  );
  return (
    <div data-testid="page-create-work" style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
      <header
        data-fasrun-page-actions=""
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: '20px', fontWeight: 700 }}>发起工作</h1>
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
            {orgName} · 通过工作台直接创建新工作，提交即签发当前触发成员的不可变授权记录
          </p>
        </div>
        <Button variant="secondary" onClick={onCancel}>
          返回我的工作
        </Button>
      </header>

      <form
        onSubmit={handleSubmit}
        data-fasrun-form=""
        data-testid="create-work-form"
        style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}
      >
        <Card title="1. 归属与工作目标" subtitle="选择负责团队、目标仓库与工作类型">
          <div style={{ display: 'grid', gap: '14px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
              <label className="field-group field-label" style={labelStyle}>
                <span>所属团队</span>
                <Select
                  className="field-select"
                  aria-label="所属团队"
                  data-testid="create-work-team"
                  value={teamId}
                  onValueChange={(selectedValue) => {
                    setTeamId(selectedValue);
                    const first = repos.find((r) => r.teamId === selectedValue);
                    if (first) handleRepoChange(first.repo, selectedValue);
                  }}
                  style={inputStyle}
                >
                  {teams.map((t) => (
                    <option key={t.teamId} value={t.teamId}>
                      {t.teamName}
                    </option>
                  ))}
                </Select>
              </label>

              <label className="field-group field-label" style={labelStyle}>
                <span>目标仓库</span>
                <Select
                  className="field-select"
                  aria-label="目标仓库"
                  data-testid="create-work-repo"
                  value={repo}
                  onValueChange={(selectedValue) => handleRepoChange(selectedValue)}
                  style={inputStyle}
                >
                  {repos
                    .filter((r) => !r.teamId || r.teamId === teamId)
                    .map((r) => (
                      <option key={r.repo} value={r.repo}>
                        {r.repo}
                      </option>
                    ))}
                </Select>
              </label>

              {typeField}
            </div>

            <label className="field-group field-label" style={labelStyle}>
              <span>工作标题</span>
              <Input
                type="text"

                name="title"
                maxLength={500}
                data-testid="create-work-title"
                placeholder="例如：订单结算服务补齐幂等重试与对账监控"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>

            <label className="field-group field-label" style={labelStyle}>
              <span>目标与验收说明</span>
              <textarea
                rows={4}
                className="field-input"
                name="goal"
                maxLength={4000}
                data-testid="create-work-goal"
                placeholder="描述业务背景、约束条件与可验证的完成标准（先规格后代码）"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                style={{ ...inputStyle, resize: 'vertical', fontFamily: 'inherit' }}
              />
            </label>
          </div>
        </Card>

        <Card title="2. 工作流、自主等级与模型调用方式" subtitle="自动继承仓库默认参数，自主等级受组织安全上限约束">
          <div style={{ display: 'grid', gap: '14px' }}>
            {settings}

            {alerts}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '12px',
                  color: 'var(--fasrun-color-text-muted)',
                }}
              >
                <ShieldCheck size={14} aria-hidden="true" />
                <span>
                  重规划上限 <TabularNumber value={maxReplans} /> 次 · 严格按当前成员授权边界执行
                </span>
              </span>
              <div style={{ display: 'flex', gap: '8px' }}>
                <Button variant="secondary" onClick={onCancel}>
                  取消
                </Button>
                <Button type="submit" disabled={busy} variant="primary" data-testid="create-work-submit">
                  <Plus size={14} aria-hidden="true" />
                  <span>创建并启动工作</span>
                </Button>
              </div>
            </div>
          </div>
        </Card>
      </form>
    </div>
  );
}

const labelStyle: React.CSSProperties = {
  marginBottom: 0,
  color: 'var(--fasrun-color-text-primary)',
};

const inputStyle: React.CSSProperties = {
  backgroundColor: 'var(--fasrun-color-surface)',
  color: 'var(--fasrun-color-text-primary)',
};

function radioCardStyle(active: boolean): React.CSSProperties {
  return {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '10px',
    padding: '10px 12px',
    borderRadius: 'var(--fasrun-radius, 3px)',
    border: `1px solid ${active ? 'var(--fasrun-color-accent)' : 'var(--fasrun-color-border)'}`,
    backgroundColor: active ? 'var(--fasrun-color-surface-elevated)' : 'var(--fasrun-color-surface)',
    cursor: 'pointer',
  };
}
