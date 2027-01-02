import { expect, it } from 'vitest';
import { inspectCss, inspectBuiltCss, compareIsolation } from './css-isolation-checks.js';

const file = 'plugins/a/a-web/src/Page.module.css';
const inspect = (rules: string) => inspectCss(file, '@layer fasrun.page {' + rules + '}');
it('counts rule blocks and inherited module anchors through nested CSS', () => {
  const { counts, errors } = inspect(`
 /* :global(.fr-test) { --fr-color:red; } */
 :global(.fr-btn), :global(.fr-input) { --fr-bg:var(--fasrun-bg-canvas); z-index:60 }
 .panel { @media screen { &:hover :global(.item) { --fasrun-color-primary:transparent; z-index:9 } } }
 .box :global(.fasrun-link){ color:currentColor }
 :global(:is(.item,.name)):not(.private) {content:"white"}
 .a :global(.b), :global(.c) {background:var(--chart-white)}
 `);
  expect(errors).toEqual([]);
  expect(counts).toEqual({
    unscopedGlobalSelectors: 3,
    scopedGlobalSelectors: 2,
    uiInternalPiercing: 2,
    tokenOverrides: 2,
    rawHighZIndex: 1,
  });
});
it.each([
  '.unlayered {}',
  '@media print { .bad {} }',
  '@layer fasrun-dialog {}',
  '@layer fasrun.page { @layer other {} }',
  '@layer fasrun.page { @scope (.x) { .a{} }}',
  '@layer fasrun.ui {}',
  '@layer fasrun.tokens {}',
  '@layer fasrun.overlays {}',
  '@layer fasrun.page, fasrun.shell;',
  '@import "@fasrun/ui/styles.css";',
])('rejects layer pollution %s', (css) => {
  expect(inspectCss(file, css).errors.join()).toContain('unlayeredRules');
});
it('allows local shell composition only', () => {
  const shell = 'apps/fasrun-portal-web/src/web/shell/shell.css';
  expect(
    inspectCss(shell, '@import "./a.css"; @import "./b.css" layer(fasrun.shell); @layer fasrun.shell {}').errors,
  ).toEqual([]);
  for (const spec of ['../other.css', '@fasrun/ui/styles.css', '//invalid.example/a.css', './a.module.css'])
    expect(inspectCss(shell, '@import "' + spec + '";').errors).toHaveLength(1);
});
it.each([
  'color:oklch(50% .1 45)',
  'border:1px solid white',
  '--shade:Rebeccapurple',
  'background:linear-gradient(red, transparent)',
  'color:var(--bar, light-dark(var(--a),var(--b)))',
  'color:color(display-p3 1 1 1)',
  'color:oklab(1 0 0)',
  'color:lab(1 0 0)',
  'color:lch(1 0 0)',
  'color:hwb(0 0% 0%)',
  'font-weight:bold',
  'font:750 12px serif',
  'font-size:9.5px',
  'font:500 12.25px/16px serif',
  'font-size:15.5px',
])('rejects %s', (decl) => {
  expect(inspect('.a { & .b {' + decl + '} }').errors.join()).toContain('disallowedColorOrWeight');
});
it('allows theme references, color-mix and fractional line heights', () => {
  expect(
    inspect(
      '.a {font:600 12px/16.5px sans-serif;color:color-mix(in srgb,var(--fasrun-color-primary),transparent);border-color:inherit;fill:currentColor}',
    ).errors,
  ).toEqual([]);
});
it('never transfers debt between files or dimensions', () => {
  const old = { [file]: { rawHighZIndex: 2 } };
  expect(compareIsolation({ [file]: { rawHighZIndex: 1 } }, old)).toEqual([]);
  expect(
    compareIsolation({ [file]: { rawHighZIndex: 3, tokenOverrides: 1 }, 'new.css': { rawHighZIndex: 1 } }, old),
  ).toHaveLength(3);
});

it('inspects lazy production chunks for unlayered and unsupported CSS', () => {
  expect(inspectBuiltCss('a.css', '@layer fasrun.page,fasrun.overlays;@layer fasrun.page{.ok{height:30px}}')).toEqual(
    [],
  );
  expect(inspectBuiltCss('b.css', '.bad{} @layer other { @scope (.bad){.x{opacity:1!important}} }')).toHaveLength(4);
});

it.each([
  '.pageTitle, button',
  '[data-page]',
  '*',
  'html .page',
  ':root .page',
  'body .page',
  ':is(.page, button)',
  ':where(.page)',
  ':has(.page)',
  ':not(.page)',
  '.page { &:hover, :is(&, body) {} } button',
])('requires independent local anchors in %s', (selector) => {
  expect(inspect(selector + ' {}').errors.join()).toContain('selectorIsolation');
});
it('expands anchored nested branches through queries and excludes only keyframe steps', () => {
  expect(
    inspect(
      '.page, .other { @media screen { & button, [role=tab] { color:inherit } } } @keyframes pulse {from,50%,to{opacity:0}}',
    ).errors,
  ).toEqual([]);
  expect(inspect('@keyframes pulse {button {opacity:0}}').errors.join()).toContain('selectorIsolation');
  expect(inspectCss('Root.css', '@layer fasrun.page { .ok, button {} }').errors.join()).toContain('selectorIsolation');
  expect(inspectCss(file, '@layer fasrun.page{} @layer fasrun.page{}').errors).not.toEqual([]);
});

it('blocks private page headers including global and nested selectors', () => {
  for (const cls of ['pa-heading', 'member-page-header', 'cx-heading', 'wl-header', 'page-header'])
    expect(inspect('.page { & :global(.' + cls + ') {} }').errors.join()).toContain('privatePageHeader');
  expect(inspect('.page-header-right {}').errors).toEqual([]);
});
