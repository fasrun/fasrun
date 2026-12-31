import type { ExternalIntegration } from '@fasrun/plugin-connect-common';
import { ProactiveFeishuGroupSchema, type ProactiveFeishuGroup } from '@fasrun/plugin-orchestration-common';
import type { ProactiveSourceDetail, ProactiveSources } from '@fasrun/plugin-orchestration-common';
import { ticketIntegration } from './work-sources.js';

const signed = (i: ExternalIntegration) => !!i.credentials?.some((c) => c.secretKind === 'webhook_secret');

export function feishuGroups(integration: ExternalIntegration): ProactiveFeishuGroup[] {
  const raw = integration.config.proactiveGroups;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((row) => {
    const result = ProactiveFeishuGroupSchema.safeParse(row);
    return result.success ? [result.data] : [];
  });
}

export function proactiveSources(
  orgId: string,
  teamId: string,
  repos: readonly string[],
  bindings: ReadonlyMap<string, unknown>,
  integrations: readonly ExternalIntegration[],
  feishu: ExternalIntegration | undefined,
): ProactiveSources {
  const healthy = integrations.filter((i) => i.orgId === orgId && !i.disabledAt && i.healthStatus === 'healthy');
  const github = healthy.filter((i) => i.provider === 'github');
  // Use the same latest repository binding as the GitHub inbox, even for wildcard scopes.
  const gitTargets = github.flatMap((i) =>
    repos
      .filter((repo) => bindings.get(repo) === i.id && ticketIntegration(i, repo, teamId))
      .map((repo) => ({ i, repo })),
  );
  const jira = healthy.filter((i) => i.provider === 'jira');
  const jiraTargets = jira.filter(
    (i) =>
      (!i.config.teamId || i.config.teamId === teamId) &&
      typeof i.config.projectKey === 'string' &&
      i.scope.includes(i.config.projectKey) &&
      repos.some((repo) => ticketIntegration(i, repo, teamId)),
  );
  // If several providers match, avoid advertising an unsigned endpoint as ready.
  const signedGithub = gitTargets.filter(({ i }) => signed(i));
  const signedJira = jiraTargets.filter(signed);
  const alerts = healthy
    .filter((i) => i.provider === 'custom' && i.config.provider === 'alert' && i.config.teamId === teamId && signed(i))
    .flatMap((i) => {
      const repo = i.config.repo;
      return typeof repo === 'string' && repos.includes(repo) && i.scope.includes(repo)
        ? [{ name: i.name, repo, url: '/webhooks/alert/' + orgId + '/' + i.id }]
        : [];
    });
  function status(
    ready: boolean,
    reason: string,
    webhookUrls: NonNullable<ProactiveSourceDetail['webhookUrls']>,
  ): ProactiveSourceDetail {
    return { ready, hasWebhookSecret: ready, webhookUrls, ...(!ready ? { reason } : {}) };
  }
  const groups = feishu ? feishuGroups(feishu).filter((g) => g.teamId === teamId) : [];
  const listening = groups.some((g) => g.enabled && repos.includes(g.repo));
  const details = {
    github: status(
      signedGithub.length > 0,
      !repos.length
        ? '当前团队尚未绑定仓库'
        : !github.length
          ? '未配置健康 GitHub 连接器'
          : !gitTargets.length
            ? 'GitHub 连接器尚未绑定当前团队仓库'
            : '已连接仓库，但尚未配置 Webhook 签名密钥，无法接收 GitHub 主动推送事件',
      (signedGithub.length ? signedGithub : gitTargets).map(({ i, repo }) => ({
        name: i.name,
        repo,
        url: '/webhooks/github?' + new URLSearchParams({ orgId, integrationId: i.id }).toString(),
      })),
    ),
    jira: status(
      signedJira.length > 0,
      !jira.length
        ? '未配置健康 Jira 连接器'
        : !jiraTargets.length
          ? '未关联当前团队或未绑定团队仓库'
          : '未配置 Webhook 密钥',
      (signedJira.length ? signedJira : jiraTargets).map((i) => ({ name: i.name, url: '/webhooks/jira/' + i.id })),
    ),
    alert: status(alerts.length > 0, '尚未为当前团队仓库注册签名告警 Webhook', alerts),
    feishu: {
      ready: listening,
      appConnected: !!feishu,
      groups,
      ...(!listening
        ? {
            reason: !feishu
              ? '尚未连接飞书'
              : !groups.length
                ? '组织已连接飞书，但当前团队尚未绑定监听群聊'
                : groups.some((g) => g.enabled)
                  ? '监听群的默认仓库已解绑，请重新选择仓库'
                  : '当前团队的监听群均已停用',
          }
        : {}),
    },
  };
  return {
    github: details.github.ready,
    jira: details.jira.ready,
    alert: details.alert.ready,
    feishu: details.feishu.ready,
    details,
  };
}
