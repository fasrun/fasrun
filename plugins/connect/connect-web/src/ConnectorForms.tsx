import {
  Alert,
  FormError,
  Button,
  Textarea,
  Checkbox,
  Input,
  Select,
  Drawer,
  KeyRound,
  RefreshCw,
  Check,
  ShieldCheck,
  Info,
  useFasrunLocale,
} from '@fasrun/ui';
import { ConnectorTabs, useConnectorTab, PolicyFields, defaultPolicies, MappingEditor } from './connector-settings.js';
import type { ConnectorMappings, ConnectorPolicies } from '@fasrun/plugin-connect-common';
import { useState } from 'react';
import { ConnectorHeading, platforms } from './connector-display.js';
import {
  collaborationRegistration,
  type IntegrationProvider,
  MCP_CLIENT_GROUPS,
  type McpClientGroup,
} from '@fasrun/plugin-connect-common';
import { repositoryMessages } from './repository-messages.js';
import type { McpClientView } from './types.js';
import { PlatformIcon } from './PlatformIcon.js';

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
  disabled,
}: Omit<FormProps, 'error'> & { seal: string; label: string; probe?: boolean; disabled?: boolean }) {
  const msg = repositoryMessages(useFasrunLocale());
  return (
    <footer className="drawer-footer">
      {probe ? (
        <Button
          variant="rimless"
          embedded
          type="submit"
          value="test"
          className="btn btn-secondary btn-sm"
          disabled={busy}
        >
          <RefreshCw size={14} />
          {msg('测试连接')}
        </Button>
      ) : (
        <span className="security-seal">
          <ShieldCheck size={14} />
          {msg(seal)}
        </span>
      )}
      <div className="connector-actions">
        <Button
          variant="rimless"
          embedded
          type="button"
          className={probe ? 'btn btn-secondary btn-sm' : 'btn btn-secondary'}
          onClick={close}
          disabled={busy}
        >
          {msg('取消')}
        </Button>
        <Button
          variant="rimless"
          embedded
          type="submit"
          data-testid={label === '加入白名单' ? 'c9-mcp-register-btn' : 'c9-register-submit'}
          disabled={busy || disabled}
          className={probe ? 'btn btn-primary btn-sm' : 'btn btn-primary'}
        >
          {probe && <Check size={14} />}
          {busy ? msg('处理中…') : msg(label)}
        </Button>
      </div>
    </footer>
  );
}
type ToolProvider = Exclude<IntegrationProvider, 'feishu'>;
type Platform = ToolProvider | 'alert';
export interface AlertRegistration {
  name: string;
  teamId: string;
  repo: string;
  project?: string;
  webhookSecret: string;
}
export interface AlertRepo {
  id: string;
  repo: string;
  teamId: string;
}

const platformDescriptions = {
  github: '代码托管、PR 与 Issues 对账',
  jira: '企业研发工单与状态流转',
  gitlab: '自托管或云端仓库同步',
  gitee: '代码托管与仓库同步',
  custom: '通过 HTTPS 同步自建仓库',
  alert: 'Sentry、Prometheus 与自定义监控告警主动接入',
} satisfies Record<Platform, string>;

function FieldLabel({ label, required = true }: { label: string; required?: boolean }) {
  return (
    <strong>
      {label}
      {required && <span aria-hidden="true"> *</span>}
    </strong>
  );
}
function Secret({
  name,
  label,
  required = true,
  onPresence,
}: {
  name: string;
  label: string;
  required?: boolean;
  onPresence?: (present: boolean) => void;
}) {
  const msg = repositoryMessages(useFasrunLocale());
  return (
    <label className="form-group">
      <FieldLabel label={msg(label)} required={required} />
      <Input
        className="mono"
        type="password"
        autoComplete="new-password"
        required={required}
        name={name}
        spellCheck={false}
        placeholder={name === 'token' ? msg('输入个人访问令牌或 API Token') : undefined}
        onChange={onPresence ? (e) => onPresence(!!e.target.value.trim()) : undefined}
      />
    </label>
  );
}

