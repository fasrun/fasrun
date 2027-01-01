import { registerAlertWebhook } from './alert-webhook.js';
// FASRUN-CONNECT-SVC host (SF-1 D-5): no database; /readyz checks that fasrun-core-svc answers /healthz.
import type { BackendFeature } from '@fasrun/backend-plugin-api';
import { createBackend, createRootConfig, type Backend } from '@fasrun/backend-defaults';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  createConnectGatewayService,
  startPeriodicReconciliation,
  createHttpModelCallStoreClient,
  createTokenHubAdapter,
  encryptSecretEnvelope,
  registerExecutionKeyRoutes,
  registerGithubOnboarding,
  registerJiraWebhook,
  githubIssueReconciler,
  gitPlatforms,
  registerPluginGateway,
  pluginTransport,
  CONNECT_INTERNAL_TOKEN_HEADER,
  registerRotationGateway,
  registerCollaborationOnboarding,
  type CollaborationCheck,
  registerGitlabWebhook,
  gitlabAdapter,
  gitAdapter,
  type GitReader,
  createEphemeralTestAccountService,
  createExternalCheckService,
  createHttpConnectStoreClient,
  decryptSecretEnvelope,
  parseMasterKeyring,
  registerExternalCheckInternalRoutes,
  registerTestAccountInternalRoutes,
  registerWebhookGatewayInternalRoutes,
  type EphemeralTestAccountService,
  type ExternalCheckAdapter,
  type ExternalCheckService,
} from '@fasrun/plugin-connect-backend';
import {
  FEISHU_PROVIDER_ADAPTER,
  createFeishuConnectAdapter,
  createFeishuQaHandler,
  FEISHU_INTERNAL_TOKEN_HEADER,
  registerFeishuWebhook,
  createFeishuConnectionManager,
  type FeishuConnectionRef,
  type FeishuEventHooks,
  type FeishuSocketFactory,
  registerFeishuInternalRoutes,
  type FeishuQaAnswerPayload,
} from '@fasrun/plugin-connect-backend-module-feishu';
import { GITHUB_PROVIDER_ADAPTER } from '@fasrun/plugin-connect-backend-module-github';
import {
  checkJiraHealth,
  createJiraAuthHeader,
  JIRA_PROVIDER_ADAPTER,
  registerJiraInternalRoutes,
} from '@fasrun/plugin-connect-backend-module-jira';
import { pino, type Logger } from 'pino';
import { registerHostRoutes } from './http.js';
import { plugins as defaultPlugins } from './plugins.js';

export const COMPONENT = 'connect';
/** Loopback by default; container images and the Helm chart set 0.0.0.0 (SF-1 T018, T019). */
export const DEFAULT_HOST = '127.0.0.1';
export const DEFAULT_PORT = 7011;

export interface ConnectHostOptions {
  feishuSocketFactory?: FeishuSocketFactory;
  collaborationFetch?: typeof fetch;
  linearFetch?: typeof fetch;
  feishuBitableFetch?: typeof fetch;
  qualityGateFetch?: typeof fetch;
  githubFetch?: typeof fetch;
  gitReader?: GitReader;
  localPublishRepo?: string;
  env?: Readonly<Record<string, string | undefined>>;
  logger?: Logger;
  plugins?: readonly BackendFeature[];
  testAccountService?: EphemeralTestAccountService;
  externalCheckAdapters?: readonly ExternalCheckAdapter[];
  resolveFeishuMemberByOpenId?: (
    orgId: string,
    openId: string,
  ) => Promise<{ readonly memberId: string; readonly displayName: string } | undefined>;
}

export interface ConnectHost {
  readonly backend: Backend;
  readonly logger: Logger;
  readonly port: number;
  /** Listen address from FASRUN_CONNECT_HOST. */
  readonly hostname: string;
  /** Optional M2 TokenHub / model gateway base URL from FASRUN_CONNECT_MODEL_GATEWAY_URL. */
  readonly modelGatewayUrl?: string;
  readonly testAccountService?: EphemeralTestAccountService;
  readonly externalCheckService?: ExternalCheckService;
  stop(): Promise<void>;
}

