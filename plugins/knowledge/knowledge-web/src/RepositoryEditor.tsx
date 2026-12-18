// B10 Repositories & Project Parameters Page with org autonomy ceiling enforcement (SF-8 T010, D-9, R-knowledge-001, TC-UI-005).
import { useLayoutEffect, useRef, useState } from 'react';
import { compareAutonomyLevels, type KnowledgeAutonomyLevel } from '@fasrun/plugin-knowledge-common';
import { X } from '@fasrun/ui';
import type { KnowledgeWebActions, KnowledgeWebStateSnapshot, RepoSettingView } from './types.js';

const ENV_TEMPLATES = [
  'Node 24 + PG 17 标准沙箱',
  'Go 1.24 零外网安全沙箱',
  'Node 24 + Chrome 无障碍校验环境',
] as const;

export function RepositoryEditor({
  item,
  state,
  save,
  close,
}: {
  item: RepoSettingView;
  state: KnowledgeWebStateSnapshot;
  save: NonNullable<KnowledgeWebActions['updateRepoSetting']>;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const discard = useRef<HTMLDialogElement>(null);
  const [process, setProcess] = useState(item.defaultProcessTemplateKey);
  const [environment, setEnvironment] = useState(item.defaultEnvTemplateName);
  const [level, setLevel] = useState(item.autonomyLevel);
  const [error, setError] = useState('');
  useLayoutEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  function requestClose() {
    if (
      process !== item.defaultProcessTemplateKey ||
      environment !== item.defaultEnvTemplateName ||
      level !== item.autonomyLevel
    )
      discard.current?.showModal();
    else close();
  }
  function submit() {
    if (compareAutonomyLevels(level, state.orgMaxAutonomyLevel) > 0) {
      setError('仓库自主等级 ' + level + ' 不可超过组织安全上限 ' + state.orgMaxAutonomyLevel + '。');
      return;
    }
    save({
      repo: item.repo,
      defaultProcessTemplateKey: process,
      defaultEnvTemplateName: environment,
      autonomyLevel: level,
    });
  }
  return (
    <dialog
      className="drawer-panel"
      aria-label="编辑仓库设置"
      ref={dialog}
      data-testid={'repo-editor-' + item.repo}
      onCancel={(e) => {
        if (e.target === e.currentTarget) {
          e.preventDefault();
          requestClose();
        }
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && e.clientX < e.currentTarget.getBoundingClientRect().left) requestClose();
      }}
    >
      <div className="drawer-head">
        <strong>编辑仓库设置</strong>
        <button className="icon-btn" aria-label="关闭" onClick={requestClose}>
          <X size={16} />
        </button>
      </div>
      <div className="drawer-body">
        <strong className="mono">{item.repo}</strong>
        <label className="form-field">
          <span className="form-label">仓库自主等级（组织上限 {state.orgMaxAutonomyLevel}）</span>
          <select
            className="form-select"
            aria-label="仓库自主等级"
            data-testid={'repo-autonomy-select-' + item.repo}
            value={level}
            onChange={(e) => {
              setLevel(e.target.value as KnowledgeAutonomyLevel);
              setError('');
            }}
          >
            <option value="L1">L1（最严格）</option>
            <option value="L2">L2（标准把关）</option>
            <option value="L3">L3（高自主）</option>
          </select>
        </label>
        {error && (
          <p className="repo-error" role="alert" data-testid="repo-autonomy-error">
            {error}
          </p>
        )}
        <label className="form-field">
          <span className="form-label">默认处理流程</span>
          <select
            className="form-select"
            aria-label="默认处理流程"
            value={process}
            onChange={(e) => setProcess(e.target.value)}
          >
            {!state.processTemplates.some((t) => t.templateKey === process) && (
              <option value={process}>{process}</option>
            )}
            {state.processTemplates.map((t) => (
              <option key={t.templateKey} value={t.templateKey}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label className="form-field">
          <span className="form-label">默认执行环境模板</span>
          <select
            className="form-select"
            aria-label="默认执行环境模板"
            value={environment}
            onChange={(e) => setEnvironment(e.target.value)}
          >
            {[...new Set([...ENV_TEMPLATES, item.defaultEnvTemplateName])].map((env) => (
              <option key={env}>{env}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="drawer-foot">
        <button className="btn btn-outline" onClick={requestClose}>
          取消
        </button>
        <button className="btn btn-primary" data-testid={'repo-save-btn-' + item.repo} onClick={submit}>
          保存仓库设置
        </button>
      </div>
      <dialog ref={discard} className="discard" aria-label="存在未保存的仓库设置">
        <h3>存在未保存的仓库设置</h3>
        <p>关闭后将丢失未保存的修改，是否放弃？</p>
        <div className="drawer-foot">
          <button className="btn btn-outline" onClick={() => discard.current?.close()}>
            继续编辑
          </button>
          <button
            className="btn btn-primary"
            onClick={() => {
              discard.current?.close();
              close();
            }}
          >
            放弃并关闭
          </button>
        </div>
      </dialog>
    </dialog>
  );
}
