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
      const path = node?.value;
      if (
        typeof path === 'string' &&
        path.startsWith('@fasrun/ui/') &&
        !exported.includes('.' + path.slice('@fasrun/ui'.length))
      )
        ctx.report({ node, message: '请通过 @fasrun/ui 的公开入口导入，未导出 ' + path });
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
const controls = new Map(
  Object.entries({ button: 'Button', input: 'Input', textarea: 'Textarea', select: 'Select', table: 'DataTable' }),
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
]);
/** @typedef {{type:string,name?:string,value?:unknown,expression?:Expr,properties?:Array<{key?:Expr,value:Expr,computed?:boolean}>,quasis?:Array<{value:{cooked:string}}>,expressions?:Expr[]}} Expr */
/** @typedef {import('eslint').Rule.Node & {name:{name:string},attributes:Array<{name?:{name:string},value?:Expr|null}>}} Opening */
/** @param {Expr|null|undefined} v */
function literal(v) {
  const expr = v?.expression ?? v;
  if (expr?.type === 'TemplateLiteral' && !expr.expressions?.length) return expr.quasis?.[0]?.value.cooked;
  return expr?.value;
}
/** @param {Opening} el @param {string} name */
function attr(el, name) {
  return el.attributes.find((a) => a.name?.name === name);
}
/** @param {Opening} el */
function styles(el) {
  return attr(el, 'style')?.value?.expression?.properties ?? [];
}
/** @param {Opening} el */
function upload(el) {
  if (literal(attr(el, 'type')?.value) !== 'file') return false;
  const hidden = attr(el, 'hidden');
  return (
    hidden?.value === null ||
    literal(hidden?.value) === true ||
    styles(el).some((p) => (p.key?.name ?? literal(p.key)) === 'display' && literal(p.value) === 'none')
  );
}
/** @param {string} dimension @param {boolean} [measure] @returns {import('eslint').Rule.RuleModule} */
export function designRule(dimension, measure = false) {
  return {
    meta: { type: 'problem', schema: [] },
    create(ctx) {
      const file = relative(root, ctx.filename).split(sep).join('/');
      const budget = measure ? 0 : (limits[file]?.[dimension] ?? 0);
      let count = 0;
      return {
        JSXOpeningElement(/** @type {import('eslint').Rule.Node} */ node) {
          const el = /** @type {Opening} */ (node);
          const name = el.name.name;
          /** @param {string} message */
          function flag(message) {
            if (++count > budget) ctx.report({ node, message });
          }
          if (dimension === 'inlineStyleTags' && name === 'style') flag('请使用 CSS Modules 替代 <style>');
          if (dimension === 'rawControls' && controls.has(name) && !(name === 'input' && upload(el)))
            flag('请使用 @fasrun/ui 的 ' + controls.get(name) + ' 替代 <' + name + '>');
          if (dimension === 'inlineVisualStyles')
            for (const p of styles(el)) {
              const key = (!p.computed && p.key?.name) || literal(p.key);
              if (
                typeof key === 'string' &&
                visual.has(key) &&
                !/^var\(--fasrun-[\w-]+\)$/.test(String(literal(p.value)).trim())
              )
                flag('请将 ' + key + ' 移入 CSS Modules 或直接引用 Fasrun Token');
            }
        },
      };
    },
  };
}
