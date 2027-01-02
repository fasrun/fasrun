import { createConfig } from '@fasrun/eslint-config';

export default [
  ...createConfig({ tsconfigRootDir: import.meta.dirname }),
  {
    files: [
      'apps/*/src/**/*.{ts,tsx}',
      'plugins/*/*-{web,react,web-module-*}/src/**/*.{ts,tsx}',
      'packages/frontend-app/src/**/*.{ts,tsx}',
      'packages/ui/src/**/*.{ts,tsx}',
    ],
    ignores: ['packages/ui/src/components.tsx'],
    rules: {
      'no-alert': 'error',
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXAttribute[name.name='aria-modal']",
          message: 'Use the shared @fasrun/ui overlay for modal interactions.',
        },
        {
          selector: "JSXOpeningElement[name.name='dialog']",
          message: 'Use Dialog, ConfirmDialog or SlideOverDrawer from @fasrun/ui.',
        },
        {
          selector: "CallExpression[callee.property.name='showModal']",
          message: 'Open the shared @fasrun/ui overlay through React state.',
        },
        {
          selector: "CallExpression[callee.property.name='createElement'][arguments.0.value='dialog']",
          message: 'Use @fasrun/ui overlays.',
        },
      ],
    },
  },
];
