// @ts-check
import { noDeepUiImport, designRule } from './rules/design.js';
import { dependencyDirection } from './rules/dependency-direction.js';

/** ESLint plugin with the Fasrun repository rules. */
const plugin = {
  meta: { name: '@fasrun/eslint-plugin', version: '0.0.0' },
  rules: {
    'no-deep-ui-import': noDeepUiImport,
    'no-inline-style-tag': designRule('inlineStyleTags'),
    'no-raw-html-control': designRule('rawControls'),
    'no-inline-visual-style': designRule('inlineVisualStyles'),
    'dependency-direction': dependencyDirection,
  },
};

export { designRule };
export default plugin;
