import { globSync, readFileSync } from 'node:fs';
import { relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = fileURLToPath(new URL('../../', import.meta.url));
const ui = 'packages/ui/src';
const portal = 'apps/fasrun-portal-web/src/web';
const shell = portal + '/shell/';
const css = ui + '/tokens.css';
const read = (path) => readFileSync(root + path, 'utf8');
const errors = [];
const report = (path, line, message) => errors.push(path + ':' + line + ' ' + message);

// The generated snapshot includes both theme selectors, all keys and all values.
const actual = read(css).split('\n');
// Ask the UI package for the current source snapshot even on a clean checkout.
const expected = execFileSync(process.execPath, ['packages/ui/scripts/sync-tokens.mjs', '--stdout'], {
  cwd: root,
  encoding: 'utf8',
}).split('\n');
for (let i = 0; i < Math.max(actual.length, expected.length); i++) {
  if (actual[i] !== expected[i]) {
    report(
      css,
      i + 1,
      '双主题令牌与 token-source.ts 不一致，请运行 pnpm --filter @fasrun/ui sync:tokens。预期 ' +
        (expected[i] || '空行或文件结束'),
    );
    break;
  }
}

// DS-3. Per-file ceilings also keep migrated and new files at zero.
// Lower each entry as its palette is migrated. Includes terminal ANSI colors.
const ceilings = new Map([
  ['plugins/connect/connect-web/src/connector-styles.ts', 10],
  ['plugins/connect/connect-web/src/connector-workspace-styles.ts', 20],
  ['plugins/entry/entry-web/src/home-styles.ts', 22],
  ['plugins/entry/entry-web/src/notification-styles.ts', 1],
  ['plugins/entry/entry-web/src/search-styles.ts', 11],
  ['plugins/environment/environment-web/src/join-styles.ts', 63],
  ['plugins/knowledge/knowledge-web/src/knowledge-styles.ts', 73],
  ['plugins/knowledge/knowledge-web/src/repository-styles.ts', 21],
  ['plugins/orchestration/orchestration-web/src/execution-detail-styles.ts', 54],
  ['plugins/orchestration/orchestration-web/src/terminal-styles.ts', 90],
  ['plugins/orchestration/orchestration-web/src/work-create-styles.ts', 8],
  ['plugins/orchestration/orchestration-web/src/work-detail-styles.ts', 10],
  ['plugins/orchestration/orchestration-web/src/work-inspector-detail-styles.ts', 157],
  ['plugins/orchestration/orchestration-web/src/work-inspector-styles.ts', 208],
  ['plugins/spec/spec-web/src/living-specs-styles.ts', 69],
]);
const ceiling = [...ceilings.values()].reduce((a, b) => a + b, 0);
let total = 0;
const sources = globSync([ui + '/**/*', portal + '/**/*', 'plugins/*/*-web/src/**/*', 'plugins/*/*-react/src/**/*'], {
  cwd: root,
  withFileTypes: true,
})
  .filter((file) => file.isFile())
  .map((file) => relative(root, file.parentPath).split(sep).join('/') + '/' + file.name)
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
    for (const border of rule[2].matchAll(/(?:^|;)\s*(border(?:-color)?\s*:\s*([^;]+))/g)) {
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

for (const path of sources) {
  const core =
    (path.startsWith(ui + '/') && path.endsWith('-styles.ts')) ||
    (path.startsWith(shell) && /^(?:config-center\/)?[^/]+\.css$/.test(path.slice(shell.length)));
  const plugin = path.startsWith('plugins/') && path.endsWith('-styles.ts');
  let count = 0;
  const source = read(path);
  if (!path.startsWith(ui + '/') && !/\.test\.tsx?$/.test(path) && /\.(?:css|tsx?)$/.test(path)) {
    checkControlBorders(path, source);
  }
  const lines = source.split('\n');
  for (const [index, line] of lines.entries()) {
    const blues = line.match(/#(?:06f|006[46]ff)\b/gi);
    const negativeCase = /\.test\.tsx?$/.test(path) && line.includes('fasrun-token-negative-test');
    if (blues && !negativeCase)
      report(path, index + 1, blues.join(', ') + ' 禁用旧品牌蓝，请使用 var(--fasrun-color-primary)');
    if (!core && !plugin) continue;
    const colors = line.match(/#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})\b/gi);
    if (!colors) continue;
    if (core && !/\/\*\s*fasrun-token-exempt:\s*[^\s*][^*]*\*\//.test(line)) {
      report(path, index + 1, colors.join(', ') + ' 禁止硬编码颜色，请改用 --fasrun-* 语义令牌');
    }
    if (plugin) {
      count += colors.length;
      const limit = ceilings.get(path) ?? 0;
      if (count > limit)
        report(
          path,
          index + 1,
          '插件色值超出上限 ' + limit + '，请将 ' + colors.join(', ') + ' 迁移到 --fasrun-* 令牌',
        );
    }
  }
  total += count;
}
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log('设计令牌检查通过，已扫描 ' + sources.length + ' 个文件，插件历史色值 ' + total + '/' + ceiling);
