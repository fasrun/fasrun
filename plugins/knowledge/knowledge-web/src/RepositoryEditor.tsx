import {
  Radio,
  Checkbox,
  Input,
  AlertTriangle,
  ArrowLeft,
  Check,
  ProviderDrawerHeading,
  Button,
  ConfirmDialog,
  Info,
  Select,
  Drawer,
  ShieldCheck,
  useFasrunLocale,
  ProviderLogo,
} from '@fasrun/ui';
import { matchesIntegrationScope, selectIntegration } from '@fasrun/plugin-connect-common';
import { RepositoryDetails } from './RepositoryDetails.js';
import { repositoryMessages } from './repository-messages.js';
import { platforms, repositoryAddress, platformName, type RepositoryProvider } from './repository-address.js';
import { useState, useId, useEffect, useRef } from 'react';
import {
  compareAutonomyLevels,
  KNOWLEDGE_AUTONOMY_LEVELS,
  type KnowledgeAutonomyLevel,
} from '@fasrun/plugin-knowledge-common';
import type {
  KnowledgeWebActions,
  KnowledgeWebStateSnapshot,
  RepoSettingView,
  RepositoryManagement,
  RepositoryTools,
} from './types.js';

type Destination = 'close' | 'policy' | 'specs' | 'detail' | 'connectors';
const descriptions = {
  L1: ['辅助建议', '只生成计划，后续步骤需人工确认。'],
  L2: ['人工审批执行', '自动执行任务，合并前需人工确认。'],
  L3: ['自主闭环执行', '满足组织策略时可自动合并。'],
} as const;

