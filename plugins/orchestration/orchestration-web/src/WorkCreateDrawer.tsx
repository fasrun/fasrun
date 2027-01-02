import {
  PageHeader,
  FormError,
  Textarea,
  Checkbox,
  Input,
  ExecutionSpinner,
  ArrowLeft,
  Button,
  Select,
  ConfirmDialog,
  FileText,
  MessageSquare,
  Calendar,
  Book,
  Zap,
  X,
  Plug,
  Search,
  Shield,
  Server,
  ProviderLogo,
  Settings,
  KeyRound,
  ListChecks,
  CircleHelp,
  GitPullRequest,
  GitMerge,
  Plus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from '@fasrun/ui';
import creation from './WorkCreate.module.css';
import layoutStyles from './ComposerLayout.module.css';
import wizardLayout from './ComposerWizard.module.css';
import { AutopilotConfigSection } from '@fasrun/plugin-workflow-react';
import {
  AutopilotConfigSchema,
  AutopilotPolicyCeilingSchema,
  clampAutopilotConfigByPolicy,
  type AutopilotConfig,
} from '@fasrun/plugin-workflow-common';
import { missingExecutorWarning, ComposerNodes, PoolScope } from './WorkComposerNodes.js';
import { QuickDescription } from './QuickDescription.js';
import { WorkComposerMarkdown } from './WorkComposerMarkdown.js';
import { matchWorkflowTemplate, workflowStages, workflowSummary } from '@fasrun/plugin-knowledge-common';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  executorUnavailable,
  eligibleModels,
  type WorkModel,
  type WorkEffort,
  isDocumentationGoal,
  modelMatchesExecutor,
  workExecutorModels,
  workExecutorNames,
  type WorkExecutor,
  type WorkCreateOptions,
  type WorkLaunch,
} from '@fasrun/plugin-orchestration-common';
import type { CreateWorkPageProps, CreateWorkTypeOption, CreateWorkRepoOption } from './CreateWorkPage.js';
import type { ModelCallMode } from './types.js';
import {
  GateBadges,
  useRequiredChecks,
  LockedIcon,
  ComposerStep,
  ComposerSummary,
  QuickRoute,
} from './WorkComposerLayout.js';

type Props = CreateWorkPageProps & { workTypes: readonly { value: CreateWorkTypeOption; label: string }[] };
type Reference = WorkCreateOptions['references'][number];
function quickWorkType(label: string) {
  return label.split('与')[0]!.replace('开发', '');
}
function quickLevel(level: WorkLaunch['specLevel']) {
  return level === 'standard' ? '标准规格' : specLevels.find((o) => o.id === level)!.title;
}
const specLevels = [
  {
    id: 'small',
    icon: FileText,
    title: '小改动',
    summary: '小改动 · 仅需求层',
    description: '只起草需求，需求评审通过后继续。',
  },
  {
    id: 'standard',
    icon: ListChecks,
    title: '标准',
    summary: '标准 · 需求 + 设计 + 任务',
    description: '按工作流澄清、分级并起草规格，评审通过后继续。',
  },
  {
    id: 'clarify',
    icon: CircleHelp,
    title: '先澄清',
    summary: '先澄清 · 不生成规格',
    description: '只做澄清与分级，不生成规格或执行代码。',
  },
] as const;
const sources = [
  ['ticket', '工单', FileText, '关联工单'],
  ['chat', '对话入口', MessageSquare, '关联对话上下文'],
  ['schedule', '定时', Calendar, '定时触发规则 (Cron)'],
  ['webhook', 'Webhook', Plug, '入站 Webhook 事件源'],
] as const;
const sourceDetails = {
  chat: {
    summary: '对话入口',
    placeholder: '输入对话标题或编号，选择已有对话',
    hint: '仅关联你有权访问的对话，不读取未授权群聊历史。',
    empty: '暂无可关联的对话',
  },
  schedule: {
    summary: '定时触发',
    placeholder: '输入 Cron 表达式或规则名称',
    hint: '关联已启用的定时规则，触发时间以原规则为准。',
    empty: '暂无可关联的定时规则',
  },
  webhook: {
    summary: 'Webhook 触发',
    placeholder: '输入事件来源或工单号',
    hint: '仅关联经网关验签并已受理的入站事件。',
    empty: '暂无可关联的 Webhook 事件',
  },
};
function SourceActions({
  children,
  label,
  reload,
  back,
}: {
  children: ReactNode;
  label: '工单' | '对话' | '规则';
  reload: () => void;
  back: () => void;
}) {
  return (
    <div className="wc-source-actions">
      {children}
      <Button variant="rimless" embedded type="button" onClick={reload}>
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <path d="M21 10a9 9 0 1 0 -1 7M21 4v6h-6" />
        </svg>
        刷新{label}列表
      </Button>
      <Button variant="rimless" embedded type="button" onClick={back}>
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <path d="M20 7H4l4-4M4 17h16l-4 4" />
        </svg>
        切回站内直提
      </Button>
    </div>
  );
}

function SourceArt(props: { kind: 'chat' | 'rule' } | { kind: 'ticket'; provider: string }) {
  return (
    <span className="wc-source-art" aria-hidden="true">
      <svg
        width="50"
        height="50"
        viewBox="0 0 50 50"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="25" cy="25" r="22" strokeDasharray="1.2 3" opacity=".45" strokeWidth="1.2" />
        <path d="M10 38L11 41L14 42L11 43L10 46L9 43L6 42L9 41Z" stroke="var(--fasrun-color-discovery)" />
        <path d="M39 4Q40 9 44 9Q40 10 39 14Q38 10 34 9Q38 9 39 4Z" />
        {props.kind === 'rule' && (
          <>
            <circle cx="24" cy="25" r="11" />
            <path d="M24 19v6l4 3" />
            <path stroke="var(--fasrun-color-discovery)" d="M32 14a14 14 0 0 1 6 10m-4-3 4 4 3-5" />
          </>
        )}
        {props.kind === 'chat' && (
          <>
            <path d="M25 31Q29 36 34 34L39 36L37 31Q39 27 36 24" stroke="var(--fasrun-color-discovery)" />
            <path d="M15 27Q10 15 23 15C36 15 36 31 23 31L19 30L13 32Z" />
            <path d="M19 23h.2m3.8 0h.2m3.8 0h.2" strokeWidth="2" />
          </>
        )}
      </svg>
      {props.kind === 'ticket' && (
        <ProviderLogo
          platform={props.provider === 'Jira' ? 'jira' : props.provider === '飞书' ? 'feishu' : 'github'}
          size={23}
        />
      )}
    </span>
  );
}

function sourceText(r: Reference) {
  return r.kind === 'chat' ? '来自 Fasrun 对话 · ' + r.title : r.label;
}
const providers = ['GitHub', 'Jira', '飞书'];
function providerName(id: string) {
  return (
    [...providers, 'GitLab', 'Gitee'].find((name) => name.toLowerCase() === id.toLowerCase()) ??
    (id.toLowerCase() === 'feishu' ? '飞书' : id)
  );
}
function ticketProvider(r?: Reference) {
  return r?.provider
    ? providerName(r.provider)
    : (providers.find((name) => r?.label.startsWith(name + ' ')) ?? 'GitHub');
}
function ticketLabel(r: Reference, repo: string) {
  // The current GitHub catalog returns owner/repo#N. Keep cross-repository tickets unambiguous.
  if (r.label.startsWith(repo + '#')) return 'GitHub ' + r.label.slice(repo.length);
  return r.label;
}
function ruleLabel(r: Reference) {
  if (r.kind === 'webhook') return '[Webhook] ' + r.title + ' (' + r.label + ')';
  // The catalog carries the cron expression, timezone and rule name in one label.
  const [expr, rest] = r.label.split('（', 2);
  return rest ? '[Cron] ' + r.title + ' (' + expr + ')' : '[Cron] ' + r.label;
}
const ruleKey = (r: Reference) => JSON.stringify([r.kind, r.repo, r.id]);
const repoKey = ({ teamId, repo }: CreateWorkRepoOption) => JSON.stringify([teamId, repo]);

function Step({
  step,
  title,
  hint,
  summary,
  children,
}: {
  step: number;
  title: string;
  hint: string;
  summary: string;
  children: ReactNode;
}) {
  return (
    <section className="step-card">
      <div className="step-head">
        <div className="step-head-left">
          <span className="step-num">{step}</span>
          <h3 className="step-title">{title}</h3>
          <span className="step-hint">{hint}</span>
        </div>
        <span className="step-summary" title={summary}>
          {summary}
        </span>
      </div>
      {children}
    </section>
  );
}
function Choice({
  icon: Icon,
  title,
  selected = false,
  onClick,
  children,
  testId,
}: {
  icon: typeof Server;
  title: string;
  selected?: boolean;
  onClick?: (() => void) | undefined;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <Button
      variant="rimless"
      embedded
      type="button"
      className={'choice-card' + (selected ? ' selected' : '')}
      disabled={!onClick && !selected}
      aria-disabled={!onClick}
      onClick={onClick}
      aria-pressed={selected}
      data-testid={testId}
    >
      <span className="choice-card-head">
        <Icon size={15} aria-hidden />
        {title}
      </span>
      <span className="choice-card-desc">{children}</span>
    </Button>
  );
}

type Machine = WorkCreateOptions['nodes'][number];
function MachineChoices({
  nodes,
  selectedId,
  choose,
}: {
  nodes: readonly Machine[];
  selectedId: string | null;
  choose: (node?: Machine) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const [prev, setPrev] = useState(false);
  const [next, setNext] = useState(false);
  function measure() {
    const el = strip.current;
    if (!el) return;
    setPrev(el.scrollLeft > 1);
    setNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
  }
  useEffect(() => {
    const el = strip.current!;
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [nodes.length]);
  function move(dir: number) {
    const el = strip.current!;
    const left = el.children[0]!.getBoundingClientRect().left;
    const delta = (el.children[1]?.getBoundingClientRect().left ?? left + el.clientWidth) - left;
    el.scrollBy({ left: dir * delta });
  }
  return (
    <div className="field-block">
      <div className="wc-machine-label">
        <span className="field-label">执行机器</span>
        {(prev || next) && (
          <span>
            <Button
              variant="rimless"
              embedded
              type="button"
              aria-label="上一台执行机器"
              disabled={!prev}
              onClick={() => move(-1)}
            >
              <ChevronLeft size={14} />
            </Button>
            <Button
              variant="rimless"
              embedded
              type="button"
              aria-label="下一台执行机器"
              disabled={!next}
              onClick={() => move(1)}
            >
              <ChevronRight size={14} />
            </Button>
          </span>
        )}
      </div>
      <div
        className="wc-machines"
        role="group"
        aria-label="执行机器"
        ref={strip}
        onScroll={measure}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'));
          buttons[buttons.indexOf(event.target as HTMLButtonElement) + (event.key === 'ArrowRight' ? 1 : -1)]?.focus();
        }}
      >
        <Choice
          icon={Settings}
          testId="create-work-node-auto"
          title="自动调度"
          selected={!selectedId}
          onClick={() => choose()}
        >
          基于仓库同步分支，按团队策略分配可用节点
        </Choice>
        {nodes.map((n) => (
          <Choice
            key={n.id}
            icon={Server}
            testId={'create-work-node-' + n.id}
            title={n.name}
            selected={selectedId === n.id}
            onClick={n.online && (n.teamApi || n.personal) ? () => choose(n) : undefined}
          >
            {n.owned ? '我的机器' : '团队共享节点'} ·{' '}
            {!n.online
              ? '离线或版本不兼容'
              : !(n.teamApi || n.personal)
                ? '暂无可用调用方式'
                : '在线 · 负载 ' + n.active + '/' + n.capacity}
          </Choice>
        ))}
      </div>
    </div>
  );
}

function RuleInfo({
  rule,
  teamId,
  load,
  requestKey,
}: {
  rule: Reference;
  teamId: string;
  load: Props['loadScheduleAccount'];
  requestKey: Props['requestKey'];
}) {
  const [account, setAccount] = useState<string | null>();
  const { kind, id, repo } = rule;
  useEffect(() => {
    if (kind !== 'schedule' || rule.serviceAccountId || !load) return;
    const controller = new AbortController();
    void load(teamId, repo, id, controller.signal)
      .catch(() => null)
      .then((value) => {
        if (!controller.signal.aborted) setAccount(value);
      });
    return () => controller.abort();
  }, [kind, load, teamId, repo, id, rule.serviceAccountId]);
  return (
    <>
      <span title="仅关联来源，本次仍由当前成员发起">
        服务账号：
        <strong>
          {rule.serviceAccountId ??
            (kind === 'webhook'
              ? '不适用（仅关联事件）'
              : !load || account === null
                ? '暂不可用'
                : (account ?? '读取中…'))}
        </strong>
      </span>
      {rule.cronExpr && (
        <span>
          Cron：{rule.cronExpr} · {rule.timezone}
        </span>
      )}
      {rule.sourceSystem && (
        <span>
          来源：{rule.sourceSystem} · {rule.matchLabels?.join('、') || '不限标签'} · {rule.receiveMode}
        </span>
      )}
      <span>规则工作流：{rule.processTemplateId || '自动路由'}</span>
      {rule.dedupKey && <span>规则防重：{rule.dedupKey}</span>}
      <span>
        本次幂等键：<strong>{requestKey ?? '同一草稿提交重试复用请求键'}</strong>
      </span>
    </>
  );
}
function useCatalog(load: Props['loadOptions'], teamId: string, repo: string) {
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<{ key: string; attempt: number; failed?: boolean; data?: WorkCreateOptions }>();
  const key = JSON.stringify([teamId, repo]);
  useEffect(() => {
    if (!load) return;
    const controller = new AbortController();
    void load(teamId, repo, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ key, attempt, data });
      },
      () => {
        if (!controller.signal.aborted)
          setResult((prev) => ({ ...(prev?.key === key ? prev : {}), key, attempt, failed: true }));
      },
    );
    return () => controller.abort();
  }, [load, key, repo, teamId, attempt]);
  const ready = result?.key === key && result.attempt === attempt;
  return {
    loading: !!load && !ready,
    failed: ready && !!result.failed,
    data: result?.key === key ? result.data : undefined,
    reload: () => retry((n) => n + 1),
  };
}

