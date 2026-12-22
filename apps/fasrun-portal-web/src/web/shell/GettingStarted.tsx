import { useEffect, useRef, useState } from 'react';

export type Intro = 'welcome' | 'guide';

export function firstVisit(orgId: string, memberId: string) {
  const key = 'fasrun.welcome.' + JSON.stringify([orgId, memberId]);
  try {
    if (localStorage.getItem(key)) return false;
    localStorage.setItem(key, 'seen');
    return true;
  } catch {
    // Keep the guide available from Help when storage is blocked.
    return false;
  }
}

interface Props {
  mode: Intro;
  orgName: string;
  canConnect: boolean;
  canCreate: boolean;
  setMode: (mode: Intro | null) => void;
  navigate: (path: string) => void;
}

export function GettingStarted({ mode, orgName, canConnect, canCreate, setMode, navigate }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  const steps = [
    {
      title: '接入开发仓库',
      description: canConnect
        ? '请先由平台管理员在「外部接入」登记 GitHub 凭据，再到「仓库」选择团队、流程和执行环境。'
        : '请联系管理员接入 GitHub 仓库。你可以在「仓库」查看当前团队可用的项目。',
      path: '/repos',
      action: '前往仓库',
    },
    {
      title: '查看现行规格',
      description: '接入时会同步默认分支的 Fasfile 和现行规格。打开「规格」查看需求和验收场景。',
      path: '/specs',
      action: '查看规格',
    },
    {
      title: '了解知识与流程',
      description: '查看组织的研发规范、规格模板和处理流程，了解一项工作从提出到交付的步骤。',
      path: '/knowledge',
      action: '查看知识与流程',
    },
    {
      title: canCreate ? '发起工作' : '查看工作',
      description: canCreate
        ? '选定仓库，填写目标和验收要求，选择处理流程。提交后可在工作列表跟踪进度。'
        : '在工作列表中打开一项工作，查看目标、处理状态和关联仓库。',
      path: canCreate ? '/works/new' : '/works',
      action: canCreate ? '前往发起工作' : '查看工作列表',
    },
    {
      title: '处理待办',
      description: '需要你确认或补充信息时，打开「待我处理」查看上下文和可选操作。',
      path: '/todos',
      action: '查看待办',
    },
    {
      title: '回到工作台',
      description: '查看工作进度、执行机器和本周成本。通过「编辑卡片」调整工作台布局。',
      path: '/',
      action: '返回工作台',
    },
  ];
  const step = steps[index]!;
  const close = () => setMode(null);
  const go = (path: string) => {
    close();
    navigate(path);
  };
  return (
    <dialog
      ref={dialog}
      className={'fr-intro fr-intro-' + mode}
      aria-labelledby="intro-heading"
      onCancel={close}
      onKeyDown={(event) => event.stopPropagation()}
    >
      {mode === 'welcome' ? (
        <>
          <header>
            <strong>Fasrun 帆驭 · {orgName}</strong>
            <h2 id="intro-heading">从开发仓库开始，跟踪每一次交付</h2>
          </header>
          <div className="intro-body">
            <h3>欢迎使用 Fasrun</h3>
            <p>
              {canConnect
                ? '接入 GitHub 仓库后，Fasrun 会同步项目规格和研发约束。你可以在工作台跟踪手动发起的工作和从 Issue 同步的工作。'
                : '管理员接入 GitHub 仓库后，你可以在这里查看项目规格、跟踪工作进度和处理待办。'}
            </p>
            <ol>
              {[canConnect ? '接入仓库' : '查看仓库', '了解规格', canCreate ? '发起工作' : '跟踪工作'].map(
                (label, i) => (
                  <li key={label}>
                    <b>0{i + 1}</b>
                    {label}
                  </li>
                ),
              )}
            </ol>
            <div className="intro-actions">
              <button type="button" className="intro-primary" onClick={() => go('/repos')}>
                {canConnect ? '接入第一个开发仓库' : '查看仓库'}
              </button>
              <button type="button" onClick={() => setMode('guide')}>
                了解功能
              </button>
            </div>
            <button type="button" className="intro-skip" onClick={close}>
              稍后再说
            </button>
          </div>
        </>
      ) : (
        <>
          <header>
            <h2 id="intro-heading">新手入门</h2>
            <span>
              {index + 1} / {steps.length}
            </span>
            <button type="button" aria-label="关闭新手入门" onClick={close}>
              ×
            </button>
          </header>
          <div aria-live="polite">
            <h3>{step.title}</h3>
            <p>{step.description}</p>
            <button type="button" className="intro-link" onClick={() => go(step.path)}>
              {step.action} →
            </button>
          </div>
          <h4>你的入门路径</h4>
          <ol>
            {steps.map((item, i) => (
              <li key={item.path}>
                <button type="button" aria-current={i === index ? 'step' : undefined} onClick={() => setIndex(i)}>
                  <b>{i + 1}</b>
                  {item.title}
                </button>
              </li>
            ))}
          </ol>
          <footer>可随时从「帮助 → 新手入门」重新打开</footer>
          <div className="intro-actions">
            <button type="button" onClick={close}>
              稍后再说
            </button>
            <button
              type="button"
              className="intro-primary"
              onClick={() => (index === steps.length - 1 ? close() : setIndex(index + 1))}
            >
              {index === steps.length - 1 ? '完成' : '下一步'}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
