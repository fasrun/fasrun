// GitHub App provider module for connectPlugin on fasrun-connect-svc (SF-5 T007, D-7, R-connect-001).
import { coreServices, createBackendModule } from '@fasrun/backend-plugin-api';
import { connectProviderExtensionPoint, type ConnectProviderAdapter } from '@fasrun/plugin-connect-node';
import { executeGitHubWriteback, fetchGitHubReconciliationItems } from './github-client.js';
import { normalizeGitHubWebhookPayload, verifyGitHubWebhookSignature } from './webhook.js';

export { executeGitHubWriteback, fetchGitHubReconciliationItems } from './github-client.js';
export {
  normalizeGitHubWebhookPayload,
  verifyGitHubWebhookSignature,
  type NormalizedGitHubWebhook,
} from './webhook.js';

export const GITHUB_PROVIDER_ADAPTER: ConnectProviderAdapter = {
  provider: 'github',

  validateConfig({ scope, config, providedSecretKinds }) {
    const errors: string[] = [];
    if (scope.length === 0) {
      errors.push('GitHub integration scope must include at least one repository or organization');
    }
    if (config.credentialType === 'pat') {
      if (!providedSecretKinds.includes('access_token')) errors.push('GitHub token required');
      return errors.length ? { valid: false, errors } : { valid: true };
    }
    const appId = config.appId;
    if (
      (typeof appId !== 'string' || appId.trim().length === 0) &&
      (typeof appId !== 'number' || !Number.isInteger(appId) || appId <= 0)
    ) {
      errors.push('GitHub App configuration requires a non-empty appId');
    }
    const installationId = config.installationId;
    if (
      (typeof installationId !== 'string' || installationId.trim().length === 0) &&
      (typeof installationId !== 'number' || !Number.isInteger(installationId) || installationId <= 0)
    ) {
      errors.push('GitHub App configuration requires a non-empty installationId');
    }
    if (config.apiBaseUrl !== undefined) {
      if (typeof config.apiBaseUrl !== 'string' || !/^https?:\/\/.+/.test(config.apiBaseUrl)) {
        errors.push('GitHub apiBaseUrl must be a valid http(s) URL');
      }
    }
    if (!providedSecretKinds.includes('private_key')) {
      errors.push('GitHub App integration requires a private_key secret');
    }
    if (config.credentialType !== 'app' && !providedSecretKinds.includes('webhook_secret')) {
      errors.push('GitHub App integration requires a webhook_secret secret');
    }
    return errors.length === 0 ? { valid: true } : { valid: false, errors };
  },

  initialHealthStatus() {
    return 'healthy';
  },

  verifyWebhookSignature(rawBody, signatureHeader, webhookSecret) {
    return verifyGitHubWebhookSignature(rawBody, signatureHeader, webhookSecret);
  },

  normalizeWebhook(eventType, payload, config) {
    return normalizeGitHubWebhookPayload(eventType, payload, config);
  },

  executeWriteback(input) {
    return executeGitHubWriteback(input);
  },

  fetchReconciliationItems(input) {
    return fetchGitHubReconciliationItems(input);
  },
};

export const connectGithubModule = createBackendModule({
  pluginId: 'connect',
  moduleId: 'github',
  register(env) {
    env.registerInit({
      deps: {
        logger: coreServices.logger,
        providers: connectProviderExtensionPoint,
      },
      init({ logger, providers }) {
        providers.registerProvider(GITHUB_PROVIDER_ADAPTER);
        logger.info('connect github provider module registered');
      },
    });
  },
});

export default connectGithubModule;
