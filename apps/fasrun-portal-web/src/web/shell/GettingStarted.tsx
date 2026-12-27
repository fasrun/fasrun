import type { MemberOptions } from '@fasrun/plugin-identity-common';
import { LanguageSwitch } from './PortalLanguage.js';
import { Button, Check, X } from '@fasrun/ui';
import { useState, useEffect, useRef, useCallback } from 'react';
import { profileApi, platformApi } from '../api/portal-api.js';
type Progress = NonNullable<MemberOptions['onboarding']>;
type Mode = 'mini' | 'guide' | 'welcome' | null;
type Step = [string, string, string, string];
const flows: Record<string, Step[]> = {
  platform_admin: [
    ['org', '核查组织与 SSO', '/admin/platform/orgs', '确认组织与单点登录配置。'],
    ['mail', '配置平台发信并实测', '/admin/platform/settings', '选择 SMTP 或 HTTP 邮件网关，保存后发送测试邮件。'],
    ['backup', '核验备份演练', '/admin/platform/backups', '检查最近一次恢复演练的时间和结果。'],
    ['version', '核查节点兼容策略', '/admin/platform/releases', '检查最低兼容版本和受影响的节点。'],
  ],
  org_admin: [
    ['repo', '连接仓库', '/repos', '通过连接器接入开发仓库。'],
    ['online', '接入在线节点', '/machines', '确认至少一个节点在线。'],
    ['budget', '设定工作流与预算护栏', '/admin/budgets', '核对知识与工作流中的默认规则，并设置预算。'],
    ['invite', '邀请成员并发起首个工作', '/admin/members', '添加团队成员后，在工作台发起首项工作。'],
  ],
  team_lead: [
    ['spec', '确认 Fasfile 规格基线', '/specs', '核对主干现行规格与项目约束。'],
    ['online', '绑定团队节点', '/machines', '确保团队可以调度在线节点。'],
    ['review', '核对评审与合并规则', '/knowledge', '查看团队工作流的评审步骤和合并门禁。'],
    ['first', '处理首条待办或发起工作', '/todos', '检查收件箱的待处理项目。'],
  ],
  member: [
    ['notice', '配置个人通知偏好', '/settings', '选择邮件语言、投递频率与静默时段。'],
    ['local', '接入本机节点（可选）', '/machines', '使用一次性令牌接入自己的开发机器。'],
    ['mine', '发起首个工作', '/works/new', '按 ⌘J 打开助手，或使用快捷发起弹窗。'],
    ['inbox', '体验 ⌘K 与收件箱', '/todos', '用全局搜索打开工作，查看需要处理的待办。'],
  ],
};
const blank: Progress = { welcomedAt: null, dismissed: false, completedStepIds: [], skippedStepIds: [] };
export function useGuideFacts(guideScope: string) {
  const [observed, setObserved] = useState({ scope: guideScope, facts: '' });
  const facts = observed.scope === guideScope ? observed.facts : '';
  const onHomeReady = useCallback(
    (next: string) => {
      setObserved((prev) => ({
        scope: guideScope,
        facts: [...new Set([...(prev.scope === guideScope ? prev.facts.split(',') : []), ...next.split(',')])]
          .filter(Boolean)
          .join(','),
      }));
    },
    [guideScope],
  );
  useEffect(
    () => setObserved((prev) => (prev.scope === guideScope ? prev : { scope: guideScope, facts: '' })),
    [guideScope],
  );
  return { facts, onHomeReady };
}
export function useGettingStarted(
  scope: string,
  roles: readonly string[],
  create: boolean,
  facts: string,
  manageBudget = false,
) {
  const role = ['platform_admin', 'org_admin', 'team_lead'].find((r) => roles.includes(r)) ?? 'member';
  const steps = flows[role]!.map(([id, title, path, description]) =>
    id === 'mine' && !create
      ? { id: 'view_works', title: '查看工作', path: '/works', description: '在工作列表中查看任务进展。' }
      : id === 'budget' && !manageBudget
        ? {
            id,
            title: '核对工作流与预算护栏',
            path: '/knowledge',
            description: '核对工作流默认规则，联系预算管理员确认额度。',
          }
        : { id, title, path, description },
  );
  const [mode, setMode] = useState<Mode>(null);
  const [index, select] = useState(0);
  const [progress, set] = useState<Progress>();
  const [error, fail] = useState(false);
  const [signals, signal] = useState<string[]>([]);
  const lastSaved = useRef('');
  const [loadedScope, loaded] = useState('');
  const [retry, retrySave] = useState(0);
  const activeScope = useRef(scope);

  const writes = useRef(Promise.resolve());
  const prefix = role + '.';
  useEffect(() => {
    activeScope.current = scope;
    loaded('');
    fail(false);
    set(undefined);
    select(0);
    setMode(null);
    signal([]);
    if (!scope) return;
    let active = true;
    const add = (s: string) => {
      if (active) signal((prev) => [...prev, s]);
    };
    const tested = () => add('mail'),
      preferred = () => add('notice');
    window.addEventListener('fasrun:mail-tested', tested);
    window.addEventListener('fasrun:mail-preference', preferred);
    if (role === 'platform_admin')
      void platformApi
        .load()
        .then((d) => {
          if (d.notificationChannels.lastTestStatus === 'ok') tested();
        })
        .catch(() => undefined);
    void profileApi
      .preferences()
      .then((pref) => {
        if (!active || !pref) return;
        if (pref.mail) preferred();
        const saved = pref.onboarding ?? blank;
        lastSaved.current = JSON.stringify(saved);
        loaded(scope);
        set(saved);
        if (!saved.welcomedAt && !saved.dismissed) setMode('welcome');
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
      window.removeEventListener('fasrun:mail-tested', tested);
      window.removeEventListener('fasrun:mail-preference', preferred);
    };
  }, [scope, role]);
  const ready = loadedScope === scope && progress !== undefined;
  const value = ready ? progress : blank;
  const real = new Set([...facts.split(','), ...signals]);
  const completed = [
    ...new Set([...value.completedStepIds, ...steps.filter((s) => real.has(s.id)).map((s) => prefix + s.id)]),
  ];
  const done = steps.flatMap(({ id }, i) =>
    completed.includes(prefix + id) || value.skippedStepIds.includes(prefix + id) ? [i] : [],
  );
  const updated = { ...value, completedStepIds: completed };
  const serialized = JSON.stringify(updated);
  useEffect(() => {
    if (!ready || !scope || !updated.welcomedAt) return;
    writes.current = writes.current
      .then(async () => {
        if (scope !== activeScope.current || lastSaved.current === serialized) return;
        await profileApi.savePreferences({ onboarding: JSON.parse(serialized) as Progress });
        if (scope !== activeScope.current) return;
        lastSaved.current = serialized;
        fail(false);
      })
      .catch(() => {
        if (scope === activeScope.current) fail(true);
      });
  }, [scope, ready, serialized, updated.welcomedAt, retry]);
  function open(i = index) {
    select(i);
    setMode('guide');
  }
  function mark(skip = false) {
    const id = prefix + steps[index]!.id;
    const list = skip ? 'skippedStepIds' : 'completedStepIds';
    set({ ...updated, [list]: [...new Set([...updated[list], id])] });
  }
  function reset() {
    set({
      ...value,
      completedStepIds: value.completedStepIds.filter((id) => !id.startsWith(prefix)),
      skippedStepIds: value.skippedStepIds.filter((id) => !id.startsWith(prefix)),
    });
    open(0);
  }
  useEffect(() => {
    if (ready && mode === 'guide')
      set((prev) =>
        prev ? { ...prev, dismissed: false, welcomedAt: prev.welcomedAt ?? new Date().toISOString() } : prev,
      );
  }, [mode, ready]);
  return {
    steps,
    done,
    complete: done.length === 4,
    step: steps[index]!,
    index,
    mode,
    open,
    setMode,
    mark,
    reset,
    ready,
    error,
    retry: () => retrySave((n) => n + 1),
    visible: ready && !value.dismissed,
    target: mode === 'guide' ? steps[index]?.path : undefined,
    dismiss() {
      setMode(null);
      if (ready) set({ ...updated, dismissed: true, welcomedAt: value.welcomedAt ?? new Date().toISOString() });
    },
  };
}
type Guide = ReturnType<typeof useGettingStarted>;
export function GuideBar({ guide: g }: { guide: Guide }) {
  if (!g.visible || g.complete) return null;
  return (
    <details className="fr-guide-bar">
      <summary>
        工作台启航向导 · {g.done.length}/4 <progress value={g.done.length} max="4" />
      </summary>
      {g.steps.map((s, i) => (
        <Button key={s.id} variant="ghost" onClick={() => g.open(i)}>
          {g.done.includes(i) ? '✓ ' : i + 1 + ' '}
          {s.title}
        </Button>
      ))}
    </details>
  );
}
export function GettingStarted({
  guide: g,
  orgName,
  close,
  navigate,
}: {
  guide: Guide;
  orgName: string;
  close: () => void;
  navigate: (path: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (g.mode === 'welcome') dialog.current?.showModal();
  }, [g.mode]);
  if (g.mode === 'welcome')
    return (
      <dialog className="fr-intro fr-intro-welcome" ref={dialog} onCancel={close} aria-labelledby="intro-heading">
        <header>
          <div className="intro-row">
            <strong>Fasrun · {orgName}</strong>
            <LanguageSwitch />
            <Button aria-label="关闭欢迎引导" variant="ghost" onClick={close}>
              <X size={16} />
            </Button>
          </div>
          <h2 id="intro-heading">欢迎使用 Fasrun</h2>
        </header>
        <div className="intro-body">
          <p>按你的职责准备工作台。进度随个人账号保存，随时可以回看。</p>
          <ol>
            {g.steps.map((s, i) => (
              <li key={s.id}>
                <button onClick={() => g.open(i)}>
                  <strong>
                    <b>0{i + 1}</b>
                    {s.title}
                  </strong>
                  <span>{s.description}</span>
                </button>
              </li>
            ))}
          </ol>
          <div className="intro-actions">
            <Button variant="primary" onClick={() => g.open(0)}>
              了解功能
            </Button>
            <Button onClick={close}>稍后再说</Button>
          </div>
        </div>
      </dialog>
    );
  if (g.mode === 'mini')
    return (
      <button className="fr-guide-mini" onClick={() => g.open()}>
        启航向导 {g.done.length}/4
      </button>
    );
  if (!g.mode) return null;
  return (
    <aside className="fr-intro fr-intro-guide" aria-label="工作台启航向导">
      <div className="intro-track">
        <div style={{ width: g.done.length * 25 + '%' }} />
      </div>
      <header className="intro-row">
        <h2>工作台启航向导</h2>
        <span className="intro-chip">{g.done.length}/4</span>
        <Button size="xs" variant="ghost" aria-label="收起引导" onClick={() => g.setMode('mini')}>
          −
        </Button>
        <Button size="xs" variant="ghost" aria-label="关闭新手入门" onClick={close}>
          <X size={16} />
        </Button>
      </header>
      <div className="intro-scroll">
        <div className="intro-focus">
          <h3>{g.step.title}</h3>
          <p>{g.step.description}</p>
          <div className="intro-row">
            <Button variant="primary" onClick={() => navigate(g.step.path)}>
              前往{g.step.title}
            </Button>
            {g.step.id === 'local' && !g.done.includes(g.index) && <Button onClick={() => g.mark(true)}>跳过</Button>}
            {!g.done.includes(g.index) &&
              !['mail', 'local', 'online', 'repo', 'notice', 'mine'].includes(g.step.id) && (
                <Button onClick={() => g.mark()}>标记完成</Button>
              )}
          </div>
        </div>
        <div className="intro-row">
          <h4>你的入门路径</h4>
          <span>已完成 {g.done.length} / 4</span>
        </div>
        <ol>
          {g.steps.map((s, i) => (
            <li key={s.id}>
              <button
                aria-current={i === g.index ? 'step' : undefined}
                data-complete={g.done.includes(i)}
                onClick={() => g.open(i)}
              >
                <b>{g.done.includes(i) ? <Check size={14} /> : i + 1}</b>
                {s.title}
              </button>
            </li>
          ))}
        </ol>
        {g.error && (
          <p role="alert">
            向导进度未能同步。<Button onClick={g.retry}>重试</Button>
          </p>
        )}
      </div>
      <footer>
        <div className="intro-actions">
          <Button onClick={() => g.open((g.index + 3) % 4)}>上一步</Button>
          <Button onClick={() => g.open((g.index + 1) % 4)}>下一步</Button>
        </div>
      </footer>
    </aside>
  );
}
export function UsageGuide({
  close,
  act,
  hasWorkbench,
}: {
  hasWorkbench: boolean;
  close: () => void;
  act: (path: string) => void;
}) {
  return (
    <aside
      className="fr-intro fr-intro-guide"
      aria-label="使用指南与快捷键"
      onKeyDown={(e) => {
        if (e.key === 'Escape') close();
      }}
    >
      <header className="intro-row">
        <h2>使用指南与快捷键</h2>
        <Button onClick={close}>关闭</Button>
      </header>
      <div className="intro-scroll">
        <Button onClick={() => act('search')}>⌘K 全局搜索</Button>
        {hasWorkbench ? (
          <>
            <Button onClick={() => act('assistant')}>⌘J 打开助手</Button>
            <h3>CLI 节点入网</h3>
            <p>
              打开执行节点，选择接入节点，切到手动终端接入。在目标机器上运行页面生成的一次性命令，15 分钟内完成注册。
            </p>
            <Button onClick={() => act('/machines')}>执行节点</Button>
          </>
        ) : (
          <>
            <Button onClick={() => act('/admin/platform/orgs')}>组织管理</Button>
            <Button onClick={() => act('/admin/platform/settings')}>平台设置</Button>
          </>
        )}
        <Button onClick={() => act('/about')}>关于 Fasrun</Button>
      </div>
    </aside>
  );
}
