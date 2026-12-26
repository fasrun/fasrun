import { useState, type ReactNode } from 'react';
import { Select } from '@fasrun/ui';
import {
  matchWorkflowTemplate,
  PROCESS_RULES,
  workflowStages,
  type KnowledgeWorkType,
} from '@fasrun/plugin-knowledge-common';
import { processVersion } from './process-version.js';
import { Sheet } from './KnowledgeControls.js';
import type { ProcessTemplateView as Flow } from './types.js';

export function WorkflowMatchSimulator({
  flows,
  draft,
  close,
  chain,
}: {
  flows: Flow[];
  draft?: Flow;
  close: () => void;
  chain: (flow: Flow) => ReactNode;
}) {
  const [workType, setWorkType] = useState<KnowledgeWorkType>(draft?.applicableWorkTypes[0] ?? 'feature');
  const [level, setLevel] = useState('standard');
  const [repos, count] = useState(1);
  const [days, estimate] = useState(1);
  const [flags, toggle] = useState({
    scan: false,
    high: false,
    isBot: false,
    missingExpected: false,
    missingReproduction: false,
  });
  const catalog = draft
    ? flows.some((f) => f.templateKey === draft.templateKey)
      ? flows.map((f) => (f.templateKey === draft.templateKey ? draft : f))
      : [...flows, draft]
    : flows;
  const { matched, reason, matchedRules, fallbackUsed, candidates } = matchWorkflowTemplate(catalog, {
    workType,
    specLevel: level,
    repoCount: repos,
    estimatedDays: days,
    source: flags.scan ? 'scan' : '',
    severity: flags.high ? 'high' : '',
    isBot: flags.isBot,
    missingExpected: flags.missingExpected,
    missingReproduction: flags.missingReproduction,
  });
  return (
    <Sheet small title="路由试运行" close={close}>
      <section className="flow-stack route-simulator">
        <span className="wf-sub">
          {draft ? '包含当前未发布草稿 · ' : ''}仅模拟条件路由，不创建工作。未指定仓库时按组织规则兜底。
        </span>
        <div className="form-grid">
          <label className="form-field">
            工单类型
            <Select
              aria-label="模拟工单类型"
              value={workType}
              onValueChange={(v) => setWorkType(v as KnowledgeWorkType)}
            >
              <option value="feature">新功能</option>
              <option value="bug">缺陷修复</option>
              <option value="maintenance">维护</option>
              <option value="exploration">技术调研</option>
            </Select>
          </label>
          <label className="form-field">
            规格层级
            <Select aria-label="模拟规格层级" value={level} onValueChange={setLevel}>
              <option value="standard">标准</option>
              <option value="small">小改动</option>
              <option value="clarify">先澄清</option>
            </Select>
          </label>
          <label className="form-field">
            涉及仓库数
            <input
              className="input"
              type="number"
              min={1}
              value={repos}
              onChange={(e) => count(Math.max(1, Math.trunc(Number(e.target.value))))}
            />
          </label>
          <label className="form-field">
            预计天数
            <input
              className="input"
              type="number"
              min={0}
              value={days}
              onChange={(e) => estimate(Math.max(0, Number(e.target.value)))}
            />
          </label>
        </div>
        <div className="k-row">
          {(Object.keys(flags) as (keyof typeof flags)[]).map((k) => (
            <label key={k} className="chapter-chip">
              <input type="checkbox" checked={flags[k]} onChange={(e) => toggle({ ...flags, [k]: e.target.checked })} />
              {
                {
                  scan: '代码扫描告警',
                  high: '高 / 严重级别',
                  isBot: '发送方 bot',
                  missingExpected: '缺少期望行为',
                  missingReproduction: '缺少复现步骤',
                }[k]
              }
            </label>
          ))}
        </div>
        <div className="d-card" aria-live="polite">
          <div className="k-row">
            <span className={'pill pill-' + (fallbackUsed ? 'orange' : 'green')}>
              {fallbackUsed ? '回落兜底' : '条件命中'}
            </span>
            {matched && (
              <strong>
                {matched.name || '未命名'} · {processVersion(matched)}
                {matched === draft ? '（草稿）' : ''}
              </strong>
            )}
          </div>
          <div className="wf-sub">{reason}</div>
          {matched && (
            <>
              <div className="k-row">
                {matchedRules.map((k) => (
                  <span className="pill pill-blue" key={k}>
                    {PROCESS_RULES[k]}
                  </span>
                ))}
              </div>
              {chain(matched)}
              <div className="k-row">
                {workflowStages(matched.frontPhaseDefinition?.['stepExecutors']).map((s) => (
                  <span key={s.label} className="pill pill-neutral">
                    {s.label} · {s.executor}
                    {s.configured ? ' / ' + s.model : ''}
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
        <strong>候选排序 · {candidates.length}</strong>
        {candidates.map((f, i) => (
          <div className="k-between" key={f.id}>
            <span>
              {i + 1}. {f.name || '未命名'} {processVersion(f)}
              {f === draft ? '（草稿）' : ''}
            </span>
            {f === matched && <span className="pill pill-blue">主命中</span>}
          </div>
        ))}
      </section>
    </Sheet>
  );
}
