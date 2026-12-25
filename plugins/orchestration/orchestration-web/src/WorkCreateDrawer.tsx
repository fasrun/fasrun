import { matchWorkflowTemplate, workflowSummary } from '@fasrun/plugin-knowledge-common';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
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
import {
  Button,
  Select,
  ConfirmDialog,
  FileText,
  MessageSquare,
  Calendar,
  Plug,
  Search,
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
import type { CreateWorkPageProps, CreateWorkTypeOption, CreateWorkRepoOption } from './CreateWorkPage.js';
import type { ModelCallMode } from './types.js';
import { workCreateStyles } from './work-create-styles.js';

type Props = CreateWorkPageProps & { workTypes: readonly { value: CreateWorkTypeOption; label: string }[] };
type Reference = WorkCreateOptions['references'][number];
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
function sourceText(r: Reference) {
  return r.kind === 'chat' ? '来自 Fasrun 对话 · ' + r.title : r.label;
}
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
    <button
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
    </button>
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
            <button type="button" aria-label="上一台执行机器" disabled={!prev} onClick={() => move(-1)}>
              <ChevronLeft size={14} />
            </button>
            <button type="button" aria-label="下一台执行机器" disabled={!next} onClick={() => move(1)}>
              <ChevronRight size={14} />
            </button>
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

function useCatalog(load: Props['loadOptions'], teamId: string, repo: string) {
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: WorkCreateOptions }>();
  const key = JSON.stringify([teamId, repo, attempt]);
  useEffect(() => {
    if (!load) return;
    setResult(undefined);
    const controller = new AbortController();
    void load(teamId, repo, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ key, data });
      },
      () => {
        if (!controller.signal.aborted) setResult({ key });
      },
    );
    return () => controller.abort();
  }, [load, key, repo, teamId]);
  const ready = result?.key === key;
  return {
    loading: !!load && !ready,
    failed: ready && !result?.data,
    data: ready ? result?.data : undefined,
    reload: () => retry((n) => n + 1),
  };
}

