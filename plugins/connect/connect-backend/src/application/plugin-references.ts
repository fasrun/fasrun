import type { ExternalIntegration } from '@fasrun/plugin-connect-common';
export const availableFeishu = (i: ExternalIntegration) =>
  i.provider === 'feishu' &&
  !i.disabledAt &&
  i.healthStatus === 'healthy' &&
  !!i.config.appId &&
  i.credentials?.some((e) => e.secretKind === 'app_secret');
