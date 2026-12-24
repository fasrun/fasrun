import { CheckCircle2, Clock, GitPullRequest, ShieldCheck, XCircle } from '@fasrun/ui';
import { ExternalLinkIcon } from './WorkListPanels.js';
import type { InspectorContext } from './WorkInspector.js';
import type { DetailedWorkModel } from './types.js';

export const layerNames: Record<string, string> = { requirements: '需求', design: '设计', tasks: '任务' };
type Props = { work: DetailedWorkModel; layers: InspectorContext['layers']; context: InspectorContext | undefined };

export function People({ work, layers, context, review = false }: Props & { review?: boolean }) {
  const people = new Map<string, { name: string; roles: Set<string>; tone: string }>();
  function add(name: string, role: string, tone: string, id?: string) {
    if (!name || name === '—') return;
    const key = id ?? 'name:' + name;
    const person = people.get(key) ?? { name, roles: new Set<string>(), tone };
    person.roles.add(role);
    people.set(key, person);
  }
  const trigger = () =>
    add(work.triggerMemberName, review ? '触发人' : '成员 · 触发人', 'member', work.triggerMemberId);
  if (!review) trigger();
  for (const layer of layers)
    for (const person of layer.reviewers ?? []) {
      add(person.name, (layerNames[layer.layer] ?? layer.layer) + '评审人', layer.layer, person.memberId);
    }
  for (const pr of work.reviewPrs) {
    for (const name of pr.independentReviewers) add(name, '代码评审人', 'design');
    add(pr.mergeApprover, '合并审批人', 'merge');
  }
  for (const person of context?.approvers ?? []) add(person.name, person.role, 'merge', person.memberId);
  if (review) trigger();
  return (
    <section className="wi-card wi-people">
      <h3>{review ? '评审人与审批人' : '参与人'}</h3>
      <div>
        {Array.from(people, ([id, person]) => (
          <div className="wi-person" key={id}>
            <span className="wi-avatar" data-tone={person.tone} aria-hidden="true">
              {person.name[0]}
            </span>
            <div>
              <strong>{person.name}</strong> <span>{[...person.roles].join(' · ')}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function MergeConditions({ work, layers }: Pick<Props, 'work' | 'layers'>) {
  const checks = work.reviewPrs.flatMap((pr) => pr.externalChecks);
  const failed = work.progress?.failedChecks || checks.some((check) => check.status === 'failed');
  const passed = work.progress?.checks
    ? work.progress.checks === work.progress.passedChecks
    : checks.length > 0 && checks.every((check) => check.status === 'passed');
  const conditions = [
    { text: '规格已确认', met: layers.length > 0 && layers.every((layer) => layer.status === 'approved') },
    { text: '代码 PR 的 CI 全部通过', met: !failed && passed, failed: !!failed },
  ];
  const count = conditions.filter((c) => c.met).length;
  return (
    <section className="wi-card wi-conditions">
      <div className="wi-line">
        <ShieldCheck size={15} />
        <h3>合并条件</h3>
        <span className="wi-right" data-met={count === conditions.length}>
          已满足 {count} / {conditions.length}
        </span>
      </div>
      {conditions.map((c) => {
        const Icon = c.met ? CheckCircle2 : c.failed ? XCircle : Clock;
        return (
          <div key={c.text} className="wi-line" data-state={c.met ? 'completed' : c.failed ? 'failed' : 'pending'}>
            <Icon size={14} aria-label={c.met ? '已满足' : c.failed ? '未通过' : '待确认'} />
            {c.text}
          </div>
        );
      })}
    </section>
  );
}

const prStatus = { merged: '已合并', approved: '已批准', pending_review: '待评审', changes_requested: '待修改' };
export function ReviewList({ work, layers, context }: Props) {
  const prs = [...work.reviewPrs].sort((a, b) => a.order - b.order);
  const specs = layers.filter((l) => l.prUrl?.startsWith('https://'));
  const all = context?.pullRequestsUrl;
  const linkLabel = (
    <>
      <ExternalLinkIcon />
      在托管平台查看全部
    </>
  );
  return (
    <>
      <div className="wi-line wi-section wi-review-head">
        <h3>本工作产出的 PR</h3>
        <small>按依赖顺序 · 评审在代码托管平台进行，Fasrun 同步状态</small>
        {all?.startsWith('https://') ? (
          <a className="wi-right" href={all} target="_blank" rel="noreferrer">
            {linkLabel}
          </a>
        ) : (
          <button className="wi-right" disabled title="暂无托管平台地址">
            {linkLabel}
          </button>
        )}
      </div>
      {!specs.length && !prs.length && <section className="wi-card wi-empty wi-no-pr">暂无同步的 PR 记录。</section>}
      {specs.map((l) => (
        <section key={l.id} className="wi-card wi-line">
          <GitPullRequest size={15} />
          <a href={l.prUrl!} target="_blank" rel="noreferrer">
            {layerNames[l.layer]}规格 PR {l.prNumber ? '#' + l.prNumber : ''} ↗
          </a>
          <span className="wi-status" data-state={l.status}>
            {l.status === 'approved' ? '已确认' : l.status === 'changes_requested' ? '待修改' : '待确认'}
          </span>
        </section>
      ))}
      {prs.map((pr) => (
        <section key={pr.id} className="wi-card">
          <div className="wi-line">
            <GitPullRequest size={15} />
            {pr.prUrl.startsWith('https://') ? (
              <a href={pr.prUrl} target="_blank" rel="noreferrer">
                #{pr.prNumber} {pr.title} ↗
              </a>
            ) : (
              pr.title
            )}
            <span className="wi-status" data-state={pr.status}>
              {prStatus[pr.status]}
            </span>
          </div>
          {pr.dependsOnPrNumber && <p>依赖 PR #{pr.dependsOnPrNumber}</p>}
        </section>
      ))}
    </>
  );
}
