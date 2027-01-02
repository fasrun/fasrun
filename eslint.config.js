import { createConfig } from '@fasrun/eslint-config';

const overlaySyntax = [
  {
    selector: "JSXAttribute[name.name='aria-modal']",
    message: 'Use the shared @fasrun/ui overlay for modal interactions.',
  },
  {
    selector: "JSXOpeningElement[name.name='dialog']",
    message: 'Use Dialog, ConfirmDialog or Drawer from @fasrun/ui.',
  },
  {
    selector: "CallExpression[callee.property.name='showModal']",
    message: 'Open the shared @fasrun/ui overlay through React state.',
  },
  {
    selector: "CallExpression[callee.property.name='createElement'][arguments.0.value='dialog']",
    message: 'Use @fasrun/ui overlays.',
  },
];
const business = [
  'apps/*/src/**/*.{ts,tsx,js,jsx}',
  'plugins/*/*-{web,react,web-module-*}/src/**/*.{ts,tsx,js,jsx}',
  'packages/frontend-app/src/**/*.{ts,tsx,js,jsx}',
];
export default [
  ...createConfig({ tsconfigRootDir: import.meta.dirname }),
  {
    files: ['packages/ui/src/**/*.{ts,tsx}'],
    ignores: ['packages/ui/src/components.tsx'],
    rules: {
      'no-alert': 'error',
      'no-restricted-syntax': ['error', ...overlaySyntax],
    },
  },
  {
    files: business,
    rules: {
      'no-alert': 'error',
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@fasrun/ui',
              importNames: ['SlideOverDrawer', 'Modal', 'UserAvatar'],
              message: 'Use Drawer, Dialog or Avatar.Member from @fasrun/ui.',
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        ...overlaySyntax,
        { selector: "JSXAttribute[name.name='data-fasrun-page-tabs']", message: 'Use TabBar from @fasrun/ui.' },
        {
          selector:
            "JSXAttribute[name.name='role'] :matches(Literal[value=/^(tab|tablist)$/], TemplateElement[value.raw=/^(tab|tablist)$/])",
          message: 'Use TabBar from @fasrun/ui.',
        },
        {
          selector:
            "JSXOpeningElement[name.name=/^[a-z]/] > JSXAttribute[name.name='role'] :matches(Literal[value='alert'], TemplateElement[value.raw='alert'])",
          message: 'Use Alert or FormError from @fasrun/ui.',
        },
        {
          selector:
            "JSXAttribute[name.name='role'] :matches(Literal[value=/^(alert)?dialog$/], TemplateElement[value.raw=/^(alert)?dialog$/])",
          message: 'Use Dialog, Drawer or Popover from @fasrun/ui.',
        },
      ],
    },
  },
];