export function createConnectHost(options: ConnectHostOptions = {}): ConnectHost {
  const env = options.env ?? process.env;
  const logger = options.logger ?? pino({ base: { component: 'fasrun-connect-svc' } });
  const config = createRootConfig(COMPONENT, env);
  const coreHealth = new URL('/healthz', config.getRequired('CORE_URL'));
  const backend = createBackend({ component: COMPONENT, env, logger });
  for (const plugin of options.plugins ?? defaultPlugins) backend.add(plugin);
  registerHostRoutes(backend.server, logger, {
    ready: async () => {
      const response = await fetch(coreHealth, { signal: AbortSignal.timeout(2000) });
      if (!response.ok) throw new Error(`fasrun-core-svc /healthz returned ${response.status}`);
    },
  });

  const internalToken = config.get('INTERNAL_TOKEN');
  const rawMasterKey = config.get('MASTER_KEY');
  const keyring = rawMasterKey ? parseMasterKeyring(rawMasterKey) : undefined;
  const testAccountService =
    options.testAccountService ?? (keyring ? createEphemeralTestAccountService({ keyring }) : undefined);
  if (internalToken && testAccountService) {
    registerTestAccountInternalRoutes(backend.server, {
      service: testAccountService,
      internalToken,
    });
  }
  let externalCheckService: ExternalCheckService | undefined;
  if (!internalToken || !keyring) {
    const missing = [!internalToken && 'FASRUN_CONNECT_INTERNAL_TOKEN', !keyring && 'FASRUN_CONNECT_MASTER_KEY'].filter(
      Boolean,
    );
    logger.warn({ missing }, '连接器路由未启用，缺少 ' + missing.join(', '));
  }
  if (internalToken && keyring) {
    const coreUrl = config.getRequired('CORE_URL').replace(/\/$/, '');
    const vaultStore = createHttpConnectStoreClient({
      coreUrl,
      internalToken,
    });
    // Only the plugin gateway may resolve dedicated vault entries. Standard providers
    // must not be able to consume these tokens by guessing an integration ID.
    const coreStore: typeof vaultStore = {
      ...vaultStore,
      async listEnvelopes(orgId, id) {
        if (!(await coreStore.getIntegration(orgId, id))) return [];
        return vaultStore.listEnvelopes(orgId, id);
      },
      async listIntegrations(orgId) {
        return (await vaultStore.listIntegrations(orgId)).filter((i) => i.config.kind !== 'plugin_secret');
      },
      async getIntegration(orgId, id) {
        const item = await vaultStore.getIntegration(orgId, id);
        return item?.config.kind === 'plugin_secret' ? undefined : item;
      },
    };
    const gatewayBaseUrl = config.get('MODEL_GATEWAY_URL');
    if (gatewayBaseUrl) {
      const url = new URL(gatewayBaseUrl);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
        throw new FasrunError(
          ErrorCodes.CONFIG_INVALID,
          'Model gateway URL must be a credential-free HTTP(S) base URL',
        );
    }
    const orgId = config.get('MODEL_GATEWAY_ORG_ID');
    const admin = config.get('MODEL_GATEWAY_ADMIN_TOKEN');
    registerExecutionKeyRoutes(
      backend.server,
      internalToken,
      gatewayBaseUrl && orgId && admin
        ? {
            orgId,
            gateway: createTokenHubAdapter({
              gatewayBaseUrl,
              keyring,
              adminTokenEnvelope: encryptSecretEnvelope(keyring, 'access_token', admin),
              storeClient: createHttpModelCallStoreClient({ coreUrl, internalToken }),
              fetchFn: (url, init) => fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(5000) }),
            }),
          }
        : undefined,
    );
    externalCheckService = createExternalCheckService({
      adapters: options.externalCheckAdapters,
      resolveCredential: async (orgId, integrationId) => {
        const envelopes = await coreStore.listEnvelopes(orgId, integrationId);
        const tokenEnvelope = envelopes.find((e) => e.secretKind === 'access_token') ?? envelopes[0];
        return tokenEnvelope ? decryptSecretEnvelope(keyring, tokenEnvelope) : undefined;
      },
    });
    registerExternalCheckInternalRoutes(backend.server, {
      internalToken,
      externalCheckService,
    });
    registerWebhookGatewayInternalRoutes(backend.server, {
      internalToken,
      keyring,
    });
    function listeningChats(config: Readonly<Record<string, unknown>>): string[] {
      const groups: unknown[] = Array.isArray(config.proactiveGroups) ? config.proactiveGroups : [];
      return groups.flatMap((row) => {
        const group = row as { chatId?: unknown; enabled?: unknown } | null;
        return group?.enabled === true &&
          typeof group.chatId === 'string' &&
          /^oc_[A-Za-z0-9_-]{4,128}$/.test(group.chatId)
          ? [group.chatId]
          : [];
      });
    }
    const resolveFeishuAdapter = async (
      orgId: string,
      integrationId: string,
      verifyGroup = false,
      plugin = false,
      readOnly = false,
    ) => {
      const [integration, envelopes] = await Promise.all([
        coreStore.getIntegration(orgId, integrationId),
        coreStore.listEnvelopes(orgId, integrationId),
      ]);
      if (!integration || integration.provider !== 'feishu' || integration.disabledAt !== null) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Active Feishu integration "${integrationId}" not found`, {
          integrationId,
          problemCode: 'connect.feishu_integration_not_found',
        });
      }
      if (!(plugin && readOnly) && (integration.config.policies as { readOnly?: boolean } | undefined)?.readOnly)
        throw new FasrunError(ErrorCodes.FORBIDDEN, 'Read-only Feishu connector cannot send or update cards');
      const secretEnvelope = envelopes.find((e) => e.secretKind === 'app_secret');
      if (!secretEnvelope) {
        throw new FasrunError(ErrorCodes.CONFIG_INVALID, `Feishu integration "${integrationId}" lacks app_secret`, {
          integrationId,
          problemCode: 'connect.feishu_secret_missing',
        });
      }
      const appSecret = decryptSecretEnvelope(keyring, secretEnvelope);
      const appId = typeof integration.config.appId === 'string' ? integration.config.appId : '';
      const apiBaseUrl =
        typeof integration.config.apiBaseUrl === 'string' ? integration.config.apiBaseUrl : 'https://open.feishu.cn';
      const adapter = createFeishuConnectAdapter({
        apiBaseUrl: plugin ? 'https://open.feishu.cn' : apiBaseUrl,
        appId,
        appSecret,
        ...(plugin ? { fetchFn: pluginTransport('open.feishu.cn', options.feishuBitableFetch) } : {}),
      });
      const restricted = integration.scope.some((key) => key.startsWith('oc_'));
      return {
        ...adapter,
        async listChatMembers(chatId: string) {
          if (
            !chatId.startsWith('oc_') ||
            (!verifyGroup && restricted && !integration.scope.includes(chatId)) ||
            !adapter.listChatMembers
          )
            throw new FasrunError(ErrorCodes.FORBIDDEN, 'Invalid Feishu chat');
          return adapter.listChatMembers(chatId);
        },
        sendCard(input: Parameters<typeof adapter.sendCard>[0]) {
          if (
            input.receiveIdType === 'chat_id' &&
            (!input.receiveId.startsWith('oc_') || (restricted && !integration.scope.includes(input.receiveId)))
          )
            throw new FasrunError(ErrorCodes.FORBIDDEN, 'Chat outside Feishu connector scope');
          return adapter.sendCard(input);
        },
      };
    };

    const feishuQaHandler = createFeishuQaHandler({
      resolveAdapter: resolveFeishuAdapter,
      resolveMemberByOpenId:
        options.resolveFeishuMemberByOpenId ??
        (async (orgId, openId) => {
          const params = new URLSearchParams({ orgId, openId });
          const response = await fetch(`${coreUrl}/internal/entry/v1/assistant/feishu-member?${params.toString()}`, {
            headers: { [FEISHU_INTERNAL_TOKEN_HEADER]: internalToken },
            signal: AbortSignal.timeout(5000),
          });
          if (response.status === 404) return undefined;
          if (!response.ok) {
            throw new Error(`Core Feishu member lookup failed with HTTP ${String(response.status)}`);
          }
          return (await response.json()) as { readonly memberId: string; readonly displayName: string };
        }),
      askCoreAssistant: async (qaInput) => {
        const response = await fetch(`${coreUrl}/internal/entry/v1/assistant/feishu-qa`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            [FEISHU_INTERNAL_TOKEN_HEADER]: internalToken,
          },
          body: JSON.stringify(qaInput),
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) {
          throw new Error(`Core assistant Feishu Q&A failed with HTTP ${String(response.status)}`);
        }
        return (await response.json()) as FeishuQaAnswerPayload;
      },
    });

    const hooks: FeishuEventHooks = {
      release: (orgId, integrationId, inboxId) => coreStore.releaseFeishuClaim(orgId, integrationId, inboxId),
      async claim(orgId, integrationId, deliveryId, eventType) {
        const result = await coreStore.submitInbox({
          orgId,
          integrationId,
          provider: 'feishu',
          deliveryId,
          eventType,
          payloadSummary: {},
        });
        return result.inserted ? result.inboxId : undefined;
      },
      async action(input) {
        const response = await fetch(new URL('/internal/entry/v1/feishu/card-action', coreUrl), {
          method: 'POST',
          redirect: 'error',
          headers: { 'content-type': 'application/json', [FEISHU_INTERNAL_TOKEN_HEADER]: internalToken },
          body: JSON.stringify(input),
          signal: AbortSignal.timeout(10000),
        });
        if (response.status >= 500) throw Error('Core temporarily unavailable');
        if (!response.ok) return { toast: { type: 'error', content: '无法处理，请前往工作台确认待办状态' } };
        return response.json();
      },
      question: (event) => feishuQaHandler.handleMentionQuestion(event),
      async groupMessage(input) {
        const response = await fetch(new URL('/internal/entry/v1/feishu/group-signal', coreUrl), {
          method: 'POST',
          redirect: 'error',
          headers: { 'content-type': 'application/json', [FEISHU_INTERNAL_TOKEN_HEADER]: internalToken },
          body: JSON.stringify(input),
          signal: AbortSignal.timeout(30000),
        });
        if (!response.ok) throw Error('群消息接收失败');
      },
    };
    async function binding(ref: FeishuConnectionRef) {
      const integration = await coreStore.getIntegration(ref.orgId, ref.integrationId);
      if (
        !integration ||
        integration.disabledAt ||
        integration.provider !== 'feishu' ||
        integration.version !== ref.version ||
        integration.config.connectionMode !== 'websocket' ||
        (integration.config.policies as { readOnly?: boolean } | undefined)?.readOnly
      )
        return;
      return integration;
    }
    const connections = createFeishuConnectionManager({
      hooks,
      ...(options.feishuSocketFactory ? { factory: options.feishuSocketFactory } : {}),
      onEvent: (eventType, { orgId, integrationId }) =>
        logger.info({ eventType, orgId, integrationId }, '收到飞书长连接事件'),
      warn: (reason, ref) =>
        logger.warn({ reason, orgId: ref?.orgId, integrationId: ref?.integrationId }, '飞书长连接异常'),
      async list() {
        const response = await fetch(new URL('/internal/entry/v1/feishu/connections', coreUrl), {
          headers: { [FEISHU_INTERNAL_TOKEN_HEADER]: internalToken },
          redirect: 'error',
          signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) throw Error('Feishu discovery unavailable');
        return ((await response.json()) as { items: FeishuConnectionRef[] }).items;
      },
      active: async (ref) => !!(await binding(ref)),
      async credentials(ref) {
        const integration = await binding(ref);
        if (!integration || typeof integration.config.appId !== 'string' || !integration.config.appId)
          throw Error('Missing Feishu application');
        const envelopes = await coreStore.listEnvelopes(ref.orgId, ref.integrationId);
        const secret = envelopes.find((e) => e.secretKind === 'app_secret');
        if (!secret) throw Error('Missing Feishu credential');
        return {
          appId: integration.config.appId,
          appSecret: decryptSecretEnvelope(keyring, secret),
          international: integration.config.apiBaseUrl === 'https://open.larksuite.com',
          scope: integration.scope,
          proactiveChatIds: listeningChats(integration.config),
        };
      },
    });
    backend.server.addHook('onReady', () => {
      connections.start();
      return Promise.resolve();
    });
    backend.server.addHook('onClose', () => {
      connections.stop();
      return Promise.resolve();
    });
    registerFeishuWebhook(backend.server, {
      ...hooks,
      async credentials(orgId, integrationId) {
        try {
          const integration = await coreStore.getIntegration(orgId, integrationId);
          if (
            !integration ||
            integration.config.connectionMode === 'websocket' ||
            integration.provider !== 'feishu' ||
            integration.disabledAt !== null ||
            typeof integration.config.appId !== 'string' ||
            !integration.config.appId ||
            (integration.config.policies as { readOnly?: boolean } | undefined)?.readOnly
          )
            return;
          const envelopes = await coreStore.listEnvelopes(orgId, integrationId);
          const secret = (kind: string) => {
            const item = envelopes.find((e) => e.secretKind === kind);
            return item ? decryptSecretEnvelope(keyring, item) : '';
          };
          return {
            appId: integration.config.appId,
            scope: integration.scope,
            proactiveChatIds: listeningChats(integration.config),
            verificationToken: secret('verification_token'),
            encryptKey: secret('encrypt_key'),
          };
        } catch (error) {
          if (error instanceof FasrunError && error.details['status'] === 403) return;
          throw error;
        }
      },
    });
    registerFeishuInternalRoutes(backend.server, {
      internalToken,
      connectionStatus: (ref) => connections.status(ref),
      resolveAdapter: resolveFeishuAdapter,
      handleQaEvent: (event) => feishuQaHandler.handleMentionQuestion(event),
    });

    registerGitlabWebhook(backend.server, coreStore, keyring);
    registerPluginGateway(backend.server, {
      internalToken,
      keyring,
      gitHosts: config.get('GIT_HOSTS') ?? '',
      store: vaultStore,
      resolveFeishuAdapter: (org, id, readOnly) => resolveFeishuAdapter(org, id, false, true, readOnly),
      ...(options.linearFetch ? { linearFetch: options.linearFetch } : {}),
      ...(options.feishuBitableFetch ? { feishuBitableFetch: options.feishuBitableFetch } : {}),
      linearWebhook: {
        async lookup(orgId) {
          const res = await fetch(coreUrl + '/internal/connect/v1/plugins/linear/' + orgId, {
            headers: { [CONNECT_INTERNAL_TOKEN_HEADER]: internalToken },
            redirect: 'error',
            signal: AbortSignal.timeout(5000),
          });
          return res.ok ? ((await res.json()) as string[]) : [];
        },
        submit: (body) => coreStore.submitInbox(body),
      },
      ...(options.qualityGateFetch ? { fetchFn: options.qualityGateFetch } : {}),
    });
    registerRotationGateway(backend.server, coreStore, keyring, internalToken);
    const providerGateway = createConnectGatewayService({
      envelopeCacheTtlMs: 0,
      async resolveJiraOrg(id) {
        if (!/^int_[A-Za-z0-9]{1,128}$/.test(id)) return;
        const response = await fetch(new URL('/internal/connect/v1/jira/webhook-owner/' + id, coreUrl), {
          headers: { [FEISHU_INTERNAL_TOKEN_HEADER]: internalToken },
          redirect: 'error',
          signal: AbortSignal.timeout(5000),
        });
        if (response.status === 404) return;
        if (!response.ok) throw new FasrunError(ErrorCodes.CONFIG_INVALID, '无法查询 Jira 连接器归属');
        return ((await response.json()) as { orgId: string }).orgId;
      },
      keyring,
      storeClient: coreStore,
      providers: new Map([
        ...gitPlatforms.map(
          (p) => [p, p === 'gitlab' ? gitlabAdapter(config.get('GIT_HOSTS') ?? '') : gitAdapter(p)] as const,
        ),
        ['jira', JIRA_PROVIDER_ADAPTER],
        ['feishu', FEISHU_PROVIDER_ADAPTER],
        [
          'github',
          { ...GITHUB_PROVIDER_ADAPTER, fetchReconciliationItems: githubIssueReconciler(GITHUB_PROVIDER_ADAPTER) },
        ],
      ]),
    });
    registerJiraWebhook(backend.server, () => providerGateway);
    registerAlertWebhook(backend.server, coreStore, (org, id) =>
      providerGateway.resolveDecryptedSecret(org, id, 'webhook_secret'),
    );
    if (env['FASRUN_RECONCILIATION_ENABLED'] !== 'false') {
      const interval = Number(env['FASRUN_RECONCILIATION_INTERVAL_MS']);
      const controller = new AbortController();
      let running: Promise<void> | undefined, timer: ReturnType<typeof startPeriodicReconciliation> | undefined;
      const warn = () => logger.warn('外部事件对账失败，将于下个周期重试');
      async function reconcile() {
        const res = await fetch(new URL('/internal/connect/v1/reconciliation/targets', coreUrl), {
          headers: { [FEISHU_INTERNAL_TOKEN_HEADER]: internalToken! },
          redirect: 'error',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        });
        if (!res.ok) throw Error('Discovery unavailable');
        const { items } = (await res.json()) as { items: { orgId: string; integrationId: string; repo: string }[] };
        for (const ref of items) {
          if (controller.signal.aborted) return;
          try {
            await providerGateway.reconcileRepository(ref, 'scheduled');
          } catch {
            warn();
          }
        }
      }
      const runOnce = () =>
        (running ??= reconcile()
          .catch(() => {
            if (!controller.signal.aborted) warn();
          })
          .finally(() => {
            running = undefined;
          }));
      backend.server.addHook('onReady', (done) => {
        timer = startPeriodicReconciliation({
          intervalMs: Number.isInteger(interval) && interval >= 1000 && interval <= 2147483647 ? interval : 900000,
          runOnce,
        });
        void runOnce();
        done();
      });
      backend.server.addHook('onClose', async () => {
        timer?.stop();
        controller.abort();
        await running;
      });
    }
    registerCollaborationOnboarding(backend.server, {
      gateway: providerGateway,
      internalToken,
      check: (input) => checkCollaboration(input, options.collaborationFetch ?? fetch),
    });
    const clientId = env['FASRUN_GITHUB_OAUTH_CLIENT_ID']?.trim();
    const secret = env['FASRUN_GITHUB_OAUTH_CLIENT_SECRET']?.trim();
    const redirectUri = env['FASRUN_GITHUB_OAUTH_REDIRECT_URI']?.trim();
    registerGithubOnboarding(backend.server, {
      ...(clientId && secret ? { oauth: { clientId, secret, keyring, ...(redirectUri ? { redirectUri } : {}) } } : {}),
      logger,
      gateway: providerGateway,
      store: coreStore,
      adapter: GITHUB_PROVIDER_ADAPTER,
      gitHosts: config.get('GIT_HOSTS') ?? '',
      ...(options.gitReader ? { gitReader: options.gitReader } : {}),
      ...(options.localPublishRepo ? { localPublishRepo: options.localPublishRepo } : {}),
      internalToken,
      ...(options.githubFetch ? { fetchFn: options.githubFetch } : {}),
    });
    registerJiraInternalRoutes(backend.server, {
      internalToken,
      executeWriteback: (req) => providerGateway.executeWriteback(req),
      reconcileRepository: (req) => providerGateway.reconcileRepository(req),
    });
  }

  const modelGatewayUrl = config.get('MODEL_GATEWAY_URL');

  return {
    backend,
    logger,
    port: Number(config.get('PORT') ?? DEFAULT_PORT),
    hostname: config.get('HOST') ?? DEFAULT_HOST,
    ...(modelGatewayUrl ? { modelGatewayUrl } : {}),
    ...(testAccountService ? { testAccountService } : {}),
    ...(externalCheckService ? { externalCheckService } : {}),
    stop: () => backend.stop(),
  };
}

async function checkCollaboration(input: CollaborationCheck, request: typeof fetch) {
  const fetchFn: typeof fetch = (url, init) =>
    request(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(12000) });
  if (input.provider === 'feishu') {
    await createFeishuConnectAdapter({
      apiBaseUrl: input.apiBaseUrl ?? 'https://open.feishu.cn',
      appId: input.appId,
      appSecret: input.appSecret,
      fetchFn,
    }).getTenantAccessToken();
    return;
  }
  if (input.provider === 'slack') {
    const response = await fetchFn('https://slack.com/api/auth.test', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + input.token },
    });
    if (!response.ok) throw Error('Slack unavailable');
    const data = (await response.json()) as { ok?: boolean; team_id?: string };
    if (
      data.ok !== true ||
      !data.team_id ||
      !/^T[A-Z0-9]+$/.test(data.team_id) ||
      (input.workspaceId && input.workspaceId !== data.team_id)
    )
      throw Error('Invalid Slack workspace');
    return;
  }
  const { siteUrl, accountEmail, token, projectKey } = input;
  const account = await checkJiraHealth({
    config: { siteUrl, accountEmail },
    credential: token,
    fetchFn,
    throwOnError: true,
  });
  const authorization = createJiraAuthHeader(accountEmail, token);
  if (!authorization || !account.healthy || !account.accountId) throw Error('Jira account unavailable');
  const response = await fetchFn(siteUrl + '/rest/api/3/project/' + encodeURIComponent(projectKey), {
    headers: { authorization, accept: 'application/json' },
  });
  if (!response.ok)
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Jira project unavailable', { status: response.status });
  if (((await response.json()) as { key?: string }).key !== projectKey) throw Error('Jira project unavailable');
}
