import { globSync, readFileSync, writeFileSync } from 'node:fs';
import { relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

import { Linter } from 'eslint';
import { designParser, designRule } from '@fasrun/eslint-config';
import { checkUiStyles } from './src/ui-style-checks.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const ui = 'packages/ui/src';
const read = (path) => readFileSync(root + path, 'utf8');
const errors = [];
const report = (path, line, message) => errors.push(path + ':' + line + ' ' + message);

const ledger = 'tools/design-system-ratchet.json';
const baseline = JSON.parse(read(ledger));
const dims = ['rawControls', 'inlineVisualStyles', 'inlineStyleTags'];
const linter = new Linter({ cwd: root });
const jsxConfig = {
  files: ['**/*.tsx'],
  languageOptions: { parser: designParser },
  plugins: { measure: { rules: Object.fromEntries(dims.map((k) => [k, designRule(k, true)])) } },
  rules: Object.fromEntries(dims.map((k) => ['measure/' + k, 'error'])),
};
const sources = globSync(
  [
    ui + '/**/*',
    'packages/frontend-app/src/**/*',
    'apps/fasrun-portal-web/src/**/*',
    'plugins/*/*-web/src/**/*',
    'plugins/*/*-react/src/**/*',
  ],
  { cwd: root, withFileTypes: true },
)
  .filter((f) => f.isFile() && /\.(?:tsx?|css)$/.test(f.name) && !/[.](?:test|spec)[.]/.test(f.name))
  .map((file) => relative(root, file.parentPath).split(sep).join('/') + '/' + file.name)
  .filter((p) => ![ui + '/token-source.ts', ui + '/tokens.css', ui + '/styles.css'].includes(p))
  .sort();
// Check direct control rules in page CSS and CSS template literals. A compound
// field may remove its inner border, but the host owns the visible edge.
function checkControlBorders(path, source) {
  const control =
    /\.(?:fr-btn|fr-select(?:-search)?|fr-input|fr-time|fr-date-picker|field-input|field-select|field-frame)(?![\w-])|\[data-fr-input\b/;
  if (!control.test(source)) return;
  for (const rule of source.matchAll(/(?<![^{};`])([^{};`]+)\{([^{}]*)\}/g)) {
    const selector = rule[1].replace(/\/\*[\s\S]*?\*\/|:not\([^)]*\)/g, '');
    const targetsControl = selector.split(',').some((part) =>
      control.test(
        part
          .trim()
          .split(/[\s>+~]+/)
          .at(-1),
      ),
    );
    if (!targetsControl) continue;
    for (const border of rule[2].matchAll(/(?:^|;)\s*(border(?:-(?:color|width|style))?\s*:\s*([^;]+))/g)) {
      if (/^(?:0(?:px)?|none|transparent|var\(--fasrun-color-danger\))\s*(?:!important)?\s*$/.test(border[2])) continue;
      const offset = rule.index + rule[1].length + 1 + border.index + border[0].indexOf(border[1]);
      report(
        path,
        source.slice(0, offset).split('\n').length,
        '共享控件边框由 @fasrun/ui 统一管理，请移除页面覆写 ' + border[1].trim(),
      );
    }
  }
}

execFileSync(process.execPath, ['packages/ui/scripts/sync-tokens.mjs', '--check'], { cwd: root, stdio: 'inherit' });
const banned = /#(?:06f|0064ff|0066ff|1677ff)(?:[a-f\d]{2})?\b/i;
if (banned.test(read(ui + '/tokens.css'))) report(ui + '/token-source.ts', 1, '禁用旧品牌蓝');
const stylesOnly = process.argv.includes('--styles-only');
const tighten = process.argv.includes('--ratchet-tighten');
const uiTotals = { halfPixelFonts: 0, disallowedWeights: 0, invalidBackgroundTokens: 0, mixedPrimaryInfo: 0 };
const totals = {
  hexColors: 0,
  rgbaColors: 0,
  rawControls: 0,
  inlineVisualStyles: 0,
  inlineStyleTags: 0,
  importantCount: 0,
  ...uiTotals,
  privateThemes: 0,
};
const actual = {},
  exemptions = new Map();
let escapes = 0;
for (const path of sources) {
  const source = read(path);
  const css = path.endsWith('.css');
  if (!path.startsWith(ui + '/')) checkControlBorders(path, source);
  const counts = {};
  const lines = source.split('\n');
  const audited = /\/\*\s*fasrun-ds-exempt:\s*([^\s*][^*]*?)\s*\*\//;

  function count(dimension, line) {
    const n = (counts[dimension] = (counts[dimension] ?? 0) + 1);
    totals[dimension]++;
    const limit = baseline[path]?.[dimension] ?? 0;
    if (n > limit) report(path, line, dimension + ' 超出上限 ' + limit);
  }
  // Library code cannot inherit page CSS debt or opt out with a line exemption.
  if (!css && path.startsWith(ui + '/')) {
    checkUiStyles(path, source, (dimension, line, reason) => {
      uiTotals[dimension]++;
      totals[dimension]++;
      report(path, line, dimension + ' 超出上限 0，' + reason);
    });
  }
  if (!stylesOnly && path.endsWith('.tsx')) {
    for (const msg of linter.verify(source, jsxConfig, { filename: path, allowInlineConfig: false })) {
      if (msg.fatal || !msg.ruleId) report(path, msg.line, msg.message);
      // UI implements the native elements. All visual and style-tag checks still apply.
      else if (msg.ruleId !== 'measure/rawControls' || !path.startsWith(ui + '/'))
        count(msg.ruleId.split('/')[1], msg.line);
    }
  }
  for (const [index, line] of lines.entries()) {
    const row = index + 1;
    const exempt = line.match(audited);
    if (exempt) {
      const key = exempt[1].match(/\[missing:([\w.-]+)\]/)?.[1] ?? exempt[1].trim();
      exemptions.set(key, (exemptions.get(key) ?? 0) + 1);
    }
    if (banned.test(line)) report(path, row, '禁用旧品牌蓝，请使用 var(--fasrun-color-primary)');
    const text = line.replace(/\/\*.*?\*\//g, '');
    for (const m of text.matchAll(/#(?:[a-f\d]{8}|[a-f\d]{6}|[a-f\d]{4}|[a-f\d]{3})\b/gi)) {
      // Pure decimal references in prose are not CSS colors. Retain quoted
      // literals and declarations such as color: #123 and rgb fallbacks.
      if (
        !css &&
        !path.endsWith('-styles.ts') &&
        /^#\d+$/.test(m[0]) &&
        !/(?:[:=,(]\s*|['"\x60]|\d(?:px|em|rem|%)?\s+)$/.test(text.slice(0, m.index))
      )
        continue;
      if (!css && !path.endsWith('-styles.ts')) escapes++;
      if (!exempt) count('hexColors', row);
    }
    for (const [key, re] of Object.entries({
      rgbaColors: /\b(?:rgb|hsl)a?\(/gi,
      importantCount: /!\s*important\b/gi,
      ...(css
        ? {
            halfPixelFonts: /\bfont(?:-size)?\s*:[^;{}]*?\b1[0-4]\.5px\b/gi,
            disallowedWeights: /\bfont-weight\s*:\s*(?:300|450|550|650|700)\b/gi,
            privateThemes: /--(?:brand[\w-]*|(?:bg|text|radius|r)-[\w-]+)\s*:/g,
          }
        : {}),
    })) {
      if (!exempt) for (let i = 0; i < (text.match(re)?.length ?? 0); i++) count(key, row);
    }
  }
  if (Object.keys(counts).length) actual[path] = counts;
}
for (const [path, caps] of Object.entries(baseline))
  for (const [dim, limit] of Object.entries(caps)) {
    if (stylesOnly && dims.includes(dim)) continue;
    if ((actual[path]?.[dim] ?? 0) < limit && !tighten)
      console.warn(path + ' ' + dim + ' 已降低，请运行 pnpm check:design-tokens --ratchet-tighten 收紧 ' + ledger);
  }
console.log('扫描 ' + sources.length + ' 个文件。非 *-styles.ts 逃逸 #hex = ' + escapes);
console.log(stylesOnly ? Object.fromEntries(Object.entries(totals).filter(([k]) => !dims.includes(k))) : totals);
console.log('@fasrun/ui 源码强检（上限 0）', uiTotals);
console.log('豁免分类', Object.fromEntries(exemptions));
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
if (tighten && !stylesOnly) writeFileSync(root + ledger, JSON.stringify(actual, null, 2) + '\n');
console.log('设计令牌检查通过');
