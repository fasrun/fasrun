import { createProactiveWorkRepository, seedProactiveTeamPresets } from '@fasrun/plugin-orchestration-backend';
import { withOrganizationLock, bootstrapOrganizationDefaults } from '@fasrun/plugin-knowledge-backend';
import { createEnvironmentRepository } from '@fasrun/plugin-environment-backend';
import { createGovernanceRepository } from '@fasrun/plugin-governance-backend';
import { constants } from 'node:fs';
import { lstat, open, readFile, mkdir, writeFile, rename, rm } from 'node:fs/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import { resolve, join } from 'node:path';
import { createDatabaseService, createPostgresAuditService } from '@fasrun/backend-defaults';
import {
  startupFeishuApiBaseUrl,
  ensureStartupFeishuConnector,
  ensureStartupSlackConnector,
} from '@fasrun/plugin-connect-backend';
import {
  createAuthorizationService,
  createAuthorizationRepository,
  lockAccountSettings,
  runStartupBootstrap,
  validStartupPassword,
  startupPlan,
  type StartupInput,
} from '@fasrun/plugin-identity-backend';
import pg from 'pg';
// eslint-disable-next-line fasrun/dependency-direction -- D-6: tsdown bundles the standalone deployment script (not a workspace package).
export const loadRealmBuilder = () => import('../../../../deploy/keycloak/realm-builder.mjs');

export interface StartupOptions extends StartupInput {
  onGeneratedPassword?: (password: string) => void;
  adminSyncCredential?: 'environment' | 'local';
  feishuAppId?: string;
  slackClientId?: string;
  feishuSecretEnv?: string;
  outputDir?: string;
  confirm?: boolean;
  planOnly?: boolean;
}

export function describeStartup(options: StartupOptions) {
  const portalUrl = (options.portalUrl ?? 'http://127.0.0.1:7013').replace(/\/+$/, '');
  const url = new URL(portalUrl);
  if (
    url.origin !== portalUrl ||
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === '127.0.0.1'))
  )
    throw new Error('Invalid portal origin');
  const feishuSecretEnv = options.feishuSecretEnv ?? 'FASRUN_FEISHU_APP_SECRET';
  if (!/^[A-Z_][A-Z0-9_]{0,126}$/.test(feishuSecretEnv)) throw new Error('Invalid secret environment variable name');
  if (options.feishuAppId && !/^[a-zA-Z0-9_-]{1,100}$/.test(options.feishuAppId)) throw new Error('Invalid App ID');
  if (options.slackClientId && !/^[0-9]+\.[0-9]+$/.test(options.slackClientId))
    throw new Error('Invalid Slack Client ID');
  const plan = startupPlan(options);
  const outputDir = resolve(options.outputDir ?? 'deploy/keycloak/generated');
  return {
    plan,
    portalUrl,
    outputDir,
    feishuSecretEnv,
    callback: plan.identityProvider.slack?.callback ?? plan.identityProvider.feishu.callback,
  };
}

