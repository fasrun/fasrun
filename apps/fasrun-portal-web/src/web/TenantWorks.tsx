import { useState } from 'react';
import { TodoInboxPage } from '@fasrun/plugin-entry-web';
import {
  CreateWorkPage,
  WorkDetailPage,
  WorkListPage,
  type WorkDetailTabKey,
  type DetailedWorkModel,
  type OrchestrationActions,
} from '@fasrun/plugin-orchestration-web';
import { Button } from '@fasrun/ui';
import type { PortalAuthSession } from '../auth.js';
import { portalApi, type TenantData, type Work } from './api/portal-api.js';
import { statusOf } from './TenantHome.js';

interface Props {
  data: TenantData;
  session: PortalAuthSession;
  busy: boolean;
  path: string;
  workTab: WorkDetailTabKey;
  openWork: OrchestrationActions['onOpenWorkDetail'];
  navigate: (path: string) => void;
  run: (task: () => Promise<string | void>) => void;
}
export function TenantWorks({ data, session, busy, path, workTab, openWork, navigate, run }: Props) {
  const [key] = useState(() => crypto.randomUUID());
  const teamName = session.teamName ?? '全部团队';
  const canCreate = data.permissions.has('work.create');
  const onCreate = () => navigate(data.repos.length ? '/works/new' : '/repos');
  const createLabel = !data.repos.length ? '前往仓库' : data.workList.length ? '发起工作' : '发起第一项工作';
  if (path === '/works/new') {
    if (!canCreate) return <p>当前账号无发起工作权限。</p>;
    if (!data.repos.length)
      return (
        <section>
          <h1>发起工作</h1>
          <p>还没有接入仓库</p>
          <Button onClick={onCreate}>前往仓库</Button>
        </section>
      );
    return (
      <CreateWorkPage
        orgName={session.orgName}
        orgMaxAutonomyLevel={data.orgMaxAutonomyLevel ?? 'L2'}
        defaultTeamId={session.teamId}
        busy={busy}
        teams={data.teams
          .filter((t) => data.repos.some((r) => r.teamId === t.teamId))
          .map((t) => ({ teamId: t.teamId, teamName: t.name }))}
        repos={data.repos.map((r) => ({
          teamId: r.teamId,
          repo: r.repo,
          defaultProcessKey: r.defaultProcessTemplateId ?? '',
          defaultAutonomyLevel: r.autonomyLevel === 'L3' || r.autonomyLevel === 'L2' ? r.autonomyLevel : 'L1',
        }))}
        processOptions={[
          { key: '', label: '仓库默认流程' },
          ...data.processes.map((p) => ({ key: p.id, label: p.name })),
        ]}
        onCancel={() => navigate('/works')}
        onSubmit={({ teamId, repo, title, goal, workType, callMode, maxReplans, processTemplateKey }) => {
          const target = data.repos.find((r) => r.repo === repo && r.teamId === teamId);
          if (!target) return;
          run(async () => {
            const result = await portalApi.create(
              {
                teamId,
                repo,
                projectId: target.id,
                title,
                goal,
                workType,
                callMode,
                maxReplans,
                processTemplateId: processTemplateKey || null,
              },
              key,
            );
            openWork(result.work.id);
            return '工作已创建';
          });
        }}
      />
    );
  }
  const workModel = (w: Work): DetailedWorkModel => {
    const setting = data.repos.find((r) => r.repo === w.repo);
    const level = setting?.autonomyLevel;
    const teamId = w.teamId ?? setting?.teamId ?? '';
    const sourceChannel = w.externalUrl ? 'GitHub Issue' : w.source === 'workbench' ? '工作台' : w.source;
    return {
      id: w.id,
      orgId: session.orgId,
      teamId,
      teamName: data.teams.find((t) => t.teamId === teamId)?.name ?? teamName,
      key: w.externalUrl ? '#' + w.externalUrl.split('/').at(-1) : w.id,
      title: w.title,
      summary: [
        w.repo,
        sourceChannel,
        w.phase === 'front' ? '前置流程' : w.phase === 'execution' ? '执行阶段' : w.phase,
      ]
        .filter(Boolean)
        .join(' · '),
      repository: w.repo ?? '',
      sourceChannel,
      triggerMemberId: w.triggerMemberId,
      triggerMemberName: w.triggerMemberId === session.user.memberId ? data.member : w.triggerMemberId || '—',
      authorizationRecordId: w.authorizationRecordId,
      externalUrl: w.externalUrl,
      status: statusOf(w.status),
      autonomyLevel: level === 'L1' || level === 'L2' || level === 'L3' ? level : null,
      lastExecutionFailed: w.status === 'failed',
      activeDurationMs: 0,
      latestExecutionId: '',
      latestTraceId: '',
      specPrs: [],
      planSteps: [],
      reviewPrs: [],
    };
  };
  const state = {
    orgId: session.orgId,
    orgName: session.orgName,
    teamId: session.teamId,
    teamName,
    works: (data.work ? [data.work] : data.workList).map(workModel),
    executions: [],
    dispatchQueue: [],
    escalations: [],
    teamBacklogs: [],
    todos: data.todos,
  };
  const pending = data.todos.filter(
    (t) => t.status === 'pending' && t.assigneeMemberIds.includes(session.user.memberId),
  );
  const canAnswer = data.permissions.has('work.answer') && !busy;
  const resolve = ({
    todoId,
    selectedOptionId,
    freeTextAnswer,
  }: {
    todoId: string;
    selectedOptionId?: string;
    freeTextAnswer?: string;
  }) => {
    const todo = pending.find((t) => t.id === todoId);
    if (!todo || !canAnswer) return;
    const option = todo.decisionCard.options.find((o) => o.id === selectedOptionId);
    const answer = todo.decisionCard.allowFreeTextAnswer ? freeTextAnswer?.trim() : undefined;
    if (!option && !answer) return;
    run(async () => {
      await portalApi.resolve(todoId, option?.id, option?.value ?? 'answer', answer);
      return '待办已处理';
    });
  };
  if (path === '/todos')
    return (
      <TodoInboxPage
        state={state}
        memberId={session.user.memberId}
        canDecide={canAnswer}
        onOpenWork={openWork}
        externalFeedback
        actions={{ resolveTodo: resolve }}
      />
    );
  const openTodos = () => navigate('/todos');
  const getDecision = (id: string) => {
    const todo = pending.find((t) => t.workId === id);
    if (!todo || !canAnswer || !(todo.kind === 'waiting_input' || todo.kind === 'needs_human')) return undefined;
    const card = todo.decisionCard;
    return {
      id: todo.id,
      kind: todo.kind,
      prompt: card.blockingReason || todo.title,
      options: card.options,
      recommended: card.recommendedOptionId ?? card.options.find((o) => o.recommended)?.id,
      custom: !!card.allowFreeTextAnswer,
      submit: (answer: { selectedOptionId: string } | { freeTextAnswer: string }) =>
        resolve({ todoId: todo.id, ...answer }),
    };
  };
  if (path === '/works/detail')
    return (
      <WorkDetailPage
        state={state}
        initialTab={workTab}
        onBackToList={() => navigate('/works')}
        openTodos={openTodos}
        getDecision={getDecision}
        canReadDataRef={false}
        actions={{}}
      />
    );
  return (
    <WorkListPage
      state={state}
      memberId={session.user.memberId}
      memberName={data.member}
      pendingIds={pending.map((t) => t.workId)}
      getDecision={getDecision}
      openTodos={openTodos}
      headerAction={
        (canCreate || !data.repos.length) && (
          <Button size="sm" variant="primary" onClick={onCreate}>
            {createLabel}
          </Button>
        )
      }
      actions={{ onOpenWorkDetail: openWork }}
    />
  );
}
