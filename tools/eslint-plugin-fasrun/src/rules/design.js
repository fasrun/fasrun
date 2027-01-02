import { readFileSync } from 'node:fs';
import { relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const limits = JSON.parse(readFileSync(root + 'tools/design-system-ratchet.json', 'utf8'));
const exported = Object.keys(JSON.parse(readFileSync(root + 'packages/ui/package.json', 'utf8')).exports);

/** @type {import('eslint').Rule.RuleModule} */
export const noDeepUiImport = {
  meta: { type: 'problem', schema: [] },
  create(ctx) {
    /** @param {unknown} value */
    function check(value) {
      const node = /** @type {import('eslint').Rule.Node & {value?:unknown}} */ (value);
      for (const candidate of alternatives(expression(node))) {
        const path = literal(candidate);
        if (
          typeof path === 'string' &&
          relative(root, ctx.filename).split(sep)[0] === 'plugins' &&
          /(?<!\.module)\.css(?:[?#]|$)/i.test(path)
        )
          ctx.report({ node, message: '插件样式必须使用 *.module.css' });
        if (
          typeof path === 'string' &&
          path.startsWith('@fasrun/ui/') &&
          !exported.includes('.' + path.slice('@fasrun/ui'.length))
        )
          ctx.report({ node, message: '请通过 @fasrun/ui 的公开入口导入，未导出 ' + path });
      }
    }
    return {
      ImportDeclaration: (n) => check(n.source),
      ExportNamedDeclaration: (n) => check(n.source),
      ExportAllDeclaration: (n) => check(n.source),
      ImportExpression: (n) => check(n.source),
      CallExpression: (n) => {
        if (n.callee.type === 'Identifier' && n.callee.name === 'require') check(n.arguments[0]);
      },
    };
  },
};
// Only the defining UI primitive may bind its runtime data slots.
const slots = new Map(
  Object.entries({
    'packages/ui/src/DatePicker.tsx': ['--fr-date-pointer'],
    'packages/ui/src/Progress.tsx': ['--fr-progress-stroke'],
    'packages/ui/src/Content.tsx': ['--fr-segments-empty-fill', '--fr-segments-part-fill', '--fr-timeline-dot-ink'],
    'packages/ui/src/Tooltip.tsx': ['--fr-tooltip-depth'],
    'packages/ui/src/Alert.tsx': ['--fr-alert-bg', '--fr-alert-border', '--fr-alert-icon'],
    'packages/ui/src/Popconfirm.tsx': ['--fr-popconfirm-x', '--fr-popconfirm-y'],
    'packages/ui/src/layout.tsx': ['--fr-grid-min'],
    'packages/ui/src/status.tsx': ['--fr-status-bg', '--fr-status-icon', '--fr-status-ink'],
    'packages/ui/src/Badge.tsx': ['--fr-badge-fill', '--fr-badge-ink'],
    'packages/ui/src/specimen.tsx': [
      '--fr-sample-ink',
      '--fr-sample-radius',
      '--fr-sample-shadow',
      '--fr-sample-swatch',
      '--fr-sample-type',
    ],
    'packages/ui/src/UserAvatar.tsx': [
      '--fr-avatar-dot-fill',
      '--fr-avatar-fill',
      '--fr-avatar-font',
      '--fr-avatar-ink',
    ],
    'packages/ui/src/patterns/Page.tsx': ['--fr-status-bg', '--fr-status-icon', '--fr-status-text'],
    'packages/ui/src/patterns/Detail.tsx': ['--fr-metric-delta'],
  }),
);
const controls = new Map(
  Object.entries({
    button: 'Button',
    progress: 'Progress',
    input: 'Input',
    textarea: 'Textarea',
    select: 'Select',
    table: 'DataTable',
    dialog: 'Dialog',
  }),
);
const visual = new Set([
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
]);
/** @typedef {{type:string,name?:string,value?:unknown,expression?:Expr,properties?:Expr[],argument?:Expr,quasis?:Array<{value:{cooked:string}}>,expressions?:Expr[],left?:Expr,right?:Expr,operator?:string,consequent?:Expr,alternate?:Expr,key?:Expr,computed?:boolean,object?:Expr,property?:Expr,attributes?:Expr[]}} Expr */
// ESTree and typescript-eslint expose different wrapper nodes. Narrow by type before reading their fields.
/** @param {unknown} node */
function expression(node) {
  return /** @type {Expr} */ (node);
}
const wrappers = new Set([
  'JSXExpressionContainer',
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSNonNullExpression',
  'TSTypeAssertion',
  'ParenthesizedExpression',
  'ChainExpression',
]);
/** @param {Expr|null|undefined} expr */
function unwrap(expr) {
  while (expr && wrappers.has(expr.type)) expr = expr.expression;
  return expr;
}
/** @param {Expr|null|undefined} value @returns {unknown} */
function literal(value) {
  const expr = unwrap(value);
  if (expr?.type === 'TemplateLiteral') {
    return expr.quasis
      ?.map(
        (part, i) =>
          part.value.cooked +
          (i < (expr.expressions?.length ?? 0) ? String(literal(expr.expressions?.[i]) ?? '*') : ''),
      )
      .join('');
  }
  if (expr?.type === 'BinaryExpression' && expr.operator === '+')
    return String(literal(expr.left) ?? '*') + String(literal(expr.right) ?? '*');
  return expr?.value;
}
/** @param {Expr|undefined} value @returns {Generator<Expr>} */
function* alternatives(value) {
  const expr = unwrap(value);
  if (!expr) return;
  if (expr.type === 'ConditionalExpression') {
    yield* alternatives(expr.consequent);
    yield* alternatives(expr.alternate);
  } else if (expr.type === 'LogicalExpression') {
    yield* alternatives(expr.left);
    yield* alternatives(expr.right);
  } else yield expr;
}
/** @param {Expr} prop */
function keyOf(prop) {
  if (prop.type === 'JSXAttribute') return expression(prop.name).name;
  const key = prop.key ?? prop.property;
  return (!prop.computed && key?.name) || literal(key);
}
/** @param {Expr|undefined} value @returns {Generator<Expr>} */
function* properties(value) {
  for (const obj of alternatives(value)) {
    for (const prop of obj.properties ?? obj.attributes ?? []) {
      if (prop.type === 'SpreadElement' || prop.type === 'JSXSpreadAttribute') yield* properties(prop.argument);
      else yield prop;
    }
  }
}
/** @param {Expr} prop */
function propValue(prop) {
  return /** @type {Expr|undefined} */ (prop.value);
}
// Only exempt an unconditionally hidden picker. A conditional spread or
// a later override must not hide a visible native control from the check.
/** @param {Expr|undefined} value */
function upload(value) {
  const el = unwrap(value);
  const props = el?.attributes ?? el?.properties ?? [];
  if (props.some((p) => p.type === 'SpreadElement' || p.type === 'JSXSpreadAttribute')) return false;
  const type = props.findLast((p) => keyOf(p) === 'type');
  if (!type || literal(propValue(type)) !== 'file') return false;
  const hidden = props.findLast((p) => keyOf(p) === 'hidden');
  if (hidden && (hidden.value === null || literal(propValue(hidden)) === true)) return true;
  const style = props.findLast((p) => keyOf(p) === 'style');
  const fields = style && unwrap(propValue(style))?.properties;
  const display = fields?.findLast((p) => keyOf(p) === 'display');
  return !!display && !fields?.some((p) => p.type === 'SpreadElement') && literal(propValue(display)) === 'none';
}
const factories = new Set(['createElement', 'jsx', 'jsxs', 'jsxDEV', '_jsx', '_jsxs', '_jsxDEV']);
/** @param {string} dimension @param {boolean} [measure] @returns {import('eslint').Rule.RuleModule} */
export function designRule(dimension, measure = false) {
  return {
    meta: { type: 'problem', schema: [] },
    create(ctx) {
      const file = relative(root, ctx.filename).split(sep).join('/');
      const budget = measure ? 0 : (limits[file]?.[dimension] ?? 0);
      let count = 0;
      const names = new Set(factories);
      /** @param {import('eslint').Rule.Node} node @param {string} message */
      function flag(node, message) {
        if (++count > budget) ctx.report({ node, message });
      }
      /** @param {import('eslint').Rule.Node} node @param {unknown} tag @param {Expr|undefined} input */
      function check(node, tag, input) {
        const props = [...properties(input)];
        if (
          dimension === 'rawControls' &&
          typeof tag === 'string' &&
          controls.has(tag) &&
          !(tag === 'input' && upload(input))
        )
          flag(node, '请使用 @fasrun/ui 的 ' + controls.get(tag) + ' 替代 <' + tag + '>');
        if (dimension === 'inlineStyleTags' && tag === 'style') flag(node, '请使用 CSS Modules 替代 <style>');
        for (const prop of props) {
          const key = keyOf(prop);
          if (dimension === 'inlineStyleTags' && key === 'dangerouslySetInnerHTML') {
            for (const field of properties(propValue(prop))) {
              if (
                keyOf(field) === '__html' &&
                [...alternatives(propValue(field))].some((expr) => /<style\b/i.test(String(literal(expr))))
              )
                flag(node, '禁止在 HTML 片段中注入样式');
            }
          }
          if (dimension !== 'inlineVisualStyles' || key !== 'style') continue;
          for (const style of properties(propValue(prop))) {
            const name = keyOf(style);
            if (typeof name !== 'string') continue;
            if (/^--(?:fasrun|fr)-/.test(name) && !slots.get(file)?.includes(name))
              flag(node, '禁止内联覆写系统变量 ' + name);
            else if (
              visual.has(name.replace(/-([a-z])/g, (_, /** @type {string} */ ch) => ch.toUpperCase())) &&
              !/^var\(--fasrun-[\w-]+\)$/.test(String(literal(propValue(style))).trim())
            )
              flag(node, '请将 ' + name + ' 移入 CSS Modules 或直接引用 Fasrun Token');
          }
        }
      }
      return {
        ImportSpecifier(node) {
          if (node.imported.type === 'Identifier' && factories.has(node.imported.name)) names.add(node.local.name);
        },
        JSXOpeningElement(/** @type {import('eslint').Rule.Node} */ node) {
          const el = expression(node);
          if (dimension === 'rawControls' && expression(el.name)?.name === 'h1' && /Page\.tsx$/.test(file))
            ctx.report({ node, message: '请使用 @fasrun/ui PageHeader 或 PageHeader.Title' });
          check(node, expression(el.name)?.name, el);
        },
        CallExpression(node) {
          const callee = unwrap(
            expression(node.callee.type === 'SequenceExpression' ? node.callee.expressions.at(-1) : node.callee),
          );
          if (!callee) return;
          const method = callee.type === 'Identifier' ? callee.name : keyOf(callee);
          if (typeof method !== 'string' || !names.has(method)) return;
          const dom = callee.object?.name === 'document' || callee.object?.property?.name === 'document';
          for (const arg of alternatives(expression(node.arguments[0]))) {
            const tag = literal(arg);
            if (dom && tag !== 'style') continue;
            if (
              dom &&
              file === 'packages/ui/src/ConfigProvider.tsx' &&
              node.parent.type === 'AssignmentExpression' &&
              node.parent.left.type === 'Identifier' &&
              node.parent.left.name === 'fallback'
            )
              continue;
            check(node, tag, expression(node.arguments[1]));
          }
        },
        MemberExpression(node) {
          if (dimension === 'inlineStyleTags' && keyOf(expression(node)) === 'adoptedStyleSheets')
            flag(node, '禁止动态替换样式表');
        },
      };
    },
  };
}