function WorkFields({
  title,
  goal,
  setTitle,
  setGoal,
  children,
}: {
  title: string;
  goal: string;
  setTitle: (v: string) => void;
  setGoal: (v: string) => void;
  children?: ReactNode;
}) {
  return (
    <>
      <label className="field-block">
        <span className="field-label">标题</span>
        <input
          id="wc-title"
          name="title"
          className="field-input"
          data-testid="create-work-title"
          required
          maxLength={500}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="用一句话说清目标，如：结算单增加多币种展示"
        />
      </label>
      <div className="field-block">
        <label className="field-label" htmlFor="wc-goal">
          描述
        </label>
        <textarea
          className="field-input"
          id="wc-goal"
          name="goal"
          data-testid="create-work-goal"
          maxLength={4000}
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          placeholder="补充验收口径、边界条件或参考规范..."
        />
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
      <style>{workCreateStyles}</style>
      <form
        data-testid="edit-work-form"
        className="fr-drawer-form wc-form"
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
            {goal.length > 4000 && <p role="alert">说明不能超过 4000 字。</p>}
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
  return props.edit ? <EditWorkForm {...props} edit={props.edit} /> : <NewWorkForm {...props} />;
}

function NewWorkForm({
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
  loadOptions,
  processOptions,
}: Props) {
  const initial = repos.find((r) => r.teamId === defaultTeamId) ?? repos[0]!;
  const [target, setTarget] = useState(initial);
  const { repo, defaultAutonomyLevel: autonomyLevel } = target;
  const teamId = target.teamId ?? defaultTeamId ?? teams[0]?.teamId ?? '';
  const teamName = teams.find((t) => t.teamId === teamId)?.teamName ?? '';
  const { data, loading, failed, reload } = useCatalog(loadOptions, teamId, repo);
  const [kind, setKind] = useState<Reference['kind']>('ticket');
  const [reference, setReference] = useState<Reference>();
  const [query, setQuery] = useState('');
  const [title, setTitle] = useState(initialTitle.slice(0, 500));
  const [goal, setGoal] = useState('');
  const [workType, setWorkType] = useState<CreateWorkTypeOption>('feature');
  const [process, setProcess] = useState('');
  const [levelOverride, setLevelOverride] = useState<WorkLaunch['specLevel']>();
  const catalog = data?.processes;
  const [override, setOverride] = useState(false);
  const routed = catalog?.items.some((item) => item.conditions !== undefined);
  const routeAt = (specLevel: WorkLaunch['specLevel']) =>
    matchWorkflowTemplate(catalog?.items ?? [], {
      workType,
      specLevel,
      source: reference?.kind ?? 'workbench',
      repoFallbackWorkflowId: catalog?.repoFallbackWorkflowId ?? catalog?.defaultId ?? null,
    });
  // Preview the same level that will be sent, including a non-standard default from a fallback.
  const initialRoute = routeAt(levelOverride ?? 'standard');
  const automaticLevel = levelOverride ?? initialRoute.matched?.defaultLevel ?? 'standard';
  const routing = levelOverride || automaticLevel === 'standard' ? initialRoute : routeAt(automaticLevel);
  const defaultProcessId = routed
    ? (routing.matched?.id ?? '')
    : catalog
      ? (catalog.defaultId ?? '')
      : target.defaultProcessKey;
  const processId = process || defaultProcessId;
  const activeFlow = catalog?.items.find((item) => item.id === processId);
  const grouped = !!activeFlow?.stepExecutors && Object.keys(activeFlow.stepExecutors).length > 0;
  const single = !grouped || override;
  const applicable =
    catalog?.items.filter((item) => !item.applicableWorkTypes?.length || item.applicableWorkTypes.includes(workType)) ??
    [];
  const allowed: readonly WorkLaunch['specLevel'][] =
    routed && !process
      ? [...new Set(applicable.flatMap((item) => item.allowed))]
      : (activeFlow?.allowed ?? ['standard']);
  const defaultLevel = routed && !process ? automaticLevel : (activeFlow?.defaultLevel ?? 'standard');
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

  const [replans, setReplans] = useState('2');
  const [callMode, setCallMode] = useState<ModelCallMode>('team_api');
  const [end, setEnd] = useState<WorkLaunch['endMode']>('open_pr');
  const [advanced, setAdvanced] = useState(false);
  const [confirm, setConfirm] = useState<{ title: string; label: string; text: string; apply: () => void }>();
  const [error, setError] = useState('');
  const body = useRef<HTMLDivElement>(null);
  const submitting = useRef(false);

  const personal = callMode === 'personal_subscription';
  const [nodeId, setNodeId] = useState<string | null>(null);
  const [executor, setExecutor] = useState<WorkExecutor | 'auto'>('auto');

  const [choice, setChoice] = useState('auto');
  const [customId, setCustomId] = useState('');
  const [chosenEffort, setEffort] = useState<WorkEffort>();
  const activeExecutor = executor === 'auto' ? (data?.executorKey ?? 'codex') : executor;
  const executorName = workExecutorNames[activeExecutor];
  const restricted = data?.modelRestricted ?? !!data?.allowedModels?.length;
  const preview = data?.modelPreviews?.[activeExecutor];
  const fixedModel = preview?.fixed ?? (activeExecutor === data?.executorKey ? data.fixedModel : undefined);
  const localAllowed = personal && !restricted && !fixedModel;
  function modelsFor(id: string | null, subscription: boolean): WorkModel[] {
    const nodes = data?.nodes ?? [];
    const catalog = eligibleModels(nodes, activeExecutor, id, subscription);
    const suggestions =
      eligibleModels(nodes, activeExecutor, null) === undefined ? data?.modelsByExecutor?.[activeExecutor] : [];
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
  const predicted = eligibleModels(data?.nodes ?? [], activeExecutor, nodeId, personal)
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
    if (executor !== 'auto' && executorUnavailable(data?.nodes ?? [], id, executor, mode === 'personal_subscription')) {
      chooseExecutor('auto');
    }
  }
  const machine = data?.nodes.find((n) => n.id === nodeId);
  const machineName = machine?.name ?? '自动调度';
  const personalAvailable = machine ? machine.personal : data?.nodes.some((n) => n.personal);
  function chooseMachine(n?: Machine) {
    const mode = !n ? callMode : personal && !n.personal ? 'team_api' : !n.teamApi ? 'personal_subscription' : callMode;
    const apply = () => {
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

  const branch = data?.branch || '默认分支';
  const location = repo + '@' + branch;
  const endLabel = clarify ? '澄清分级后结束' : end === 'spec_only' ? '只产出规格' : '开 PR，等待评审';
  const candidates = data?.references.filter((r) => r.kind === kind) ?? [];
  const matches = candidates.filter((r) =>
    (sourceText(r) + ' ' + r.title + ' ' + r.id).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const suggestions = kind === 'ticket' && !matches.length ? candidates : matches;
  const source = sources.find((s) => s[0] === kind)!;
  const dirty = !!(
    reference ||
    query ||
    title !== initialTitle.slice(0, 500) ||
    goal ||
    kind !== 'ticket' ||
    repoKey(initial) !== repoKey(target) ||
    executor !== 'auto' ||
    selection !== 'auto' ||
    workType !== 'feature' ||
    override ||
    !!process ||
    (routed ? levelOverride !== undefined : level !== defaultLevel) ||
    replans !== '2' ||
    nodeId ||
    personal ||
    end !== 'open_pr'
  );
  useEffect(() => {
    onDraftChange?.(dirty);
  }, [dirty, onDraftChange]);
  function reset() {
    setNodeId(null);
    setExecutor('auto');
    resetModel();
    setTarget(initial);
    setKind('ticket');
    setReference(undefined);
    setQuery('');
    setTitle(initialTitle.slice(0, 500));
    setGoal('');
    setWorkType('feature');
    resetWorkflow();
    setLevelOverride(undefined);
    setReplans('2');
    setCallMode('team_api');
    setEnd('open_pr');
    setAdvanced(false);
    setError('');
    body.current?.scrollTo?.(0, 0);
  }
  function changeRepo(next: CreateWorkRepoOption, ref?: Reference) {
    const changed = repoKey(target) !== repoKey(next);
    const billing = changed && personal;
    const overwrite = ref?.kind === 'ticket' && (!!title.trim() || !!goal.trim());
    const apply = () => {
      if (changed) {
        setNodeId(null);
        setExecutor('auto');
        resetModel();
        setTarget(next);
        setLevelOverride(undefined);
        setCallMode('team_api');
      }
      resetWorkflow();
      setReference(ref);
      setQuery(ref?.label ?? '');
      setError('');
      if (ref?.kind === 'ticket') {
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
  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || submitting.current || loading || failed || confirm) return;
    if (!title.trim()) {
      setError('请填写工作标题。');
      body.current?.querySelector<HTMLInputElement>('#wc-title')?.focus();
      return;
    }
    if (!repos.some((r) => repoKey(r) === repoKey(target)) || !teamName) {
      setError('当前仓库已不可用，请重新选择。');
      return;
    }
    if (autonomyLevel > orgMaxAutonomyLevel) {
      setError('仓库自主等级超过组织上限，请先更新仓库设置。');
      return;
    }
    if (single && executor !== 'auto') {
      const reason = executorUnavailable(data?.nodes ?? [], nodeId, executor, personal);
      if (reason) return setError(reason);
    }
    if (personal && !personalAvailable) {
      setError('个人订阅节点不可用，请重新加载或明确选择团队 API。');
      return;
    }
    if (reference && !data?.references.some((r) => r.kind === kind && r.id === reference.id && r.repo === repo)) {
      setError('关联来源已失效，请重新选择。');
      return;
    }
    if (!reference && (query.trim() || kind !== 'ticket')) {
      setError('请选择已授权来源，或切回工单并清空检索内容以直接发起。');
      return;
    }
    if (nodeId && (!machine?.online || !(personal ? machine.personal : machine.teamApi))) {
      setError('所选执行节点已不可用，请重新选择或切换到自动调度。');
      return;
    }
    if (
      (activeFlow && !activeFlow.allowed.includes(level)) ||
      !allowed.includes(level) ||
      (catalog && processId && !activeFlow)
    ) {
      setError('工作流或规格层级已更新，请重新选择。');
      return;
    }
    if (!data && end !== 'open_pr') {
      setError('请先加载仓库选项。');
      return;
    }
    if (!replans || !Number.isInteger(Number(replans)) || Number(replans) < 0 || Number(replans) > 10) {
      setError('重规划次数应为 0 到 10 的整数。');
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
      setError('请输入与当前执行器匹配且符合白名单的模型 ID。');
      return;
    }
    // Coalesce synchronous submissions. The host owns the in-flight lock and
    // may batch its busy updates if the request fails immediately.
    submitting.current = true;
    queueMicrotask(() => {
      submitting.current = false;
    });
    onSubmit({
      teamId,
      teamName,
      repo,
      title: title.trim(),
      goal: goal.trim(),
      workType,
      processTemplateKey: routed ? process : processId,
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
              ...(reference ? { reference: { kind, id: reference.id } } : {}),
              ...(data.branch ? { branch: data.branch } : {}),
              placement: nodeId ? { nodeId } : 'auto',
              executor: single ? executor : 'auto',
              ...(grouped && override ? { overrideWorkflowExecutors: true } : {}),
              permission: 'policy',
              specLevel: level,
              endMode: clarify ? 'clarify_only' : end,
            },
          }
        : {}),
    });
  }
  return (
    <>
      <style>{workCreateStyles}</style>
      <form
        data-testid="create-work-form"
        className="fr-drawer-form wc-form"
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
            <div className="seg-bar" role="group" aria-label="来源">
              {sources.map(([value, label, Icon]) => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={kind === value}
                  className={'seg-tab' + (kind === value ? ' active' : '')}
                  onClick={() => {
                    if (kind !== value) {
                      setKind(value);
                      setQuery('');
                      const choices = data?.references.filter((r) => r.kind === value) ?? [];
                      setReference(value !== 'ticket' && choices.length === 1 ? choices[0] : undefined);
                      setError('');
                    }
                  }}
                >
                  <Icon size={14} aria-hidden />
                  {label}
                </button>
              ))}
            </div>
            <div className="field-block">
              <label className="field-label" htmlFor="wc-source">
                {source[3]}
              </label>
              <div className={kind === 'ticket' ? 'search-field-wrap' : 'wc-origin ' + kind}>
                {kind === 'ticket' && <Search size={15} aria-hidden />}
                <input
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
                    <button
                      type="button"
                      className="mini-chip"
                      onClick={() => {
                        body.current?.querySelector<HTMLInputElement>('#wc-source')?.focus();
                        reload();
                      }}
                    >
                      重新加载
                    </button>
                  </>
                ) : reference && kind === 'ticket' ? (
                  <>
                    <span>{reference.title}</span>
                    <button
                      type="button"
                      className="mini-chip"
                      onClick={() => {
                        setReference(undefined);
                        setQuery('');
                      }}
                    >
                      取消关联
                    </button>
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
                          <button
                            type="button"
                            key={r.id}
                            className="mini-chip"
                            title={r.title}
                            onClick={() => {
                              const next = repos.find((x) => x.repo === r.repo && x.teamId === teamId);
                              if (next) changeRepo(next, r);
                              else setError('来源对应仓库不可用。');
                            }}
                          >
                            {r.label}
                          </button>
                        ))}
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>
          </Step>
          <Step step={2} title="在哪执行" hint="仓库与执行机器" summary={location + ' · ' + machineName}>
            <div className="two-col-fields">
              <label className="field-block">
                <span className="field-label">仓库</span>
                <Select
                  aria-label="仓库"
                  data-testid="create-work-repo"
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
                  基于分支
                </span>
                <Select aria-label="基于分支" disabled value={branch}>
                  <option value={branch}>{loading ? '加载中…' : branch}</option>
                </Select>
              </label>
            </div>
            <div className="two-col-fields">
              {' '}
              <label className="field-block">
                <span className="field-label">工作类型</span>
                <Select
                  aria-label="工作类型"
                  data-testid="create-work-type"
                  value={workType}
                  onValueChange={(v) => {
                    setWorkType(v as CreateWorkTypeOption);
                    resetWorkflow();
                    setLevelOverride(undefined);
                  }}
                >
                  {workTypes.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </Select>
              </label>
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
                      setLevelOverride(undefined);
                      setError('');
                    }
                  }}
                >
                  {flows?.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label}
                    </option>
                  ))}
                </Select>
              </label>
            </div>
            {routed && !process && (
              <p className="policy-note" role="status">
                自动匹配工作流：{routing.matched?.name ?? '—'} · {routing.reason}
              </p>
            )}
            <MachineChoices
              key={repoKey(target)}
              nodes={data?.nodes ?? []}
              selectedId={nodeId}
              choose={chooseMachine}
            />
          </Step>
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
            {grouped && (
              <div className="field-block" data-testid="workflow-stages">
                <div className="policy-note">
                  按工作流「{activeFlow.name}」阶段分工执行
                  <br />
                  {workflowSummary(activeFlow.stepExecutors, ' → ')}
                  <br />
                  <a href="/knowledge">前往知识与工作流调整</a>
                </div>
                <label>
                  <input
                    type="checkbox"
                    checked={override}
                    onChange={(event) => setOverride(event.currentTarget.checked)}
                  />{' '}
                  仅本次改用单一执行器
                </label>
              </div>
            )}
            {single && (
              <>
                <div className="seg-bar" role="group" aria-label="执行器">
                  {(['claude-code', 'codex', 'agy', 'auto'] as const).map((key) => {
                    const reason =
                      key === 'auto' ? undefined : executorUnavailable(data?.nodes ?? [], nodeId, key, personal);
                    return (
                      <button
                        type="button"
                        key={key}
                        className={
                          'seg-tab' + (executor === key ? ' active' : '') + (key === 'auto' ? ' dark-text' : '')
                        }
                        aria-pressed={executor === key}
                        disabled={!!reason}
                        title={reason}
                        onClick={() => chooseExecutor(key)}
                      >
                        {key === 'auto' ? (
                          <Settings size={14} />
                        ) : (
                          <ProviderLogo
                            platform={key === 'agy' ? 'google-antigravity' : key}
                            size={{ 'claude-code': 17, codex: 15, agy: 21 }[key]}
                          />
                        )}
                        {key === 'auto' ? '按团队策略自动选择' : workExecutorNames[key]}
                      </button>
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
                        </option>
                      ))}
                      <option value="custom">自定义模型 ID…</option>
                    </Select>
                  </label>
                  <label className="field-block">
                    <span className="field-label">权限</span>
                    <Select aria-label="权限" disabled>
                      <option>按组织与仓库策略执行</option>
                    </Select>
                  </label>
                  {choice === 'custom' && (
                    <label className="field-block">
                      <span className="field-label">模型 ID</span>
                      <input
                        aria-label="模型 ID"
                        className="field-input"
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
                      <Select
                        aria-label="推理强度"
                        value={effort}
                        onValueChange={(next) => setEffort(next as typeof effort)}
                      >
                        {efforts.map((value) => (
                          <option key={value} value={value}>
                            {{ low: '低', medium: '中', high: '高', xhigh: '超高' }[value]}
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
              </>
            )}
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
                    ? '仅用于你发起的工作，凭据保留在自己的机器上，不计入团队预算。'
                    : machine
                      ? '所选节点不支持使用你的个人订阅。'
                      : '暂无在线且支持个人订阅的自有节点。'}
                </Choice>
                <Choice
                  testId="create-work-callmode-team"
                  icon={Plug}
                  title="团队 API"
                  selected={!personal}
                  onClick={machine && !machine.teamApi ? undefined : () => selectMode('team_api')}
                >
                  经模型网关调用，计入团队预算。执行器只拿短时令牌。
                </Choice>
              </div>
            </div>
          </Step>
          <Step step={4} title="做什么" hint="标题、描述与规格层级" summary={levelSummary}>
            <WorkFields title={title} goal={goal} setTitle={setTitle} setGoal={setGoal}>
              <p className="field-note">
                {data?.knowledge.length ? '引用知识与工作流：' : '暂无可引用的知识条目'}
                {data?.knowledge.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    className="knowledge-ref-btn"
                    onClick={() => insertKnowledge(g.title)}
                  >
                    「{g.title}」
                  </button>
                ))}
              </p>
            </WorkFields>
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
            <button
              type="button"
              className="fr-form-toggle"
              aria-expanded={advanced}
              onClick={() => setAdvanced(!advanced)}
            >
              执行设置
              <ChevronDown size={14} />
            </button>
            {advanced && (
              <div className="two-col-fields">
                <label className="field-block">
                  <span className="field-label">自主等级（组织上限 {orgMaxAutonomyLevel}）</span>
                  <input className="field-input" readOnly data-testid="create-work-autonomy" value={autonomyLevel} />
                </label>
                <label className="field-block">
                  <span className="field-label">最大重规划次数</span>
                  <input
                    className="field-input"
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
          </Step>
          <Step step={5} title="结束方式" hint="执行完成后怎么收尾" summary={endLabel}>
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
          </Step>
        </div>
        {error && (
          <div role="alert" data-testid="create-work-error">
            {error}
          </div>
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
            <button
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
            </button>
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
      {confirm && (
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
      )}
    </>
  );
}
