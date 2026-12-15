export { registerKnowledgeRoutes, type RegisterKnowledgeRoutesOptions } from './application/knowledge-routes.js';
export {
  createKnowledgeGovernanceService,
  type CreateKnowledgeGovernanceServiceOptions,
  type KnowledgeGovernanceService,
} from './application/knowledge-service.js';
export { createKnowledgeRepository, type KnowledgeRepository } from './infrastructure/knowledge-repository.js';
export { knowledgePlugin as default, knowledgePlugin } from './starter/plugin.js';
