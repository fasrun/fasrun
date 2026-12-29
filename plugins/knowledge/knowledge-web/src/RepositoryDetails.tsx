import { useState } from 'react';
import { RepositoryMap } from './RepositoryMap.js';
import { ActiveWorks, mainline, connectionLabel, hasFasfile } from './RepositoryHealth.js';
import { processVersion } from './process-version.js';
import { Button, Settings, ShieldCheck, useFasrunLocale } from '@fasrun/ui';
import { repositoryMessages } from './repository-messages.js';
import type { KnowledgeWebStateSnapshot, RepoSettingView, RepositoryTools } from './types.js';
const levels = { L1: '只规划', L2: '人工合并', L3: '规则放行' };
export function RepositoryDetails({
  item,
  extra,
  state,
  tab,
  operations,
  showDialog,
  dirty,
  editable,
  onSpecs,
  onEdit,
  busy,
}: {
  item: RepoSettingView;
  extra: React.ReactNode;
  state: KnowledgeWebStateSnapshot;
  tab: 'runs' | 'overview' | 'map';
  operations: RepositoryTools | undefined;
  showDialog: (kind: 'onboard' | 'unbind') => void;
  dirty: boolean;
  editable: boolean;
  onSpecs: (() => void) | undefined;
  onEdit: (() => void) | undefined;
  busy: boolean;
}) {
  const [checking, setChecking] = useState(false);
  const [check, setCheck] = useState('');
  const runs = tab === 'runs';
  const connector = item.connector;
  const health = item.specHealth;
  const locale = useFasrunLocale();
  const msg = repositoryMessages(locale);
  const flow = state.processTemplates.find((t) => t.templateKey === item.defaultProcessTemplateKey);
  const file = state.fasfiles.find((f) => f.repo === item.repo);
  const connection = (
    <section className="ins-sec fr-form-card rp-wide">
      <div className="rp-pair">
        <h3>绑定连接器</h3>
        <span className={'repo-ci ' + (connector?.healthStatus ?? '')}>{connectionLabel(connector?.healthStatus)}</span>
      </div>
      {connector ? (
        <>
          <strong>
            {connector.name} · {connector.connectorCode} {connector.authKind}
          </strong>
          <div className="rp-field">
            授权 Scope <code>{connector.scope.join('、') || '未命中'}</code>
          </div>
          {runs && (
            <>
              <p>Webhook · {connector.webhook === undefined ? '未上报' : connector.webhook ? '已配置' : '未配置'}</p>
              <p className="rt-sub">
                最近同步 ·{' '}
                {connector.lastSyncedAt || file?.syncedAt
                  ? new Date(connector.lastSyncedAt || file!.syncedAt).toLocaleString(locale)
                  : '尚未同步'}{' '}
                {connector.lastSyncSummary}
              </p>
              {operations?.verify && (
                <Button
                  size="sm"
                  disabled={busy || checking || dirty}
                  onClick={() => {
                    setChecking(true);
                    void operations.verify!(item.repo)
                      .then(() => setCheck('连接检查完成'))
                      .catch(() => setCheck('连接检查失败，请检查授权。'))
                      .finally(() => setChecking(false));
                  }}
                >
                  重新检查连通性
                </Button>
              )}
              {check && <span role="status">{check}</span>}
            </>
          )}
        </>
      ) : (
        <p>未绑定可见连接器，请联系团队管理员核对。</p>
      )}
    </section>
  );
  return (
    <div className="inspector-card fr-drawer-form">
      <div className="ins-body fr-form-body fr-form-body-grid" key={tab}>
        <p className="ins-perm-bar">
          <ShieldCheck size={15} />
          {editable ? msg('可编辑仓库设置') : msg('当前仅可查看')} {msg('· 组织自主等级上限')}{' '}
          {state.orgMaxAutonomyLevel}
        </p>
        {tab === 'map' ? (
          <RepositoryMap repo={item.repo} operations={operations} file={file} />
        ) : runs ? (
          <>
            <section className="ins-sec fr-form-card rp-wide">
              <h3 className="ins-k">进行中工作 · {item.activeWorksCount}</h3>
              {item.activeWorksCount ? <ActiveWorks item={item} /> : <p>当前无进行中工作</p>}
            </section>
            {connection}
            <section className="ins-sec fr-form-card rp-wide">
              <h3 className="ins-k">主干规格与追溯健康</h3>
              {health ? (
                <>
                  <strong>{mainline(item).label}</strong>
                  <p>
                    {health.specCount} 份规格 · {health.scenarioCount} 个场景 · {health.passingScenarios} 通过 ·{' '}
                    {health.failingScenarios} 失败
                  </p>
                  <p className="rt-sub">
                    追溯{health.traceVerified ? '已核对' : '尚未核对'} · {health.openDriftCount} 项待处理漂移
                  </p>
                </>
              ) : (
                <p>尚未同步主干规格</p>
              )}
            </section>
            {editable && operations?.unbind && (
              <section className="ins-sec fr-form-card rp-wide rp-danger">
                <h3 className="ins-k">危险操作</h3>
                <p>仅移除绑定和缓存，保留远端仓库、历史工作与审计记录。</p>
                <Button variant="danger" size="sm" disabled={busy || dirty} onClick={() => showDialog('unbind')}>
                  安全解绑仓库
                </Button>
                {dirty && <small>请先保存或放弃配置草稿</small>}
              </section>
            )}
          </>
        ) : (
          <>
            {!hasFasfile(file) && (
              <section className="ins-sec fr-form-card rp-wide rp-legacy">
                <h3>存量仓库尚未配置 Fasfile</h3>
                <p>接入完成前仍可正常受理工作。通过 PR 评审补齐项目约束与能力规格。</p>
                {operations?.onboard ? (
                  <Button size="sm" variant="primary" disabled={busy} onClick={() => showDialog('onboard')}>
                    一键发起存量项目接入
                  </Button>
                ) : (
                  <small>请联系有知识编辑和工作创建权限的成员发起接入。</small>
                )}
              </section>
            )}
            <section className="ins-sec fr-form-card">
              <h3 className="ins-k">{msg('仓库信息')}</h3>
              <div className="repo-summary">
                <div>
                  <span className="rt-sub">{msg('默认团队')}</span>
                  <strong>{item.teamName}</strong>
                </div>
                <div>
                  <span className="rt-sub">{msg('默认分支')}</span>
                  <strong>{file?.branch ?? '—'}</strong>
                </div>
              </div>
            </section>
            <section className="ins-sec fr-form-card ins-autonomy">
              <h3 className="ins-k">{msg('自主等级与风险分级合并')}</h3>
              <p className="rt-sub">
                组织上限 {state.orgMaxAutonomyLevel} ≥ 仓库等级 {item.autonomyLevel} ≥ Fasfile 仅可收紧
              </p>
              <div className={'ladder-box' + (item.autonomyLevel === 'L3' ? ' is-l3' : '')}>
                <div className="ladder-steps">
                  {Object.entries(levels).map(([key, label]) => (
                    <span key={key} className={'ladder-step' + (key === item.autonomyLevel ? ' active' : '')}>
                      {key} {msg(label)}
                    </span>
                  ))}
                </div>
                <strong>
                  {item.autonomyLevel} · {msg(levels[item.autonomyLevel])}
                </strong>
              </div>
            </section>
            <section className="ins-sec fr-form-card">
              <h3 className="ins-k">{msg('工作流')}</h3>
              <strong>{msg('按组织/团队工作流规则自动匹配')}</strong>
              {item.defaultProcessTemplateKey && (
                <span className="rt-sub">
                  {msg('兜底工作流')} · {flow ? flow.name + ' ' + processVersion(flow) : item.defaultProcessTemplateKey}
                </span>
              )}
            </section>
            <section className="ins-sec fr-form-card">
              <h3 className="ins-k">{msg('执行环境模板')}</h3>
              <strong className="env">{item.defaultEnvTemplateName}</strong>
            </section>
            <section className="ins-sec fr-form-card ins-source">
              <h3 className="ins-k">{msg('主分支 Fasfile')}</h3>
              <span className="mono">
                {file ? file.branch + '@' + file.commitSha.slice(0, 7) : msg('暂无同步数据')}
              </span>
            </section>
            {connection}
          </>
        )}
        <span className="rt-sub">
          {msg('更新于')} {new Date(item.updatedAt).toLocaleString(locale, { hour12: false })}
        </span>
      </div>
      <footer className="ins-foot fr-form-footer">
        {extra}
        {onSpecs && (
          <Button size="sm" disabled={busy} onClick={onSpecs}>
            {msg('查看现行规格')}
          </Button>
        )}
        {onEdit && (
          <Button size="sm" variant="primary" disabled={busy} onClick={onEdit}>
            <Settings size={14} />
            {msg('编辑配置')}
          </Button>
        )}
      </footer>
    </div>
  );
}