export async function savedStartup(outputDir: string): Promise<StartupOptions | undefined> {
  try {
    return JSON.parse(await readFile(join(outputDir, 'startup.json'), 'utf8')) as StartupOptions;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

// Reopening setup can add a missing link, but cannot rename or replace installed identities.
export function startupConflict(saved: StartupOptions | undefined, next: StartupOptions, accountsOnly = false) {
  if (!saved) return;
  const prior = startupPlan(saved);
  const current = startupPlan(next);
  if (
    prior.accounts[0]?.username !== current.accounts[0]?.username ||
    prior.accounts[0]?.email !== current.accounts[0]?.email ||
    prior.firstAdminIsPlatformAdmin !== current.firstAdminIsPlatformAdmin
  )
    return '重新初始化不能更改超级管理员身份或兼任关系，请沿用原配置。';
  if (prior.organization.id !== current.organization.id)
    return '已有组织使用其他标识，请沿用原标识。新组织请在配置中心创建。';
  if (prior.organization.name !== current.organization.name)
    return '该标识已关联其他组织名称。请沿用原名称，或在配置中心修改。';
  if (
    prior.accounts.some(
      (a, index) =>
        a.role !== 'platform_admin' &&
        a.name !== current.accounts[index]?.name &&
        (saved.accountNames?.[a.role]?.trim() || next.accountNames?.[a.role]?.trim()),
    )
  )
    return '已有系统账号的显示名称不能在初始化时改写，请在配置中心修改。';
  if (
    prior.identityProvider.issuer !== current.identityProvider.issuer ||
    saved.portalUrl !== (next.portalUrl ?? 'http://127.0.0.1:7013').replace(/\/+$/, '')
  )
    return '门户或 Keycloak 地址与原配置不同，请先核对部署配置。';
  if (accountsOnly || saved.deferLogin) return;
  if (
    prior.identityProvider.provider !== current.identityProvider.provider ||
    (saved.provider === 'slack'
      ? saved.slackClientId !== next.slackClientId || saved.slackTeamId !== next.slackTeamId
      : (saved.feishuAppId ?? '') !== (next.feishuAppId ?? '')) ||
    next.deferLogin
  )
    return '已有登录配置，不能通过重复初始化更换或停用应用。';
  if (prior.accounts.some((a, index) => a.subject !== a.memberId && current.accounts[index]?.subject !== a.subject))
    return '已有账号关联不能清空或替换，请保留原关联，或在配置中心修改。';
}

// Replace each output without following any pre-existing file symlink or retaining unsafe modes.
async function save(dir: string, file: string, content: string) {
  const target = join(dir, file);
  // Preserve existing bind mounts on a no-op replay. Never follow a destination symlink.
  const stat = await lstat(target).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
    return undefined;
  });
  if (stat?.isFile() && stat.size === Buffer.byteLength(content) && (stat.mode & 0o777) === 0o600) {
    const handle = await open(target, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      if ((await handle.readFile('utf8')) === content) return;
    } finally {
      await handle.close();
    }
  }
  const tmp = join(dir, '.' + randomUUID());
  try {
    await writeFile(tmp, content, { mode: 0o600, flag: 'wx' });
    await rename(tmp, target);
  } finally {
    await rm(tmp, { force: true });
  }
}

export const missingConnectKeyNotice =
  '本次初始化未注入 FASRUN_CONNECT_MASTER_KEY，尚未自动写入账号集成。请在启动 fasrun-core-svc 时注入与 fasrun-connect-svc 相同的 FASRUN_CONNECT_MASTER_KEY、FASRUN_DIRECTORY_ORG_ID 与应用密钥以自动补齐，或登录后在「组织配置 → 账号集成」补填。';

