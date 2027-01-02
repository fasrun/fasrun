import studioCss from './Studio.module.css';
import { useEffect, useState, useRef } from 'react';
import { Alert, Button, Dialog, Empty, Input, Drawer, TabBar, Tag, Textarea } from '@fasrun/ui';
import {
  ExecutableGraphSchema,
  graphLayers,
  bodies,
  dependencies,
  targets,
  type WorkflowNode,
  type SingleNodeDebugResult,
} from '@fasrun/plugin-workflow-common';
import { nodeTypes, WorkflowGraphViewer, WorkflowRunInspector } from './viewer.js';
import { Choice, NodeProperties, stepFields } from './NodeProperties.js';
import { RunHistory, TriggerPanel } from './studio-operations.js';
import type { WorkflowStudioApi, StudioDefinition, CatalogStep, StudioTeam } from './studio-api.js';

const tabs = [
  { key: 'editor', label: '定义与编排' },
  { key: 'triggers', label: '触发器管理' },
  { key: 'history', label: '运行历史与实时回放' },
];
type Kind = WorkflowNode['kind'];
const kinds: Kind[] = ['step', 'sub_workflow', 'branch', 'parallel', 'iteration', 'bounded_loop'];
function newNode(kind: Kind, id: string, step: CatalogStep, other: string[], childId: string): WorkflowNode {
  const base = { id, inputs: {}, dependsOn: [] };
  const condition = { must: [{ condition: 'field.equals', params: { field: 'value', value: true } }] };
  switch (kind) {
    case 'step':
      return { ...base, kind, ...stepFields(step) };
    case 'sub_workflow':
      return { ...base, kind, definitionId: childId };
    case 'branch':
      return { ...base, kind, condition, trueTarget: other[0] ?? '', falseTarget: other[1] ?? '' };
    case 'parallel':
      return { ...base, kind, branches: other.slice(0, 2).map((x) => [x]), aggregator: {} };
    case 'iteration':
      return {
        ...base,
        kind,
        body: other.slice(0, 1),
        errorMode: 'terminated',
        source: { scope: 'input', key: 'items' },
        output: { scope: 'loop', key: 'item' },
      };
    case 'bounded_loop':
      return {
        ...base,
        kind,
        body: other.slice(0, 1),
        loopVariables: {},
        updates: {},
        exitCondition: condition,
        maxIterations: 5,
      };
  }
}
export interface WorkflowStudioProps {
  api: WorkflowStudioApi;
  teams: readonly StudioTeam[];
  teamId?: string | undefined;
  onDirtyChange?: (dirty: boolean) => void;
}
export function WorkflowStudio({ api, teams, teamId, onDirtyChange }: WorkflowStudioProps) {
  const editor = useRef<HTMLElement>(null);
  const [epoch, resetEditor] = useState(0);
  const [tab, selectTab] = useState('editor');
  const [defs, setDefs] = useState<StudioDefinition[]>([]),
    [steps, setSteps] = useState<CatalogStep[]>([]);
  const [current, select] = useState(''),
    [nodeId, pick] = useState(''),
    [draft, edit] = useState<WorkflowNode[]>();
  const [kind, setKind] = useState<Kind>('step'),
    [runId, showRun] = useState('');
  const [dialog, open] = useState<'new' | 'debug' | 'run'>(),
    [name, rename] = useState(''),
    [chosenTeam, choose] = useState('');
  const team = teamId ?? (teams.some((t) => t.teamId === chosenTeam) ? chosenTeam : (teams[0]?.teamId ?? ''));
  const dirty = !!draft;
  useEffect(() => {
    if (!dirty) return;
    onDirtyChange?.(true);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);

  const [raw, type] = useState('{}'),
    [debug, setDebug] = useState<SingleNodeDebugResult>();
  const [error, fail] = useState(''),
    [busy, mark] = useState(false),
    [notice, notify] = useState(''),
    [revision, reload] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    mark(true);
    fail('');
    void Promise.all([api.definitions(ctrl.signal), api.steps(ctrl.signal)])
      .then(([items, catalog]) => {
        if (ctrl.signal.aborted) return;
        const rows = items.filter((x) => !teamId || x.teamId === teamId);
        setDefs(rows);
        setSteps(catalog);
        select(rows[0]?.id ?? '');
        pick('');
        edit(undefined);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) fail('工作流加载失败，请检查团队权限并重试。');
      })
      .finally(() => {
        if (!ctrl.signal.aborted) mark(false);
      });
    return () => ctrl.abort();
  }, [api, teamId, revision]);
  const def = defs.find((d) => d.id === current);
  const nodes = draft ?? def?.graph.nodes ?? [];
  const node = nodes.find((n) => n.id === nodeId) ?? nodes[0];
  const childrenDefs = defs.filter(
    (d) => d.id !== current && d.published && d.teamId === def?.teamId && d.status !== 'archived',
  );
  const unsupportedDebug =
    node?.kind === 'step' &&
    steps.find((s) => s.key === node.catalogKey && s.version === node.catalogVersion)?.supportsDryRun === false;
  const archived = def?.status === 'archived';
  const initial = steps.find((s) => s.key === 'workflow.human') ?? steps[0];
  const [nodeName, setNodeName] = useState('');
  function validEditor() {
    if (!editor.current?.querySelector('[data-invalid-json]')) return true;
    fail('请先修正节点属性中的 JSON。');
    return false;
  }
  function selectNode(id: string) {
    if (validEditor()) {
      pick(id);
      fail('');
    }
  }
  function add() {
    if (!initial || !validEditor()) return;
    const ids = nodes.map((n) => n.id);
    let num = nodes.length + 1;
    while (ids.includes('node_' + num)) num++;
    const id = nodeName.trim() || 'node_' + num;
    if (ids.includes(id) || !/^[-\w]{1,80}$/.test(id))
      return fail('节点标识须唯一，仅支持字母、数字、下划线和短横线。');
    if (kind === 'sub_workflow' && !childrenDefs.length) return fail('请先在同团队发布另一个工作流。');
    if (kind === 'branch' && nodes.length < 2) return fail('请先创建命中与未命中两个目标节点。');
    edit([...nodes, newNode(kind, id, initial, ids, childrenDefs[0]?.id ?? '')]);
    pick(id);
    setNodeName('');
    fail('');
  }
  function remove() {
    if (!node) return;
    const others = nodes.filter((x) => x.id !== node.id);
    const source = others.find(
      (x) =>
        targets(x).includes(node.id) ||
        bodies(x).flat().includes(node.id) ||
        dependencies({ ...x, dependsOn: [] }).includes(node.id),
    );
    if (source) return fail('请先解除 ' + source.id + ' 对此节点的引用。');
    edit(others.map((x) => ({ ...x, dependsOn: x.dependsOn.filter((id) => id !== node.id) })));
    pick('');
    fail('');
  }
  function close() {
    open(undefined);
    fail('');
    type('{}');
    setDebug(undefined);
  }
  function accept(next: StudioDefinition) {
    setDefs((list) => [next, ...list.filter((d) => d.id !== next.id)]);
    select(next.id);
    edit(undefined);
  }
  async function act(action: 'new' | 'save' | 'publish' | 'run' | 'debug') {
    if (busy || !validEditor()) return;
    mark(true);
    fail('');
    notify('');
    try {
      if (action === 'new' && initial) {
        accept(
          await api.create({
            name: name.trim(),
            teamId: teamId ?? team,
            graph: { nodes: [newNode('step', 'start', initial, [], '')] },
          }),
        );
        rename('');
        pick('');
        close();
        notify('已创建草稿');
      } else if (def) {
        if (action === 'save') {
          const parsed = ExecutableGraphSchema.safeParse({ nodes });
          if (!parsed.success) return fail('请检查节点配置 · ' + parsed.error.issues[0]?.path.join('.'));
          try {
            graphLayers(parsed.data.nodes);
          } catch {
            return fail('节点依赖有循环或引用了不存在的节点。');
          }
          accept(await api.save(def.id, parsed.data));
          notify('草稿已保存，已发布版本不变。');
        } else if (action === 'publish') {
          accept(await api.publish(def.id));
          notify('新版本已发布');
        } else {
          let args: unknown;
          try {
            args = JSON.parse(raw);
          } catch {
            return fail('请输入合法的 JSON 对象。');
          }
          if (!args || Array.isArray(args) || typeof args !== 'object') return fail('输入必须是 JSON 对象。');
          if (action === 'debug' && node) setDebug(await api.debug(def.id, node.id, args as Record<string, unknown>));
          if (action === 'run') {
            const job = await api.start(def.id, args as Record<string, unknown>);
            close();
            showRun(job.id);
            selectTab('history');
          }
        }
      }
    } catch (err) {
      fail(err instanceof Error ? err.message : '操作失败，请重试。');
    } finally {
      mark(false);
    }
  }
  const alert = error && <Alert tone="danger">{error}</Alert>;
  return (
    <section className={['wfs', studioCss['studio']].join(' ')} ref={editor} aria-label="工作流中心">
      <TabBar
        label="工作流中心视图"
        tabs={tabs}
        activeKey={tab}
        onSelect={(key) => {
          if (!busy) {
            selectTab(key);
            showRun('');
            fail('');
            notify('');
          }
        }}
      />
      {tab === 'editor' ? (
        <>
          <div className="wfs-row">
            <Button disabled={busy || !!draft || !initial} onClick={() => open('new')}>
              新建草稿
            </Button>
            <Button disabled={busy || !!draft} onClick={() => reload((x) => x + 1)}>
              刷新
            </Button>
            <Button
              disabled={busy || !draft || archived}
              onClick={() => {
                resetEditor((x) => x + 1);
                edit(undefined);
                pick('');
                fail('');
              }}
            >
              放弃修改
            </Button>
            <Button
              disabled={busy || !def || archived || (!draft && def.status === 'published')}
              onClick={() => void act('save')}
            >
              保存草稿
            </Button>
            <Button
              variant="primary"
              disabled={busy || !!draft || def?.status !== 'draft'}
              onClick={() => void act('publish')}
            >
              发布版本
            </Button>
            <Button disabled={busy || !def?.published || archived} onClick={() => open('run')}>
              手动试跑
            </Button>
            <Button disabled={busy || !node || !!draft || archived || unsupportedDebug} onClick={() => open('debug')}>
              单节点调试
            </Button>
            {unsupportedDebug && <small>当前步骤版本不支持安全试跑，无法单节点调试。</small>}
            {draft ? (
              <Tag color="yellow">未保存 · 保存后可调试与发布</Tag>
            ) : (
              notice && <span role="status">{notice}</span>
            )}
          </div>
          {!dialog && alert}
          <div className="wfs-grid">
            <aside className="wfs-list" aria-label="工作流定义">
              {defs.map((d) => (
                <Button
                  className="wfs-item"
                  key={d.id}
                  aria-pressed={d.id === current}
                  disabled={busy || !!draft}
                  onClick={() => {
                    select(d.id);
                    pick('');
                    notify('');
                    fail('');
                  }}
                >
                  <strong>{d.name}</strong>
                  <small>
                    {teams.find((t) => t.teamId === d.teamId)?.name ?? d.teamId} · v{d.version} · {d.graph.nodes.length}{' '}
                    节点
                  </small>
                  <Tag color={d.status === 'published' ? 'green' : 'gray'}>
                    {{ draft: '草稿', published: '已发布', archived: '已归档' }[d.status]}
                  </Tag>
                </Button>
              ))}
              {!defs.length && <small>{busy ? '正在加载…' : '暂无工作流定义'}</small>}
            </aside>
            {def ? (
              <>
                <div className="wfs-form">
                  {!archived && (
                    <div className="wfs-row">
                      <Choice
                        title="节点类型"
                        value={kind}
                        set={setKind}
                        options={kinds.map((k) => [k, nodeTypes[k]])}
                      />
                      <Input
                        aria-label="节点标识"
                        placeholder="节点标识（自动编号）"
                        value={nodeName}
                        onChange={(e) => setNodeName(e.target.value)}
                      />
                      <Button disabled={busy || !initial || nodes.length >= 500} onClick={add}>
                        添加节点
                      </Button>
                    </div>
                  )}
                  <WorkflowGraphViewer graph={{ nodes }} selectedId={node?.id} onSelect={selectNode} />
                  <Choice
                    title="选中节点"
                    options={nodes.map((x) => [x.id, x.id + ' · ' + nodeTypes[x.kind]])}
                    value={node?.id ?? ''}
                    set={selectNode}
                  />
                </div>
                {node && (
                  <fieldset
                    className="wfs-panel wfs-form"
                    disabled={busy || archived}
                    key={def.id + ':' + node.id + ':' + !!archived + ':' + epoch}
                  >
                    <legend>节点属性</legend>
                    <NodeProperties
                      node={node}
                      ids={nodes.filter((x) => x !== node).map((x) => x.id)}
                      steps={steps}
                      childrenDefs={childrenDefs}
                      set={(next) => edit(nodes.map((n) => (n === node ? next : n)))}
                    />
                    <Button danger disabled={nodes.length === 1} onClick={remove}>
                      删除节点
                    </Button>
                  </fieldset>
                )}
              </>
            ) : (
              !busy && <Empty title="创建草稿，开始编排" description="选择所属团队后添加步骤与审批节点。" />
            )}
          </div>
          {dialog === 'new' && (
            <Dialog title="新建草稿" onClose={close} closeDisabled={busy}>
              <div className="wfs-form">
                <label>
                  工作流名称
                  <Input value={name} maxLength={128} onChange={(e) => rename(e.target.value)} />
                </label>
                {teamId ? (
                  <small>所属团队 · {teams.find((t) => t.teamId === teamId)?.name ?? teamId}</small>
                ) : (
                  <Choice title="所属团队" value={team} set={choose} options={teams.map((t) => [t.teamId, t.name])} />
                )}
                {alert}
                <Button variant="primary" disabled={busy || !team || !name.trim()} onClick={() => void act('new')}>
                  创建草稿
                </Button>
              </div>
            </Dialog>
          )}
          {(dialog === 'run' || dialog === 'debug') && (
            <Drawer
              mask
              footer={null}
              size="md"
              title={dialog === 'run' ? '手动试跑 · 已发布 v' + def?.version : '单节点调试 · ' + node?.id}
              onClose={close}
              closeDisabled={busy}
            >
              <div className="wfs-form">
                {dialog === 'run' ? (
                  <Alert tone="warning">将实际执行已发布版本，可能触发写入或审批。</Alert>
                ) : (
                  <small>仅读取已保存节点，使用模拟变量进行安全试跑。</small>
                )}
                <label>
                  {dialog === 'run' ? '运行输入 JSON' : '模拟变量 mockVariables JSON'}
                  <Textarea rows={6} value={raw} onChange={(e) => type(e.target.value)} />
                </label>
                {alert}
                <Button disabled={busy} variant="primary" onClick={() => void act(dialog)}>
                  {dialog === 'run' ? '启动运行' : '开始调试'}
                </Button>
                {debug && <WorkflowRunInspector nodes={[]} debugResult={debug} />}
              </div>
            </Drawer>
          )}
        </>
      ) : tab === 'history' ? (
        <RunHistory api={api} defs={defs} initialId={runId} teamId={teamId} />
      ) : (
        <TriggerPanel api={api} defs={defs} teamId={teamId} />
      )}
    </section>
  );
}
