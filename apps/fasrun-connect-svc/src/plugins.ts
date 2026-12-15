import type { BackendFeature } from '@fasrun/backend-plugin-api';
// The two marked blocks are maintained by `fasrun plugin new` (SF-1 D-6); keep other code outside them.
// fasrun:plugins:begin
import connectFeishuModule from '@fasrun/plugin-connect-backend-module-feishu';
import connectGithubModule from '@fasrun/plugin-connect-backend-module-github';
import connectJiraModule from '@fasrun/plugin-connect-backend-module-jira';
import connectPlugin from '@fasrun/plugin-connect-backend';
// fasrun:plugins:end

/** Backend plugins and modules this host assembles. */
export const plugins: readonly BackendFeature[] = [
  // fasrun:plugin-list:begin
  connectFeishuModule,
  connectGithubModule,
  connectJiraModule,
  connectPlugin,
  // fasrun:plugin-list:end
];
