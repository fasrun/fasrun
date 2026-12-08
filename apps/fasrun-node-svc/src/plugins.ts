import type { BackendFeature } from '@fasrun/backend-plugin-api';
import environmentPlugin from '@fasrun/plugin-environment-backend';
// The two marked blocks are maintained by `fasrun plugin new` (SF-1 D-6); keep other code outside them.
// fasrun:plugins:begin
import environmentAgyModule from '@fasrun/plugin-environment-backend-module-agy';
import environmentClaudeCodeModule from '@fasrun/plugin-environment-backend-module-claude-code';
import environmentCodexModule from '@fasrun/plugin-environment-backend-module-codex';
// fasrun:plugins:end

/** Backend plugins and modules this host assembles. */
export const plugins: readonly BackendFeature[] = [
  environmentPlugin,
  // fasrun:plugin-list:begin
  environmentAgyModule,
  environmentClaudeCodeModule,
  environmentCodexModule,
  // fasrun:plugin-list:end
];
