// Tables of the knowledge plugin live only in its own schema (tech plan 2.1); row types stay in this layer.
export { fasfileCache, orgGuideline, processTemplate, repoSetting, specTemplate } from './core.js';
export { changeProposal, contextCache, contextSource, repoCodeMap, retrospective } from './m5-knowledge.js';
export { knowledgeSchema } from './schema.js';