function WorkFields({
  expanded = false,
  editor,
  title,
  goal,
  setTitle,
  setGoal,
  children,
}: {
  expanded?: boolean;
  editor?: ReactNode;
  title: string;
  goal: string;
  setTitle: (v: string) => void;
  setGoal: (v: string) => void;
  children?: ReactNode;
}) {
  return (
    <>
      <label className="field-block">
        <span className="field-label">
          {expanded ? (
            <>
              工作标题 <span className={creation['required']}>*</span>
            </>
          ) : (
            '标题'
          )}
        </span>
        <Input
          id="wc-title"
          name="title"

          data-testid="create-work-title"
          required
          maxLength={500}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={expanded ? '一句话说清要做什么' : '用一句话说清目标，如：结算单增加多币种展示'}
        />
      </label>
      <div className="field-block">
        <label className="field-label" htmlFor="wc-goal">
          {expanded ? '目标与验收标准（Markdown）' : '描述'}
        </label>
        {editor ?? (
          <Textarea
            embedded
            className="field-input"
            id="wc-goal"
            name="goal"
            data-testid="create-work-goal"
            maxLength={4000}
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="补充验收口径、边界条件或参考规范..."
          />
        )}
        {children}
      </div>
    </>
  );
}

function EditWorkForm({
  edit,
  initialTitle = '',
  busy,
  onCancel,
  onDraftChange,
}: Props & { edit: NonNullable<Props['edit']> }) {
  const [title, setTitle] = useState(initialTitle);
  const [goal, setGoal] = useState(edit.description);
  const dirty = title !== initialTitle || goal !== edit.description;
  useEffect(() => {
    onDraftChange?.(dirty);
  }, [dirty, onDraftChange]);
  const canSave = dirty && !busy && !!title.trim() && goal.length <= 4000;
  return (
    <>
      <form
        data-testid="edit-work-form"
        className={['fr-drawer-form wc-form', creation['form']].join(' ')}
        data-fasrun-form=""
        aria-busy={!!busy}
        onSubmit={(event) => {
          event.preventDefault();
          if (canSave) edit.save({ title: title.trim(), description: goal.trim() });
        }}
      >
        <div className="fr-form-body" data-testid="page-create-work" inert={!!busy}>
          <Step step={1} title="基础信息" hint="工作标题与说明" summary={edit.repo}>
            <WorkFields title={title} goal={goal} setTitle={setTitle} setGoal={setGoal} />
            {goal.length > 4000 && <FormError as="p">说明不能超过 4000 字。</FormError>}
            <p className="policy-note">保存仅更新工作标题和说明。仓库、已确认的规格和执行配置保持不变。</p>
          </Step>
        </div>
        <footer className="fr-form-footer">
          <span className="footer-summary">
            <span className="wc-pill">{edit.workKey}</span>
          </span>
          <div className="footer-actions">
            <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={onCancel}>
              取消
            </Button>
            <Button type="submit" size="sm" variant="primary" disabled={!canSave}>
              保存修改
            </Button>
          </div>
        </footer>
      </form>
    </>
  );
}

export function WorkCreateDrawer(props: Props) {
  return props.edit && !props.composer ? <EditWorkForm {...props} edit={props.edit} /> : <NewWorkForm {...props} />;
}

