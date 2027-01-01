import {
  bodies,
  dependencies,
  graphLayers,
  type ExecutableGraph,
  type WorkflowNode,
  type WorkflowNodeExecution,
  type SingleNodeDebugResult,
} from '@fasrun/plugin-workflow-common';
import { Button, Tag, Empty, Alert, type TagColor } from '@fasrun/ui';
import { ArrowRight, Box, GitBranch, GitFork, Repeat, RotateCw } from 'lucide-react';
import { viewerStyles } from './viewer-styles.js';

export const nodeTypes = {
  sub_workflow: '子流程',
  step: '步骤',
  branch: '条件分支',
  parallel: '并行',
  iteration: '迭代',
  bounded_loop: '有限循环',
};
const icons = {
  sub_workflow: GitBranch,
  step: Box,
  branch: GitBranch,
  parallel: GitFork,
  iteration: Repeat,
  bounded_loop: RotateCw,
};
const labels = {
  pending: '待执行',
  running: '运行中',
  waiting: '等待唤醒',
  resolved: '成功',
  failed: '失败',
  skipped: '已跳过',
  aborted: '已中止',
};
type Status = keyof typeof labels;
const colors: Record<Status, TagColor> = {
  pending: 'gray',
  running: 'blue',
  waiting: 'yellow',
  resolved: 'green',
  failed: 'red',
  skipped: 'gray',
  aborted: 'red',
};
function StatusBadge({ status }: { status: Status }) {
  return <Tag color={colors[status]}>{labels[status]}</Tag>;
}
export interface WorkflowGraphViewerProps {
  selectedId?: string | undefined;
  onSelect?: (id: string) => void;
  graph: ExecutableGraph;
  statuses?: Readonly<Record<string, Status>>;
}
export function WorkflowGraphViewer({ graph, statuses = {}, selectedId, onSelect }: WorkflowGraphViewerProps) {
  let layers: WorkflowNode[][];
  try {
    layers = graphLayers(graph.nodes);
  } catch {
    return <Alert tone="danger">图中存在循环或无效依赖</Alert>;
  }
  const owners = new Map(
    graph.nodes.flatMap((n) => bodies(n).flatMap((body, i) => body.map((id) => [id, n.id + ' · ' + (i + 1)] as const))),
  );
  return (
    <section className="wf-replay" aria-label="工作流拓扑">
      <style>{viewerStyles}</style>
      <ol className="wf-layers" tabIndex={0} aria-label="按依赖分层的节点">
        {layers.map((layer, i) => (
          <li key={i}>
            <div className="wf-heading">
              第 {i + 1} 层 · {layer.length} 节点{i < layers.length - 1 && <ArrowRight size={15} aria-hidden />}
            </div>
            <ol>
              {layer.map((n) => {
                const Icon = icons[n.kind],
                  status = statuses[n.id] ?? 'pending';
                return (
                  <li key={n.id} data-selected={selectedId === n.id} data-status={status} className="wf-node">
                    <div className="wf-line">
                      <Icon size={16} aria-hidden />
                      <strong>{nodeTypes[n.kind]}</strong>
                      {onSelect && (
                        <Button
                          className="wf-pick"
                          type="button"
                          aria-pressed={selectedId === n.id}
                          aria-label={'选择节点 ' + n.id}
                          onClick={() => onSelect(n.id)}
                        />
                      )}
                      <StatusBadge status={status} />
                    </div>
                    <code>{n.id}</code>
                    {owners.has(n.id) && <small>所属容器 {owners.get(n.id)}</small>}
                    {dependencies(n).length > 0 && <small>依赖 {dependencies(n).join('、')}</small>}
                    {n.kind === 'step' && (
                      <small>
                        {n.catalogKey} @ {n.catalogVersion}
                      </small>
                    )}
                    {n.kind === 'step' && n.errorStrategy?.mode === 'fail_branch' && (
                      <small className="wf-failure">失败 → {n.errorStrategy.targetStepId}</small>
                    )}
                    {n.kind === 'sub_workflow' && (
                      <small>
                        {n.definitionId}
                        {n.next && ' → ' + n.next}
                      </small>
                    )}
                    {n.kind === 'branch' && (
                      <small>
                        命中 → {n.trueTarget} · 否则 → {n.falseTarget}
                      </small>
                    )}
                    {n.kind === 'bounded_loop' && <small>最多 {n.maxIterations} 次</small>}
                    {bodies(n).map((body, j) => (
                      <small key={j}>
                        {n.kind === 'parallel' ? '分支 ' + (j + 1) : '循环体'} · {body.join(' → ')}
                      </small>
                    ))}
                  </li>
                );
              })}
            </ol>
          </li>
        ))}
      </ol>
    </section>
  );
}
export interface WorkflowRunInspectorProps {
  nodes: readonly WorkflowNodeExecution[];
  debugResult?: SingleNodeDebugResult;
}
function Result({ node }: { node: WorkflowNodeExecution | SingleNodeDebugResult }) {
  return (
    <>
      <div className="wf-line">
        <code>{node.nodeId}</code>
        {'nodeKind' in node && nodeTypes[node.nodeKind]}
        <StatusBadge status={node.status} />
        {node.tainted ? <Tag color="yellow">含污点</Tag> : <Tag>无污点</Tag>}
        {'durationMs' in node && <code>{node.durationMs} ms</code>}
      </div>
      <small>
        {'inputsSummary' in node && node.inputsSummary + ' → '}
        {node.outputsSummary}
      </small>
      {node.errorCode && (
        <code className="wf-failure">
          {node.errorCode} · {node.errorKind}
        </code>
      )}
    </>
  );
}
export function WorkflowRunInspector({ nodes, debugResult }: WorkflowRunInspectorProps) {
  return (
    <section className="wf-replay" aria-label="工作流运行详情">
      <style>{viewerStyles}</style>
      {nodes.length ? (
        <ol className="wf-track" aria-label="节点执行时间线">
          {nodes.map((node, i) => (
            <li key={i} data-status={node.status}>
              <Result node={node} />
            </li>
          ))}
        </ol>
      ) : debugResult ? null : (
        <Empty title="暂无执行记录" compact />
      )}
      {debugResult && (
        <section className="wf-debug" aria-label="单节点调试">
          <strong>单节点调试 · 试跑</strong>
          <Result node={debugResult} />
        </section>
      )}
    </section>
  );
}
