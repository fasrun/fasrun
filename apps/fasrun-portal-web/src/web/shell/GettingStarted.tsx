import { LanguageSwitch } from './PortalLanguage.js';
import { useFasrunLocale } from '@fasrun/ui';
import { messages } from '../messages.js';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Button, Check, CheckCircle2, CircleHelp, FileText, GitBranch, Play, X } from '@fasrun/ui';

type Intro = 'welcome' | 'guide' | null;
const initial = { index: 0, done: [] as number[] };

function stepsFor(msg: ReturnType<typeof messages>, canConnect: boolean, canCreate: boolean) {
  return [
    {
      title: msg('接入开发仓库'),
      tag: msg('基础准备'),
      description: canConnect
        ? msg('请管理员在「连接器」登记 GitHub 凭据，再到「仓库」选择团队和执行环境，工作流将自动匹配。')
        : msg('请联系管理员接入 GitHub 仓库。你可以在「仓库」查看当前团队可用的项目。'),
      path: '/repos',
      action: msg('前往仓库'),
    },
    {
      title: msg('查看现行规格'),
      tag: msg('研发约束'),
      description: msg('仓库接入后，Fasrun 会同步默认分支的 Fasfile 和现行规格。打开「规格」查看需求和验收场景。'),
      path: '/specs',
      action: msg('查看现行规格'),
    },
    {
      title: msg('了解知识与工作流'),
      tag: msg('团队协同'),
      description: msg('查看组织的研发规范、规格模板和工作流，了解一项工作从提出到交付的步骤。'),
      path: '/knowledge',
      action: msg('前往知识与工作流'),
    },
    {
      title: canCreate ? msg('发起工作') : msg('查看工作'),
      tag: msg('核心流转'),
      description: canCreate
        ? msg(
            '点击顶栏「发起工作」，选定仓库，填写目标和验收要求，确认自动匹配的工作流。提交后可在「工作」中跟踪进度。',
          )
        : msg('在「工作」中打开一项工作，查看目标、处理状态和关联仓库。'),
      path: canCreate ? '/works/new' : '/works',
      action: canCreate ? msg('前往发起工作') : msg('查看工作列表'),
    },
    {
      title: msg('处理待办'),
      tag: msg('人工介入'),
      description: msg('需要你确认或补充信息时，打开「收件箱」查看上下文和可选操作。'),
      path: '/todos',
      action: msg('前往收件箱'),
    },
    {
      title: msg('回到工作台'),
      tag: msg('全局总览'),
      description: msg('查看工作进度、执行节点和本周成本。通过「编辑卡片」调整工作台布局。'),
      path: '/',
      action: msg('回到工作台'),
    },
  ];
}

export function firstVisit(orgId: string, memberId: string) {
  const key = 'fasrun.welcome.' + JSON.stringify([orgId, memberId]);
  try {
    if (localStorage.getItem(key)) return false;
    localStorage.setItem(key, 'seen');
    return true;
  } catch {
    return false;
  }
}

function readProgress(key: string, count: number) {
  if (!key) return initial;
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (!value || typeof value !== 'object' || !('index' in value) || !('done' in value)) return initial;
    const valid = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < count;
    if (valid(value.index) && Array.isArray(value.done) && value.done.every(valid))
      return { index: value.index, done: Array.from(new Set<number>(value.done)) };
  } catch {
    /* Storage can be disabled or contain an obsolete value. */
  }
  return initial;
}

export function useGettingStarted(scope: string, canConnect: boolean, canCreate: boolean) {
  const steps = stepsFor(messages(useFasrunLocale()), canConnect, canCreate);
  const key = scope ? 'fasrun.welcome.progress.' + scope : '';
  const [mode, setMode] = useState<Intro>(null);
  const [progress, setProgress] = useState(() => readProgress(key, steps.length));
  const [review, setReview] = useState(false);
  const [owner, setOwner] = useState(key);
  if (owner !== key) {
    setOwner(key);
    setReview(false);
    setProgress(readProgress(key, steps.length));
    setMode(null);
  }
  function save(index: number, done = progress.done, reviewing = false) {
    const next = { index, done };
    setProgress(next);
    setReview(reviewing);
    try {
      if (key) localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* Keep this session usable without persistence. */
    }
  }

  const complete = progress.done.length === steps.length && !review;
  function open(index = progress.index) {
    save(index, progress.done, true);
    setMode('guide');
  }
  function reset() {
    save(0, []);
    setMode('guide');
  }
  const step = steps[progress.index]!;
  return {
    canConnect,
    canCreate,
    mode,
    setMode,
    open,
    reset,
    save,
    steps,
    step,
    complete,
    ...progress,
    target: mode === 'guide' && !complete ? step.path : undefined,
  };
}

