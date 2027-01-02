import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createRequire } from 'node:module';
import type tsApi from 'typescript';
import postcss, { type Node } from 'postcss';
import type { PluginManifest } from '@fasrun/backend-plugin-api';
import { allowedExtensionSlot, PLUGIN_ALLOWED_SLOTS, PLUGIN_PUBLIC_TOKEN_PREFIX } from '@fasrun/frontend-plugin-api';
import type { PluginContractTestCheck } from './plugin-lifecycle.js';

const colors = new Set(
  (
    'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan ' +
    'darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue ' +
    'firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon ' +
    'lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon ' +
    'mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid ' +
    'palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen'
  ).split(' '),
);

function unescapeCss(s: string) {
  return s.replace(/\\(?:([a-f\d]{1,6})\s?|(.))/gi, (_, hex: string, char: string) =>
    hex ? String.fromCodePoint(parseInt(hex, 16)) : char,
  );
}
function withoutLiterals(s: string) {
  return unescapeCss(s.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|url\([^)]*\)|\/\*[\s\S]*?\*\//gi, ' '));
}

// Only positive anchors outside functional pseudos constrain every match.
// Nested selectors without & implicitly prepend their parent.
function isolated(selector: string, inherited: boolean) {
  let depth = 0;
  const positive = selector.replace(/\[[^\]]*\]/g, ' ').replace(/[()]|[^()]+/g, (token) => {
    if (token === '(') depth++;
    else if (token === ')') depth--;
    else if (!depth) return token;
    return ' ';
  });
  if (/(?:^|[\s>+~])(?:html|body|:root)(?![\w-])/i.test(positive)) return false;
  if (/\.[_a-zA-Z\u0080-\uffff-][\w\u0080-\uffff-]*/.test(positive)) return true;
  return inherited && (!selector.includes('&') || positive.includes('&'));
}

const guidance = {
  no_global_css_pollution: '请将样式限定在插件自己的类名下',
  no_hardcoded_theme_colors: '请使用 var(' + PLUGIN_PUBLIC_TOKEN_PREFIX + 'color-primary) 等主题令牌',
  no_important_override: '请移除 !important',
  allowed_extension_slots:
    '仅允许 ' + PLUGIN_ALLOWED_SLOTS.join(' / ') + '，导航归入 extensions，配置使用 configSchema',
  declared_external_origins: '请在 externalOrigins 声明完整 HTTPS 来源',
};
type Rule = keyof typeof guidance;
const hostSelector =
  /:root\b|(?:^|[\s>+~,(])(?:html|body)(?![\w-])|\[\s*data-theme(?:\s|[~|^$*=\]])|\.(?:fr|fasrun)-[\w-]+|:global\b/i;
const color =
  /#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})\b|(?<![\w-])(?:rgba?|hsla?|oklch|oklab|lch|lab|hwb|color|light-dark)\s*\(/i;
const important = /!\s*important\b/i;
function* sources(root: string): Generator<string> {
  for (const entry of readdirSync(root, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith('.') || ['node_modules', 'dist', 'coverage', 'build', 'vendor'].includes(entry.name))
      continue;
    const path = join(root, entry.name);
    if (entry.isDirectory()) yield* sources(path);
    else if (entry.isFile() && /\.(tsx?|css)$/i.test(entry.name) && !/(?:\.d|\.test|\.spec)\.tsx?$/.test(entry.name))
      yield path;
  }
}

// Parse literals, never import or execute plugin code. Comments and type annotations
// should not make documentation URLs or sample CSS part of a plugin's runtime policy.
function literals(path: string, source: string) {
  const ts = createRequire(import.meta.url)('typescript') as typeof tsApi;
  const tree = ts.createSourceFile(path, source, ts.ScriptTarget.Latest);
  const values: string[] = [];
  function visit(node: tsApi.Node) {
    if (ts.isTypeNode(node)) return;
    if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) values.push(node.text);
    else ts.forEachChild(node, visit);
  }
  visit(tree);
  return values;
}

