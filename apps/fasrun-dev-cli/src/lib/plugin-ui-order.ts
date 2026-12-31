import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createRequire } from 'node:module';
import type tsApi from 'typescript';
import postcss from 'postcss';
import type { PluginManifest } from '@fasrun/backend-plugin-api';
import { allowedExtensionSlot, PLUGIN_ALLOWED_SLOTS, PLUGIN_PUBLIC_TOKEN_PREFIX } from '@fasrun/frontend-plugin-api';
import type { PluginContractTestCheck } from './plugin-lifecycle.js';

const guidance = {
  no_global_css_pollution: '请将样式限定在插件自己的类名下',
  no_hardcoded_theme_colors: '请使用 var(' + PLUGIN_PUBLIC_TOKEN_PREFIX + 'color-primary) 等主题令牌',
  no_important_override: '请移除 !important',
  allowed_extension_slots:
    '仅允许 ' + PLUGIN_ALLOWED_SLOTS.join(' / ') + '，导航归入 extensions，配置使用 configSchema',
  declared_external_origins: '请在 externalOrigins 声明完整 HTTPS 来源',
};
type Rule = keyof typeof guidance;
const hostSelector = /:root\b|(?:^|[\s>+~,(])(?:html|body)(?![\w-])|\[\s*data-theme(?:\s|[~|^$*=\]])|\.fr-[\w-]+/i;
const color = /#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})\b|\brgba?\s*\(/i;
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
        sheet.walkRules((rule) => {
          if (hostSelector.test(rule.selector)) fail('no_global_css_pollution', file);
        });
        sheet.walkDecls((decl) => {
          checkValue(decl.value);
          if (decl.important) fail('no_important_override', file);
        });
        sheet.walkAtRules((at) => checkUrls(at.params));
      } catch {
        fail('no_global_css_pollution', file + ' (CSS 解析失败)');
      }
    } else {
      for (const literal of strings) {
        const text = literal.replace(/\/\*[\s\S]*?\*\//g, '');
        checkValue(text);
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
