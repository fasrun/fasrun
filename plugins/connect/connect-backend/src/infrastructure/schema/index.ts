// Tables of the connect plugin live only in its own schema (tech plan 2.1); row types stay in this layer.
export { discussion, discussionMessage, webhookInbox, workItem } from './inbox-and-work-items.js';
export { externalIntegration, integrationSecret } from './integrations.js';
export { connectSchema } from './schema.js';