function ScopeFields({ provider }: { provider: ToolProvider }) {
  const msg = repositoryMessages(useFasrunLocale());
  if (provider === 'jira')
    return (
      <>
        <label className="form-group">
          <FieldLabel label={msg('Jira 站点地址')} />
          <Input className="mono" type="url" required name="siteUrl" placeholder="https://example.atlassian.net" />
        </label>
        <label className="form-group">
          <FieldLabel label={msg('项目键')} />
          <Input
            className="mono"
            name="projectKey"
            required
            pattern="[A-Za-z0-9_]{1,32}"
            maxLength={32}
            placeholder="APP"
          />
        </label>
      </>
    );
  const example = {
    github: 'github.com/org/repo-name',
    gitlab: 'gitlab.com/group/*',
    gitee: 'gitee.com/org/*',
    custom: 'git.example.com/group/*',
  };
  return (
    <>
      <label className="form-group">
        <FieldLabel label={msg('授权范围（仓库 / 站点 / 群组）')} />
        <Textarea
          embedded
          required
          name="repo"
          className="field-input mono"
          rows={1}
          spellCheck={false}
          placeholder={example[provider]}
          onInput={(e) => {
            e.currentTarget.rows = Math.min(5, e.currentTarget.value.split('\n').length);
          }}
        />
        <span className="form-hint">{msg('严格限制在最小授权边界内，仅拉取声明范围内的代码或工单元数据。')}</span>
      </label>
      {provider !== 'github' && (
        <label className="form-group">
          <FieldLabel label={msg('校验仓库（选填）')} required={false} />
          <Input className="mono" name="sampleRepo" />
          <span className="form-hint">
            {msg('仅填通配范围时，可指定校验仓库。留空则从首个成功接入的仓库开始定时探测。')}
          </span>
        </label>
      )}
    </>
  );
}

function JiraCredentials() {
  const msg = repositoryMessages(useFasrunLocale());
  return (
    <>
      <label className="form-group">
        <FieldLabel label={msg('Atlassian 账号邮箱')} />
        <Input type="email" required name="accountEmail" maxLength={254} />
      </label>
      <Secret name="token" label="API Token" />
      <Secret name="webhookSecret" label="Webhook 密钥" />
    </>
  );
}
function AlertSecret({ copyText }: { copyText: (value: string) => Promise<void> }) {
  const [secret, setSecret] = useState('');
  const [visible, reveal] = useState(false);
  return (
    <>
      <label className="form-group">
        <FieldLabel label="HMAC 签名密钥" />
        <Input
          required
          name="webhookSecret"
          type={visible ? 'text' : 'password'}
          autoComplete="new-password"
          minLength={16}
          maxLength={4096}
          placeholder="至少 16 个字符"
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
        />
      </label>
      <div className="connector-actions">
        <Button
          variant="rimless"
          embedded
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() =>
            setSecret(
              Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join(''),
            )
          }
        >
          随机生成密钥
        </Button>
        <Button
          variant="rimless"
          embedded
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={!secret.trim()}
          onClick={() => void copyText(secret.trim())}
        >
          复制密钥
        </Button>
        <Button
          variant="rimless"
          embedded
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={!secret}
          aria-pressed={visible}
          onClick={() => reveal(!visible)}
        >
          {visible ? '隐藏密钥' : '显示密钥'}
        </Button>
      </div>
      <small className="form-hint">仅展示本次，请妥善保存至 Sentry/监控系统。</small>
    </>
  );
}