function NewWorkForm({
  composer,
  wizardDefaults,
  seed,
  edit,
  quick,
  orgName,
  teams,
  repos,
  workTypes,
  initialTitle = '',
  defaultTeamId,
  orgMaxAutonomyLevel = 'L2',
  busy,
  onDraftChange,
  onCancel,
  onSubmit,
  rememberWizard,
  loadSpecs,
  loadRequiredChecks,
  loadBudget,
  loadScheduleAccount,
  openAssistant,
  syncTickets,
  requestKey,
  loadMachineDetails,
  loadOptions,
  onPreviewStart,
  onPreviewVerification,
  previewError,
  processOptions,
}: Props) {
  const saved = seed?.launch;
  const restored = seed?.editorState;
  const locked = !!edit && edit.stage !== 'drafted' && edit.stage !== 'open';
  const [carried, setCarried] = useState(!!seed && Object.keys(seed).length > 0);
  const [defaults] = useState(wizardDefaults);
  const initial =
    repos.find((r) => r.repo === seed?.repo && r.teamId === seed.teamId) ??
    repos.find((r) => r.repo === defaults?.repo && r.teamId === defaults.teamId) ??
    repos.find((r) => r.teamId === defaultTeamId) ??
    repos[0]!;
  const [target, setTarget] = useState(initial);
  const { repo, defaultAutonomyLevel: autonomyLevel } = target;
  const teamId = target.teamId ?? defaultTeamId ?? teams[0]?.teamId ?? '';
  const teamName = teams.find((t) => t.teamId === teamId)?.teamName ?? '';
  const { data, loading, failed, reload } = useCatalog(loadOptions, teamId, repo);
  const wizard = composer === 'wizard';
  const [sourceKind, setKind] = useState<Reference['kind']>(restored?.kind ?? saved?.reference?.kind ?? 'ticket');
  const [chosen, setChosen] = useState<Reference | undefined>(restored?.reference);
  const [writeback, setWriteback] = useState(false);
  function setReference(value: Reference | undefined) {
    setWriteback(false);
    setChosen(value);
  }
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState('');
  const integrations = data?.ticketIntegrations?.filter((i) => i.healthStatus === 'healthy');
  const ruleSource = wizard && (sourceKind === 'schedule' || sourceKind === 'webhook');
  const choices =
    data?.references.filter(
      (r) => r.repo === repo && (ruleSource ? r.kind === 'schedule' || r.kind === 'webhook' : r.kind === sourceKind),
    ) ?? [];
  // The select and the submitted reference must agree, even if the catalog arrived after switching tabs.
  const selectSource = ruleSource || (wizard && sourceKind === 'chat');
  const selectedSource = chosen
    ? choices.find((r) => ruleKey(r) === ruleKey(chosen))
    : selectSource
      ? choices[0]
      : undefined;
  // Rehydrate only from the current authorized catalog. Keep stale IDs for submit validation.
  const reference = selectedSource ?? chosen;
  const kind = reference?.kind ?? sourceKind;
  const [preferredProvider, setProvider] = useState(restored?.provider ?? ticketProvider(restored?.reference));
  const connected = [
    ...new Set(
      integrations?.map((i) => providerName(i.provider)) ??
        data?.ticketProviders?.map(providerName) ??
        choices.filter((r) => r.kind === 'ticket').map(ticketProvider),
    ),
  ];
  const provider = connected.includes(preferredProvider) ? preferredProvider : (connected[0] ?? preferredProvider);
  const platformLinks = integrations?.filter((i) => providerName(i.provider) === provider) ?? [];
  const canWriteback =
    selectedSource?.kind === 'ticket' &&
    selectedSource.writebackSupported &&
    platformLinks.some((i) => i.id === selectedSource.integrationId && i.writebackSupported);
  const syncable = platformLinks.filter((i) => i.syncSupported !== false);
  useEffect(() => {
    setSyncStatus('');
  }, [repo, provider]);
  const [direct, setDirect] = useState(restored?.direct ?? (!!composer && !saved?.reference));
  const [query, setQuery] = useState(restored?.query ?? '');
  const [title, setTitle] = useState((seed?.title ?? initialTitle).slice(0, 500));
  const [goal, setGoal] = useState(seed?.goal ?? '');
  const [quickMention, setQuickMention] = useState(false);
  const [workType, setWorkType] = useState<CreateWorkTypeOption>(seed?.workType ?? 'feature');
  const [process, setProcess] = useState(seed?.processTemplateKey ?? '');
  const [levelOverride, setLevelOverride] = useState<WorkLaunch['specLevel'] | undefined>(
    restored ? restored.levelOverride : saved?.specLevel,
  );
  const catalog = data?.processes;
  const [override, setOverride] = useState(!!saved?.overrideWorkflowExecutors);
  const routed = catalog?.items.some((item) => item.conditions !== undefined);
  const routeAt = (specLevel: WorkLaunch['specLevel']) =>
    matchWorkflowTemplate(catalog?.items ?? [], {
      workType,
      specLevel,
      source: saved?.reference?.kind ?? reference?.kind ?? 'workbench',
      repoFallbackWorkflowId: catalog?.repoFallbackWorkflowId ?? catalog?.defaultId ?? null,
    });
  // Preview the same level that will be sent, including a non-standard default from a fallback.
  const standardRoute = routeAt('standard');
  const initialRoute = !levelOverride || levelOverride === 'standard' ? standardRoute : routeAt(levelOverride);
  const automaticLevel = levelOverride ?? initialRoute.matched?.defaultLevel ?? 'standard';
  const routing = levelOverride || automaticLevel === 'standard' ? initialRoute : routeAt(automaticLevel);
  const defaultProcessId = routed
    ? (routing.matched?.id ?? '')
    : catalog
      ? (catalog.defaultId ?? '')
      : target.defaultProcessKey;
  const ruleFlow = ruleSource && !direct ? selectedSource?.processTemplateId : null;
  const processId = process || ruleFlow || defaultProcessId;
  const activeFlow = catalog?.items.find((item) => item.id === processId);
  const grouped = !!activeFlow?.stepExecutors && Object.keys(activeFlow.stepExecutors).length > 0;
  const showOverride = grouped || (wizard && !!activeFlow);
  const single = !showOverride || override;
  const applicable =
    catalog?.items.filter((item) => !item.applicableWorkTypes?.length || item.applicableWorkTypes.includes(workType)) ??
    [];
  const allowed: readonly WorkLaunch['specLevel'][] =
    routed && !process && !ruleFlow
      ? [...new Set(applicable.flatMap((item) => item.allowed))]
      : (activeFlow?.allowed ?? ['standard']);
  const defaultLevel = routed && !process && !ruleFlow ? automaticLevel : (activeFlow?.defaultLevel ?? 'standard');
  const level = levelOverride ?? defaultLevel;
  const levelSummary = specLevels.find((l) => l.id === level)!.summary;
  const clarify = level === 'clarify';
  const flows = catalog
    ? [
        ...(routed || !catalog.defaultId
          ? [{ key: '', label: '自动匹配' + (routed && routing.matched ? ' · ' + routing.matched.name : '') }]
          : []),
        ...applicable.map((item) => ({ key: item.id, label: item.name + ' · v' + item.version })),
      ]
    : processOptions;
  function resetWorkflow() {
    setOverride(false);
    setProcess('');
  }

  const [replans, setReplans] = useState(restored?.replans ?? String(seed?.maxReplans ?? 2));
  const [nodeId, setNodeId] = useState<string | null>(
    saved?.placement && saved.placement !== 'auto' ? saved.placement.nodeId : null,
  );
  const [poolScope, setPoolScope] = useState<NonNullable<WorkLaunch['poolScope']>>(saved?.poolScope ?? 'all');
  const defaultMode = wizard ? (defaults?.callMode ?? 'team_api') : 'team_api';
  const [preferredMode, setCallMode] = useState<ModelCallMode>(seed?.callMode ?? defaultMode);
  const hasPersonal = data?.nodes.some((n) => n.online && n.personal);
  const hasTeam = data?.nodes.some((n) => n.online && n.teamApi);
  const callMode =
    (!quick && (!wizard || !!nodeId || poolScope === 'team')) || !data
      ? preferredMode
      : hasPersonal && !hasTeam
        ? 'personal_subscription'
        : !hasPersonal
          ? 'team_api'
          : preferredMode;
  const preference = quick?.savePreference;
  useEffect(() => {
    if (data && preference) preference(teamId, repo, callMode);
  }, [data, preference, teamId, repo, callMode]);
  const [end, setEnd] = useState<WorkLaunch['endMode']>(saved?.endMode === 'spec_only' ? 'spec_only' : 'open_pr');
  const [advanced, setAdvanced] = useState(false);
  const [confirm, setConfirm] = useState<{ title: string; label: string; text: string; apply: () => void }>();
  const [error, setError] = useState('');
  const body = useRef<HTMLDivElement>(null);
  const submitting = useRef(false);

  const personal = callMode === 'personal_subscription';
  const pool = nodeId ? 'all' : poolScope;
  const poolNodes = pool === 'team' ? (data?.nodes ?? []).filter((n) => !n.owned && n.teamApi) : (data?.nodes ?? []);
  const placement = nodeId
    ? { placement: { nodeId } }
    : {
        placement: 'auto' as const,
        ...((wizard || edit) && (pool !== 'all' || saved?.poolScope || data?.supportsPoolScope)
          ? { poolScope: pool }
          : {}),
      };
  const [executor, setExecutor] = useState<WorkExecutor | 'auto'>(saved?.executor ?? 'auto');

  const originalModel = saved?.modelSelection;
  const [choice, setChoice] = useState(
    restored?.choice ??
      (originalModel?.mode === 'explicit' ? 'id:' + originalModel.model : (originalModel?.mode ?? 'auto')),
  );
  const [customId, setCustomId] = useState(restored?.customId ?? '');
  const [chosenEffort, setEffort] = useState<WorkEffort | undefined>(
    originalModel?.mode === 'explicit' ? originalModel.reasoningEffort : undefined,
  );
  const activeExecutor = executor === 'auto' ? (data?.executorKey ?? 'codex') : executor;
  const executorName = workExecutorNames[activeExecutor];
  const restricted = data?.modelRestricted ?? !!data?.allowedModels?.length;
  const preview = data?.modelPreviews?.[activeExecutor];
  const fixedModel = preview?.fixed ?? (activeExecutor === data?.executorKey ? data.fixedModel : undefined);
  const localAllowed = personal && !restricted && !fixedModel;
  function modelsFor(id: string | null, subscription: boolean): WorkModel[] {
    const nodes = id ? (data?.nodes ?? []) : poolNodes;
    const catalog = eligibleModels(nodes, activeExecutor, id, subscription);
    const suggestions =
      eligibleModels(data?.nodes ?? [], activeExecutor, null) === undefined
        ? data?.modelsByExecutor?.[activeExecutor]
        : [];
    const options =
      catalog ?? suggestions ?? (restricted ? (data?.allowedModels ?? []) : workExecutorModels[activeExecutor]);
    return options
      .map((m) => (typeof m === 'string' ? { id: m } : m))
      .filter(
        (m) =>
          (catalog || modelMatchesExecutor(activeExecutor, m.id)) &&
          (!restricted || data?.allowedModels?.includes(m.id)),
      );
  }
  const models = modelsFor(nodeId, personal);
  const selection = choice === 'auto' || choice === 'cli_default' ? choice : 'explicit';
  const model = choice === 'custom' ? customId.trim() : choice.slice(3);
  const selectedModel = models.find((m) => m.id === model);
  const efforts: readonly WorkEffort[] = selectedModel?.supportedEfforts?.length
    ? selectedModel.supportedEfforts
    : activeExecutor === 'agy'
      ? []
      : ['low', 'medium', 'high'];
  const effort =
    [chosenEffort, selectedModel?.defaultEffort, 'medium' as const].find((e) => e && efforts.includes(e)) ?? efforts[0];
  const tier =
    workType === 'exploration'
      ? 'frontier'
      : (workType === 'maintenance' && ['small', 'clarify'].includes(level)) || isDocumentationGoal(goal || title)
        ? 'fast'
        : 'balanced';
  const estimate = { fast: '轻量档', balanced: '均衡档', frontier: '高阶档' }[tier];
  const match = {
    fast: /(?:^|[._:/-])(?:low|flash|mini|haiku)(?:$|[._:/-])/i,
    balanced: /(?:^|[._:/-])(?:medium|sonnet)(?:$|[._:/-])/i,
    frontier: /(?:^|[._:/-])(?:high|xhigh|opus|pro)(?:$|[._:/-])/i,
  }[tier];
  const reported = eligibleModels(poolNodes, activeExecutor, nodeId, personal);
  const predicted = reported
    ? (models.find((m) => m.id === preview?.[tier]) ?? models.find((m) => match.test(m.id)) ?? models[0])?.id
    : preview
      ? preview[tier]
      : models[0]?.id;
  const strategy =
    selection === 'cli_default' || (personal && preview?.personalDefault)
      ? '跟随本机 CLI 默认'
      : fixedModel
        ? '模板固定模型 · ' + fixedModel
        : predicted
          ? estimate + '（' + predicted + '）· 失败自动升档'
          : '没有可用模型，请检查白名单';
  function chooseExecutor(next: typeof executor) {
    if (next !== executor) {
      setExecutor(next);
      resetModel();
    }
    setError('');
  }
  function resetModel() {
    setChoice('auto');
    setCustomId('');
    setEffort(undefined);
  }
  function selectMode(mode: ModelCallMode, id = nodeId) {
    setError('');
    setCallMode(mode);
    if (id !== nodeId) setEffort(undefined);
    if (selection === 'explicit' && !modelsFor(id, mode === 'personal_subscription').some((m) => m.id === model))
      resetModel();
    if (mode !== 'personal_subscription' && choice === 'cli_default') resetModel();
    if (
      executor !== 'auto' &&
      executorUnavailable(id ? (data?.nodes ?? []) : poolNodes, id, executor, mode === 'personal_subscription')
    ) {
      chooseExecutor('auto');
    }
  }
  const machine = data?.nodes.find((n) => n.id === nodeId);
  const machineName = machine?.name ?? '自动调度';
  const personalAvailable = quick ? hasPersonal : machine ? machine.personal : poolNodes.some((n) => n.personal);
  function changeScope(next: NonNullable<WorkLaunch['poolScope']>) {
    if (next === poolScope || (personal && next === 'team')) return;
    setError('');
    setPoolScope(next);
    if (next === 'team') {
      const shared = (data?.nodes ?? []).filter((n) => !n.owned && n.teamApi);
      if (executor !== 'auto' && executorUnavailable(shared, null, executor, false)) chooseExecutor('auto');
      if (selection === 'explicit' && !eligibleModels(shared, activeExecutor, null, false)?.some((m) => m.id === model))
        resetModel();
    }
  }
  function chooseMachine(n?: Machine) {
    const mode = !n ? callMode : personal && !n.personal ? 'team_api' : !n.teamApi ? 'personal_subscription' : callMode;
    const apply = () => {
      if (n) setPoolScope('all');
      setNodeId(n?.id ?? null);
      selectMode(mode, n?.id ?? null);
    };
    if (mode === callMode) apply();
    else
      setConfirm({
        title: '切换执行机器与调用方式',
        label: '确认切换',
        text:
          mode === 'team_api'
            ? '该节点需使用团队 API，费用将计入团队预算。'
            : '该节点仅支持个人订阅，将使用你的个人订阅配额。',
        apply,
      });
  }

  const branch = (edit && saved?.branch) || data?.branch || '默认分支';
  const location = repo + '@' + branch;
  const specPr =
    !!data?.specPrAvailable &&
    !!(
      data.specFirst ||
      activeFlow?.specFirst ||
      activeFlow?.stepExecutors?.spec_draft ||
      saved?.stepExecutors?.spec_draft
    );
  const specLabel = specPr ? '仅产出规格 PR' : '仅产出站内规格草案';
  const teamApiWarning = !personal && data?.teamApiReady === false && !clarify && (end !== 'spec_only' || specPr);
  const endLabel = wizard
    ? clarify
      ? '仅澄清输出结论'
      : end === 'spec_only'
        ? specLabel
        : '打开 PR 并等待合并'
    : clarify
      ? '澄清分级后结束'
      : end === 'spec_only'
        ? '只产出规格'
        : '开 PR，等待评审';
  const candidates = data?.references.filter((r) => r.kind === kind) ?? [];
  const matches = candidates.filter((r) =>
    (
      sourceText(r) +
      ' ' +
      (r.externalKey ?? '') +
      ' ' +
      (r.summary ?? '') +
      ' ' +
      r.title +
      ' ' +
      r.id +
      ' ' +
      ticketProvider(r)
    )
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const suggestions = kind === 'ticket' && !matches.length ? candidates : matches;
  const checks = useRequiredChecks(repo, wizard ? loadRequiredChecks : undefined, !!data);
  type Specs = Awaited<ReturnType<NonNullable<Props['loadSpecs']>>>;
  const [specCatalog, setSpecCatalog] = useState(() => new Map<string, Specs>());
  const [failedCatalog, setFailedCatalog] = useState<string>();
  const catalogKey = JSON.stringify([teamId, repo]);
  const [research, setResearch] = useState<{ key: string; value: AutopilotConfig } | undefined>(() =>
    seed?.autopilot ? { key: JSON.stringify([seed.teamId, seed.repo]), value: seed.autopilot } : undefined,
  );
  const researchRoot = useRef<HTMLDivElement>(null);
  const config = research?.key === catalogKey ? research.value : undefined;
  const autopilot = useMemo(
    () =>
      config
        ? clampAutopilotConfigByPolicy(config, AutopilotPolicyCeilingSchema.parse(data?.autopilot ?? {})).config
        : undefined,
    [config, data?.autopilot],
  );
  const previewMessage = previewError || quick?.submitError;
  useEffect(() => {
    if (busy || !previewMessage?.includes('试跑预览')) return;
    const button = researchRoot.current?.querySelector<HTMLButtonElement>('[data-autopilot-preview]');
    const parent = button?.closest('details');
    if (parent) parent.open = true;
    button?.focus();
  }, [busy, previewMessage]);
  const researchSection =
    !edit && onPreviewVerification && data ? (
      <div ref={researchRoot}>
        <AutopilotConfigSection
          key={catalogKey}
          teamId={teamId}
          repoRef={repo}
          value={autopilot}
          policyCeiling={data.autopilot}
          onChange={(value) => setResearch({ key: catalogKey, value })}
          onPreviewStart={onPreviewStart}
          onPreviewVerification={onPreviewVerification}
        />
      </div>
    ) : null;
  const cached = specCatalog.get(catalogKey);
  useEffect(() => {
    if (!loadSpecs || cached || (!wizard && !quickMention)) return;
    const controller = new AbortController();
    setFailedCatalog(undefined);
    void loadSpecs(repo, controller.signal).then(
      (items) => {
        if (!controller.signal.aborted) setSpecCatalog((prev) => new Map(prev).set(catalogKey, items));
      },
      () => {
        if (!controller.signal.aborted) setFailedCatalog(catalogKey);
      },
    );
    return () => controller.abort();
  }, [wizard, quickMention, loadSpecs, repo, catalogKey, cached]);
  const currentSpecs = loadSpecs ? (cached ?? (failedCatalog === catalogKey ? null : undefined)) : undefined;
  const references = [
    ...(data?.knowledge ?? []).map((k) => ({ token: '「' + k.title + '」', label: '知识与工作流 · ' + k.title })),
    ...(currentSpecs ?? []).map((s) => ({ token: '#' + s.id, label: '现行规格 · ' + s.title })),
  ];
  const [refQuery, setRefQuery] = useState('');
  const [expanded, setExpanded] = useState(false);
  const specToken = /#[\p{L}\p{N}_./:-]+/gu;
  const mentioned = new Set(goal.match(specToken));
  const selectedToken = (token: string) => (token.startsWith('#') ? mentioned.has(token) : goal.includes(token));
  const picked = references.filter((r) => selectedToken(r.token));
  const filter = refQuery.trim().toLowerCase();
  const visibleReferences = references.filter((r, index) =>
    filter
      ? (r.label + ' ' + r.token).toLowerCase().includes(filter)
      : expanded || index < (data?.knowledge.length ?? 0) + 6,
  );
  function toggleReference(token: string) {
    const row = '参考规范：' + token;
    if (selectedToken(token)) {
      const remaining = goal
        .split('\n')
        .filter((line) => line !== row)
        .join('\n');
      setGoal(
        token.startsWith('#')
          ? remaining.replace(specToken, (s) => (s === token ? '' : s))
          : remaining.replaceAll(token, ''),
      );
    } else {
      const next = goal ? goal + '\n' + row : row;
      if (next.length > 4000) return setError('插入后描述将超过 4000 字。');
      setGoal(next);
    }
    setError('');
  }
  const source = sources.find((s) => s[0] === kind)!;
  const changes = [
    title !== initialTitle && '标题',
    goal !== (seed?.goal ?? '') && '说明',
    workType !== seed?.workType && '工作类型',
    level !== saved?.specLevel && '规格层级',
    process !== (seed?.processTemplateKey ?? '') && '工作流',
    (nodeId !== (saved?.placement && saved.placement !== 'auto' ? saved.placement.nodeId : null) ||
      pool !== (saved?.poolScope ?? 'all')) &&
      '执行节点',
    callMode !== seed?.callMode && '调用方式',
    (executor !== (saved?.executor ?? 'auto') || override !== !!saved?.overrideWorkflowExecutors) && '执行器',
    (selection !== (originalModel?.mode ?? 'auto') ||
      (originalModel?.mode === 'explicit' &&
        (model !== originalModel.model || chosenEffort !== originalModel.reasoningEffort))) &&
      '模型',
    (clarify ? 'clarify_only' : end) !== saved?.endMode && '交付策略',
    Number(replans) !== seed?.maxReplans && '重规划次数',
  ];
  const changed = changes.slice(0, locked ? 2 : changes.length).filter(Boolean);
  const configChanged = !locked && changes.slice(2).some(Boolean);
  const dirty =
    !!autopilot?.enabled ||
    (quick
      ? !!(title || goal)
      : edit
        ? changed.length > 0
        : !!(
            (seed && title) ||
            reference ||
            (!wizard && query) ||
            title !== initialTitle.slice(0, 500) ||
            goal ||
            (!wizard && kind !== 'ticket') ||
            repoKey(initial) !== repoKey(target) ||
            (single && (executor !== 'auto' || selection !== 'auto')) ||
            workType !== 'feature' ||
            override ||
            !!process ||
            level !== (routed && !process ? (standardRoute.matched?.defaultLevel ?? 'standard') : defaultLevel) ||
            replans !== '2' ||
            nodeId ||
            pool !== 'all' ||
            preferredMode !== defaultMode ||
            end !== 'open_pr'
          ));
  useEffect(() => {
    onDraftChange?.(dirty);
  }, [dirty, onDraftChange]);
  const compactDraft = {
    ...(autopilot?.enabled ? { autopilot } : {}),
    teamId,
    repo,
    title,
    goal,
    workType,
    callMode,
    launch: {
      placement: 'auto',
      executor: 'auto',
      permission: 'policy',
      specLevel: level,
      endMode: clarify ? 'clarify_only' : 'open_pr',
    },
  } as const;
  useEffect(() => {
    if (quick) quick.remember(compactDraft);
    if (composer === 'wizard' && rememberWizard) {
      rememberWizard(
        {
          ...compactDraft,
          processTemplateKey: process,
          maxReplans: Number(replans),
          editorState: { provider, direct, kind, reference, query, replans, choice, customId, levelOverride },
          launch: {
            ...compactDraft.launch,
            modelSelection:
              selection === 'explicit'
                ? { mode: 'explicit', model, ...(chosenEffort ? { reasoningEffort: chosenEffort } : {}) }
                : { mode: selection },
            executor,
            ...placement,
            endMode: end,
            overrideWorkflowExecutors: override,
          },
        },
        dirty || !direct,
      );
    }
  }, [
    dirty,
    autopilot,
    quick,
    composer,
    rememberWizard,
    teamId,
    repo,
    title,
    goal,
    workType,
    callMode,
    level,
    clarify,
    process,
    provider,
    direct,
    kind,
    reference,
    query,
    replans,
    choice,
    customId,
    levelOverride,
    selection,
    model,
    chosenEffort,
    executor,
    nodeId,
    pool,
    saved?.poolScope,
    data?.supportsPoolScope,
    end,
    override,
    edit,
  ]);
  function reset() {
    setResearch(undefined);
    setCarried(false);
    setRefQuery('');
    setExpanded(false);
    setDirect(!!composer);
    setNodeId(null);
    setPoolScope('all');
    setExecutor('auto');
    resetModel();
    setTarget(initial);
    setKind('ticket');
    setProvider('GitHub');
    setReference(undefined);
    setQuery('');
    setTitle(initialTitle.slice(0, 500));
    setGoal('');
    setWorkType('feature');
    resetWorkflow();
    setLevelOverride(undefined);
    setReplans('2');
    setCallMode(defaultMode);
    setEnd('open_pr');
    setAdvanced(false);
    setError('');
    body.current?.scrollTo?.(0, 0);
  }
  function changeRepo(next: CreateWorkRepoOption, ref?: Reference) {
    const changed = repoKey(target) !== repoKey(next);
    const billing = changed && personal && !quick && next.teamId !== target.teamId;
    const overwrite = ref?.kind === 'ticket' && (!!title.trim() || !!goal.trim());
    const apply = () => {
      if (changed) {
        setNodeId(null);
        setPoolScope('all');
        setExecutor('auto');
        resetModel();
        setTarget(next);
        setLevelOverride(undefined);
        if (quick) setCallMode(callMode);
        else if (billing) setCallMode('team_api');
      }
      resetWorkflow();
      if (ref) setKind(ref.kind);
      setReference(ref);
      setQuery(ref?.label ?? '');
      setError('');
      if (ref?.kind === 'ticket') {
        if (wizard) setQuery('');
        setProvider(ticketProvider(ref));
        if (ref.workType) {
          setWorkType(ref.workType);
          setLevelOverride(ref.specLevel);
        }
        setTitle(ref.title.slice(0, 500));
        setGoal('关联工单 ' + ref.label + ' · ' + ref.title);
      }
    };
    if (billing || overwrite)
      setConfirm({
        title: '确认更新发起信息',
        label: '确认更新',
        text: [
          overwrite ? '工单将替换当前标题和描述。' : '',
          billing ? '切换仓库将改用团队 API，费用计入团队预算。' : '',
        ].join(''),
        apply,
      });
    else apply();
  }
  function insertKnowledge(name: string) {
    const token = '「' + name + '」';
    if (goal.includes(token)) return;
    const text = [goal, '参考规范：' + token].filter(Boolean).join('\n');
    if (text.length > 4000) {
      setError('插入后描述将超过 4000 字。');
      return;
    }
    setGoal(text);
    setError('');
  }
  const roles = activeFlow?.stepExecutors;
  const requiredExecutors: WorkExecutor[] = single
    ? executor === 'auto'
      ? []
      : [executor]
    : [
        ...new Set(
          (clarify || end === 'spec_only' ? [roles?.spec_draft] : Object.values(roles ?? {}))
            .map((stage) => stage?.executor)
            .filter((key): key is WorkExecutor => !!key && key !== 'auto'),
        ),
      ];
  function fail(step: number, message: string, selector?: string) {
    setError(message);
    if (!wizard) return;
    const card = body.current?.querySelectorAll<HTMLDetailsElement>('.wc-steps > details')[step - 1];
    if (!card) return;
    card.open = true;
    const field =
      card.querySelector<HTMLElement>(
        selector ??
          (step === 1
            ? '[aria-label=搜索工单],[role=combobox],.wc-rule-info button'
            : step === 2
              ? '[aria-label=仓库]'
              : '[aria-label=工作流]'),
      ) ?? card.querySelector('summary');
    const details = field?.closest('details');
    if (details) details.open = true;
    field?.focus({ preventScroll: true });
    field?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || submitting.current || confirm) return;
    if (edit && !configChanged) {
      if (dirty && title.trim() && goal.length <= 4000) edit.save({ title: title.trim(), description: goal.trim() });
      return;
    }
    if (loading || failed) return;
    if (!title.trim()) {
      fail(3, '请填写工作标题。', '#wc-title');
      if (!wizard) body.current?.querySelector<HTMLInputElement>('#wc-title')?.focus();
      return;
    }
    if (goal.length > 4000) return fail(3, '说明不能超过 4000 字。', '#wc-goal');
    const warning = missingExecutorWarning(machine, requiredExecutors);
    if (wizard && !single && warning) return fail(2, warning, '.wc-node-warning');
    if (!repos.some((r) => repoKey(r) === repoKey(target)) || !teamName) {
      fail(2, '当前仓库已不可用，请重新选择。');
      return;
    }
    if (autonomyLevel > orgMaxAutonomyLevel) {
      fail(2, '仓库自主等级超过组织上限，请先更新仓库设置。');
      return;
    }
    if (single && executor !== 'auto') {
      const reason = executorUnavailable(poolNodes, nodeId, executor, personal);
      if (reason) return fail(4, reason, '[aria-label=执行器] button[aria-pressed=true]');
    }
    if (personal && !personalAvailable) {
      fail(4, '个人订阅节点不可用，请重新加载或明确选择团队 API。');
      return;
    }
    if (wizard && !direct && reference?.kind === 'ticket' && !connected.includes(ticketProvider(reference)))
      return fail(1, '工单平台未接入，请重新选择。');
    if (reference && !data?.references.some((r) => r.kind === kind && r.id === reference.id && r.repo === repo)) {
      fail(1, '关联来源已失效，请重新选择。');
      return;
    }
    if (!edit && !reference && (query.trim() || kind !== 'ticket' || (composer && !direct))) {
      fail(
        1,
        wizard ? '请选择已授权来源，或切回「站内直提」。' : '请选择已授权来源，或切回工单并清空检索内容以直接发起。',
      );
      return;
    }
    if (nodeId && (!machine?.online || !(personal ? machine.personal : machine.teamApi))) {
      fail(2, '所选执行节点已不可用，请重新选择或切换到自动调度。', '.wc-placement-mode');
      return;
    }
    if (
      (activeFlow && !activeFlow.allowed.includes(level)) ||
      !allowed.includes(level) ||
      (catalog && processId && !activeFlow)
    ) {
      fail(4, '工作流或规格层级已更新，请重新选择。');
      return;
    }
    if (!data && end !== 'open_pr') {
      fail(4, '请先加载仓库选项。');
      return;
    }
    if (!replans || !Number.isInteger(Number(replans)) || Number(replans) < 0 || Number(replans) > 10) {
      fail(5, '重规划次数应为 0 到 10 的整数。', '[data-testid=create-work-max-replans]');
      return;
    }
    setError('');
    if (
      single &&
      selection === 'explicit' &&
      (!/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(model) ||
        model === 'unknown' ||
        (!selectedModel && !modelMatchesExecutor(activeExecutor, model)) ||
        (restricted && !data?.allowedModels?.includes(model)))
    ) {
      fail(
        4,
        '请输入与当前执行器匹配且符合白名单的模型 ID。',
        choice === 'custom' ? '[aria-label="模型 ID"]' : '[aria-label=模型]',
      );
      return;
    }
    if (
      single &&
      selection === 'explicit' &&
      !clarify &&
      (specPr || (!override && roles?.ai_review)) &&
      !reported?.some((m) => m.id === model)
    ) {
      fail(4, '所选执行器的在线节点未上报该模型，请刷新选项或更换模型。', '[aria-label="模型 ID"],[aria-label=模型]');
      return;
    }
    if (
      autopilot?.enabled &&
      (!AutopilotConfigSchema.safeParse(autopilot).success ||
        (autopilot.verificationMode === 'custom' && !autopilot.verifyCommand?.trim()))
    ) {
      fail(4, '请填写自动探索验收标准、指标名及有效的验证配置。', '[aria-label=验收标准]');
      return;
    }
    // Coalesce synchronous submissions. The host owns the in-flight lock and
    // may batch its busy updates if the request fails immediately.
    submitting.current = true;
    queueMicrotask(() => {
      submitting.current = false;
    });
    const values: Parameters<Props['onSubmit']>[0] = {
      ...(!edit && autopilot?.enabled ? { autopilot } : {}),
      teamId,
      teamName,
      repo,
      title: title.trim(),
      goal: goal.trim(),
      workType,
      processTemplateKey: routed ? process || ruleFlow || '' : processId,
      autonomyLevel,
      maxReplans: Number(replans),
      callMode,
      ...(data
        ? {
            launch: {
              modelSelection: !single
                ? { mode: 'auto' }
                : selection === 'explicit'
                  ? { mode: 'explicit', model, ...(effort ? { reasoningEffort: effort } : {}) }
                  : selection === 'cli_default'
                    ? { mode: 'cli_default' }
                    : { mode: 'auto' },
              ...(saved?.reference ? { reference: saved.reference } : {}),
              ...(saved?.stepExecutors ? { stepExecutors: saved.stepExecutors } : {}),
              ...(reference
                ? { reference: { kind, id: reference.id, ...(canWriteback && writeback ? { writeback: true } : {}) } }
                : {}),
              ...(edit ? (saved?.branch ? { branch: saved.branch } : {}) : data.branch ? { branch: data.branch } : {}),
              ...placement,
              executor: single ? executor : 'auto',
              ...(showOverride && override ? { overrideWorkflowExecutors: true } : {}),
              permission: 'policy',
              specLevel: level,
              endMode: clarify ? 'clarify_only' : end,
            },
          }
        : {}),
    };

    if (edit)
      edit.save({
        title: values.title,
        description: values.goal,
        configuration: {
          launch: values.launch!,
          processTemplateId: values.processTemplateKey || null,
          workType,
          callMode,
          maxReplans: values.maxReplans,
        },
      });
    else onSubmit(values);
  }
  function chooseReference(r: Reference) {
    const next = repos.find((x) => x.repo === r.repo && x.teamId === teamId);
    if (next) changeRepo(next, r);
    else setError('来源对应仓库不可用。');
  }
  function backToDirect() {
    setDirect(true);
    changeRepo(target);
    setKind('ticket');
  }
  const tickets = choices.filter((r) => connected.includes(provider) && ticketProvider(r) === provider);
  const disconnected = !connected.includes(provider) && !!data && !loading && !failed;
  const shownTickets = query.trim() ? tickets.filter((r) => matches.includes(r)) : tickets;
  async function syncPlatform() {
    if (!syncTickets || syncing) return;
    setSyncing(true);
    setSyncStatus('');
    try {
      let total = 0;
      for (const link of syncable) {
        const result = await syncTickets(link.id, repo);
        if (result.reason) throw Error();
        total += result.accepted;
      }
      setSyncStatus((provider === '飞书' ? '已同步本人授权工单 · ' : '已同步最新工单 · 新受理 ') + total + ' 项');
    } catch {
      setSyncStatus('工单同步未完成，请检查连接器权限或稍后重试。');
    } finally {
      setSyncing(false);
      reload();
    }
  }
  const sourceFields = (
    <>
      <div className="seg-bar" role="group" aria-label="来源">
        {composer && (
          <Button
            variant="rimless"
            embedded
            type="button"
            className={'seg-tab' + (direct ? ' active' : '')}
            aria-pressed={direct}
            onClick={backToDirect}
          >
            站内直提
          </Button>
        )}
        {sources.map(([value, label, Icon]) => {
          if (wizard && value === 'webhook') return null;
          const groupedRules = wizard && value === 'schedule';
          const active = !direct && (groupedRules ? ruleSource : kind === value);
          return (
            <Button
              variant="rimless"
              embedded
              type="button"
              key={value}
              aria-pressed={active}
              className={'seg-tab' + (active ? ' active' : '')}
              onClick={() => {
                if (active) return;
                setDirect(false);
                setQuery('');
                const only = data?.references.filter((r) => r.kind === value) ?? [];
                setKind(value);
                setReference(
                  !wizard && value !== 'ticket' && only.length === 1 && only[0]?.repo === repo ? only[0] : undefined,
                );
                setError('');
              }}
            >
              {!composer && <Icon size={14} aria-hidden />}
              {groupedRules ? '定时 / Webhook 规则' : composer && value === 'ticket' ? '第三方工单' : label}
            </Button>
          );
        })}
      </div>
      {direct ? (
        <div className="ticket-match-bar">默认空来源，无需关联外部系统即可直接发起工作。</div>
      ) : wizard && kind === 'ticket' ? (
        <div className="wc-ticket-picker">
          <div role="group" aria-label="工单平台">
            <div className="wc-ticket-platforms">
              {[...new Set([...providers, ...connected])].map((name) => (
                <Button
                  variant="rimless"
                  embedded
                  type="button"
                  key={name}
                  disabled={!connected.includes(name)}
                  aria-pressed={connected.includes(name) && provider === name}
                  onClick={() => {
                    if (provider === name) return;
                    setProvider(name);
                    setReference(undefined);
                    setQuery('');
                    setError('');
                  }}
                >
                  {name}
                  {connected.includes(name) ? (
                    <small> · 已接入 ({choices.filter((r) => ticketProvider(r) === name).length})</small>
                  ) : (
                    ' · 未接入'
                  )}
                </Button>
              ))}
            </div>
            {syncTickets && syncable.length > 0 && (
              <Button
                variant="rimless"
                embedded
                type="button"
                className="wc-ticket-sync"
                disabled={loading || syncing}
                onClick={() => void syncPlatform()}
              >
                {syncing ? '同步中…' : '↻ 同步最新工单'}
              </Button>
            )}
            {data?.canManageIntegrations && (
              <a className="wc-ticket-settings" href="/admin/integrations" target="_blank" rel="noreferrer">
                前往系统集成 ↗
              </a>
            )}
          </div>
          {syncStatus && <span role="status">{syncStatus}</span>}
          {platformLinks.length > 0 && !syncable.length && (
            <div>
              {provider === 'Linear' ? '请在扩展插件中同步 Linear 工单。' : '通过已授权入站事件更新工单。'}
              <Button variant="rimless" embedded type="button" onClick={reload}>
                ↻ 刷新工单列表
              </Button>
            </div>
          )}
          {disconnected ? (
            <div className="wc-source-empty">
              <SourceArt kind="ticket" provider={provider} />
              <div>
                <strong>{provider} 暂无可关联工单</strong>
                <p>
                  当前团队尚未接入 {provider} 连接器，
                  {data?.canManageIntegrations ? '完成授权配置后即可检索并关联工单。' : '请联系管理员完成授权配置。'}
                </p>
                <SourceActions label="工单" reload={reload} back={backToDirect}>
                  {data?.canManageIntegrations && (
                    <a className="wc-source-primary" href="/admin/integrations" target="_blank" rel="noreferrer">
                      <Plug size={14} aria-hidden />
                      立即配置 {provider} 连接器 ↗
                    </a>
                  )}
                </SourceActions>
              </div>
            </div>
          ) : (
            <>
              <div className="wc-ticket-search">
                <Search size={16} aria-hidden />
                <Input
                  variant="decorated"
                  type="search"
                  className="field-input"
                  aria-label="搜索工单"
                  placeholder="输入工单号或关键词"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              <div role="group" aria-label="关联工单">
                {loading ? (
                  '正在加载仓库选项…'
                ) : failed ? (
                  <Button variant="rimless" embedded type="button" onClick={reload}>
                    重新加载
                  </Button>
                ) : !shownTickets.length ? (
                  <span role="status">{tickets.length ? '没有匹配的工单' : provider + ' 暂无可关联工单'}</span>
                ) : (
                  shownTickets.map((r) => (
                    <Button
                      variant="rimless"
                      embedded
                      type="button"
                      key={ruleKey(r)}
                      aria-pressed={reference?.id === r.id}
                      title={r.title}
                      onClick={() => {
                        if (reference?.id === r.id) {
                          setReference(undefined);
                          setQuery('');
                        } else chooseReference(r);
                      }}
                    >
                      {ticketLabel(r, repo)}
                    </Button>
                  ))
                )}
              </div>
            </>
          )}
          {selectedSource && (
            <div className="wc-rule-info" aria-label="已关联工单" role="group">
              <strong>
                已关联工单 · {ticketProvider(selectedSource)} · {selectedSource.label}
              </strong>
              <span>{selectedSource.title}</span>
              {selectedSource.state && <span>{selectedSource.state === 'open' ? '未关闭' : selectedSource.state}</span>}
              {selectedSource.externalUrl && /^https?:\/\//i.test(selectedSource.externalUrl) && (
                <a href={selectedSource.externalUrl} rel="noopener noreferrer" target="_blank">
                  查看源工单 ↗
                </a>
              )}
              <Button
                variant="rimless"
                embedded
                type="button"
                onClick={() => {
                  setReference(undefined);
                  setQuery('');
                  setError('');
                }}
              >
                取消关联
              </Button>
            </div>
          )}
          {canWriteback && (
            <label>
              <Checkbox labelled checked={writeback} onChange={(e) => setWriteback(e.target.checked)} />
              状态与 PR 链接回写源工单
            </label>
          )}
        </div>
      ) : (ruleSource || (wizard && kind === 'chat')) && data && !choices.length && !loading && !failed ? (
        <div className={ruleSource ? 'wc-rule-field' : undefined}>
          <div className="wc-source-empty">
            <SourceArt kind={ruleSource ? 'rule' : 'chat'} />
            <div>
              {ruleSource ? (
                <>
                  <strong>当前仓库暂无可关联的规则或事件。</strong>
                  <p>
                    {data.canManageAutomation
                      ? '当前仓库暂无已启用的定时规则、Webhook 规则或已受理的 Webhook 事件。'
                      : '你没有规则管理权限，请联系团队管理员。'}
                  </p>
                </>
              ) : (
                <>
                  <strong>当前团队和仓库暂无本人可关联的授权对话。</strong>
                  <p>{openAssistant && '请通过 AI 助手发起新对话，或'}刷新列表、切回站内直提方式。</p>
                </>
              )}
              <SourceActions label={ruleSource ? '规则' : '对话'} reload={reload} back={backToDirect}>
                {ruleSource
                  ? data.canManageAutomation && (
                      <a
                        className="wc-source-primary"
                        href={'/admin/team/proactive?team=' + encodeURIComponent(teamId)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Settings size={13} aria-hidden />
                        前往配置定时 / Webhook 规则 ↗
                      </a>
                    )
                  : openAssistant && (
                      <Button
                        variant="primary"
                        embedded
                        className="wc-source-primary"
                        type="button"
                        onClick={openAssistant}
                      >
                        <svg aria-hidden="true" viewBox="0 0 24 24">
                          <path d="M14 4Q15 12 22 13Q15 14 14 22Q13 14 6 13Q13 12 14 4ZM5 2V8M2 5H8" />
                        </svg>
                        打开 AI 助手发起新对话 <kbd>⌘J</kbd>
                      </Button>
                    )}
              </SourceActions>
            </div>
          </div>
        </div>
      ) : selectSource ? (
        <div className="wc-rule-field" title={selectedSource?.label}>
          <Select
            aria-label={ruleSource ? '定时 / Webhook 规则' : '关联对话上下文'}
            value={selectedSource ? ruleKey(selectedSource) : ''}
            disabled={loading || !choices.length}
            onValueChange={(key) => {
              const selected = choices.find((r) => ruleKey(r) === key);
              if (selected) chooseReference(selected);
            }}
          >
            {!selectedSource && (
              <option value="" disabled>
                {loading
                  ? '正在加载仓库选项…'
                  : failed
                    ? '选项加载失败，请重试。'
                    : choices.length
                      ? '请重新选择来源'
                      : ruleSource
                        ? '暂无可关联的规则'
                        : '暂无可关联的对话'}
              </option>
            )}
            {choices.map((r) => (
              <option key={ruleKey(r)} value={ruleKey(r)}>
                {ruleSource
                  ? ruleLabel(r)
                  : r.channel
                    ? [
                        r.channel === 'feishu_qa' ? '飞书对话' : '站内 AI 助手',
                        r.label,
                        (r.messageCount ?? 0) + ' 条消息',
                        r.updatedAt ? new Date(r.updatedAt).toLocaleString('zh-CN') : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    : r.label}
              </option>
            ))}
          </Select>
          {failed ? (
            <Button variant="rimless" embedded className="mini-chip" type="button" onClick={reload}>
              重新加载
            </Button>
          ) : ruleSource ? (
            <div className="wc-rule-info" role="status">
              {loading ? (
                '正在读取当前仓库的授权来源…'
              ) : selectedSource ? (
                <RuleInfo
                  key={teamId + ruleKey(selectedSource)}
                  rule={selectedSource}
                  teamId={teamId}
                  load={loadScheduleAccount}
                  requestKey={requestKey}
                />
              ) : (
                '选择规则后可查看服务账号与幂等去重方式。'
              )}
            </div>
          ) : (
            <>
              {selectedSource && (
                <div className="wc-rule-info" role="group" aria-label="对话上下文预览">
                  <strong>
                    {selectedSource.channel === 'feishu_qa' ? '飞书对话' : '站内 AI 助手'} · {selectedSource.title}
                  </strong>
                  <span className="wc-excerpt">{selectedSource.excerpt || '暂无可引用的消息摘要'}</span>
                  {selectedSource.excerpt && (
                    <Button
                      variant="rimless"
                      embedded
                      type="button"
                      onClick={() => {
                        const summary = '> 对话摘要（仅作参考）\n> ' + selectedSource.excerpt!.replaceAll('\n', '\n> ');
                        if (goal.includes(summary)) return;
                        const next = [goal, summary].filter(Boolean).join('\n\n');
                        if (next.length > 4000) return setError('带入摘要后将超过 4000 字，请先精简目标说明。');
                        setGoal(next);
                        setError('');
                      }}
                    >
                      将对话摘要带入目标说明
                    </Button>
                  )}
                  <Button variant="rimless" embedded type="button" onClick={reload}>
                    ↻ 刷新对话列表
                  </Button>
                </div>
              )}
              <div className="wc-chat-info">
                <Shield size={14} aria-hidden />
                仅引用本人已授权会话，不读取未授权群聊历史
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="field-block">
          <label className="field-label" htmlFor="wc-source">
            {source[3]}
          </label>
          <div className={kind === 'ticket' ? 'search-field-wrap' : 'wc-origin ' + kind}>
            {kind === 'ticket' && <Search size={15} aria-hidden />}
            <Input
              variant="decorated"
              id="wc-source"
              className="field-input"
              placeholder={
                kind === 'ticket'
                  ? '输入工单号或关键词，如 PAY-2307'
                  : data && !candidates.length
                    ? sourceDetails[kind].empty
                    : sourceDetails[kind].placeholder
              }
              autoComplete="off"
              value={reference ? sourceText(reference) : query}
              onChange={(e) => {
                setError('');
                setQuery(e.target.value);
                setReference(undefined);
              }}
            />
          </div>
          <div className="ticket-match-bar" aria-live="polite">
            {loading ? (
              '正在加载仓库选项…'
            ) : failed ? (
              <>
                选项加载失败，请重试。
                <Button
                  variant="rimless"
                  embedded
                  type="button"
                  className="mini-chip"
                  onClick={() => {
                    body.current?.querySelector<HTMLInputElement>('#wc-source')?.focus();
                    reload();
                  }}
                >
                  重新加载
                </Button>
              </>
            ) : reference && kind === 'ticket' ? (
              <>
                <span>{reference.title}</span>
                <Button
                  variant="rimless"
                  embedded
                  type="button"
                  className="mini-chip"
                  onClick={() => {
                    setReference(undefined);
                    setQuery('');
                  }}
                >
                  取消关联
                </Button>
              </>
            ) : (
              <>
                <span>
                  {kind === 'ticket'
                    ? !candidates.length
                      ? '暂无可关联工单，可留空直接发起。'
                      : query.trim() && !matches.length
                        ? '未匹配到已有工单，可输入工单号或点击右侧工单载入'
                        : '可输入工单号或点击右侧工单载入，也可留空直接发起。'
                    : query && !reference && !matches.length
                      ? '没有匹配的记录，请检查输入或重新选择。'
                      : sourceDetails[kind].hint}
                </span>
                {!reference && (
                  <span className="ticket-quick-chips">
                    {suggestions.slice(0, kind === 'ticket' ? 3 : 6).map((r) => (
                      <Button
                        variant="rimless"
                        embedded
                        type="button"
                        key={r.id}
                        className="mini-chip"
                        title={r.title}
                        onClick={() => chooseReference(r)}
                      >
                        {r.label}
                      </Button>
                    ))}
                  </span>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
  const repoFields = (
    <>
      <div className="two-col-fields wc-repo-fields">
        <label className="field-block">
          <span className="field-label">{composer ? '目标仓库' : '仓库'}</span>
          <Select
            aria-label="仓库"
            data-testid="create-work-repo"
            disabled={!!edit}
            value={repoKey(target)}
            onValueChange={(value) => {
              const next = repos.find((r) => repoKey(r) === value);
              if (next && value !== repoKey(target)) changeRepo(next);
            }}
          >
            {repos.map((r) => (
              <option key={repoKey(r)} value={repoKey(r)}>
                {repos.some((other) => other.repo === r.repo && other.teamId !== r.teamId)
                  ? (teams.find((t) => t.teamId === r.teamId)?.teamName ?? r.teamId) + ' / ' + r.repo
                  : r.repo}
              </option>
            ))}
          </Select>
        </label>
        <label className="field-block">
          <span className="field-label" title="当前使用仓库同步分支，暂不支持切换">
            {composer ? '同步分支（只读）' : '基于分支'}
          </span>
          {wizard ? (
            <span className="wc-branch" title="跟随仓库默认同步分支">
              <output aria-label="基于分支" title={branch}>
                {loading ? '加载中…' : branch}
              </output>
              <LockedIcon />
            </span>
          ) : (
            <Select aria-label="基于分支" disabled value={branch}>
              <option value={branch}>{loading ? '加载中…' : branch}</option>
            </Select>
          )}
        </label>
      </div>
    </>
  );
  const shortTypes = { feature: '新功能', bug: '缺陷', maintenance: '维护', exploration: '调研' };
  const changeType = (v: string) => {
    setWorkType(v as CreateWorkTypeOption);
    resetWorkflow();
    if (edit?.stage !== 'drafted') setLevelOverride(undefined);
  };
  const wizardContext = (
    <>
      <div className="wc-classification">
        <div className="field-block">
          <span className="field-label">工作类型</span>
          <div className="seg-bar" role="group" aria-label="工作类型" data-testid="create-work-type">
            {workTypes.map((t) => (
              <Button
                variant="rimless"
                embedded
                key={t.value}
                type="button"
                className={'seg-tab' + (workType === t.value ? ' active' : '')}
                aria-pressed={workType === t.value}
                onClick={() => {
                  if (t.value !== workType) changeType(t.value);
                }}
              >
                {shortTypes[t.value]}
              </Button>
            ))}
          </div>
        </div>
        <div className="field-block">
          <span className="field-label">规格层级</span>
          <div className="seg-bar" role="group" aria-label="规格层级">
            {specLevels.map((l) => (
              <Button
                variant="rimless"
                embedded
                key={l.id}
                type="button"
                data-testid={'create-work-level-' + l.id}
                title={allowed.includes(l.id) ? l.description : '当前工作流未启用此层级。'}
                disabled={!allowed.includes(l.id)}
                className={'seg-tab' + (level === l.id ? ' active' : '')}
                aria-pressed={level === l.id}
                onClick={() => {
                  setLevelOverride(l.id);
                  setOverride(false);
                }}
              >
                {quickLevel(l.id)}
              </Button>
            ))}
          </div>
        </div>
      </div>
      <div className="field-block">
        <span className="field-label">上下文引用（知识与工作流 / 现行规格）</span>
        {picked.length > 0 && (
          <div role="group" aria-label="已选引用" className="wc-context-chips">
            {picked.map(({ token, label }) => (
              <Button
                variant="rimless"
                embedded
                type="button"
                key={token}
                aria-pressed="true"
                aria-label={'移除引用 ' + label}
                onClick={() => toggleReference(token)}
              >
                {label} ×
              </Button>
            ))}
          </div>
        )}
        <div className="wc-ref-filter">
          <Input
            type="search"
            aria-label="搜索上下文引用"
            placeholder="搜索组织规范、规格编号或标题"
            value={refQuery}
            onChange={(e) => setRefQuery(e.target.value)}
          />
          {!filter && (currentSpecs?.length ?? 0) > 6 && (
            <Button
              variant="rimless"
              embedded
              type="button"
              className="mini-chip"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? '收起' : '展开全部 ' + references.length + ' 项'}
            </Button>
          )}
        </div>
        <div className="wc-context-chips" role="group" aria-label="可选引用">
          {visibleReferences
            .filter((r) => !selectedToken(r.token))
            .map(({ token, label }) => (
              <Button
                variant="rimless"
                embedded
                type="button"
                key={token}
                title={token}
                aria-pressed="false"
                onClick={() => toggleReference(token)}
              >
                {label}
              </Button>
            ))}
          {filter && !visibleReferences.length && '没有匹配的引用'}
          {currentSpecs === null
            ? '现行规格暂不可用'
            : loadSpecs && !currentSpecs
              ? '正在读取现行规格…'
              : !references.length
                ? '暂无可引用的知识或规格'
                : null}
        </div>
      </div>
    </>
  );
  const typeField = (
    <>
      <label className="field-block">
        <span className="field-label">工作类型</span>
        <Select aria-label="工作类型" data-testid="create-work-type" value={workType} onValueChange={changeType}>
          {workTypes.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </Select>
      </label>
    </>
  );
  const flowSelection = (
    <label className="field-block">
      <span className="field-label">工作流</span>
      <Select
        aria-label="工作流"
        data-testid="create-work-process"
        value={routed ? process : processId}
        onValueChange={(value) => {
          if (value !== process || !routed) {
            setOverride(false);
            setProcess(value);
            if (edit?.stage !== 'drafted') setLevelOverride(undefined);
            setError('');
          }
        }}
      >
        {flows?.map((p) => (
          <option key={p.key} value={p.key}>
            {wizard && !p.key ? (ruleFlow ? '跟随来源规则' : '自动匹配（推荐）') : p.label}
          </option>
        ))}
      </Select>
    </label>
  );
  const singleLabel = executor === 'auto' ? '自动' : executor === 'agy' ? 'AGY' : executorName;
  const assignments = workflowStages(activeFlow?.stepExecutors);
  const matchHint =
    routing.matchedRules.includes('feature') &&
    workType === 'feature' &&
    routing.matchedRules.every((r) => r === 'feature' || r === 'standard')
      ? '工单类型 = 需求 / 新功能'
      : routing.reason;
  function toggleOverride(enabled: boolean) {
    setOverride(enabled);
    // Only preselect a real model offered by the current pool. Keep organization defaults for older nodes.
    if (enabled && choice === 'auto' && !fixedModel && predicted && reported?.some((m) => m.id === predicted)) {
      setChoice('id:' + predicted);
      setEffort(undefined);
    }
  }
  const flowField = wizard ? (
    <div className="wc-flow" data-testid="workflow-stages">
      <div>
        <span role="status">
          <small title={routing.reason}>
            {process
              ? '手动指定'
              : ruleFlow
                ? '来源规则指定'
                : routing.fallbackUsed
                  ? '兜底匹配'
                  : '自动匹配 · ' + matchHint}
          </small>
          <strong>{activeFlow?.name ?? '自动匹配工作流'}</strong>
        </span>
        {flowSelection}
      </div>
      <div>
        <span>
          阶段分工：
          <strong>
            {assignments
              .map((stage) => {
                const label = single
                  ? singleLabel
                  : !stage.configured || stage.executor === '自动选择'
                    ? '自动'
                    : stage.executor;
                return stage.label + ' ' + label;
              })
              .join(' → ')}
          </strong>
        </span>
        <Button variant="rimless" embedded type="button" className="mini-chip" disabled={loading} onClick={reload}>
          {loading ? '刷新中…' : '↻ 刷新选项'}
        </Button>
        {data?.canManageKnowledge && (
          <a href="/knowledge" target="_blank" rel="noreferrer">
            去知识与工作流调整{' '}
            <svg
              aria-hidden="true"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M7 17 17 7M7 7h10v10" />
            </svg>
          </a>
        )}
      </div>
    </div>
  ) : (
    <>
      {flowSelection}
      {routed && !process && (
        <p className="policy-note" role="status">
          自动匹配工作流：{routing.matched?.name ?? '—'} · {routing.reason}
        </p>
      )}
    </>
  );
  const nodeFields = (
    <>
      <MachineChoices key={repoKey(target)} nodes={data?.nodes ?? []} selectedId={nodeId} choose={chooseMachine} />
    </>
  );
  const billingFields = (
    <div className="field-block">
      <span className="field-label">模型调用方式</span>
      <div className="option-grid-2">
        <Choice
          testId="create-work-callmode-personal"
          icon={KeyRound}
          title="个人订阅（本机）"
          selected={personal}
          onClick={personalAvailable ? () => selectMode('personal_subscription') : undefined}
        >
          {personalAvailable
            ? wizard
              ? '本机订阅，不计入团队预算。凭据保留在自己的机器上。'
              : '仅用于你发起的工作，凭据保留在自己的机器上，不计入团队预算。'
            : pool === 'team'
              ? '仅团队共享节点需要使用团队 API。'
              : machine
                ? '所选节点不支持使用你的个人订阅。'
                : '暂无在线且支持个人订阅的自有节点。'}
        </Choice>
        <Choice
          testId="create-work-callmode-team"
          icon={Plug}
          title="团队 API"
          selected={!personal}
          onClick={
            (machine ? !machine.teamApi : hasPersonal && !hasTeam && poolScope !== 'team')
              ? undefined
              : () => selectMode('team_api')
          }
        >
          经模型网关调用，计入团队预算。执行器只拿短时令牌。
        </Choice>
      </div>
    </div>
  );
  const executionFields = (
    <>
      {wizard && billingFields}
      {wizard && teamApiWarning && (
        <div role="status" className="policy-note">
          团队 API 凭据未就绪。请联系管理员为当前组织配置模型网关凭据后刷新选项，或切换到个人订阅。
        </div>
      )}
      {wizard && showOverride && (
        <label className="wc-single-toggle">
          <span>
            <strong>仅本次改用单一执行器</strong>默认关闭，打开后可临时覆盖为单一执行器与节点实报模型
          </span>
          <Checkbox
            labelled

            role="switch"
            aria-label="仅本次改用单一执行器"
            checked={override}
            onChange={(e) => toggleOverride(e.currentTarget.checked)}
          />
        </label>
      )}
      {!wizard && grouped && (
        <div className="field-block" data-testid="workflow-stages">
          <div className="policy-note">
            按工作流「{activeFlow.name}」阶段分工执行
            <br />
            {workflowSummary(activeFlow.stepExecutors, ' → ')}
            <br />
            {data?.canManageKnowledge && <a href="/knowledge">前往知识与工作流调整</a>}
          </div>
          <label>
            <Checkbox labelled checked={override} onChange={(event) => setOverride(event.currentTarget.checked)} />{' '}
            仅本次改用单一执行器
          </label>
        </div>
      )}
      {single && (
        <div className="wc-single-fields">
          <div className="seg-bar" role="group" aria-label="执行器">
            {(wizard
              ? (['auto', 'claude-code', 'codex', 'agy'] as const)
              : (['claude-code', 'codex', 'agy', 'auto'] as const)
            ).map((key) => {
              const reason = key === 'auto' ? undefined : executorUnavailable(poolNodes, nodeId, key, personal);
              return (
                <Button
                  variant="rimless"
                  embedded
                  type="button"
                  key={key}
                  className={'seg-tab' + (executor === key ? ' active' : '') + (key === 'auto' ? ' dark-text' : '')}
                  aria-pressed={executor === key}
                  disabled={!!reason}
                  title={reason}
                  onClick={() => chooseExecutor(key)}
                >
                  {!wizard &&
                    (key === 'auto' ? (
                      <Settings size={14} />
                    ) : (
                      <ProviderLogo
                        platform={key === 'agy' ? 'google-antigravity' : key}
                        size={{ 'claude-code': 17, codex: 15, agy: 21 }[key]}
                      />
                    ))}
                  {wizard
                    ? key === 'auto'
                      ? '自动'
                      : key === 'agy'
                        ? 'AGY'
                        : workExecutorNames[key]
                    : key === 'auto'
                      ? '按团队策略自动选择'
                      : workExecutorNames[key]}
                </Button>
              );
            })}
          </div>
          <div className="two-col-fields">
            <label className="field-block">
              <span className="field-label">模型</span>
              <Select
                aria-label="模型"
                disabled={!data}
                value={choice}
                onValueChange={(next) => {
                  setChoice(next);
                  setEffort(undefined);
                  setError('');
                }}
              >
                <option value="auto">自动按复杂度选择（推荐）</option>
                {localAllowed && <option value="cli_default">跟随本机 CLI 默认</option>}
                {models.map((m) => (
                  <option key={m.id} value={'id:' + m.id}>
                    {m.label && m.label !== m.id ? m.label + ' · ' + m.id : m.id}
                    {wizard && reported?.some((item) => item.id === m.id) ? '（节点实报）' : ''}
                  </option>
                ))}
                <option value="custom">自定义模型 ID…</option>
              </Select>
            </label>
            {!wizard && (
              <label className="field-block">
                <span className="field-label">权限</span>
                <Select aria-label="权限" disabled>
                  <option>按组织与仓库策略执行</option>
                </Select>
              </label>
            )}
            {choice === 'custom' && (
              <label className="field-block">
                <span className="field-label">模型 ID</span>
                <Input
                  aria-label="模型 ID"

                  placeholder={'输入 ' + executorName + ' 模型 ID'}
                  value={customId}
                  maxLength={128}
                  onChange={(e) => setCustomId(e.target.value)}
                />
              </label>
            )}
            {selection === 'explicit' && effort && (
              <label className="field-block">
                <span className="field-label">推理强度</span>
                <Select aria-label="推理强度" value={effort} onValueChange={(next) => setEffort(next as typeof effort)}>
                  {efforts.map((value) => (
                    <option key={value} value={value}>
                      {wizard
                        ? '推理强度：' + { low: '快速', medium: '均衡', high: '高强度', xhigh: '超高' }[value]
                        : { low: '低', medium: '中', high: '高', xhigh: '超高' }[value]}
                    </option>
                  ))}
                </Select>
              </label>
            )}
          </div>
          {data && selection !== 'explicit' && (
            <p className="policy-note" aria-live="polite">
              预计：{executorName} · {strategy}
            </p>
          )}
        </div>
      )}
      {!wizard && billingFields}
    </>
  );
  const cachedSpecs = useMemo(
    () => (wizard && currentSpecs ? () => Promise.resolve(currentSpecs) : loadSpecs),
    [wizard, currentSpecs, loadSpecs],
  );
  const workFields = (
    <>
      <WorkFields
        editor={
          composer ? (
            <WorkComposerMarkdown
              startInEditMode={wizard}
              key={teamId + '/' + repo}
              value={goal}
              change={setGoal}
              knowledge={data?.knowledge ?? []}
              repo={repo}
              loadSpecs={cachedSpecs}
            />
          ) : undefined
        }
        expanded={!!composer}
        title={title}
        goal={goal}
        setTitle={setTitle}
        setGoal={setGoal}
      >
        {!wizard && (
          <p className="field-note">
            {data?.knowledge.length ? '引用知识与工作流：' : '暂无可引用的知识条目'}
            {data?.knowledge.map((g) => (
              <Button
                variant="rimless"
                embedded
                key={g.id}
                type="button"
                className="knowledge-ref-btn"
                onClick={() => insertKnowledge(g.title)}
              >
                「{g.title}」
              </Button>
            ))}
          </p>
        )}
      </WorkFields>
    </>
  );
  const depthFields = (
    <>
      <div className="field-block">
        <span className="field-label">规格层级</span>
        <div className="option-grid-3">
          {specLevels.map((l) => (
            <Choice
              key={l.id}
              icon={l.icon}
              testId={'create-work-level-' + l.id}
              title={l.title}
              selected={level === l.id}
              onClick={
                allowed.includes(l.id)
                  ? () => {
                      setLevelOverride(l.id);
                      setOverride(false);
                    }
                  : undefined
              }
            >
              {allowed.includes(l.id) ? l.description : '当前工作流未启用此层级。'}
            </Choice>
          ))}
        </div>
        <p className="policy-note">
          {activeFlow ? activeFlow.name + ' · v' + activeFlow.version : '自动匹配工作流'} · 可在「知识与工作流 →
          工作流」中配置规格层级。
        </p>
      </div>
      <Button
        variant="rimless"
        embedded
        type="button"
        className="fr-form-toggle"
        aria-expanded={advanced}
        onClick={() => setAdvanced(!advanced)}
      >
        执行设置
        <ChevronDown size={14} />
      </Button>
      {advanced && (
        <div className="two-col-fields">
          <label className="field-block">
            <span className="field-label">自主等级（组织上限 {orgMaxAutonomyLevel}）</span>
            <Input readOnly data-testid="create-work-autonomy" value={autonomyLevel} />
          </label>
          <label className="field-block">
            <span className="field-label">最大重规划次数</span>
            <Input
              type="number"
              required
              min={0}
              max={10}
              step={1}
              value={replans}
              onChange={(e) => setReplans(e.target.value)}
              data-testid="create-work-max-replans"
            />
          </label>
        </div>
      )}
    </>
  );
  function chooseDelivery(value: WorkLaunch['endMode']) {
    if (value === 'clarify_only') {
      setLevelOverride('clarify');
    } else {
      if (clarify) setLevelOverride(allowed.includes('standard') ? 'standard' : 'small');
      setEnd(value);
    }
  }
  const wizardDelivery = (
    <div className="wc-delivery">
      <div className="wc-delivery-options">
        {(
          [
            ['open_pr', '打开 PR 并等待合并', '默认 · 按仓库审批策略合并'],
            ['spec_only', specLabel, specPr ? '规格 PR 合入后结束，不编码' : '人工确认后结束，不开 PR、不编码'],
            ['clarify_only', '仅澄清输出结论', '不产生代码改动'],
          ] as const
        ).map(([value, title, detail]) => {
          const disabled = !data || !allowed.some((l) => (l === 'clarify') === (value === 'clarify_only'));
          return (
            <Button
              variant="rimless"
              embedded
              key={value}
              type="button"
              disabled={disabled}
              title={disabled ? '当前工作流未启用对应规格层级' : detail}
              aria-pressed={(clarify ? 'clarify_only' : end) === value}
              onClick={() => chooseDelivery(value)}
            >
              <strong>{title}</strong>
              {detail}
            </Button>
          );
        })}
      </div>
      <details className="wc-delivery-policy">
        <summary title="展开执行设置">
          <div>
            自主合并等级：
            <strong>
              {autonomyLevel} ·{' '}
              {autonomyLevel === 'L3' ? '按规则评估放行' : autonomyLevel === 'L2' ? '人工确认合并' : '人工审核'}
              （受组织上限约束）
            </strong>
          </div>
          <div>
            CI 失败最大原分支续修次数：
            <strong>
              {clarify
                ? '不涉及代码续修'
                : data?.repairPolicy
                  ? '最多 ' +
                    data.repairPolicy.maxRepairs +
                    ' 次 · ' +
                    (data.repairPolicy.autoRepair ? 'CI 失败自动续修' : '手动触发原分支续修')
                  : '暂未读取续修策略'}
            </strong>
          </div>
        </summary>
        <label>
          最大重规划次数{' '}
          <Input
            type="number"
            required
            min={0}
            max={10}
            step={1}
            value={replans}
            onChange={(e) => setReplans(e.target.value)}
            data-testid="create-work-max-replans"
          />
        </label>
      </details>
    </div>
  );
  const deliveryFields = (
    <>
      {clarify ? (
        <p className="policy-note" data-testid="create-work-clarify-end">
          完成澄清与分级后结束，不生成规格、不开 PR。
        </p>
      ) : (
        <div className="option-grid-3">
          <Choice
            icon={GitPullRequest}
            title="开 PR，等待评审"
            selected={end === 'open_pr'}
            onClick={() => setEnd('open_pr')}
          >
            检查通过后提交评审，按仓库审批策略处理。
          </Choice>
          <Choice icon={GitMerge} title="评审后自动合并">
            合并由审批策略决定，发起工作时不能指定。
          </Choice>
          <Choice
            icon={FileText}
            title="只产出规格"
            selected={end === 'spec_only'}
            onClick={data ? () => setEnd('spec_only') : undefined}
          >
            {data ? '停在「规格」阶段，不执行。' : '需要加载仓库选项。'}
          </Choice>
        </div>
      )}
    </>
  );
  const [showNodes, setShowNodes] = useState(false);
  const confirmation = confirm && (
    <ConfirmDialog
      title={confirm.title}
      confirmLabel={confirm.label}
      onClose={() => setConfirm(undefined)}
      onConfirm={() => {
        confirm.apply();
        setConfirm(undefined);
      }}
    >
      {confirm.text}
    </ConfirmDialog>
  );
  if (composer) {
    const isQuick = composer === 'quick';
    const nodes = data?.nodes ?? [];
    const online = poolNodes.filter((n) => n.online);
    const localNodes = online.filter((n) => n.personal && n.owned && (!nodeId || n.id === nodeId));
    const credentialReady = requiredExecutors.length
      ? requiredExecutors.every((key) =>
          localNodes.some((n) => n.executors?.some((e) => e.executorKey === key && e.personalSubscriptionLoggedIn)),
        )
      : localNodes.length > 0;
    const capacity = online.reduce((sum, n) => sum + Math.max(0, n.capacity - n.active), 0);
    const flowName =
      locked && !saved ? '未记录工作流' : (activeFlow?.name ?? (locked ? '未记录工作流' : '自动匹配工作流'));
    const stages = grouped
      ? assignments.filter((stage) => stage.configured).map((stage) => stage.label + ' ' + stage.executor)
      : [];
    const billing = locked && !saved ? '调用方式未记录' : personal ? '个人订阅' : '团队 API';
    const gates = <GateBadges checks={failed ? null : checks} specFirst={!!activeFlow?.specFirst} />;
    const sourceLabel =
      locked && !saved
        ? '原工作来源'
        : (saved?.reference?.id ??
          (direct
            ? '站内直提'
            : ruleSource
              ? '定时 / Webhook'
              : wizard && kind === 'ticket'
                ? reference
                  ? ticketLabel(reference, repo)
                  : provider + ' · 未选工单'
                : (selectedSource?.label ?? source[1])));
    const resetDraft = () =>
      dirty
        ? setConfirm({ title: '重置草稿', label: '重置', text: '将清空本次修改并恢复默认设置。', apply: reset })
        : reset();
    const blocked =
      busy ||
      (!wizard && goal.length > 4000) ||
      ((!edit || configChanged) && (loading || failed)) ||
      (edit && (!dirty || !title.trim()));
    const notices = (
      <>
        {goal.length > 4000 && <FormError as="div">说明不能超过 4000 字。</FormError>}
        {failed && !locked && (
          <FormError as="div">
            选项加载失败{' '}
            <Button type="button" onClick={reload}>
              重新加载
            </Button>
          </FormError>
        )}
        {(error || previewMessage) && (
          <FormError data-testid="create-work-error" as="div">
            {error || previewMessage}
          </FormError>
        )}
      </>
    );
    const submitButton = (
      <Button
        type="submit"
        size={isQuick ? 'md' : 'sm'}
        variant="primary"
        data-testid={edit ? 'edit-work-submit' : 'create-work-submit'}
        disabled={!!blocked}
      >
        {edit ? (
          '保存修改'
        ) : isQuick ? (
          <>
            发起工作 <span className="wc-shortcut">⌘↵</span>
          </>
        ) : (
          '确认发起工作'
        )}
      </Button>
    );
    const cancel = (
      <Button
        type="button"
        size={isQuick ? 'md' : 'sm'}
        variant={isQuick ? 'default' : 'secondary'}
        disabled={busy}
        onClick={onCancel}
      >
        取消
      </Button>
    );
    const close = (
      <Button
        variant="ghost"
        type="button"
        size="sm"
        iconOnly={isQuick}
        style={isQuick ? { width: 28, height: 28 } : undefined}
        aria-label={edit ? '关闭编辑工作' : '关闭发起工作'}
        onClick={onCancel}
        disabled={busy}
      >
        {isQuick ? <X size={16} aria-hidden="true" /> : '✕'}
      </Button>
    );
    const machineLabel = locked && !saved ? '未记录节点策略' : (machine?.name ?? (nodeId ? '已指定节点' : '自动调度'));
    const lockedSummary = locked ? '配置已锁定' : undefined;
    return (
      <div
        className={['composer-surface composer-' + composer, layoutStyles['surface'], wizardLayout['surface']].join(
          ' ',
        )}
        data-testid="page-create-work"
      >
        <form
          className={['wc-form', creation['form']].join(' ')}
          data-fasrun-form=""
          data-testid={edit ? 'edit-work-form' : 'create-work-form'}
          aria-busy={!!busy}
          onSubmit={submit}
          noValidate={isQuick || wizard}
          onKeyDown={(e) => {
            if (!e.nativeEvent.isComposing && !confirm && (e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              if (!blocked) e.currentTarget.requestSubmit();
            }
          }}
        >
          {quick ? (
            <div className="wc-quick-inner">
              <div className="wc-top">
                <span className="wc-crumb">
                  {orgName} · {teamName}
                </span>
                <Button
                  variant="rimless"
                  embedded
                  type="button"
                  className="wc-link"
                  disabled={busy || loading}
                  onClick={() => quick.expand(compactDraft)}
                >
                  <span>
                    完整配置<span>（关联工单/定时/节点）</span>
                  </span>
                  <svg
                    aria-hidden="true"
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M7 17 17 7M7 7h10v10" />
                  </svg>
                </Button>
                {close}
              </div>
              <div className="wc-quick-body" inert={!!busy} ref={body}>
                <div className="field-frame">
                  {quick.clearRestored && (
                    <div className="wc-restored" role="status">
                      已恢复上次草稿 ·{' '}
                      <Button variant="rimless" embedded type="button" onClick={quick.clearRestored}>
                        清空
                      </Button>
                    </div>
                  )}
                  <div className="wc-copy">
                    <Input
                      variant="embedded"
                      aria-label="标题"
                      data-testid="create-work-title"
                      id="wc-title"
                      name="title"
                      maxLength={500}
                      required
                      value={title}
                      onChange={(e) => {
                        setTitle(e.target.value);
                        if (e.target.value.trim()) setError('');
                      }}
                      placeholder="一句话说清要做什么，例如：修复节点升级后模型未刷新"
                    />
                    <QuickDescription
                      knowledge={data?.knowledge ?? []}
                      specs={loadSpecs ? currentSpecs : []}
                      change={setGoal}
                      value={goal}
                      notice={setError}
                      onOpenChange={setQuickMention}
                    />
                  </div>
                </div>
                <div className="field-frame">
                  <div className="wc-pills">
                    <div className="wc-icon-pill">
                      <Book size={14} aria-hidden="true" />
                      <Select
                        aria-label="仓库"
                        value={repoKey(target)}
                        onValueChange={(key) => {
                          const next = repos.find((r) => repoKey(r) === key);
                          if (next) changeRepo(next);
                        }}
                      >
                        {repos.map((r) => (
                          <option key={repoKey(r)} value={repoKey(r)}>
                            {r.repo}
                            {r === target ? ' @ ' + branch : ''}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <Select
                      aria-label="工作类型"
                      value={workType}
                      onValueChange={(v) => {
                        setWorkType(v as CreateWorkTypeOption);
                        resetWorkflow();
                        setLevelOverride(undefined);
                      }}
                    >
                      {workTypes.map((o) => (
                        <option key={o.value} value={o.value}>
                          类型：{quickWorkType(o.label)}
                        </option>
                      ))}
                    </Select>
                    <Select
                      aria-label="规格层级"
                      value={level}
                      onValueChange={(v) => setLevelOverride(v as WorkLaunch['specLevel'])}
                    >
                      {specLevels.map((o) => (
                        <option key={o.id} value={o.id} disabled={!allowed.includes(o.id)}>
                          深度：{quickLevel(o.id)}
                        </option>
                      ))}
                    </Select>
                    <div className="wc-icon-pill">
                      {personal ? <KeyRound size={14} aria-hidden="true" /> : <Plug size={14} aria-hidden="true" />}
                      <Select
                        aria-label="调用方式"
                        value={callMode}
                        onValueChange={(v) => selectMode(v as ModelCallMode)}
                      >
                        <option disabled={!!hasPersonal && !hasTeam} value="team_api">
                          团队 API
                        </option>
                        <option disabled={!personalAvailable} value="personal_subscription">
                          个人订阅
                        </option>
                      </Select>
                    </div>
                  </div>
                </div>
                {flows?.length ? flowSelection : null}
                <QuickRoute
                  key={teamId + '/' + repo}
                  repo={repo}
                  load={loadRequiredChecks}
                  stages={stages}
                  disabled={loading || failed || quickMention}
                  typeLabel={quickWorkType(workTypes.find((o) => o.value === workType)?.label ?? workType)}
                  depth={quickLevel(level)}
                  fallback={routing.fallbackUsed ? routing.reason : undefined}
                  specFirst={!!activeFlow?.specFirst}
                >
                  {loading ? (
                    '正在加载仓库选项…'
                  ) : (
                    <>
                      <Zap size={14} strokeWidth={2.2} aria-hidden="true" />
                      <span>
                        {process ? '已选择' : '自动匹配'}「<b>{flowName}</b>」·{' '}
                        {stages.length ? stages.slice(0, 3).join(' → ') : executorName + ' ' + estimate}
                      </span>
                      {stages.length > 3 && <b className="wc-more">+{stages.length - 3}</b>}
                      <span className="wc-dispatch">· 自动调度节点</span>
                      <b className="wc-online" data-offline={!online.length}>
                        ({online.length}/{nodes.length} 在线)
                      </b>
                    </>
                  )}
                </QuickRoute>
                {data && !online.length && (
                  <div className="wc-warning" role="status">
                    当前无在线节点，提交后将进入排队
                  </div>
                )}
                {data && preferredMode === 'personal_subscription' && !personal && (
                  <div className="wc-warning" role="status">
                    当前仓库没有可用的个人订阅节点，已切换至团队 API，费用计入团队预算。
                  </div>
                )}
                {researchSection}
                {notices}
              </div>
              <div className="wc-actions">
                <label>
                  <Checkbox labelled checked={quick.keepOpen} onChange={quick.toggle} />{' '}
                  <span>提交后继续发起下一条</span>
                </label>
                {cancel}
                {submitButton}
              </div>
            </div>
          ) : (
            <div className="wc-edit-frame">
              {edit ? (
                <div>
                  <div className="wc-top">
                    <strong className="wc-edit-label">编辑工作</strong>
                    <code>{edit.workKey}</code>
                    <span className="wc-crumb">
                      {edit.executing && <ExecutionSpinner inline />}
                      {edit.stateLabel}
                    </span>
                    <code>{repo}</code>
                    {close}
                  </div>
                  <div className="wc-lock">
                    {locked
                      ? '执行配置已锁定，仅可修改标题与说明。保存后写入审计。'
                      : edit.stage === 'drafted'
                        ? '规格已起草，来源、仓库与规格层级已锁定。'
                        : '来源与目标仓库已锁定，执行节点、工作内容、工作流与交付策略仍可调整。'}
                  </div>
                </div>
              ) : (
                <div className="wc-page-title">
                  <Button variant="rimless" embedded type="button" onClick={onCancel}>
                    <ArrowLeft size={14} aria-hidden /> 返回我的工作
                  </Button>
                  <PageHeader.Title>新建工作</PageHeader.Title>
                </div>
              )}
              {wizard && carried && (
                <div className="wc-carried" role="status">
                  已带入草稿 ·{' '}
                  <Button variant="rimless" embedded type="button" onClick={resetDraft}>
                    重置
                  </Button>
                </div>
              )}
              <div className="wc-scroll" ref={body} inert={!!busy}>
                <div className="wc-columns">
                  <div className="wc-steps">
                    <ComposerStep index={1} summary={sourceLabel} locked={!!edit}>
                      {edit ? <p>来源已锁定 · {sourceLabel}</p> : sourceFields}
                    </ComposerStep>
                    <ComposerStep
                      index={2}
                      summary={
                        location +
                        ' · ' +
                        machineLabel +
                        (wizard && !nodeId && data ? ' (' + online.length + '/' + nodes.length + ')' : '')
                      }
                      locked={locked}
                    >
                      {locked ? (
                        <p>
                          {location} · {machineLabel}
                        </p>
                      ) : (
                        <>
                          {repoFields}
                          <div className="wc-gates">
                            <span>Fasfile 门禁：</span>
                            {gates}
                          </div>
                          {wizard ? (
                            <ComposerNodes
                              key={repoKey(target)}
                              nodes={nodes}
                              selected={machine}
                              scope={poolScope}
                              change={changeScope}
                              personal={personal}
                              choose={chooseMachine}
                              load={loadMachineDetails}
                              required={requiredExecutors}
                            />
                          ) : (
                            <>
                              {' '}
                              <div className="wc-stats">
                                执行机器与调度模式{' '}
                                <span>
                                  {online.length}/{nodes.length} 在线 · {capacity} 空闲槽位
                                </span>
                              </div>
                              <div className="two-col-fields">
                                <Choice
                                  icon={Settings}
                                  selected={!nodeId}
                                  title="自动调度（推荐）"
                                  onClick={() => {
                                    chooseMachine();
                                    setShowNodes(false);
                                  }}
                                >
                                  按团队策略与实时负载自动路由至健康节点。
                                </Choice>
                                <Choice
                                  icon={Server}
                                  selected={!!nodeId}
                                  title="指定执行节点"
                                  onClick={() => setShowNodes(!showNodes)}
                                >
                                  {machine?.name ?? '查看 ' + nodes.length + ' 台节点'}
                                </Choice>
                              </div>
                              {showNodes && nodeFields}
                              {!nodeId && <PoolScope scope={poolScope} change={changeScope} personal={personal} />}
                            </>
                          )}
                        </>
                      )}
                    </ComposerStep>
                    <ComposerStep
                      index={3}
                      summary={
                        locked
                          ? '标题与说明可改 · 记审计'
                          : wizard
                            ? shortTypes[workType] +
                              ' · ' +
                              quickLevel(level) +
                              ' · ' +
                              references.filter((r) => selectedToken(r.token)).length +
                              ' 项引用'
                            : workTypes.find((o) => o.value === workType)?.label + ' · ' + levelSummary
                      }
                    >
                      {workFields}
                      {locked ? (
                        <div className="two-col-fields" role="group" aria-label="工作类型与规格层级已锁定">
                          <div className="wc-readonly">
                            工作类型
                            <span>
                              {seed?.workType ? workTypes.find((o) => o.value === workType)?.label : '未记录'}
                            </span>
                          </div>
                          <div className="wc-readonly">
                            规格层级<span>{saved ? levelSummary : '未记录'}</span>
                          </div>
                        </div>
                      ) : wizard ? (
                        wizardContext
                      ) : (
                        <>
                          {typeField}
                          {edit?.stage === 'drafted' ? <p>已起草 · {levelSummary}</p> : depthFields}
                        </>
                      )}
                    </ComposerStep>
                    <ComposerStep index={4} summary={flowName + ' · ' + billing} locked={locked}>
                      {locked ? (
                        <p>
                          {lockedSummary} · {billing}
                        </p>
                      ) : (
                        <>
                          {flowField}
                          {executionFields}
                          {researchSection}
                        </>
                      )}
                    </ComposerStep>
                    <ComposerStep index={5} summary={locked && !saved ? '交付方式未记录' : endLabel} locked={locked}>
                      {locked ? <p>{saved ? endLabel : '交付方式未记录'}</p> : wizard ? wizardDelivery : deliveryFields}
                    </ComposerStep>
                  </div>
                  {locked && !saved ? (
                    <aside className="wc-summary">
                      <section>工作配置已锁定，原发起配置不可用。</section>
                    </aside>
                  ) : (
                    <ComposerSummary
                      editing={!!edit}
                      branch={branch}
                      selectedNode={nodeId ? (machine?.online ?? false) : undefined}
                      specFirst={specPr}
                      teamApiWarning={teamApiWarning}
                      teamId={teamId}
                      loadBudget={personal ? undefined : loadBudget}
                      personal={personal}
                      credentialReady={credentialReady}
                      flow={activeFlow}
                      gates={gates}
                      flowName={flowName}
                      level={level}
                      end={endLabel}
                      includeCode={!clarify && end === 'open_pr'}
                      machine={pool === 'team' ? '仅团队共享节点' : pool === 'personal' ? '优先我的机器' : machineLabel}
                      online={online.length}
                      total={poolNodes.length}
                      capacity={capacity}
                      strategy={
                        locked
                          ? billing
                          : personal
                            ? '本机订阅，不计入团队预算'
                            : !single
                              ? (activeFlow?.stepExecutors?.code_execute?.modelId ??
                                (activeFlow?.stepExecutors?.code_execute?.executor &&
                                activeFlow.stepExecutors.code_execute.executor !== 'auto'
                                  ? workExecutorNames[activeFlow.stepExecutors.code_execute.executor] +
                                    ' · 按工作流分工'
                                  : executorName + ' ' + estimate + ' · 失败自动升档'))
                              : selection === 'explicit'
                                ? model
                                : executorName + ' · ' + strategy
                      }
                      single={single}
                      executor={
                        executor === 'auto'
                          ? wizard
                            ? '自动'
                            : '团队策略'
                          : wizard && executor === 'agy'
                            ? 'AGY'
                            : executorName
                      }
                    >
                      {!edit && (
                        <>
                          {notices}
                          <div className="wc-actions">
                            <Button type="button" size="sm" variant="secondary" onClick={resetDraft}>
                              重置草稿
                            </Button>
                            {submitButton}
                          </div>
                        </>
                      )}
                    </ComposerSummary>
                  )}
                </div>
              </div>
              {edit && (
                <div className="wc-actions">
                  <span>{dirty ? '已修改 · ' + changed.join('、') : '暂无未保存修改'}</span>
                  {notices}
                  {cancel}
                  {submitButton}
                </div>
              )}
            </div>
          )}
        </form>
        {confirmation}
      </div>
    );
  }
  return (
    <>
      <form
        data-testid="create-work-form"
        className={['fr-drawer-form wc-form', creation['form']].join(' ')}
        data-fasrun-form=""
        onSubmit={submit}
        aria-busy={!!busy}
      >
        <div className="fr-form-body" data-testid="page-create-work" ref={body} inert={!!busy}>
          <Step
            step={1}
            title="从哪来"
            hint="工单还是入口?"
            summary={
              kind === 'ticket'
                ? reference
                  ? '工单 ' + reference.label
                  : query.trim()
                    ? '工单 ' + query.trim()
                    : '未关联工单'
                : sourceDetails[kind].summary
            }
          >
            {sourceFields}
          </Step>{' '}
          <Step step={2} title="在哪执行" hint="仓库与执行机器" summary={location + ' · ' + machineName}>
            {repoFields}
            <div className="two-col-fields">
              {typeField}
              {flowField}
            </div>
            {nodeFields}
          </Step>{' '}
          <Step
            step={3}
            title="由谁执行"
            hint="执行器与权限"
            summary={
              (!single ? '按工作流分工' : executor === 'auto' ? '自动' : executorName) +
              ' · ' +
              (personal ? '个人订阅' : '团队 API')
            }
          >
            {executionFields}
            {researchSection}
          </Step>{' '}
          <Step step={4} title="做什么" hint="标题、描述与规格层级" summary={levelSummary}>
            {workFields}
            {depthFields}
          </Step>{' '}
          <Step step={5} title="结束方式" hint="执行完成后怎么收尾" summary={endLabel}>
            {deliveryFields}
          </Step>{' '}
        </div>
        {error && (
          <FormError data-testid="create-work-error" as="div">
            {error}
          </FormError>
        )}
        <footer className="fr-form-footer">
          <div className="footer-summary">
            <span className="wc-pill" title={location}>
              {location}
            </span>
            <span>
              {machineName} · {levelSummary} · {endLabel}
            </span>
          </div>
          <div className="footer-actions">
            <Button
              variant="rimless"
              embedded
              type="button"
              className="wc-reset"
              disabled={busy}
              onClick={() =>
                dirty
                  ? setConfirm({
                      title: '重置发起信息',
                      text: '将清空本次修改，恢复初始标题与仓库默认设置。',
                      label: '重置',
                      apply: reset,
                    })
                  : reset()
              }
            >
              重置
            </Button>
            <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={onCancel}>
              取消
            </Button>
            <Button
              size="sm"
              type="submit"
              variant="primary"
              data-testid="create-work-submit"
              disabled={!!busy || loading || failed}
            >
              <Plus size={14} aria-hidden />
              发起工作
            </Button>
          </div>
        </footer>
      </form>
      {confirmation}{' '}
    </>
  );
}
