import type { DatabaseTransaction, OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { isTransientProbeFailure } from './probe-failure.js';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import type { ExternalIntegration, IntegrationSecretKind } from '@fasrun/plugin-connect-common';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { createConnectStoreRepository } from '../infrastructure/connect-store-repository.js';
import { externalIntegration, integrationSecret } from '../infrastructure/schema/index.js';
import { encryptSecretEnvelope, parseMasterKeyring } from './envelope-crypto.js';

type Provider = 'feishu' | 'slack';
type Providers = Partial<Record<Provider, boolean | undefined>>;
type Actor = { orgId: string; actorId: string; requestId: string };
interface Options {
  database: OrgScopedDatabaseService;
  audit: AuditService;
  masterKey: string | undefined;
  lockSettings: (
    db: OrgScopedDatabaseService,
    orgId: string,
  ) => Promise<{
    providers: Providers | null;
    update: (next: Providers) => Promise<void>;
    prefill: (appId: string) => Promise<void>;
  }>;
}
const domestic = 'https://open.feishu.cn';
export function startupFeishuApiBaseUrl(value?: string) {
  return value === 'https://open.larksuite.com' ? value : domestic;
}
const secret = z.string().trim().max(4096).optional();
const feishu = z.strictObject({
  appId: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{1,128}$/),
  apiBaseUrl: z.enum([domestic, 'https://open.larksuite.com']).optional(),
  scope: z
    .array(z.string().regex(/^oc_[a-zA-Z0-9_-]{1,128}$/))
    .max(200)
    .optional(),
  connectionMode: z.enum(['websocket', 'webhook']).optional(),
  appSecret: secret,
  verificationToken: secret,
  encryptKey: secret,
  clearCallbackSecrets: z.boolean().optional(),
  notifications: z.boolean().optional(),
  readOnly: z.boolean().optional(),
});
const slack = z.strictObject({
  accessToken: secret,
  workspaceId: z
    .string()
    .trim()
    .regex(/^(T[A-Z0-9]{1,63})?$/)
    .optional(),
});
function matches(item: ExternalIntegration, provider: Provider) {
  return provider === 'feishu'
    ? item.provider === 'feishu'
    : item.provider === 'custom' && item.config.provider === 'slack';
}
// In legacy organizations a null preference enables an existing Feishu connection.
function providerSettings(current: Providers | null, items: readonly ExternalIntegration[]) {
  return current === null && items.some((item) => !item.disabledAt && item.provider === 'feishu')
    ? { feishu: true }
    : { ...current };
}
// Return routing metadata only. Never expose the connector's full config to the account page.
const listener = z.object({
  enabled: z.literal(true),
  chatId: z.string().regex(/^oc_[A-Za-z0-9_-]{4,128}$/),
  chatName: z.string().optional(),
  teamId: z.string().min(1),
  repo: z.string().min(1),
});
function summary(provider: Provider, item?: ExternalIntegration) {
  const has = (kind: IntegrationSecretKind) => !!item?.credentials?.some((c) => c.secretKind === kind);
  const config = item?.config;
  const common = {
    integrationId: item?.id ?? null,
    healthStatus: item?.healthStatus ?? 'unknown',
    source: config?.source === 'startup' ? 'startup' : 'manual',
    bound:
      !!item &&
      item.healthStatus === 'healthy' &&
      (provider === 'feishu' ? !!config?.appId && has('app_secret') : has('access_token')),
  };
  if (provider === 'slack')
    return {
      ...common,
      workspaceId: typeof config?.workspaceId === 'string' ? config.workspaceId : '',
      hasAccessToken: has('access_token'),
    };
  return {
    ...common,
    readOnly: (config?.policies as { readOnly?: unknown } | undefined)?.readOnly === true,
    proactiveGroups: Array.isArray(config?.proactiveGroups)
      ? config.proactiveGroups.flatMap((raw: unknown) => {
          const result = listener.safeParse(raw);
          if (!result.success) return [];
          const { chatId, chatName, teamId, repo } = result.data;
          return [{ chatId, ...(chatName ? { chatName } : {}), teamId, repo }];
        })
      : [],
    appId: typeof config?.appId === 'string' ? config.appId : '',
    apiBaseUrl: typeof config?.apiBaseUrl === 'string' ? config.apiBaseUrl : domestic,
    scope: item?.scope.filter((id) => id.startsWith('oc_')) ?? [],
    connectionMode: config?.connectionMode === 'websocket' ? 'websocket' : 'webhook',
    hasAppSecret: has('app_secret'),
    hasVerificationToken: has('verification_token'),
    hasEncryptKey: has('encrypt_key'),
    webhookUrl: item ? '/webhooks/feishu/' + item.orgId + '/' + item.id : null,
  };
}
function locked<T>(
  o: Options,
  orgId: string,
  run: (
    repo: ReturnType<typeof createConnectStoreRepository>,
    settings: Awaited<ReturnType<Options['lockSettings']>>,
    tx: DatabaseTransaction,
  ) => Promise<T>,
) {
  return o.database.withOrg(orgId, async (tx) => {
    const db: OrgScopedDatabaseService = {
      ...o.database,
      withOrg: (org, fn) => {
        if (org !== orgId) throw new Error('Invalid account scope');
        return fn(tx);
      },
    };
    const settings = await o.lockSettings(db, orgId);
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'external_integration:' + orgId},0))`);
    return run(createConnectStoreRepository(db), settings, tx);
  });
}
type StartupOptions = Options & { orgId: string };
type StartupAccount =
  | { provider: 'feishu'; appId: string; apiBaseUrl: string; credential: string }
  | { provider: 'slack'; workspaceId: string; credential: string };

async function ensureStartupConnector(o: StartupOptions, account: StartupAccount) {
  const { orgId, masterKey } = o;
  if (!masterKey?.trim() || !account.credential) return false;
  return locked(o, orgId, async (repo, settings) => {
    // Disabled records are intentional. A restart must never re-enable them.
    if ((await repo.listIntegrations(orgId)).some((i) => matches(i, account.provider))) return false;
    const actorId = 'system:startup';
    const isSlack = account.provider === 'slack';
    if (isSlack && account.workspaceId && !/^T[A-Z0-9]{1,63}$/.test(account.workspaceId))
      invalid('Slack 工作区 ID 无效');
    const item = await repo.createIntegrationWithEnvelopes({
      orgId,
      provider: isSlack ? 'custom' : 'feishu',
      name: isSlack ? 'Slack 企业应用' : '飞书企业应用',
      scope: [],
      config: isSlack
        ? { provider: 'slack', workspaceId: account.workspaceId, source: 'startup' }
        : { appId: account.appId, apiBaseUrl: account.apiBaseUrl, source: 'startup' },
      healthStatus: 'unknown',
      createdBy: actorId,
      envelopes: [
        encryptSecretEnvelope(
          parseMasterKeyring(masterKey),
          isSlack ? 'access_token' : 'app_secret',
          account.credential,
        ),
      ],
    });
    if (settings.providers === null) await settings.update({ [account.provider]: true });
    if (!isSlack) await settings.prefill(account.appId);
    await o.audit.record(
      { orgId, actorId, requestId: 'startup-' + orgId },
      isSlack ? 'connect.startup_slack_bootstrapped' : 'connect.startup_feishu_bootstrapped',
      { integrationId: item.id },
    );
    return true;
  });
}
export async function ensureStartupFeishuConnector(
  o: StartupOptions & { appId: string | undefined; appSecret: string | undefined; apiBaseUrl?: string | undefined },
) {
  const appId = o.appId?.trim();
  if (!appId) return false;
  return ensureStartupConnector(o, {
    provider: 'feishu',
    appId,
    credential: o.appSecret?.trim() ?? '',
    apiBaseUrl: startupFeishuApiBaseUrl(o.apiBaseUrl),
  });
}
export async function ensureStartupSlackConnector(
  o: StartupOptions & { botToken: string | undefined; workspaceId?: string | undefined },
) {
  return ensureStartupConnector(o, {
    provider: 'slack',
    credential: o.botToken?.trim() ?? '',
    workspaceId: o.workspaceId?.trim() ?? '',
  });
}
function invalid(message: string): never {
  throw new FasrunError(ErrorCodes.VALIDATION_FAILED, message);
}
export function createAccountIntegrations(
  o: Options & { verify: (orgId: string, actorId: string, id: string) => Promise<unknown> },
) {
  const store = createConnectStoreRepository(o.database);
  async function active(orgId: string, provider: Provider) {
    return (await store.listIntegrations(orgId)).find((i) => !i.disabledAt && matches(i, provider));
  }
  return {
    async list(orgId: string) {
      const items = await store.listIntegrations(orgId);
      return Object.fromEntries(
        (['feishu', 'slack'] as const).flatMap((provider) => {
          const item = items.find((i) => !i.disabledAt && matches(i, provider));
          return item ? [[provider, summary(provider, item)]] : [];
        }),
      );
    },
    async save(actor: Actor, provider: Provider, body: unknown) {
      const { orgId, actorId } = actor;
      const input = provider === 'feishu' ? feishu.parse(body) : slack.parse(body);
      return locked(o, orgId, async (repo, settings, tx) => {
        const items = await repo.listIntegrations(orgId);
        const current = items.find((i) => !i.disabledAt && matches(i, provider));
        const credentials: Partial<Record<IntegrationSecretKind, string | undefined>> =
          'appId' in input
            ? {
                app_secret: input.appSecret,
                verification_token: input.verificationToken,
                encrypt_key: input.encryptKey,
              }
            : { access_token: input.accessToken };
        const clearCallbacks = 'appId' in input && input.clearCallbackSecrets === true;
        if ('appId' in input) {
          if (clearCallbacks && (input.verificationToken || input.encryptKey))
            invalid('清除回调密钥时不能同时填写新密钥');
          const configured = (kind: 'verification_token' | 'encrypt_key') =>
            !!credentials[kind] || (!clearCallbacks && !!current?.credentials?.some((c) => c.secretKind === kind));
          const mode = input.connectionMode ?? current?.config.connectionMode;
          if (mode === 'websocket' && (input.verificationToken || input.encryptKey))
            invalid('长连接模式无需填写回调密钥');
          if (mode === 'webhook' && (!configured('verification_token') || !configured('encrypt_key')))
            invalid('Webhook 模式请同时填写 Verification Token 与 Encrypt Key');
          if (mode !== 'websocket' && configured('verification_token') !== configured('encrypt_key'))
            invalid('飞书事件回调需同时配置 Verification Token 与 Encrypt Key，请补齐或清除两项密钥');
        }
        const primary = provider === 'feishu' ? 'app_secret' : 'access_token';
        if (!credentials[primary] && !current?.credentials?.some((c) => c.secretKind === primary))
          invalid('首次配置需要填写应用凭据');
        const envelopes = Object.entries(credentials).flatMap(([kind, value]) => {
          if (!value) return [];
          if (!o.masterKey) invalid('请配置连接器主密钥');
          return [encryptSecretEnvelope(parseMasterKeyring(o.masterKey), kind as IntegrationSecretKind, value)];
        });
        const config = { ...current?.config };
        delete config.probeLeaseUntil;
        let scope = current?.scope ?? [];
        if ('appId' in input) {
          const base = input.apiBaseUrl ?? config.apiBaseUrl ?? domestic;
          if (current && base !== (config.apiBaseUrl ?? domestic)) invalid('飞书集成版本无法更改');
          Object.assign(config, { appId: input.appId, apiBaseUrl: base });
          if (input.connectionMode) config.connectionMode = input.connectionMode;
          if (input.readOnly !== undefined)
            config.policies = {
              reconciliation: true,
              ...(typeof config.policies === 'object' ? config.policies : {}),
              readOnly: input.readOnly,
            };
          // Legacy connector scopes can also contain tenant identifiers.
          if (input.scope) scope = [...new Set([...scope.filter((id) => !id.startsWith('oc_')), ...input.scope])];
        } else {
          config.provider = 'slack';
          if (input.workspaceId !== undefined) config.workspaceId = input.workspaceId;
        }
        let id = current?.id;
        if (current) {
          const [updated] = await tx
            .update(externalIntegration)
            .set({
              config,
              scope: [...scope],
              healthStatus: 'unknown',
              updatedAt: new Date(),
              version: sql`${externalIntegration.version}+1`,
            })
            .where(
              and(
                eq(externalIntegration.orgId, orgId),
                eq(externalIntegration.id, current.id),
                eq(externalIntegration.version, current.version),
                isNull(externalIntegration.disabledAt),
              ),
            )
            .returning({ id: externalIntegration.id });
          if (!updated) invalid('配置已变更，请刷新后重试');
          if (clearCallbacks) {
            await tx
              .delete(integrationSecret)
              .where(
                and(
                  eq(integrationSecret.orgId, orgId),
                  eq(integrationSecret.integrationId, current.id),
                  inArray(integrationSecret.secretKind, ['verification_token', 'encrypt_key']),
                ),
              );
          }
          for (const envelope of envelopes) {
            await tx
              .insert(integrationSecret)
              .values({ ...envelope, id: newId('sec'), orgId, integrationId: current.id, createdBy: actorId })
              .onConflictDoUpdate({
                target: [integrationSecret.orgId, integrationSecret.integrationId, integrationSecret.secretKind],
                set: { ...envelope, updatedAt: new Date(), version: sql`${integrationSecret.version}+1` },
              });
          }
        } else {
          const label = provider === 'feishu' ? '飞书企业应用' : 'Slack 企业应用';
          let name = label;
          for (let n = 2; items.some((i) => i.name === name); n++) name = label + ' ' + n;
          id = (
            await repo.createIntegrationWithEnvelopes({
              orgId,
              provider: provider === 'feishu' ? 'feishu' : 'custom',
              name,
              config,
              scope,
              healthStatus: 'unknown',
              envelopes,
              createdBy: actorId,
            })
          ).id;
        }
        const providers: Providers = providerSettings(settings.providers, items);
        providers[provider] =
          'appId' in input ? (input.notifications ?? providers.feishu ?? !!current) : (providers.slack ?? false);
        await settings.update(providers);
        await o.audit.record(actor, 'connect.account_integration_saved', {
          provider,
          integrationId: id,
          secretKinds: envelopes.map((e) => e.secretKind),
          ...('readOnly' in input ? { readOnly: input.readOnly } : {}),
          ...(clearCallbacks ? { clearedCallbackSecrets: true } : {}),
        });
        return summary(provider, await repo.findIntegrationById(orgId, id!));
      });
    },
    async verify(actor: Actor, provider: Provider) {
      const { orgId, actorId } = actor;
      const item = await active(orgId, provider);
      if (!item) invalid('请先保存账号集成');
      const start = Date.now();
      let verifyError: string | undefined;
      let transient = false;
      try {
        await o.verify(orgId, actorId, item.id);
      } catch (error) {
        transient = isTransientProbeFailure(error);
        // Never forward gateway bodies, raw network errors or credential values.
        if (error instanceof FasrunError && error.code === ErrorCodes.CONFIG_INVALID)
          verifyError = '接入网关尚未配置，请联系管理员配置接入网关。';
        else if (error instanceof FasrunError && error.details['verificationFailure'] === 'credentials')
          verifyError = '应用凭据或权限校验失败，请检查应用凭据和已开通的权限。';
        else verifyError = '接入网关不可达或响应异常，请检查网关配置和网络连接。';
      }
      const ok = !verifyError;
      await store.recordIntegrationHealth(orgId, item.id, ok ? 'healthy' : 'degraded', {
        version: item.version,
        ...(transient ? { transient: true } : {}),
        durationMs: Date.now() - start,
      });
      await o.audit.record(actor, 'connect.account_integration_verified', { provider, integrationId: item.id, ok });
      return { ...summary(provider, await active(orgId, provider)), ...(verifyError ? { verifyError } : {}) };
    },
    async remove(actor: Actor, provider: Provider) {
      const { orgId } = actor;
      return locked(o, orgId, async (repo, settings) => {
        const ids = [];
        const items = await repo.listIntegrations(orgId);
        for (const item of items) {
          if (item.disabledAt || !matches(item, provider)) continue;
          await repo.disableIntegration(orgId, item.id, new Date());
          ids.push(item.id);
        }
        const next: Providers = providerSettings(settings.providers, items);
        delete next[provider];
        await settings.update(next);
        await o.audit.record(actor, 'connect.account_integration_removed', { provider, integrationIds: ids });
        return { removed: true };
      });
    },
  };
}