export async function runStartup(options: StartupOptions, env: NodeJS.ProcessEnv = process.env) {
  const saved =
    options.confirm && !options.planOnly ? await savedStartup(describeStartup(options).outputDir) : undefined;
  if (saved)
    options = {
      ...options,
      adminUsername: options.adminUsername ?? saved.adminUsername ?? 'fasrun-admin',
      adminEmail: options.adminEmail ?? saved.adminEmail ?? '',
      firstAdminIsPlatformAdmin: options.firstAdminIsPlatformAdmin ?? saved.firstAdminIsPlatformAdmin ?? false,
    };
  if (!saved && options.firstAdminIsPlatformAdmin === undefined)
    options = { ...options, firstAdminIsPlatformAdmin: true };
  const summary = describeStartup(options);
  const { plan, portalUrl, outputDir, callback, feishuSecretEnv } = summary;
  if (!options.confirm || options.planOnly) return { ...summary, mode: 'plan' as const };
  const conflict = startupConflict(saved, options);
  if (conflict) throw new Error(conflict);
  // eslint-disable-next-line fasrun/dependency-direction -- Share the Keycloak launcher's encrypted store.
  const { readOptionalCredential, saveCredential } = await import('../../../../deploy/keycloak/credentials.mjs');
  const storedPassword = await readOptionalCredential(outputDir, 'keycloak:fasrun-admin', env).catch(() => {
    throw new Error('无法读取超级管理员凭据，请核对凭据文件与初始化主密钥');
  });
  const supplied = env.FASRUN_STARTUP_ADMIN_PASSWORD;
  const password = storedPassword || supplied || (saved ? undefined : randomBytes(24).toString('base64url') + 'aA7!');
  if (password !== undefined && !validStartupPassword(password))
    throw new Error('超级管理员密码需为 16 至 256 个字符，不能包含首尾空白或控制字符');
  async function publishPassword() {
    if (!storedPassword && password) {
      await saveCredential(outputDir, 'keycloak:fasrun-admin', password, env);
      if (!supplied) options.onGeneratedPassword?.(password);
    }
  }
  const adminSync = {
    clientId: env.FASRUN_KEYCLOAK_ADMIN_CLIENT_ID || 'fasrun-admin-sync',
    credential: env.FASRUN_KEYCLOAK_ADMIN_CLIENT_SECRET ? 'environment' : 'keycloak-admin-sync.enc',
    variable: 'FASRUN_KEYCLOAK_ADMIN_CLIENT_SECRET',
  };
  const { buildRealm } = await loadRealmBuilder();
  const slack = options.provider === 'slack';
  const botToken = env.FASRUN_SLACK_BOT_TOKEN?.trim();
  const appId = options.feishuAppId || env.FASRUN_FEISHU_APP_ID;
  const masterKey = env.FASRUN_CONNECT_MASTER_KEY;
  const integrationStatus = (created: boolean | undefined) => {
    if (options.deferLogin || (slack && !botToken)) return {};
    if (created) return { accountIntegrationBootstrapped: true };
    const accountIntegrationReason = !masterKey?.trim()
      ? 'missing_connect_master_key'
      : !env.FASRUN_DATABASE_URL
        ? 'files_only'
        : !slack && (!appId?.trim() || !env[feishuSecretEnv]?.trim())
          ? 'missing_app_credentials'
          : 'already_exists';
    return { accountIntegrationBootstrapped: false, accountIntegrationReason };
  };
  const template = [
    ...(slack && plan.identityProvider.slack?.teamId
      ? ['FASRUN_SLACK_TEAM_ID=' + plan.identityProvider.slack.teamId]
      : []),
    '# startup、fasrun-core-svc 和 fasrun-connect-svc 须使用同一把连接器主密钥。',
    'FASRUN_CONNECT_MASTER_KEY=${FASRUN_CONNECT_MASTER_KEY}',
    'FASRUN_DIRECTORY_ORG_ID=' + plan.organization.id,
    'FASRUN_KEYCLOAK_ADMIN_CLIENT_ID=${FASRUN_KEYCLOAK_ADMIN_CLIENT_ID:-fasrun-admin-sync}',
    'FASRUN_KEYCLOAK_ADMIN_CLIENT_SECRET=${FASRUN_KEYCLOAK_ADMIN_CLIENT_SECRET}',
    'FASRUN_PORTAL_BASE_URL=' + portalUrl,
    'FASRUN_OIDC_ISSUER=' + plan.identityProvider.issuer,
    'FASRUN_OIDC_CLIENT_ID=fasrun-web',
    'FASRUN_PORTAL_SESSION_SECRET=${FASRUN_PORTAL_SESSION_SECRET}',
    ...(slack
      ? [
          'FASRUN_SLACK_BOT_TOKEN=${FASRUN_SLACK_BOT_TOKEN}',
          'FASRUN_SLACK_CLIENT_ID=${FASRUN_SLACK_CLIENT_ID:-' + (options.slackClientId ?? '') + '}',
          'FASRUN_SLACK_CLIENT_SECRET=${FASRUN_SLACK_CLIENT_SECRET}',
        ]
      : [
          'FASRUN_FEISHU_API_BASE_URL=' + startupFeishuApiBaseUrl(env.FASRUN_FEISHU_API_BASE_URL),
          'FASRUN_FEISHU_APP_ID=${FASRUN_FEISHU_APP_ID' + (options.feishuAppId ? ':-' + options.feishuAppId : '') + '}',
          'FASRUN_FEISHU_APP_SECRET=${' + feishuSecretEnv + '}',
        ]),
    'FASRUN_STARTUP_ADMIN_PASSWORD=${FASRUN_STARTUP_ADMIN_PASSWORD}',
    'FASRUN_TOTP_MASTER_KEY=${FASRUN_TOTP_MASTER_KEY}',
    'FASRUN_DATABASE_URL=${FASRUN_DATABASE_URL}',
    '',
  ].join('\n');
  await mkdir(outputDir, { recursive: true, mode: 0o700 });
  async function savePlan(resolvedPlan: typeof plan) {
    let syncSecret = env.FASRUN_KEYCLOAK_ADMIN_CLIENT_SECRET;
    if (!syncSecret) {
      syncSecret = await readOptionalCredential(outputDir, 'keycloak:admin-sync', env);
      if (syncSecret === undefined) {
        syncSecret = randomBytes(32).toString('base64url');
        await saveCredential(outputDir, 'keycloak:admin-sync', syncSecret, env);
      }
    }
    const realm = buildRealm({
      plan: resolvedPlan,
      portalUrl,
      env: { ...env, FASRUN_KEYCLOAK_ADMIN_CLIENT_SECRET: syncSecret },
    });
    await save(
      outputDir,
      'startup.json',
      JSON.stringify(
        {
          adminSyncCredential: env.FASRUN_KEYCLOAK_ADMIN_CLIENT_SECRET ? 'environment' : 'local',
          adminUsername: resolvedPlan.accounts.find((a) => a.role === 'platform_admin')!.username,
          adminEmail: options.adminEmail?.trim().toLowerCase() || '',
          firstAdminIsPlatformAdmin: resolvedPlan.firstAdminIsPlatformAdmin,
          orgName: resolvedPlan.organization.name,
          orgSlug: resolvedPlan.organization.slug,
          keycloakUrl: resolvedPlan.identityProvider.issuer,
          portalUrl,
          provider: resolvedPlan.identityProvider.provider,
          ...(slack
            ? { slackClientId: options.slackClientId, slackTeamId: options.slackTeamId }
            : { feishuAppId: options.feishuAppId ?? '', feishuSecretEnv }),
          deferLogin: options.deferLogin ?? false,
          accountNames: options.accountNames ?? {},
          users: options.users ?? {},
        },
        null,
        2,
      ),
    );
    await save(outputDir, 'realm-fasrun.json', JSON.stringify(realm, null, 2) + '\n');
  }
  async function publish(resolvedPlan: typeof plan) {
    await savePlan(resolvedPlan);
    await save(outputDir, '.env.example', template);
    await save(
      outputDir,
      slack ? 'slack.txt' : 'feishu.txt',
      slack
        ? 'Slack → OAuth & Permissions → Redirect URLs\n' + callback + '\n'
        : '飞书开放平台 → 应用 ' +
            (options.feishuAppId || '${FASRUN_FEISHU_APP_ID}') +
            ' → 安全设置 → 重定向 URL\n' +
            callback +
            '\n',
    );
  }
  if (!env.FASRUN_DATABASE_URL) {
    await publish(plan);
    if (!saved) await publishPassword();
    return { ...summary, adminSync, ...integrationStatus(undefined), mode: 'files' as const };
  }

  const pool = new pg.Pool({ connectionString: env.FASRUN_DATABASE_URL, connectionTimeoutMillis: 5000 });
  try {
    const result = await pool.query<{ role: string }>('select current_user as role');
    if (result.rows[0]?.role !== 'fasrun_app') throw new Error('FASRUN_DATABASE_URL requires fasrun_app');
    const audit = createPostgresAuditService(pool);
    const { accountIntegrationBootstrapped, ...bootstrap } = await runStartupBootstrap(options, {
      database: createDatabaseService(pool, 'identity'),
      async onTeamCreated(orgId, teamId, requestId) {
        try {
          await withOrganizationLock(createDatabaseService(pool, 'orchestration'), orgId, 'proactive-presets', (db) =>
            seedProactiveTeamPresets(
              {
                proactiveRepository: createProactiveWorkRepository(db('orchestration')),
                authorizationService: createAuthorizationService({
                  repository: createAuthorizationRepository(db('identity')),
                  audit,
                }),
                audit,
              },
              { orgId, teamId, requestId, actorId: 'system:proactive-preset' },
            ),
          );
        } catch {
          process.stderr.write('团队主动规则预置失败，可在主动工作页重新导入。\n');
        }
      },
      initializeDefaults: (db, orgId) =>
        bootstrapOrganizationDefaults(db, orgId, { createEnvironmentRepository, createGovernanceRepository }),
      audit,
      ensureFeishu: (database, orgId) =>
        ensureStartupFeishuConnector({
          database,
          orgId,
          audit,
          lockSettings: lockAccountSettings,
          masterKey,
          appId,
          apiBaseUrl: env.FASRUN_FEISHU_API_BASE_URL,
          appSecret: env[feishuSecretEnv],
        }),
      ensureSlack: (database, orgId) =>
        ensureStartupSlackConnector({
          database,
          orgId,
          audit,
          lockSettings: lockAccountSettings,
          masterKey,
          botToken,
          workspaceId: options.slackTeamId || env.FASRUN_SLACK_TEAM_ID,
        }),
      ...(password ? { password } : {}),
      ...(env.FASRUN_TOTP_MASTER_KEY ? { masterKey32: Buffer.from(env.FASRUN_TOTP_MASTER_KEY, 'base64') } : {}),
    });
    // Never publish a rejected plan over the last successful installation.
    if (bootstrap.totpUri) await publishPassword();
    await publish(bootstrap.plan);
    return {
      ...summary,
      adminSync,
      ...bootstrap,
      ...integrationStatus(accountIntegrationBootstrapped),
      mode: 'applied' as const,
    };
  } finally {
    await pool.end();
  }
}