interface Props {
  guide: ReturnType<typeof useGettingStarted>;
  orgName: string;
  close: () => void;
  navigate: (path: string, after: () => void) => void;
}

function Compass() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <path d="m16 8-2.5 5.5L8 16l2.5-5.5Z" />
    </svg>
  );
}

function Welcome({ guide, orgName, close, navigate }: Props) {
  const locale = useFasrunLocale();
  const msg = messages(locale);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  const connect = guide.canConnect;
  const create = guide.canCreate;
  const cards = [
    {
      index: 0,
      label: connect ? msg('接入仓库') : msg('查看仓库'),
      caption: connect ? msg('登记 GitHub 凭据并绑定执行环境') : msg('查看当前团队可用的开发仓库'),
    },
    { index: 1, label: msg('了解规格'), caption: msg('自动同步项目现行规格与研发约束') },
    {
      index: 3,
      label: create ? msg('发起工作') : msg('跟踪工作'),
      caption: create ? msg('从工作台发起任务或同步仓库 Issue') : msg('从工作列表查看目标和处理状态'),
    },
  ];
  return (
    <dialog
      ref={dialog}
      className="fr-intro fr-intro-welcome"
      aria-labelledby="intro-heading"
      onCancel={close}
      onKeyDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <header>
        <div className="intro-row">
          <div>
            <strong>
              {msg('Fasrun 帆驭 ·')} {orgName}
            </strong>
            <h2 id="intro-heading">{msg('从开发仓库开始，跟踪每一次交付')}</h2>
          </div>
          <LanguageSwitch />
          <Button size="xs" iconOnly variant="ghost" aria-label={msg('关闭欢迎引导')} onClick={close}>
            <X size={16} />
          </Button>
        </div>
        <div className="intro-pipeline" aria-hidden="true">
          <span>
            <GitBranch size={14} />
            {msg('GitHub 仓库')}
          </span>
          <ArrowRight size={14} />
          <span>
            <FileText size={14} />
            {msg('同步现行规格')}
          </span>
          <ArrowRight size={14} />
          <span>
            <Play size={14} />
            {create ? msg('发起与交付工作') : msg('跟踪工作进度')}
          </span>
        </div>
      </header>
      <div className="intro-body">
        <h3>{msg('欢迎使用 Fasrun')}</h3>
        <p>
          {msg('接入 GitHub 仓库后，Fasrun 会同步项目规格和研发约束。')}
          {create
            ? msg('你可以从工作台发起工作，也可以跟踪从仓库 Issue 同步的工作。')
            : msg('你可以在这里查看项目规格、跟踪工作进度和处理待办。')}
        </p>
        <ol>
          {cards.map(({ index, label, caption }, i) => (
            <li key={index}>
              <button type="button" onClick={() => guide.open(index)}>
                <strong>
                  <b>0{i + 1}</b>
                  {label}
                </strong>
                <span>{caption}</span>
              </button>
            </li>
          ))}
        </ol>
        <div className="intro-actions">
          <Button variant="primary" onClick={() => navigate('/repos', () => guide.open(0))}>
            <GitBranch size={16} />
            {connect ? msg('接入第一个开发仓库') : msg('查看仓库')}
          </Button>
          <Button onClick={() => guide.open(0)}>
            <Compass />
            {msg('了解功能')}
          </Button>
        </div>
        <div className="intro-skip">
          <Button variant="ghost" size="sm" onClick={close}>
            {msg('稍后再说')}
          </Button>
        </div>
      </div>
    </dialog>
  );
}

