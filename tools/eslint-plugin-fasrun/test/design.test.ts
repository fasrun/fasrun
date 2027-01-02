import { Linter } from 'eslint';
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
      languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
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
it.each(['button', 'input', 'select', 'textarea', 'table'])('rejects raw %s in a new file', (name) => {
  expect(lint('<' + name + '/>')).toEqual(['fasrun/no-raw-html-control']);
});
it('exempts only demonstrably hidden file pickers', () => {
  expect(lint(`<><input type="file" hidden/><input type={'file'} style={{display:'none'}}/><Button/></>`)).toEqual([]);
  for (const code of [
    '<input type="file"/>',
    '<input type="file" hidden={false}/>',
    '<input type="text" hidden/>',
    '<input type="file" style={{display:mode}}/>',
  ])
    expect(lint(code)).toEqual(['fasrun/no-raw-html-control']);
});
it('counts individual visual properties while accepting geometry, custom properties and token references', () => {
  expect(
    lint(
      `<div style={{color:'var(--fasrun-color-primary)',width:w,height:20,transform:t,'--fr-x':x,gridTemplateColumns:layout}}/>`,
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
  ])
    expect(lint('<span style={{' + k + ':1}}/>')).toEqual(['fasrun/no-inline-visual-style']);
  expect(lint(`<div style={{'color':'var(--other)',background:'var(--fasrun-bg-canvas,white)'}}/>`)).toHaveLength(2);
});
