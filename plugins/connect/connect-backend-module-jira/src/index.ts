// Jira Cloud provider module for connectPlugin on fasrun-connect-svc (SF-8 T005, D-5, R-connect-008).
// Runs strictly on zero-DB fasrun-connect-svc with AES-256-GCM envelope-encrypted credentials.
import { coreServices, createBackendModule } from '@fasrun/backend-plugin-api';
import { connectProviderExtensionPoint, type ConnectProviderAdapter } from '@fasrun/plugin-connect-node';
import { executeJiraWriteback, fetchJiraReconciliationItems } from './jira-client.js';
import { normalizeJiraWebhookPayload, verifyJiraWebhookSignature } from './webhook.js';

export {
  JIRA_INTERNAL_TOKEN_HEADER,
  registerJiraInternalRoutes,
  type RegisterJiraInternalRoutesOptions,
} from './internal-routes.js';
export {
  checkJiraHealth,
  createJiraAuthHeader,
  executeJiraWriteback,
  fetchJiraReconciliationItems,
} from './jira-client.js';
export { normalizeJiraWebhookPayload, verifyJiraWebhookSignature, type NormalizedJiraWebhook } from './webhook.js';

export const JIRA_PROVIDER_ADAPTER: ConnectProviderAdapter = {
  provider: 'jira',

  validateConfig({ scope, config, providedSecretKinds }) {
    const errors: string[] = [];
    if (scope.length === 0) {
      errors.push('Jira Cloud integration scope must include at least one Jira project key');
    }
    const siteUrl = config['siteUrl'];
    if (typeof siteUrl !== 'string' || !/^https?:\/\/.+/.test(siteUrl.trim())) {
      errors.push('Jira Cloud configuration requires a valid http(s) siteUrl');
    }
    const accountEmail = config['accountEmail'];
    if (typeof accountEmail !== 'string' || !accountEmail.includes('@')) {
      errors.push('Jira Cloud configuration requires a valid accountEmail');
    }
    const projectKey = config['projectKey'];
    if (typeof projectKey !== 'string' || !/^[A-Za-z0-9_]{1,32}$/.test(projectKey.trim())) {
      errors.push('Jira Cloud configuration requires a valid projectKey');
    }
    if (!providedSecretKinds.includes('access_token')) {
      errors.push('Jira Cloud integration requires an access_token (API token) secret');
    }
    if (!providedSecretKinds.includes('webhook_secret')) {
      errors.push('Jira Cloud integration requires a webhook_secret secret');
    }
    return errors.length === 0 ? { valid: true } : { valid: false, errors };
  },

  initialHealthStatus() {
    return 'healthy';
  },

  verifyWebhookSignature(rawBody, signatureHeader, webhookSecret) {
    return verifyJiraWebhookSignature(rawBody, signatureHeader, webhookSecret);
  },

  normalizeWebhook(eventType, payload, config) {
    return normalizeJiraWebhookPayload(eventType, payload, config);
  },

  executeWriteback(input) {
    return executeJiraWriteback(input);
  },

  fetchReconciliationItems(input) {
    return fetchJiraReconciliationItems(input);
  },
};

export const connectJiraModule = createBackendModule({
  pluginId: 'connect',
  moduleId: 'jira',
  register(env) {
    env.registerInit({
      deps: {
        logger: coreServices.logger,
        providers: connectProviderExtensionPoint,
      },
      init({ logger, providers }) {
        providers.registerProvider(JIRA_PROVIDER_ADAPTER);
        logger.info('connect jira provider module registered');
      },
    });
  },
});

export default connectJiraModule;
