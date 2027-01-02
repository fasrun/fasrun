import tseslint from 'typescript-eslint';
import { resolve } from 'node:path';
import { ESLint, Linter } from 'eslint';
import { it, expect } from 'vitest';
import plugin from '../src/index.js';

const linter = new Linter();
function lint(source: string) {
  const rules = Object.fromEntries(
    Object.keys(plugin.rules)
      .filter((k) => k !== 'dependency-direction')
      .map((key) => ['fasrun/' + key, 'error' as const]),
  );
  return linter
    .verify(source, {
      plugins: { fasrun: plugin },
      languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
      rules,
    })
    .map((m) => m.ruleId);
}
it('checks static, dynamic and re-exported UI subpaths against public exports', () => {
  expect(
    lint("import '@fasrun/ui';import '@fasrun/ui/styles.css';import '@fasrun/ui/patterns';import '@fasrun/ui/forms'"),
  ).toEqual([]);
  for (const code of [
    "import '@fasrun/ui/src/index'",
    "export * from '@fasrun/ui/dist/index.mjs'",
    "import('@fasrun/ui/private')",
    "require('@fasrun/ui/foo')",
  ])
    expect(lint(code)).toEqual(['fasrun/no-deep-ui-import']);
});
it('blocks JSX style tags but not identifiers or attributes', () => {
  expect(lint('<style>{css}</style>')).toEqual(['fasrun/no-inline-style-tag']);
  expect(lint('<Style style={{width:1}}/>')).toEqual([]);
});
it.each(['button', 'input', 'select', 'textarea', 'table', 'progress'])('rejects raw %s in a new file', (name) => {
  expect(lint('<' + name + '/>')).toEqual(['fasrun/no-raw-html-control']);
});
it('exempts only demonstrably hidden file pickers', () => {
  expect(lint(`<><input type="file" hidden/><input type={'file'} style={{display:'none'}}/><Button/></>`)).toEqual([]);
  for (const code of [
    '<input type="file"/>',
    '<input type="file" hidden={false}/>',
    '<input type="file" style={hide && {display:"none"}}/>',
    '<input type="file" hidden {...{hidden:false}}/>',
    '<input type="text" hidden/>',
    '<input type="file" style={{display:mode}}/>',
  ])
    expect(lint(code)).toEqual(['fasrun/no-raw-html-control']);
});
it('counts individual visual properties while accepting geometry, custom properties and token references', () => {
  expect(
    lint(
      `<div style={{color:'var(--fasrun-color-primary)',width:w,height:20,transform:t,'--bar-x':x,gridTemplateColumns:layout}}/>`,
    ),
  ).toEqual([]);
  for (const k of [
    'color',
    'background',
    'backgroundColor',
    'border',
    'borderTop',
    'borderRight',
    'borderBottom',
    'borderLeft',
    'fontWeight',
    'fontFamily',
    'lineHeight',
    'borderColor',
    'fontSize',
    'borderRadius',
    'boxShadow',
    'zIndex',
    'font',
    'borderWidth',
    'borderStyle',
    'borderTopColor',
    'borderRightColor',
    'borderBottomColor',
    'borderLeftColor',
    'borderInline',
    'borderBlock',
    'borderTopLeftRadius',
    'borderTopRightRadius',
    'borderBottomLeftRadius',
    'borderBottomRightRadius',
    'outline',
    'outlineColor',
    'outlineWidth',
    'outlineOffset',
    'backgroundImage',
    'backgroundClip',
    'textShadow',
    'textDecorationColor',
    'fill',
    'stroke',
    'accentColor',
    'caretColor',
    'filter',
    'backdropFilter',
    'colorScheme',
  ])
    expect(lint('<span style={{' + k + ':1}}/>')).toEqual(['fasrun/no-inline-visual-style']);
  expect(lint(`<div style={{'color':'var(--other)',background:'var(--fasrun-bg-canvas,white)'}}/>`)).toHaveLength(2);
});