export function CredentialDrawer({
  probe,
  teams = [],
  repos = [],
  alertTeam,
  submitAlert,
  copyText,
  clearError,
  busy,
  error,
  close,
  submit,
  preview,
}: FormProps & {
  probe?: boolean;
  teams?: readonly { teamId: string; name: string }[];
  repos?: readonly AlertRepo[];
  alertTeam?: string | undefined;
  submitAlert?: ((payload: AlertRegistration) => void) | undefined;
  copyText: (value: string) => Promise<void>;
  clearError: () => void;
  preview: boolean;
  submit: (
    provider: IntegrationProvider,
    data: Record<string, string>,
    options?: { testOnly?: boolean; policies: ConnectorPolicies; mappings?: ConnectorMappings },
  ) => void;
}) {
  const msg = repositoryMessages(useFasrunLocale());
  const [provider, setProvider] = useState<Platform>(alertTeam !== undefined && submitAlert ? 'alert' : 'github');
  const [teamId, setTeam] = useState(teams.find((t) => t.teamId === alertTeam)?.teamId ?? '');
  const teamRepos = teamId ? repos.filter((r) => r.teamId === teamId) : [];
  const alert = provider === 'alert';
  const { body, tab, setTab } = useConnectorTab('平台与接入凭据');
  const [policies, setPolicies] = useState(defaultPolicies);
  const [mappings, setMappings] = useState<ConnectorMappings>();
  const [app, setApp] = useState(true);
  const github = provider === 'github';
  const [signed, setSigned] = useState(false);
  const githubLabel = app ? 'GitHub App' : 'GitHub PAT';
  const platformLabel = (p: Platform) =>
    p === 'alert' ? msg('告警 Webhook') : p === 'github' ? githubLabel : msg(platforms[p]);
  const [issue, setIssue] = useState('');
  const collaboration = provider === 'jira';
  const hints =
    provider === 'jira'
      ? [
          msg('使用有权访问该项目的账号创建 API Token，授权范围限定为一个项目。'),
          msg('登记时验证账号和项目访问权限。Webhook 密钥需与回调设置一致。'),
        ]
      : github
        ? [
            msg('选择目标仓库并授予 Contents 读取权限。同步 Issue 还需要 Issues 读取权限。'),
            app
              ? msg('安装 GitHub App 后，填写应用 ID、安装 ID 和 PEM 私钥。')
              : msg('创建 Fine-grained PAT，授权所需的仓库或组织。'),
          ]
        : [msg('请填写 HTTPS 克隆地址、用户名和只读访问令牌。自建主机须在网关允许列表中。')];
  const form = (
    <form
      className="c9-form fr-drawer-form"
      data-fasrun-form=""
      onSubmit={(e) => {
        e.preventDefault();
        setIssue('');
        const values = textFields(e.currentTarget);

        if (alert) {
          const { name, repo, project, webhookSecret } = values;
          if (
            !name ||
            !repo ||
            !teams.some((t) => t.teamId === teamId) ||
            !teamRepos.some((r) => r.repo === repo) ||
            !webhookSecret ||
            webhookSecret.length < 16
          ) {
            setIssue(msg('请填写连接器名称，选择团队和仓库，并设置至少 16 个字符的签名密钥。'));
            return;
          }
          submitAlert?.({ name, teamId, repo, ...(project ? { project } : {}), webhookSecret });
          return;
        }
        if (github && values.repo)
          values.repo = values.repo.replace(/(^|[,\n])\s*(?:https:\/\/)?github\.com\//gi, '$1');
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
      {!alert && <ConnectorTabs numbered tabs={['平台与接入凭据', '工单映射']} value={tab} change={setTab} />}
      <fieldset
        ref={body}
        className="c9-body fr-form-body"
        disabled={busy}
        onInvalidCapture={(e) =>
          setTab((e.target as HTMLElement).closest('.mapping-settings') ? '工单映射' : '平台与接入凭据')
        }
      >
        <div className="form-section" hidden={tab !== '平台与接入凭据'}>
          {preview && (
            <Alert className="policy-banner" density="compact" tone="info">
              {msg('演示模式，请勿输入真实凭据。')}
            </Alert>
          )}
          <section className="cx-section cx-platforms">
            <div className="cx-between">
              <h3>{msg('选择接入平台')}</h3>
              {!alert && <p>{msg('自动预填推荐字段与状态映射')}</p>}
            </div>
            <div className="platform-grid credential-platforms">
              {(Object.keys(platformDescriptions) as Platform[])
                .filter((p) => p !== 'alert' || submitAlert)
                .map((p) => (
                  <Button
                    variant="rimless"
                    embedded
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
                        setApp(true);
                        setSigned(false);
                      }
                    }}
                  >
                    <PlatformIcon size={36} provider={p} />
                    <span>
                      <span className="platform-option-title">{platformLabel(p)}</span>
                      <span className="platform-option-desc">{msg(platformDescriptions[p])}</span>
                    </span>
                  </Button>
                ))}
            </div>
            <div className="platform-pending" data-provider="routeguard">
              <PlatformIcon size={36} provider="routeguard" />
              <span>
                <strong className="platform-option-title">RouteGuard · {msg('组织级凭据')}</strong>
                <span className="platform-option-desc">
                  {msg('等待 RouteGuard 提供组织级凭据规范，暂不接收密钥。')}
                </span>
              </span>
              <span className="platform-tag">{msg('待接入')}</span>
            </div>
          </section>
          {alert ? (
            <section className="cx-section cx-base">
              <h3>{msg('告警 Webhook')}</h3>
              <label className="form-group">
                <FieldLabel label={msg('连接器名称')} />
                <Input
                  required
                  name="name"
                  pattern=".*\S.*"
                  maxLength={120}
                  autoComplete="off"
                  placeholder="生产环境告警"
                />
              </label>
              <label className="form-group">
                <FieldLabel label={msg('归属团队')} />
                <Select
                  name="teamId"
                  required
                  aria-label="归属团队"
                  value={teamId}
                  placeholder="请选择团队"
                  onValueChange={setTeam}
                >
                  {teams.map((t) => (
                    <option key={t.teamId} value={t.teamId}>
                      {t.name}
                    </option>
                  ))}
                </Select>
              </label>
              {!teams.length && <small>暂无可选团队，请先创建团队。</small>}
              <label className="form-group">
                <FieldLabel label={msg('目标仓库')} />
                <Select
                  key={teamId}
                  name="repo"
                  aria-label="目标仓库"
                  required
                  disabled={!teamRepos.length}
                  {...(!teamRepos.length ? { placeholder: '暂无可选仓库' } : {})}
                >
                  {teamRepos.map((r) => (
                    <option key={r.id} value={r.repo}>
                      {r.repo}
                    </option>
                  ))}
                </Select>
              </label>
              {teamId && !teamRepos.length && (
                <small role="status">该团队暂无仓库，请先前往「代码仓库」绑定团队仓库。</small>
              )}
              <label className="form-group">
                <FieldLabel label={msg('外部项目标识（选填）')} required={false} />
                <Input name="project" maxLength={240} placeholder="例如 Sentry project slug" />
              </label>
              <AlertSecret copyText={copyText} />
            </section>
          ) : (
            <>
              <div key={provider} className="form-section">
                <section className="cx-section cx-base">
                  <h3>{msg('基础信息与授权范围')}</h3>
                  <label className="form-group">
                    <FieldLabel label={msg('连接器名称')} />
                    <Input
                      required
                      name="name"
                      pattern=".*\S.*"
                      maxLength={120}
                      autoComplete="off"
                      placeholder={msg('例如：星河研发主代码托管') + '（' + platformLabel(provider) + '）'}
                    />
                  </label>
                  <ScopeFields provider={provider} />
                  {collaboration && (
                    <label className="form-group">
                      <strong>{msg('归属团队（选填）')}</strong>
                      <Select name="teamId" defaultValue="">
                        <option value="">{msg('组织内可用（不限定团队）')}</option>
                        {teams.map((t) => (
                          <option key={t.teamId} value={t.teamId}>
                            {t.name}
                          </option>
                        ))}
                      </Select>
                    </label>
                  )}
                </section>
                <PolicyFields provider={provider} {...(github ? { signed } : {})} value={policies} change={setPolicies}>
                  {collaboration ? (
                    <JiraCredentials />
                  ) : (
                    <>
                      {github ? (
                        <div className="form-group">
                          <strong className="form-label">{msg('授权方式')}</strong>
                          <div className="auth-segmented">
                            {[true, false].map((isApp) => (
                              <Button
                                variant="rimless"
                                embedded
                                key={String(isApp)}
                                type="button"
                                data-auth={isApp ? 'app' : 'pat'}
                                className={'auth-choice' + (isApp === app ? ' selected' : '')}
                                aria-pressed={app === isApp}
                                onClick={() => {
                                  clearError();
                                  setApp(isApp);
                                }}
                              >
                                <span className="auth-choice-top">
                                  <KeyRound size={14} />
                                  {isApp ? 'GitHub App' : 'Fine-grained PAT'}
                                </span>
                                <span className="auth-choice-sub">
                                  {msg(isApp ? '组织级短时安装令牌' : '限定授权范围，只读访问')}
                                </span>
                              </Button>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <label className="form-group">
                          <FieldLabel label={msg('用户名')} />
                          <Input name="username" required autoComplete="off" />
                        </label>
                      )}
                      {provider === 'gitlab' && (
                        <Secret name="webhookSecret" label="GitLab Webhook 密钥（可选，至少 16 位）" required={false} />
                      )}
                      {github && app ? (
                        <>
                          <div className="cx-app-ids">
                            <label className="form-group">
                              <FieldLabel label="App ID" />
                              <Input className="mono" required name="appId" pattern="[0-9]+" inputMode="numeric" />
                            </label>
                            <label className="form-group">
                              <FieldLabel label="Installation ID" />
                              <Input
                                className="mono"
                                required
                                name="installationId"
                                pattern="[0-9]+"
                                inputMode="numeric"
                              />
                            </label>
                          </div>
                          <label className="form-group">
                            <FieldLabel label={msg('应用私钥（PEM）')} />
                            <Textarea
                              embedded
                              required
                              name="privateKey"
                              className="field-input mono private-key"
                              autoComplete="off"
                              rows={3}
                              spellCheck={false}
                              placeholder={msg('粘贴新的 PEM 私钥')}
                            />
                          </label>
                        </>
                      ) : (
                        <Secret name="token" label="访问令牌" />
                      )}
                      {github && (
                        <Secret
                          name="webhookSecret"
                          label="Webhook 密钥（选填）"
                          required={false}
                          onPresence={setSigned}
                        />
                      )}
                    </>
                  )}
                  <span className="form-hint">
                    {msg('提交后仅在网关侧计算 SHA-256 指纹并加密落库，执行器节点永不接触明文凭据。')}
                  </span>
                </PolicyFields>
              </div>
              <details className="guide-card">
                <summary className="guide-title">
                  <Info size={15} />
                  {msg(platforms[provider])} · {msg('权限配置指引')}
                </summary>
                <ol className="guide-steps">
                  {[
                    ...hints,
                    ...(collaboration
                      ? []
                      : [msg('可填单仓、多个仓库或命名空间通配。多个路径用换行或逗号分隔，单仓特例优先。')]),
                    ...(github
                      ? [
                          msg(
                            '自动推送时填写 GitHub Webhook 使用的同一密钥。本机部署可留空，接入仓库后手动同步 Issue。',
                          ),
                        ]
                      : []),
                  ].map((hint, i) => (
                    <li key={hint}>
                      <span className="step-num">{i + 1}</span>
                      {hint}
                    </li>
                  ))}
                </ol>
              </details>
            </>
          )}
        </div>
        {!alert && (
          <div hidden={tab !== '工单映射'}>
            <MappingEditor key={provider} item={{ provider }} teams={teams} disabled={busy} change={setMappings} />
          </div>
        )}
      </fieldset>
      {(issue || error) && (
        <FormError className="form-error" as="span">
          {issue || error}
        </FormError>
      )}
      <Footer
        probe={!!probe && !alert}
        busy={busy}
        close={close}
        seal="零明文落库"
        label={alert ? '注册告警 Webhook' : '创建并接入'}
        disabled={alert && !teamRepos.length}
      />
    </form>
  );
  return (
    <Drawer
      mask
      footer={null}
      layout="panel"
      size="lg"
      className="cx-drawer"
      closeDisabled={busy}
      title={msg('新增连接器')}
      heading={<ConnectorHeading provider={provider} label={platformLabel(provider)} />}
      testId="integration-registration"
      onClose={close}
    >
      {form}
    </Drawer>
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
          <Input
            name="name"
            required
            maxLength={120}
            data-testid="c9-mcp-client-name-input"
            placeholder="VS Code Copilot"
          />
        </label>
        <label className="form-group">
          <span className="form-label">{msg('客户端标识')} · clientId</span>
          <Input name="clientId" required data-testid="c9-mcp-client-id-input" placeholder="vscode-team-mcp" />
        </label>
        <label className="form-group">
          <span className="form-label">{msg('用途说明')}</span>
          <Input name="description" maxLength={500} data-testid="c9-mcp-client-desc-input" />
        </label>
        <div className="form-group">
          <strong className="form-label">{msg('允许调用的工具分组')}</strong>
          <div className="platform-grid">
            {MCP_CLIENT_GROUPS.map((k) => (
              <label key={k} className="platform-option">
                <Checkbox labelled name={k} defaultChecked={['work', 'spec', 'todo'].includes(k)} />
                {msg(groups[k])}
              </label>
            ))}
          </div>
          <small className="form-hint">{msg('授权范围')} · work.view</small>
        </div>
        {(issue || error) && (
          <FormError data-testid="c9-mcp-error" className="form-error" as="span">
            {issue || error}
          </FormError>
        )}
      </fieldset>
      <Footer close={close} busy={busy} seal="白名单强校验" label="加入白名单" />
    </form>
  );
}
