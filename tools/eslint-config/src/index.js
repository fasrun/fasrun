// @ts-check
/**
 * Shared ESLint flat config (design D-2): ESLint recommended rules, typescript-eslint, the Fasrun
 * dependency-direction rule, and eslint-config-prettier last so formatting is left to Prettier.
 */
import js from '@eslint/js';
import fasrun from '@fasrun/eslint-plugin';
import prettier from 'eslint-config-prettier';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * @param {{ typeChecked?: boolean, tsconfigRootDir?: string }} [options]
 *   typeChecked: enable type-aware rules through the TypeScript project service (needs tsconfig coverage).
 */
export function createConfig(options = {}) {
  const { typeChecked = true, tsconfigRootDir } = options;
  return defineConfig([
    globalIgnores(['**/node_modules/', '**/dist/', '**/coverage/', '**/.turbo/', '**/test/fixtures/']),
    {
      files: ['**/*.{js,mjs,cjs,ts,mts,cts,tsx,jsx}'],
      plugins: { js, fasrun },
      extends: ['js/recommended'],
      languageOptions: { globals: { ...globals.node } },
      rules: {
        'fasrun/dependency-direction': 'error',
      },
    },
    {
      files: ['**/*.{ts,mts,cts,tsx}'],
      extends: typeChecked ? [tseslint.configs.recommendedTypeChecked] : [tseslint.configs.recommended],
      languageOptions: typeChecked
        ? { parserOptions: { projectService: true, ...(tsconfigRootDir ? { tsconfigRootDir } : {}) } }
        : {},
      rules: {
        '@typescript-eslint/consistent-type-imports': 'error',
      },
    },
    {
      files: ['**/*.{js,jsx,ts,tsx,mjs,mts,cjs,cts}'],
      ignores: ['packages/ui/**', '**/*.{spec,test}.*'],
      rules: { 'fasrun/no-deep-ui-import': 'error' },
    },
    {
      files: [
        'apps/**/*.{ts,jsx,tsx}',
        'packages/frontend-app/**/*.{ts,jsx,tsx}',
        'plugins/*/*-{web,react,web-module-*}/**/*.{ts,jsx,tsx}',
      ],
      ignores: ['**/*.{spec,test}.*'],
      rules: {
        'fasrun/no-inline-style-tag': 'error',
        'fasrun/no-raw-html-control': 'error',
        'fasrun/no-inline-visual-style': 'error',
      },
    },
    {
      files: ['packages/ui/src/**/*.{tsx,jsx}'],
      ignores: ['**/*.{spec,test}.*'],
      rules: { 'fasrun/no-inline-style-tag': 'error', 'fasrun/no-inline-visual-style': 'error' },
    },
    { files: ['**/*.jsx'], languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } } },
    prettier,
  ]);
}

export { designRule } from '@fasrun/eslint-plugin';
export const designParser = tseslint.parser;
export default createConfig;
