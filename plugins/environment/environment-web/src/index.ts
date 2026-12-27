// @fasrun/plugin-environment-web: C3 Machine & Execution Nodes Frontend Plugin (SF-7 T009, D-8).
export {
  AdminEnvTemplatesPage,
  XINGHE_ENV_TEMPLATES,
  type AdminEnvTemplatesPageProps,
  type EnvTemplateAdminItem,
} from './AdminEnvTemplatesPage.js';
export { AdminNodesPage, type AdminNodesPageProps } from './AdminNodesPage.js';
export {
  MemberMachinesPage,
  machineInScope,
  XINGHE_MEMBER_OWNED_MACHINES,
  type MemberMachineItem,
  type MachineList,
  type MachineRun,
  type MemberMachinesPageProps,
} from './MemberMachinesPage.js';
export { createEnvironmentWebPlugin, type CreateEnvironmentWebPluginOptions } from './plugin.js';
export type {
  EnvironmentNodesStateSnapshot,
  ManagedNodeItem,
  ManagedNodeStatus,
  NodeVersionPolicyView,
} from './types.js';
export { XINGHE_MANAGED_NODES, XINGHE_NODE_VERSION_POLICY } from './xinghe-nodes-data.js';