export function GettingStarted(props: Props) {
  const locale = useFasrunLocale();
  const msg = messages(locale);
  const { guide, close, navigate } = props;
  const { steps, step, index, complete, done, save, mode } = guide;
  const count = steps.length;
  const marked = done.includes(index);
  const includingCurrent = marked ? done : [...done, index];
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (mode === 'guide') heading.current?.focus({ preventScroll: true });
  }, [mode]);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
  }, [index, complete]);
  if (mode === 'welcome') return <Welcome {...props} />;
  if (!mode) return null;
  function next() {
    const missing = steps.findIndex((_, i) => !includingCurrent.includes(i));
    save(index < count - 1 ? index + 1 : missing < 0 ? index : missing, includingCurrent);
  }
  return (
    <aside className="fr-intro fr-intro-guide" aria-labelledby="intro-heading">
      <div className="intro-track">
        <div style={{ width: (Math.max(index + 1, done.length) * 100) / count + '%' }} data-complete={complete} />
      </div>
      <header className="intro-row">
        <Compass />
        <h2 id="intro-heading" ref={heading} tabIndex={-1}>
          {msg('新手入门')}
        </h2>
        <span className="intro-chip" data-complete={complete}>
          {complete ? count : index + 1} / {count}
          {complete ? msg(' 已完成') : ''}
        </span>
        <Button size="xs" iconOnly variant="ghost" aria-label={msg('收起引导')} onClick={close}>
          −
        </Button>
        <Button size="xs" iconOnly variant="ghost" aria-label={msg('关闭新手入门')} onClick={close}>
          <X size={16} />
        </Button>
      </header>
      <div className="intro-scroll" ref={body}>
        <div aria-live="polite">
          {complete ? (
            <div className="intro-complete">
              <CheckCircle2 size={32} />
              <h3>{msg('入门路径已全部完成')}</h3>
              <p>{msg('你已浏览从仓库接入、现行规格同步到工作交付的完整流程。')}</p>
            </div>
          ) : (
            <div className="intro-focus">
              <div className="intro-row">
                <span className="intro-chip">
                  {msg('第')} {index + 1} {msg('步 ·')} {step.tag}
                </span>
                {marked && (
                  <span className="intro-chip" data-complete="true">
                    {msg('已完成')}
                  </span>
                )}
              </div>
              <h3>{step.title}</h3>
              <p>{step.description}</p>
              <div className="intro-row">
                <Button
                  size="sm"
                  variant="ghost"
                  style={{ color: 'var(--accent)' }}
                  onClick={() =>
                    navigate(step.path, () => {
                      save(index, includingCurrent);
                      if (window.matchMedia('(max-width: 1180px)').matches) close();
                    })
                  }
                >
                  {step.action}
                  <ArrowRight size={14} />
                </Button>
                <Button
                  variant="ghost"
                  size="xs"
                  aria-pressed={marked}
                  aria-label={marked ? msg('撤销完成标记') : msg('标记完成')}
                  onClick={() => save(index, marked ? done.filter((i) => i !== index) : includingCurrent)}
                >
                  <Check size={14} />
                  {marked ? msg('已完成') : msg('标记完成')}
                </Button>
              </div>
            </div>
          )}
        </div>
        <div className="intro-row">
          <h4>{msg('你的入门路径')}</h4>
          <span>
            {msg('已完成')} {done.length} / {count}
          </span>
        </div>
        <ol>
          {steps.map((item, i) => {
            const current = !complete && i === index;
            const checked = done.includes(i);
            return (
              <li key={item.path}>
                <button
                  type="button"
                  disabled={complete}
                  aria-current={current ? 'step' : undefined}
                  data-complete={checked}
                  onClick={() => save(i, done, true)}
                >
                  <b>{checked ? <Check size={14} /> : i + 1}</b>
                  {item.title}
                  <small>{checked ? msg('已完成') : current ? msg('当前') : ''}</small>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
      <footer>
        <p>
          <CircleHelp size={14} />
          {msg('可随时从「帮助 → 新手入门」重新打开')}
        </p>
        <div className="intro-actions">
          {complete ? (
            <>
              <Button onClick={guide.reset}>{msg('重新浏览')}</Button>
              <Button variant="primary" onClick={() => navigate('/', close)}>
                {msg('开始使用')}
              </Button>
            </>
          ) : (
            <>
              <Button onClick={index ? () => save(index - 1, done, true) : close}>
                {index ? msg('上一步') : msg('稍后再说')}
              </Button>
              <Button variant="primary" onClick={next}>
                {index === count - 1 ? msg('完成引导') : msg('下一步')}
              </Button>
            </>
          )}
        </div>
      </footer>
    </aside>
  );
}