export function checkPluginUi(root: string, manifest: PluginManifest): PluginContractTestCheck[] {
  const failures = new Map<Rule, Set<string>>();
  function fail(rule: Rule, file: string) {
    const files = failures.get(rule) ?? new Set<string>();
    files.add(file);
    failures.set(rule, files);
  }
  const web = manifest.packages.some((p) => ['web', 'web-module', 'react'].includes(p.role));
  const origins = new Set(manifest.externalOrigins?.map((raw) => new URL(raw).origin));
  let applicable = !!manifest.extensions?.length;
  for (const ext of manifest.extensions ?? [])
    if (!allowedExtensionSlot(ext)) fail('allowed_extension_slots', 'fasrun-plugin.json');
  const points = new Set([
    ...manifest.permissions.extensionPoints,
    ...manifest.capabilities.map((c) => c.extensionPoint),
  ]);
  for (const point of points) {
    if (/^(?:(?:entry|frontend|ui)\.)?admin(?:[._/]|$)/i.test(point))
      fail('allowed_extension_slots', 'fasrun-plugin.json');
  }
  for (const path of sources(root)) {
    const file = relative(root, path);
    const css = path.endsWith('.css');
    const src = readFileSync(path, 'utf8');
    const strings = css ? [] : literals(path, src);
    const frontend =
      web ||
      (manifest.extensions?.length && file.startsWith('src/')) ||
      css ||
      path.endsWith('.tsx') ||
      /(?:^|[/\\])(?:ui|web|frontend|components|styles?)(?:[./\\-]|$)/i.test(file) ||
      strings.some(
        (value) =>
          /^(@fasrun\/(ui|frontend-plugin-api)|react)(\/|$)/.test(value) ||
          /(?:^|[}\s])(?:[.:#[]|html\b|body\b)[^{}]*\{/.test(value),
      ) ||
      /\b(?:document|window)\.|\bReact\./.test(src);
    if (!frontend) continue;
    applicable = true;
    const checkUrls = (s: string) => {
      for (const [url] of s.matchAll(/https:\/\/[^\s"'`<>)}\]]+/gi)) {
        const parsed = URL.parse(url);
        if (!parsed || !origins.has(parsed.origin)) fail('declared_external_origins', file);
      }
    };
    const checkValue = (s: string) => {
      if (color.test(s)) fail('no_hardcoded_theme_colors', file);
      if (important.test(s)) fail('no_important_override', file);
      checkUrls(s);
    };
    if (css) {
      try {
        const sheet = postcss.parse(src, { from: path });
        const layers = sheet.nodes.filter((node) => node.type !== 'comment');
        const top = layers[0];
        if (
          !file.endsWith('.module.css') ||
          layers.length !== 1 ||
          top?.type !== 'atrule' ||
          top.name !== 'layer' ||
          top.params !== 'fasrun.page' ||
          !top.nodes
        )
          fail('no_global_css_pollution', file);
        const parents = new Set<Node>();
        sheet.walkRules((rule) => {
          let parent = rule.parent;
          const frame = parent?.type === 'atrule' && /^(?:-\w+-)?keyframes$/i.test(parent.name);
          while (parent?.type === 'atrule') parent = parent.parent;
          const inherited = !!parent && parents.has(parent);
          if (
            rule.selectors.every((part) => {
              const selector = withoutLiterals(part).trim();
              if (frame) return /^(?:from|to|(?:\d*\.)?\d+%)$/i.test(selector);
              return !hostSelector.test(selector) && isolated(selector, inherited);
            })
          )
            parents.add(rule);
          else fail('no_global_css_pollution', file);
        });
        sheet.walkDecls((decl) => {
          const prop = unescapeCss(decl.prop);
          const value = withoutLiterals(decl.value);
          if (/^--(?:fasrun|fr)-/i.test(prop)) fail('no_global_css_pollution', file);
          if (
            /^--|color|background|border|shadow|outline|fill|stroke|decoration|column-rule|filter|^caret|^accent|^mask/i.test(
              prop,
            ) &&
            value
              .toLowerCase()
              .match(/[\w-]+/g)
              ?.some((word) => colors.has(word))
          )
            fail('no_hardcoded_theme_colors', file);
          if (color.test(value)) fail('no_hardcoded_theme_colors', file);
          checkUrls(decl.value);
          if (decl.important) fail('no_important_override', file);
        });
        sheet.walkAtRules((at) => {
          if (at !== top && /^(?:layer|import|scope|global|property)$/i.test(at.name))
            fail('no_global_css_pollution', file);
          checkUrls(at.params);
        });
      } catch {
        fail('no_global_css_pollution', file + ' (CSS 解析失败)');
      }
    } else {
      for (const literal of strings) {
        const text = literal.replace(/\/\*[\s\S]*?\*\//g, '');
        checkValue(text);
        if (/(?<!\.module)\.css(?:[?#]|$)/i.test(text) || /:global\(|--(?:fasrun|fr)-[\w-]+\s*:/.test(text))
          fail('no_global_css_pollution', file);
        if (text.split(/[{}]/).some((piece, i, all) => i < all.length - 1 && hostSelector.test(piece)))
          fail('no_global_css_pollution', file);
      }
    }
  }
  if (!applicable && !failures.size) return [];
  return (Object.keys(guidance) as Rule[]).map((id) => {
    const files = failures.get(id);
    return {
      id,
      status: files ? 'fail' : 'pass',
      detail: files ? [...files].join(', ') + ' · ' + guidance[id] : '通过',
    };
  });
}
