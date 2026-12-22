import { mkdir, writeFile, rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { resolve, join } from 'node:path';
import { createDatabaseService, createPostgresAuditService } from '@fasrun/backend-defaults';
import { runStartupBootstrap, startupPlan, type StartupInput } from '@fasrun/plugin-identity-backend';
import pg from 'pg';
// eslint-disable-next-line fasrun/dependency-direction -- D-6: tsdown bundles the standalone deployment script (not a workspace package).
export const loadRealmBuilder = () => import('../../../../deploy/keycloak/realm-builder.mjs');

export interface StartupOptions extends StartupInput {
  portalUrl?: string;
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

// Replace each output without following any pre-existing file symlink or retaining unsafe modes.
async function save(dir: string, file: string, content: string) {
  const tmp = join(dir, '.' + randomUUID());
  try {
    await writeFile(tmp, content, { mode: 0o600, flag: 'wx' });
    await rename(tmp, join(dir, file));
  } finally {
    await rm(tmp, { force: true });
  }
}

export async function runStartup(options: StartupOptions, env: NodeJS.ProcessEnv = process.env) {
  const summary = describeStartup(options);
  const { plan, portalUrl, outputDir, callback, feishuSecretEnv } = summary;
  if (!options.confirm || options.planOnly) return { ...summary, mode: 'plan' as const };
  const { buildRealm } = await loadRealmBuilder();
  const slack = options.provider === 'slack';
  const template = [
    'FASRUN_PORTAL_BASE_URL=' + portalUrl,
    'FASRUN_OIDC_ISSUER=' + plan.identityProvider.issuer,
    'FASRUN_OIDC_CLIENT_ID=fasrun-web',
    'FASRUN_PORTAL_SESSION_SECRET=${FASRUN_PORTAL_SESSION_SECRET}',
    ...(slack
      ? [
          'FASRUN_SLACK_CLIENT_ID=${FASRUN_SLACK_CLIENT_ID:-' + (options.slackClientId ?? '') + '}',
          'FASRUN_SLACK_CLIENT_SECRET=${FASRUN_SLACK_CLIENT_SECRET}',
        ]
      : [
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
    const realm = buildRealm({ plan: resolvedPlan, portalUrl });
    await save(
      outputDir,
      'startup.json',
      JSON.stringify(
        {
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
  await savePlan(plan);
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
  if (!env.FASRUN_DATABASE_URL) return { ...summary, mode: 'files' as const };
  const pool = new pg.Pool({ connectionString: env.FASRUN_DATABASE_URL, connectionTimeoutMillis: 5000 });
  try {
    const result = await pool.query<{ role: string }>('select current_user as role');
    if (result.rows[0]?.role !== 'fasrun_app') throw new Error('FASRUN_DATABASE_URL requires fasrun_app');
    const bootstrap = await runStartupBootstrap(options, {
      database: createDatabaseService(pool, 'identity'),
      audit: createPostgresAuditService(pool),
      ...(env.FASRUN_STARTUP_ADMIN_PASSWORD ? { password: env.FASRUN_STARTUP_ADMIN_PASSWORD } : {}),
      ...(env.FASRUN_TOTP_MASTER_KEY ? { masterKey32: Buffer.from(env.FASRUN_TOTP_MASTER_KEY, 'base64') } : {}),
    });
    // When an existing organization differs only in case, keep its spelling in both files.
    if (bootstrap.plan.organization.slug !== plan.organization.slug) await savePlan(bootstrap.plan);
    return { ...summary, ...bootstrap, mode: 'applied' as const };
  } finally {
    await pool.end();
  }
}
