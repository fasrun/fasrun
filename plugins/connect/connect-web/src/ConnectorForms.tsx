import { ConnectorTabs, PolicyFields, defaultPolicies, MappingEditor } from './connector-settings.js';
import type { ConnectorMappings, ConnectorPolicies } from '@fasrun/plugin-connect-common';
import { useState } from 'react';
import { KeyRound, RefreshCw, Check, ShieldCheck, Info, useFasrunLocale } from '@fasrun/ui';
import {
  collaborationRegistration,
  type IntegrationProvider,
  MCP_CLIENT_GROUPS,
  type McpClientGroup,
} from '@fasrun/plugin-connect-common';
import { repositoryMessages } from './repository-messages.js';
import type { McpClientView } from './types.js';
import { PlatformIcon } from './PlatformIcon.js';

export const platforms = {
  github: 'GitHub',
  gitlab: 'GitLab',
  gitee: 'Gitee',
  custom: '自建 Git',
  jira: 'Jira Cloud',
  feishu: '飞书',
} satisfies Record<IntegrationProvider, string>;
export const groups: Record<McpClientGroup, string> = {
  work: '工作',
  spec: '规格',
  todo: '待办',
  knowledge: '知识',
  data: '数据引用',
  admin: '管理组（独立端点）',
};
function textFields(form: HTMLFormElement): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [key, value] of new FormData(form)) {
    if (typeof value === 'string' && value.trim()) values[key] = value.trim();
  }
  return values;
}
type FormProps = { busy: boolean; close: () => void; error: string };
function Footer({
  busy,
  close,
  seal,
  label,
  probe,
}: Omit<FormProps, 'error'> & { seal: string; label: string; probe?: boolean }) {
  const msg = repositoryMessages(useFasrunLocale());
  return (
    <footer className="drawer-footer">
      {probe ? (
        <button type="submit" value="test" className="btn btn-secondary btn-sm" disabled={busy}>
          <RefreshCw size={14} />
          {msg('测试连接')}
        </button>
      ) : (
        <span className="security-seal">
          <ShieldCheck size={14} />
          {msg(seal)}
        </span>
      )}
      <div className="connector-actions">
        <button
          type="button"
          className={probe ? 'btn btn-secondary btn-sm' : 'btn btn-secondary'}
          onClick={close}
          disabled={busy}
        >
          {msg('取消')}
        </button>
        <button
          type="submit"
          data-testid={label === '加入白名单' ? 'c9-mcp-register-btn' : 'c9-register-submit'}
          disabled={busy}
          className={probe ? 'btn btn-primary btn-sm' : 'btn btn-primary'}
        >
          {probe && <Check size={14} />}
          {busy ? msg('处理中…') : msg(label)}
        </button>
      </div>
    </footer>
  );
}
function Secret({ name, label, required }: { name: string; label: string; required: boolean }) {
  const msg = repositoryMessages(useFasrunLocale());
  return (
    <div className="form-group">
      <label className="form-label" htmlFor={'c9-' + name}>
        {msg(label)}
      </label>
      <div className="input-wrap">
        <input
          className="field-input"
          type="password"
          autoComplete="new-password"
          id={'c9-' + name}
          required={required}
          name={name}
          spellCheck={false}
        />
      </div>
    </div>
  );
}
function CollaborationFields({ provider }: { provider: 'jira' | 'feishu' }) {
  const msg = repositoryMessages(useFasrunLocale());
  return (
    <>
      <label className="form-group">
        {msg('连接器名称')}
        <input className="field-input" required name="name" maxLength={120} autoComplete="off" />
      </label>
      {provider === 'jira' ? (
        <>
          <label className="form-group">
            {msg('Jira 站点地址')}
            <input
              className="field-input"
              type="url"
              required
              name="siteUrl"
              placeholder="https://example.atlassian.net"
            />
          </label>
          <label className="form-group">
            {msg('Atlassian 账号邮箱')}
            <input className="field-input" type="email" required name="accountEmail" maxLength={254} />
          </label>
          <label className="form-group">
            {msg('项目键')}
            <input
              className="field-input"
              name="projectKey"
              required
              pattern="[A-Za-z0-9_]{1,32}"
              maxLength={32}
              placeholder="APP"
            />
          </label>
          <Secret name="token" label="API Token" required />
          <Secret name="webhookSecret" label="Webhook 密钥" required />
        </>
      ) : (
        <>
          <label className="form-group">
            App ID
            <input
              className="field-input"
              name="appId"
              required
              maxLength={128}
              placeholder="cli_…"
              autoComplete="off"
            />
          </label>
          <label className="form-group">
            {msg('授权范围（租户或群聊 ID）')}
            <input className="field-input" required name="scope" maxLength={128} placeholder="oc_…" />
          </label>
          <Secret name="appSecret" label="App Secret" required />
          <Secret name="verificationToken" label="Verification Token" required />
          <Secret name="encryptKey" label="Encrypt Key（选填）" required={false} />
        </>
      )}
    </>
  );
}
export function CredentialForm({
  probe,
  teams = [],
  clearError,
  busy,
  error,
  close,
  submit,
  preview,
}: FormProps & {
  probe?: boolean;
  teams?: readonly { teamId: string; name: string }[];
  clearError: () => void;
  preview: boolean;
  submit: (
    provider: IntegrationProvider,
    data: Record<string, string>,
    options?: { testOnly?: boolean; policies: ConnectorPolicies; mappings?: ConnectorMappings },
  ) => void;
}) {
  const msg = repositoryMessages(useFasrunLocale());
  const [provider, setProvider] = useState<IntegrationProvider>('github');
  const [tab, setTab] = useState('基础配置');
  const [policies, setPolicies] = useState(defaultPolicies);
  const [mappings, setMappings] = useState<ConnectorMappings>();
  const [app, setApp] = useState(false);
  const github = provider === 'github';
  const [issue, setIssue] = useState('');
  const collaboration = provider === 'jira' || provider === 'feishu';
  const hints =
    provider === 'jira'
      ? [
          msg('使用有权访问该项目的账号创建 API Token，授权范围限定为一个项目。'),
          msg('登记时验证账号和项目访问权限。Webhook 密钥需与回调设置一致。'),
        ]
      : provider === 'feishu'
        ? [
            msg('在飞书开放平台获取自建应用凭据，指定一个租户或群聊。'),
            msg('登记时验证应用凭据。请按事件订阅设置填写 Verification Token 和可选的 Encrypt Key。'),
          ]
        : github
          ? [
              msg('选择目标仓库并授予 Contents 读取权限。同步 Issue 还需要 Issues 读取权限。'),
              app
                ? msg('安装 GitHub App 后，填写应用 ID、安装 ID 和 PEM 私钥。')
                : msg('创建 Fine-grained PAT，授权所需的仓库或组织。'),
            ]
          : [msg('请填写 HTTPS 克隆地址、用户名和只读访问令牌。自建主机须在网关允许列表中。')];
  return (
    <form
      className="c9-form"
      data-fasrun-form=""
      onSubmit={(e) => {
        e.preventDefault();
        setIssue('');
        const values = textFields(e.currentTarget);
        if (collaboration && !collaborationRegistration.safeParse({ ...values, provider }).success) {
          setIssue(msg(provider === 'jira' ? '请检查站点地址、项目键和账号凭据。' : '请检查应用凭据及租户或群聊 ID。'));
          return;
        }
        if ((e.nativeEvent.submitter as HTMLButtonElement | null)?.value === 'test')
          submit(provider, values, { policies, testOnly: true, ...(mappings ? { mappings } : {}) });
        else if (mappings || policies !== defaultPolicies)
          submit(provider, values, { policies, ...(mappings ? { mappings } : {}) });
        else submit(provider, values);
      }}
    >
      <ConnectorTabs
        tabs={provider === 'feishu' ? ['基础配置'] : ['基础配置', '工单映射']}
        value={tab}
        change={setTab}
      />
      <fieldset
        className="c9-body"
        disabled={busy}
        onInvalidCapture={(e) =>
          setTab((e.target as HTMLElement).closest('.mapping-settings') ? '工单映射' : '基础配置')
        }
      >
        <div className="form-section" hidden={tab !== '基础配置'}>
          {preview && <div className="policy-banner">{msg('演示模式，请勿输入真实凭据。')}</div>}
          <div className="form-group">
            <strong className="form-label">{msg('选择接入平台')}</strong>
            <div className="platform-grid credential-platforms">
              {(Object.keys(platforms) as IntegrationProvider[]).map((p) => (
                <button
                  type="button"
                  key={p}
                  data-provider={p}
                  className={'platform-option' + (provider === p ? ' selected' : '')}
                  aria-pressed={provider === p}
                  onClick={() => {
                    if (provider !== p) {
                      setIssue('');
                      clearError();
                      setProvider(p);
                      setMappings(undefined);
                      setPolicies(defaultPolicies);
                      setApp(false);
                    }
                  }}
                >
                  <PlatformIcon provider={p} />
                  <span className="platform-option-title">{msg(platforms[p])}</span>
                </button>
              ))}
            </div>
            <div className="platform-pending" data-provider="routeguard">
              <PlatformIcon provider="routeguard" />
              <span>
                <strong className="platform-option-title">RouteGuard · {msg('组织级凭据')}</strong>
                <span className="platform-option-desc">
                  {msg('等待 RouteGuard 提供组织级凭据规范，暂不接收密钥。')}
                </span>
              </span>
              <span className="platform-tag">{msg('待接入')}</span>
            </div>
          </div>
          <section className="guide-card">
            <strong className="guide-title">
              <Info size={15} />
              {msg(platforms[provider])} · {msg('权限配置指引')}
            </strong>
            <ol className="guide-steps">
              {hints.map((hint, i) => (
                <li key={hint}>
                  <span className="step-num">{i + 1}</span>
                  {hint}
                </li>
              ))}
            </ol>
          </section>
          <div key={provider} className="form-section">
            {collaboration ? (
              <CollaborationFields provider={provider} />
            ) : (
              <>
                <label className="form-group">
                  {msg('连接器名称')}
                  <input
                    className="field-input"
                    name="name"
                    maxLength={120}
                    placeholder={msg('留空按平台与范围命名')}
                  />
                </label>
                <label className="form-group">
                  <span className="form-label">{msg('授权范围')}</span>
                  <textarea
                    required
                    name="repo"
                    className="field-input"
                    rows={3}
                    placeholder={github ? 'fasrun/*' : 'gitlab.com/group/*'}
                  />
                  <span className="form-hint">
                    {msg('可填单仓、多个仓库或命名空间通配。多个路径用换行或逗号分隔，单仓特例优先。')}
                  </span>
                </label>
                {!github && (
                  <label className="form-group">
                    {msg('校验仓库（选填）')}
                    <input className="field-input" name="sampleRepo" />
                    <span className="form-hint">
                      {msg('仅填通配范围时，可指定校验仓库。留空则从首个成功接入的仓库开始定时探测。')}
                    </span>
                  </label>
                )}
                {github ? (
                  <div className="form-group">
                    <strong className="form-label">{msg('授权方式')}</strong>
                    <div className="auth-segmented">
                      {[false, true].map((isApp) => (
                        <button
                          key={String(isApp)}
                          type="button"
                          className={'auth-choice' + (isApp === app ? ' selected' : '')}
                          aria-pressed={app === isApp}
                          onClick={() => setApp(isApp)}
                        >
                          <span className="auth-choice-top">
                            <KeyRound size={14} />
                            {isApp ? 'GitHub App' : 'Fine-grained PAT'}
                          </span>
                          <span className="auth-choice-sub">
                            {msg(isApp ? '组织级短时安装令牌' : '限定授权范围，只读访问')}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <label className="form-group">
                    {msg('用户名')}
                    <input className="field-input" name="username" required autoComplete="off" />
                  </label>
                )}
                {app ? (
                  <>
                    <label className="form-group">
                      App ID
                      <input className="field-input" required name="appId" inputMode="numeric" />
                    </label>
                    <label className="form-group">
                      Installation ID
                      <input className="field-input" required name="installationId" inputMode="numeric" />
                    </label>
                    <label className="form-group">
                      {msg('应用私钥（PEM）')}
                      <textarea
                        required
                        name="privateKey"
                        className="field-input private-key"
                        autoComplete="off"
                        rows={4}
                        spellCheck={false}
                      />
                    </label>
                  </>
                ) : (
                  <Secret name="token" label="访问令牌" required />
                )}
                {github && (
                  <div className="optional-card">
                    <Secret name="webhookSecret" label="Webhook 密钥（选填）" required={false} />
                    <span className="form-hint">
                      {msg('自动推送时填写 GitHub Webhook 使用的同一密钥。本机部署可留空，接入仓库后手动同步 Issue。')}
                    </span>
                  </div>
                )}
              </>
            )}
          </div>
          <PolicyFields provider={provider} value={policies} change={setPolicies} />
        </div>
        {provider !== 'feishu' && (
          <div hidden={tab !== '工单映射'}>
            <MappingEditor key={provider} item={{ provider }} teams={teams} disabled={busy} change={setMappings} />
          </div>
        )}
        {(issue || error) && (
          <span role="alert" className="form-error">
            {issue || error}
          </span>
        )}
      </fieldset>
      <Footer probe={!!probe} busy={busy} close={close} seal="零明文落库" label="验证并登记" />
    </form>
  );
}

export function ClientForm({
  busy,
  error,
  close,
  clients,
  submit,
}: FormProps & {
  clients: readonly McpClientView[];
  submit: (
    client: Pick<McpClientView, 'name' | 'clientId' | 'description' | 'allowedGroups' | 'allowedScopes'>,
  ) => void;
}) {
  const msg = repositoryMessages(useFasrunLocale());
  const [issue, setIssue] = useState('');
  return (
    <form
      className="c9-form"
      data-fasrun-form=""
      onChange={() => setIssue('')}
      onSubmit={(e) => {
        e.preventDefault();
        const data = textFields(e.currentTarget);
        const { clientId = '', name = '' } = data;
        const allowedGroups = MCP_CLIENT_GROUPS.filter((key) => !!data[key]);
        if (!/^[a-zA-Z0-9._:-]{2,120}$/.test(clientId))
          return setIssue(msg('标识限 2–120 位英文字母、数字、点、下划线、冒号或短横线。'));
        if (!name) return setIssue(msg('请填写客户端名称。'));
        if (clients.some((c) => c.clientId === clientId)) return setIssue(msg('客户端标识已登记。'));
        if (!allowedGroups.length) return setIssue(msg('请至少选择一个工具分组。'));
        submit({
          clientId,
          name,
          description: data.description || msg('预登记 MCP 客户端'),
          allowedGroups,
          allowedScopes: ['work.view'],
        });
      }}
    >
      <fieldset className="c9-body" disabled={busy}>
        <label className="form-group">
          <span className="form-label">{msg('客户端名称')}</span>
          <input
            className="field-input"
            name="name"
            required
            maxLength={120}
            data-testid="c9-mcp-client-name-input"
            placeholder="VS Code Copilot"
          />
        </label>
        <label className="form-group">
          <span className="form-label">{msg('客户端标识')} · clientId</span>
          <input
            className="field-input"
            name="clientId"
            required
            data-testid="c9-mcp-client-id-input"
            placeholder="vscode-team-mcp"
          />
        </label>
        <label className="form-group">
          <span className="form-label">{msg('用途说明')}</span>
          <input name="description" maxLength={500} data-testid="c9-mcp-client-desc-input" className="field-input" />
        </label>
        <div className="form-group">
          <strong className="form-label">{msg('允许调用的工具分组')}</strong>
          <div className="platform-grid">
            {MCP_CLIENT_GROUPS.map((k) => (
              <label key={k} className="platform-option">
                <input name={k} type="checkbox" defaultChecked={['work', 'spec', 'todo'].includes(k)} />
                {msg(groups[k])}
              </label>
            ))}
          </div>
          <small className="form-hint">{msg('授权范围')} · work.view</small>
        </div>
        {(issue || error) && (
          <span data-testid="c9-mcp-error" role="alert" className="form-error">
            {issue || error}
          </span>
        )}
      </fieldset>
      <Footer close={close} busy={busy} seal="白名单强校验" label="加入白名单" />
    </form>
  );
}