export function repositoryPath(input: string) {
  const value = input.trim();
  const remote = /^(?:https:\/\/github\.com\/|git@github\.com:)([a-z0-9-]+\/[a-z0-9._-]+?)\/?$/i.exec(value);
  return remote?.[1]?.replace(/\.git$/i, '') ?? value;
}
export function RepositoryEditor({
  item,
  initialTab,
  operations,
  showDialog,
  editable,
  extra,
  onSpecs,
  state,
  save,
  management,
  close,
  onPolicy,
  credentials,
  explain,
}: {
  item: RepoSettingView | undefined;
  operations: RepositoryTools | undefined;
  showDialog: (kind: 'onboard' | 'unbind') => void;
  initialTab: 'overview' | 'config';
  editable: boolean;
  extra: React.ReactNode;
  onSpecs: (() => void) | undefined;
  state: KnowledgeWebStateSnapshot;
  save: KnowledgeWebActions['updateRepoSetting'];
  management: RepositoryManagement | undefined;
  close: () => void;
  onPolicy: (() => void) | undefined;
  credentials: (() => void) | undefined;
  explain: () => void;
}) {
  const locale = useFasrunLocale();
  const msg = repositoryMessages(locale);
  const [tab, setTab] = useState<'overview' | 'config' | 'map' | 'runs'>(item ? initialTab : 'config');
  const active = tab === 'config' && !editable ? 'overview' : tab;
  const [draft, setDraft] = useState<{ team?: string; process?: string; env?: string }>({});
  const [name, setName] = useState(item?.repo ?? '');
  const limit = state.orgMaxAutonomyLevel;
  const [autoMerge, setAutoMerge] = useState(item?.autoMergeOnExternalApproval ?? true);
  const [level, setLevel] = useState(item?.autonomyLevel ?? (limit === 'L1' ? 'L1' : 'L2'));
  const [protocol, setProtocol] = useState('');
  const [credential, setCredential] = useState('');
  const fieldId = useId();
  const address = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!item && window.matchMedia('(pointer: fine)').matches) address.current?.focus({ preventScroll: true });
  }, [item]);
  const [provider, setProvider] = useState<RepositoryProvider>(item?.provider ?? 'github');
  const hints = { github: 'GitHub.com', gitlab: msg('GitLab.com 或自建实例'), gitee: 'Gitee.com', custom: 'Git HTTPS' };
  const [error, setError] = useState('');
  const [addressError, setAddressError] = useState('');
  const [dirty, setDirty] = useState(false);
  const [discard, setDiscard] = useState<Destination | null>(null);
  const [returnTab, setReturnTab] = useState<'overview' | 'map' | 'runs' | null>(
    initialTab === 'overview' ? 'overview' : null,
  );
  const editing = !!item && active === 'config';
  const selectTab = (next: typeof tab) => {
    if (busy) return;
    if (next === 'config' && active !== 'config') setReturnTab(active);
    setTab(next);
  };
  const restricted = limit !== 'L3';
  const LimitIcon = restricted ? AlertTriangle : ShieldCheck;
  const busy = management?.busy;
  const addressInfo = repositoryAddress(name, provider);
  const repo = item?.repo ?? addressInfo.repo;
  const integrations = (credentials ? (management?.integrations ?? []) : []).filter(
    (i) => (i.provider ?? 'github') === provider,
  );
  const choosePlatform = (next: RepositoryProvider) => {
    if (provider === next) return;
    setProvider(next);
    setName('');
    setCredential('');
    setProtocol('');
    markDirty();
  };
  const matches = integrations.filter((i) => matchesIntegrationScope(i.scope, repo));
  const integrationId = credential || selectIntegration(integrations, repo)?.id || '';
  const noCredentials = credentials ? msg('暂无可用连接器，请先配置') : msg('由系统按仓库地址匹配');
  const leave = (destination: Destination) => {
    if (busy) return;
    if (destination === 'detail' && item) {
      setTab(returnTab ?? 'overview');
      setDirty(false);
      setDraft({});
      setLevel(item.autonomyLevel);
      setAutoMerge(item.autoMergeOnExternalApproval ?? true);
      setError('');
      setDiscard(null);
    } else if (destination === 'connectors') credentials?.();
    else if (destination === 'policy') onPolicy?.();
    else if (destination === 'specs') onSpecs?.();
    else close();
  };
  const requestLeave = (destination: Destination) => {
    if (busy) return;
    if (dirty) setDiscard(destination);
    else leave(destination);
  };
  const requestClose = () => requestLeave('close');
  const blocked = (l: KnowledgeAutonomyLevel) => compareAutonomyLevels(l, limit) > 0;
  const processId =
    item?.defaultProcessTemplateId === undefined
      ? state.processTemplates.find((p) => p.templateKey === item?.defaultProcessTemplateKey)?.id
      : item.defaultProcessTemplateId;
  const environments =
    management?.environments ??
    [
      ...new Set([
        item?.defaultEnvTemplateName,
        'Node 24 + PG 17 标准沙箱',
        'Go 1.24 零外网安全沙箱',
        'Node 24 + Chrome 无障碍校验环境',
      ]),
    ].flatMap((name) => (name ? [{ id: name, name }] : []));
  const remember = (field: keyof typeof draft) => (value: string) => {
    setDraft((prev) => ({ ...prev, [field]: value }));
    markDirty();
  };
  const markDirty = () => {
    setDirty(true);
    setError('');
    setAddressError('');
  };
  function invalid(message: string, addressField = false) {
    management?.onValidationError?.(message);
    if (addressField) {
      setAddressError(message);
      address.current?.focus();
    } else setError(message);
  }
  function submit(form: HTMLFormElement) {
    if (busy) return;
    if (!item && !addressInfo.valid)
      return invalid(
        provider === 'github'
          ? msg('请输入有效的 GitHub 仓库路径，格式为 owner/repo。')
          : msg('请输入所选平台的 HTTPS 仓库地址。'),
        true,
      );
    if (!item && state.repoSettings.some((r) => r.repo === repo))
      return invalid(msg('该仓库已接入，请勿重复添加。'), true);
    if (!item && credentials && !matches.some((i) => i.id === integrationId))
      return invalid(
        integrations.length ? msg('所选连接器未覆盖此仓库，请检查地址或切换连接器。') : noCredentials,
        true,
      );
    if (blocked(level))
      return invalid(
        msg('仓库自主等级 ') + level + msg(' 不可超过组织安全上限 ') + limit + (locale === 'en' ? '.' : '。'),
      );
    const fields = new FormData(form);
    const field = (key: string) => {
      const value = fields.get(key);
      return typeof value === 'string' ? value : '';
    };
    const approvalSetting =
      provider === 'github' && autoMerge !== (item?.autoMergeOnExternalApproval ?? true)
        ? { autoMergeOnExternalApproval: autoMerge }
        : {};
    const teamId = field('teamId');
    const process = field('defaultProcessTemplateId');
    const env = field('defaultEnvTemplateId');
    const id = field('integrationId');
    if (management) {
      if (!teamId) return invalid(msg('请先选择默认团队。'));
      // Keep Escape and Tab inside the drawer when the submitting control is disabled.
      form.closest<HTMLElement>('[role="dialog"]')?.focus({ preventScroll: true });
      management.save(
        {
          repo,
          ...(!item ? { provider } : {}),
          teamId,
          autonomyLevel: level,
          ...approvalSetting,
          defaultProcessTemplateId: process || null,
          defaultEnvTemplateId: env || null,
          ...(id && !item ? { integrationId: id } : {}),
        },
        !!item,
        close,
      );
    } else if (item && save) {
      save({
        repo: item.repo,
        defaultProcessTemplateKey: state.processTemplates.find((p) => p.id === process)?.templateKey ?? '',
        defaultEnvTemplateName: env,
        autonomyLevel: level,
        ...approvalSetting,
      });
      close();
    }
  }
  const tabs = item
    ? ([
        { id: 'overview', label: msg('概览') },
        { id: 'map', label: 'Fasfile 与代码地图' },
        ...(editable ? [{ id: 'config' as const, label: msg('默认配置') }] : []),
        { id: 'runs', label: msg('运行与连接检查 (') + item.activeWorksCount + ')' },
      ] as const)
    : [];
  const branch = state.fasfiles.find((f) => f.repo === repo)?.branch;
  const modeLabel = msg(!item ? '新增仓库' : editing ? '编辑配置' : '仓库详情');
  return (
    <>
      <Drawer
        mask
        size="md"
        footer={null}
        title={item ? modeLabel : msg('接入代码仓库')}
        heading={
          <ProviderDrawerHeading
            mode={!item ? 'create' : editing ? 'edit' : 'detail'}
            label={modeLabel}
            icon={
              <span className={'repo-icon repo-detail-icon ' + provider} aria-hidden="true">
                <ProviderLogo platform={provider} />
              </span>
            }
            provider={platformName(provider, msg)}
            title={item?.repo ?? msg('接入代码仓库')}
          >
            {item && <span className={'repo-tag lvl-' + item.autonomyLevel}>{item.autonomyLevel}</span>}
          </ProviderDrawerHeading>
        }
        actions={
          editing && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="repo-back"
              disabled={busy}
              onClick={() => requestLeave('detail')}
            >
              <ArrowLeft size={14} />
              {msg('返回详情')}
            </Button>
          )
        }
        testId={'repo-editor-' + (item?.repo ?? 'new')}
        onClose={requestClose}
      >
        {item && (
          <div className="drawer-tabs" role="tablist" aria-label={msg('仓库详情')}>
            {tabs.map(({ id, label }, index) => (
              <Button
                variant="rimless"
                embedded
                type="button"
                key={id}
                id={fieldId + '-' + id}
                data-tab={id}
                className="drawer-tab"
                role="tab"
                aria-selected={active === id}
                aria-controls={fieldId + '-panel'}
                tabIndex={active === id ? 0 : -1}
                disabled={busy}
                onClick={() => selectTab(id)}
                onKeyDown={(event) => {
                  const offset = { ArrowLeft: -1, ArrowRight: 1, Home: -index, End: tabs.length - 1 - index }[
                    event.key
                  ];
                  if (offset === undefined) return;
                  event.preventDefault();
                  const next = (index + offset + tabs.length) % tabs.length;
                  const target = event.currentTarget.parentElement?.querySelectorAll('button')[next];
                  target?.focus();
                  target?.click();
                }}
              >
                {label}
                {id === 'config' && dirty && <i aria-label={msg('未保存')} title={msg('未保存')} />}
              </Button>
            ))}
          </div>
        )}
        <div
          className="fr-drawer-stack"
          {...(item ? { role: 'tabpanel', id: fieldId + '-panel', 'aria-labelledby': fieldId + '-' + active } : {})}
        >
          {item && active !== 'config' ? (
            <RepositoryDetails
              item={item}
              state={state}
              tab={active}
              operations={operations}
              showDialog={showDialog}
              dirty={dirty}
              editable={editable}
              extra={extra}
              busy={!!busy}
              onSpecs={onSpecs ? () => requestLeave('specs') : undefined}
              onEdit={editable ? () => selectTab('config') : undefined}
            />
          ) : (
            <form
              data-fasrun-form=""
              className="repo-form fr-drawer-form"
              noValidate
              onChange={() => {
                setDirty(true);
                setError('');
                setAddressError('');
              }}
              onSubmit={(e) => {
                e.preventDefault();
                submit(e.currentTarget);
              }}
            >
              <fieldset className="fr-form-body" disabled={busy}>
                {!item && (
                  <section className="repo-form-card fr-form-card">
                    <h3 id={fieldId + '-platform'}>{msg('代码托管平台')}</h3>
                    <div
                      className="repo-platforms"
                      role="radiogroup"
                      aria-labelledby={fieldId + '-platform'}
                      aria-required="true"
                    >
                      {platforms.map((platform) => (
                        <Button
                          variant="rimless"
                          embedded
                          key={platform}
                          type="button"
                          role="radio"
                          aria-checked={platform === provider}
                          tabIndex={platform === provider ? 0 : -1}
                          onClick={() => choosePlatform(platform)}
                          onKeyDown={(event) => {
                            const delta = (
                              { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>
                            )[event.key];
                            if (!delta) return;
                            event.preventDefault();
                            const index = (platforms.indexOf(platform) + delta + platforms.length) % platforms.length;
                            choosePlatform(platforms[index]!);
                            event.currentTarget.parentElement?.querySelectorAll('button')[index]?.focus();
                          }}
                        >
                          <span className={'platform-icon ' + platform} aria-hidden="true">
                            <ProviderLogo platform={platform} />
                          </span>
                          <span>
                            {platformName(platform, msg)}
                            <small>{hints[platform]}</small>
                          </span>
                        </Button>
                      ))}
                    </div>
                  </section>
                )}
                <section className="repo-form-card fr-form-card">
                  <h3>{item ? msg('仓库信息') : msg('仓库与连接器')}</h3>
                  {!item && (
                    <>
                      <div className="repo-notice">
                        <Info size={16} />
                        <span>
                          {msg('请先在组织管理的「系统集成」中配置该仓库的访问范围和凭据。同步仅从默认分支读取')}{' '}
                          <code>Fasfile</code> {msg('和现行规格。')}
                        </span>
                      </div>
                      <div className="field-group">
                        <div className="repo-label-row">
                          <label className="field-label" htmlFor={fieldId + '-credential'}>
                            {msg('连接器')} <b aria-hidden="true">*</b>
                          </label>
                          <Button
                            variant="rimless"
                            embedded
                            type="button"
                            onClick={credentials ? () => requestLeave('connectors') : explain}
                          >
                            {credentials ? msg('前往「系统集成」管理') + ' ↗' : msg('查看凭据说明')}
                          </Button>
                        </div>
                        <Select
                          id={fieldId + '-credential'}
                          aria-label={msg('连接器')}
                          value={integrationId}
                          name="integrationId"
                          className="field-select"
                          disabled={!integrations.length}
                          required
                          onValueChange={(value) => {
                            setCredential(value);
                            const scope = integrations.find((i) => i.id === value)?.scope;
                            if (scope?.length === 1 && scope[0] && !scope[0].endsWith('/*')) {
                              setName(scope[0]);
                              setProtocol('');
                            }
                            markDirty();
                          }}
                        >
                          <option value="">{integrations.length ? msg('请选择连接器') : noCredentials}</option>
                          {integrations.map((i) => (
                            <option key={i.id} value={i.id}>
                              {i.healthStatus === 'healthy'
                                ? '● 在线'
                                : i.healthStatus === 'degraded'
                                  ? '● 降级'
                                  : '○ 待核对'}{' '}
                              · {i.name}
                              {i.connectorCode ? ' · ' + i.connectorCode : ''} · {i.scope.join('、')}
                            </option>
                          ))}
                        </Select>
                      </div>
                    </>
                  )}
                  <div className="field-group">
                    <div className="repo-label-row">
                      <label className="field-label" htmlFor={fieldId + '-repo'}>
                        {msg('仓库地址')} {!item && <b aria-hidden="true">*</b>}
                      </label>
                      {!item && (
                        <small>
                          {provider === 'github'
                            ? msg('支持直接粘贴完整 HTTPS / SSH 地址自动识别')
                            : msg('粘贴完整地址，使用 HTTPS 凭据读取')}
                        </small>
                      )}
                    </div>
                    <div className="repo-path field-frame">
                      <span>{provider === 'github' ? 'github.com/' : 'https://'}</span>
                      <Input
                        variant="embedded"
                        ref={address}
                        aria-invalid={!!addressError}
                        aria-describedby={addressError ? fieldId + '-error' : undefined}
                        id={fieldId + '-repo'}
                        name="repo"
                        value={name}
                        required
                        readOnly={!!item}
                        placeholder={
                          provider === 'github'
                            ? 'owner/repo'
                            : provider === 'custom'
                              ? 'git.example.com/team/repo'
                              : provider + '.com/owner/repo'
                        }
                        autoComplete="off"
                        spellCheck={false}
                        onChange={(e) => {
                          const value = e.target.value.trim();
                          const parsed = repositoryAddress(value, provider);
                          setProtocol(parsed.protocol);
                          setName(
                            parsed.valid && parsed.protocol
                              ? parsed.repo
                              : value.replace(/^https:\/\//i, provider === 'github' ? 'https://' : ''),
                          );
                        }}
                      />
                      {protocol && <small>{protocol}</small>}
                    </div>
                    {!item && name && (
                      <div
                        role="status"
                        className={
                          'rp-callout ' +
                          (!addressInfo.valid
                            ? 'rp-bad'
                            : !credentials
                              ? 'rp-warn'
                              : matches.some((i) => i.id === integrationId)
                                ? 'rp-ok'
                                : 'rp-bad')
                        }
                      >
                        {!addressInfo.valid ? (
                          '请输入有效仓库路径或 HTTPS / SSH 地址'
                        ) : (
                          <>
                            <b>{repo}</b> ·{' '}
                            {!credentials ? (
                              '提交时将按仓库授权范围核对'
                            ) : matches.some((i) => i.id === integrationId) ? (
                              '✓ 已命中连接器授权 Scope'
                            ) : (
                              <>
                                当前连接器授权范围未覆盖此仓库。{' '}
                                <Button
                                  variant="rimless"
                                  embedded
                                  type="button"
                                  onClick={() => requestLeave('connectors')}
                                >
                                  前往系统集成扩展范围 ↗
                                </Button>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    )}
                    {addressError && (
                      <p className="repo-error" role="alert" id={fieldId + '-error'}>
                        {addressError}
                      </p>
                    )}
                  </div>
                </section>
                <section className="repo-form-card fr-form-card">
                  <h3>{msg('默认配置')}</h3>
                  <div className="repo-defaults">
                    {management && !management.teams.length && (
                      <p>
                        当前组织尚未创建团队，请由组织管理员
                        <a href="/admin/members?tab=teams&action=create">新建团队</a>后再绑定仓库。
                      </p>
                    )}
                    {management && management.teams.length > 0 && (
                      <label className="field-group">
                        <span className="field-label">{msg('默认团队')}</span>
                        <Select
                          onValueChange={remember('team')}
                          name="teamId"
                          className="field-select"
                          required
                          value={draft.team ?? item?.teamId ?? management.teams[0]?.teamId ?? ''}
                        >
                          {management.teams.map((t) => (
                            <option key={t.teamId} value={t.teamId}>
                              {t.name}
                            </option>
                          ))}
                        </Select>
                      </label>
                    )}
                    {management && (
                      <label className="field-group">
                        <span className="field-label">{msg('默认分支')}</span>
                        <Input readOnly value={branch ?? ''} placeholder={msg('留空自动读取，如 main')} />
                      </label>
                    )}
                    <div className="field-group">
                      <span className="field-label">{msg('工作流')}</span>
                      <span>{msg('按组织/团队工作流规则自动匹配')}</span>
                      <details>
                        <summary>
                          {msg('高级设置')}
                          {(draft.process ?? processId) ? ' · ' + msg('已配置兜底工作流') : ''}
                        </summary>
                        <label className="field-group">
                          <small>优先按组织与团队规则自动匹配，未命中时才使用以下工作流。</small>
                          <span className="field-label">{msg('兜底工作流（仅未命中规则时生效）')}</span>
                          <Select
                            onValueChange={remember('process')}
                            name="defaultProcessTemplateId"
                            className="field-select"
                            value={draft.process ?? processId ?? ''}
                          >
                            <option value="">{msg('按组织/团队工作流规则自动匹配')}</option>
                            {processId && !state.processTemplates.some((p) => p.id === processId) && (
                              <option value={processId}>{item?.defaultProcessTemplateKey ?? processId}</option>
                            )}
                            {state.processTemplates.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </Select>
                        </label>
                      </details>
                    </div>
                    <label className="field-group">
                      <span className="field-label">{msg('执行环境')}</span>
                      <Select
                        onValueChange={remember('env')}
                        name="defaultEnvTemplateId"
                        className="field-select"
                        value={draft.env ?? item?.defaultEnvTemplateId ?? ''}
                      >
                        <option value="">{msg('继承团队默认')}</option>
                        {item?.defaultEnvTemplateId &&
                          !environments.some((e) => e.id === item.defaultEnvTemplateId) && (
                            <option value={item.defaultEnvTemplateId}>{item.defaultEnvTemplateName}</option>
                          )}
                        {environments.map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.name}
                          </option>
                        ))}
                      </Select>
                    </label>
                  </div>
                </section>
                <section className="repo-form-card fr-form-card">
                  <h3>{msg('自主等级')}</h3>
                  <div
                    data-testid={'repo-autonomy-select-' + (item?.repo ?? 'new')}
                    role="radiogroup"
                    aria-label={msg('选择自主等级')}
                  >
                    {KNOWLEDGE_AUTONOMY_LEVELS.map((l) => (
                      <label key={l} className="repo-choice" data-level={l}>
                        <Radio
                          labelled
                          name="autonomyLevel"

                          checked={level === l}
                          disabled={blocked(l)}
                          onChange={() => setLevel(l)}
                          value={l}
                        />
                        <span>
                          <span className="repo-level-head">
                            <strong>{l}</strong>
                            <span>{msg(descriptions[l][0])}</span>
                            {blocked(l) && (
                              <em>
                                {msg('超出组织上限 ')}
                                {limit}
                              </em>
                            )}
                          </span>
                          <small>{msg(descriptions[l][1])}</small>
                        </span>
                      </label>
                    ))}
                  </div>
                  {provider === 'github' && (
                    <label className="repo-choice">
                      <Checkbox
                        labelled

                        name="autoMergeOnExternalApproval"
                        checked={autoMerge}
                        onChange={(e) => setAutoMerge(e.target.checked)}
                      />
                      <span>
                        <strong>{msg('GitHub 独立评审批准后自动合入')}</strong>
                        <small>{msg('仅限已绑定账号的独立审批人。当前提交通过全部检查后自动合并或入队。')}</small>
                      </span>
                    </label>
                  )}
                  <p className="repo-limit" data-restricted={restricted}>
                    <LimitIcon size={16} aria-hidden="true" />
                    <span>
                      {msg('当前组织自主等级上限为 ')}
                      <strong>{limit}</strong>
                      {locale === 'en' ? '.' : '。'}
                      {onPolicy
                        ? msg('调整上限须由另一位安全管理员确认。')
                        : restricted && msg('如需提升请联系组织管理员。')}
                      {onPolicy && (
                        <Button
                          variant="rimless"
                          embedded
                          type="button"
                          className="repo-policy-link"
                          onClick={() => requestLeave('policy')}
                        >
                          {msg('调整上限')}
                        </Button>
                      )}
                    </span>
                  </p>
                </section>
                {error && (
                  <p
                    tabIndex={-1}
                    ref={(el) => {
                      el?.focus();
                    }}
                    className="repo-error"
                    role="alert"
                    data-testid="repo-autonomy-error"
                  >
                    {error}
                  </p>
                )}
              </fieldset>
              <footer className="fr-form-footer">
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => requestLeave(editing && returnTab ? 'detail' : 'close')}
                >
                  {msg('取消')}
                </Button>
                <Button
                  size="sm"
                  type="submit"
                  variant="primary"
                  disabled={busy}
                  data-testid={'repo-save-btn-' + (item?.repo ?? 'new')}
                >
                  {!busy && <Check size={14} />}
                  {busy ? msg('正在保存…') : item ? msg('保存更改') : msg('确认接入')}
                </Button>
              </footer>
            </form>
          )}
        </div>
      </Drawer>
      {discard && (
        <ConfirmDialog
          title={msg('存在未保存的仓库设置')}
          onClose={() => setDiscard(null)}
          onConfirm={() => leave(discard)}
          confirmLabel={
            discard === 'detail'
              ? msg('放弃并返回')
              : discard === 'connectors'
                ? msg('放弃并前往系统集成')
                : discard === 'specs'
                  ? msg('放弃并查看规格')
                  : discard === 'policy'
                    ? msg('放弃并前往调整')
                    : msg('放弃并关闭')
          }
        >
          {msg('关闭后将丢失未保存的修改，是否放弃？')}
        </ConfirmDialog>
      )}
    </>
  );
}