it.each([
  '<p style={({color:"red"} as React.CSSProperties)!}/>',
  '<p style={{...({color:"red"} satisfies CSSProperties)}}/>',
  '<p style={ok ? {fontSize:44}:undefined}/>',
  '<p style={ok && { ...base,...{background:"blue"} }}/>',
  '<p {...{style:{["font"+"Weight"]:700}}}/>',
  '<p style={{"--fasrun-bg-canvas":"var(--fasrun-bg-surface)"}}/>',
  '<p style={{"--fr-brand":override}}/>',
  'jsx("span",{style:{borderBlock:0}})',
  '<div style={{"font-weight":800}}/>',
])('inspects wrapped visual declarations in %s', (code) => {
  expect(lint(code)).toEqual(['fasrun/no-inline-visual-style']);
});
it.each(['React.createElement', '(0, runtime.jsx)', 'createElement', 'jsx', 'jsxs', '_jsx', 'React["createElement"]'])(
  'checks factory %s',
  (factory) => {
    for (const tag of ['button', 'input', 'select', 'textarea', 'table', 'progress', 'dialog', 'style']) {
      expect(lint(factory + '("' + tag + '",{})')).toEqual([
        tag === 'style' ? 'fasrun/no-inline-style-tag' : 'fasrun/no-raw-html-control',
      ]);
    }
    expect(lint(factory + '("input",{hidden:true,type:"file"})')).toEqual([]);
  },
);
it.each([
  'document.createElement("style")',
  'document.adoptedStyleSheets = [sheet]',
  'document["adoptedStyleSheets"].push(sheet)',
  '<p dangerouslySetInnerHTML={{__html:"<STYLE media=all>"}}/>',
  'jsx("span",{dangerouslySetInnerHTML:{__html:"<sty"+"le>"}})',
  'import {jsx as make} from "react/jsx-runtime";make("style",{})',
])('denies stylesheet injection in %s', (code) => expect(lint(code)).toEqual(['fasrun/no-inline-style-tag']));
it('allows safe dynamic geometry and plain markup', () => {
  expect(
    lint(
      '<div style={ok && {width,transform,"--chart-x":x}} dangerouslySetInnerHTML={{__html:"<strong>ok</strong>"}}/>',
    ),
  ).toEqual([]);
  expect(lint('<dialog/>')).toEqual(['fasrun/no-raw-html-control']);
});
it('resolves computed UI imports and rejects unknown subpaths', () => {
  for (const code of [
    'import("@fasrun/"+"ui/src/foo")',
    'import(`@fasrun/ui/${path}`)',
    'import(`@fasrun/ui/dist/foo`)',
    'import("@fasrun/ui/"+part)',
    'import(ok ? "@fasrun/ui/private" : "@fasrun/ui")',
  ])
    expect(lint(code)).toEqual(['fasrun/no-deep-ui-import']);
  expect(lint('import("@fasrun/ui/"+"patterns")')).toEqual([]);
});

it('enforces the business overlay and avatar contract through the root ESLint config', async () => {
  const cwd = resolve(import.meta.dirname, '../../..');
  const eslint = new ESLint({ cwd });
  const [report] = await eslint.lintText(
    `import {Modal as Legacy, SlideOverDrawer, UserAvatar, Avatar} from '@fasrun/ui';
  import './bad.css'; import './good.module.css';
  export const example=<><div role="dialog"/><div role={'alertdialog'}/><Avatar.Member name="A"/></>;`,
    { filePath: 'plugins/identity/identity-web/src/ScopeSwitcher.tsx' },
  );
  const ids = report?.messages.map((m) => m.ruleId) ?? [];
  expect(ids.filter((id) => id === 'no-restricted-imports')).toHaveLength(3);
  expect(ids.filter((id) => id === 'no-restricted-syntax')).toHaveLength(2);
  expect(ids.filter((id) => id === 'fasrun/no-deep-ui-import')).toHaveLength(1);
}, 30000);

it('requires shared tabs, page titles and alert regions in business JSX', async () => {
  const eslint = new ESLint({ cwd: resolve(import.meta.dirname, '../../..') });
  const [report] = await eslint.lintText(
    `export const Example=()=> <><h1>Title</h1><nav role="tablist"><span role={'tab'} /></nav><div data-fasrun-page-tabs=""/><p role="alert"/><Alert role="alert"/><PageHeader.Title/><TabBar/></>`,
    { filePath: 'plugins/identity/identity-web/src/ScopeInfoPage.tsx' },
  );
  const errors = report?.messages.filter((m) => m.severity === 2) ?? [];
  expect(errors.map((m) => m.ruleId)).toEqual([
    'fasrun/no-raw-html-control',
    ...Array<string>(4).fill('no-restricted-syntax'),
  ]);
}, 30000);
