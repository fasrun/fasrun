export { runConventionsCheck, type RunConventionsOptions } from './conventions.js';
export { discoverWorkspaceTargets } from './discover.js';
export { runDrizzleDiffCheck, type RunDrizzleDiffOptions } from './drizzle-diff.js';
export { checkMigrations, formatReport, type CheckMigrationsOptions } from './runner.js';
export { runSquawkCheck, type RunSquawkOptions } from './squawk.js';
export type {
  CheckStep,
  MigrationCheckIssue,
  MigrationCheckReport,
  PluginCheckTarget,
  TableException,
} from './types.js';
