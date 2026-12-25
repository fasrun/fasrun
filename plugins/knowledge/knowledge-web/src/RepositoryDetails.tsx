import { processVersion } from './process-version.js';
import { Button, Settings, ShieldCheck, useFasrunLocale } from '@fasrun/ui';
import { repositoryMessages } from './repository-messages.js';
import type { KnowledgeWebStateSnapshot, RepoSettingView } from './types.js';
const levels = { L1: '只规划', L2: '人工合并', L3: '规则放行' };
export function RepositoryDetails({
  item,
  extra,
  state,
  runs,
  editable,
  onSpecs,
  onEdit,
  busy,
}: {
  item: RepoSettingView;
  extra: React.ReactNode;
  state: KnowledgeWebStateSnapshot;
  runs: boolean;
  editable: boolean;
  onSpecs: (() => void) | undefined;
  onEdit: (() => void) | undefined;
  busy: boolean;
}) {
  const locale = useFasrunLocale();
  const msg = repositoryMessages(locale);
  const flow = state.processTemplates.find((t) => t.templateKey === item.defaultProcessTemplateKey);
  const file = state.fasfiles.find((f) => f.repo === item.repo);
  return (
    <div className="inspector-card">
      <div className="ins-body" key={String(runs)}>
        <p className="ins-perm-bar">
          <ShieldCheck size={15} />
          {editable ? msg('可编辑仓库设置') : msg('当前仅可查看')} {msg('· 组织自主等级上限')}{' '}
          {state.orgMaxAutonomyLevel}
        </p>
        {runs ? (
          <>
            <section className="ins-sec">
              <h3 className="ins-k">{msg('进行中工作')}</h3>
              <strong>
                {item.activeWorksCount} {msg('项')}
              </strong>
            </section>
            {[msg('最近 CI 状态'), msg('平台连接状态')].map((name) => (
              <section className="ins-sec" key={name}>
                <h3 className="ins-k">{name}</h3>
                <p>{msg('暂无数据')}</p>
              </section>
            ))}
          </>
        ) : (
          <>
            <section className="ins-sec">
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
            <section className="ins-sec ins-autonomy">
              <h3 className="ins-k">{msg('自主等级与风险分级合并')}</h3>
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
            <section className="ins-sec">
              <h3 className="ins-k">{msg('工作流')}</h3>
              <strong>{msg('按组织/团队工作流规则自动匹配')}</strong>
              {item.defaultProcessTemplateKey && (
                <span className="rt-sub">
                  {msg('兜底工作流')} · {flow ? flow.name + ' ' + processVersion(flow) : item.defaultProcessTemplateKey}
                </span>
              )}
            </section>
            <section className="ins-sec">
              <h3 className="ins-k">{msg('执行环境模板')}</h3>
              <strong className="env">{item.defaultEnvTemplateName}</strong>
            </section>
            <section className="ins-sec ins-source">
              <h3 className="ins-k">{msg('主分支 Fasfile')}</h3>
              <span className="mono">
                {file ? file.branch + '@' + file.commitSha.slice(0, 7) : msg('暂无同步数据')}
              </span>
            </section>
            <section className="ins-sec">
              <h3 className="ins-k">{msg('Fasfile 内容')}</h3>
              {file ? <pre>{file.rawYaml}</pre> : msg('暂无数据')}
            </section>
          </>
        )}
        <span className="rt-sub">
          {msg('更新于')} {new Date(item.updatedAt).toLocaleString(locale, { hour12: false })}
        </span>
      </div>
      <footer className="ins-foot">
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
