// Tables of the connect plugin live only in its own schema (tech plan 2.1); row types stay in this layer.
export { discussion, discussionMessage, webhookInbox, workItem } from './inbox-and-work-items.js';
export { externalIntegration, integrationSecret } from './integrations.js';
export { mcpClientRegistration } from './mcp-client.js';
export { modelCallRecord } from './model-call-record.js';
export { webhookDelivery, webhookSubscription } from './webhook-subscriptions.js';
export { reconciliationCursor, writebackReceipt } from './writeback-and-reconcile.js';
export { connectSchema } from './schema.js';
export { memberOAuthCredential } from './member-oauth.js';
export { runtimeVariable } from './runtime_variable.js';
