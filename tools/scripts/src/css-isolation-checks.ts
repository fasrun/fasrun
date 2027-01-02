import { posix } from 'node:path';
import postcss, { type Node } from 'postcss';

export const dimensions = [
  'unscopedGlobalSelectors',
  'scopedGlobalSelectors',
  'uiInternalPiercing',
  'tokenOverrides',
  'rawHighZIndex',
] as const;
type Dimension = (typeof dimensions)[number];
export type Counts = Partial<Record<Dimension, number>>;
export type Baseline = Record<string, Counts>;
const shell = 'apps/fasrun-portal-web/src/web/shell/';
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
function disallowed(prop: string, value: string) {
  if (/(?<![\w-])(?:oklch|oklab|lch|lab|hwb|color|light-dark|rgba?|hsla?)\s*\(/i.test(value)) return true;
  if (
    /^--|color|background|border|shadow|outline|fill|stroke|decoration|column-rule|filter|^caret|^accent|^mask/i.test(
      prop,
    ) &&
    value
      .toLowerCase()
      .match(/[\w-]+/g)
      ?.some((word) => colors.has(word))
  )
    return true;
  if (
    /^font(?:-weight)?$/.test(prop) &&
    /(?<![\w.-])(?:bold(?:er)?|lighter|100|200|300|450|550|650|700|750|800|900)(?![\w.%-])/i.test(value)
  )
    return true;
  return (
    /^font(?:-size)?$/.test(prop) &&
    /(?:\d*)\.\d*[1-9]\d*px\b/i.test(prop === 'font' ? value.replace(/\s*\/\s*\d*\.\d+px\b/gi, '') : value)
  );
}

// Remove complete functional selectors, including nested :is() and :not() arguments.
// A negated or relational class cannot anchor the rule to a local CSS module.
function anchored(selector: string) {
  let depth = 0;
  const outside = selector.replace(/:(?:global|not|has)\s*\(|[()]|[^():]+|:/g, (token) => {
    if (!depth && token.startsWith(':') && token.endsWith('(')) {
      depth++;
      return '';
    }
    if (!depth) return token;
    if (token.endsWith('(')) depth++;
    if (token === ')') depth--;
    return '';
  });
  return /\.[\w-]+/.test(outside.replace(/\[[^\]]*\]/g, ''));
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

export function inspectCss(path: string, source: string) {
  const root = postcss.parse(source, { from: path });
  const errors: string[] = [];
  const counts: Counts = {};
  const increment = (key: Dimension) => {
    counts[key] = (counts[key] ?? 0) + 1;
  };
  const reject = (node: Node, kind: string, detail: string) =>
    errors.push(path + ':' + (node.source?.start?.line ?? 1) + ' ' + kind + ' ' + detail);
  const isShell = path.startsWith(shell) && !path.endsWith('.module.css');
  const expected = isShell ? 'fasrun.shell' : 'fasrun.page';
  const anchors = new Set<Node>();
  const isolatedParents = new Set<Node>();
  const module = !isShell;
  if (module && root.nodes.filter((n) => n.type === 'atrule' && n.name === 'layer').length !== 1)
    errors.push(path + ':1 unlayeredRules expected a single @layer fasrun.page');
  root.walk((node) => {
    const top = node.parent === root;
    if (node.type === 'comment') return;
    if (node.type === 'atrule' && unescapeCss(node.name).toLowerCase() === 'import') {
      // Bare local shell imports are safe only because their targets are independently layered.
      const match = /^(?:url\(\s*)?['"](\.[^'"]+\.css)['"]\s*\)?(?:\s+layer\(fasrun\.shell\))?$/.exec(node.params);
      const target = match?.[1] && posix.join(posix.dirname(path), match[1]);
      if (
        !top ||
        !isShell ||
        !target ||
        !target.startsWith(shell) ||
        target.endsWith('.module.css') ||
        /[\\?#]/.test(target)
      )
        reject(node, 'unlayeredRules', 'invalid import ' + node.params);
      return;
    }
    if (top || (node.type === 'atrule' && /^(?:layer|scope)$/i.test(unescapeCss(node.name)))) {
      if (!top || node.type !== 'atrule' || node.name !== 'layer' || node.params !== expected || !node.nodes)
        reject(node, 'unlayeredRules', 'expected only @layer ' + expected);
    }
    if (node.type === 'rule') {
      let parent = node.parent;
      while (parent?.type === 'atrule') parent = parent.parent;
      if (module) {
        const frames = node.parent?.type === 'atrule' && /^(?:-\w+-)?keyframes$/i.test(node.parent.name);
        const inherited = !!parent && isolatedParents.has(parent);
        let safe = true;
        for (const branch of node.selectors) {
          const part = withoutLiterals(branch).trim();
          if (frames && /^(?:from|to|(?:\d*\.)?\d+%)$/i.test(part)) continue;
          if (isolated(part, inherited)) continue;
          safe = false;
          // Existing :global blocks have their own per-file ratchet. This
          // exception never covers an unanchored sibling in the selector list.
          if (!/:global\b/.test(part)) reject(node, 'selectorIsolation', branch);
        }
        if (safe) isolatedParents.add(node);
      }
      const local =
        path.endsWith('.module.css') &&
        ((parent && anchors.has(parent)) || node.selectors.every((s) => anchored(withoutLiterals(s))));
      if (local) anchors.add(node);
      const selector = withoutLiterals(node.selector);
      if (/\.(?:pa-heading|member-page-header|cx-heading|wl-header|page-header)(?![\w-])/.test(selector))
        reject(node, 'privatePageHeader', 'use PageHeader from @fasrun/ui');
      if (/:global\b/.test(selector)) increment(local ? 'scopedGlobalSelectors' : 'unscopedGlobalSelectors');
      if (/\.(?:fr|fasrun)-[\w-]/.test(selector)) increment('uiInternalPiercing');
    }
    if (node.type === 'decl') {
      const value = withoutLiterals(node.value);
      const prop = unescapeCss(node.prop).toLowerCase();
      if (/^--(?:fasrun|fr)-/.test(prop)) increment('tokenOverrides');
      if (
        prop === 'z-index' &&
        (Number(value) >= 10 || (/^calc\(\s*\+?\d+\s*\)$/i.test(value) && Number(value.slice(5, -1)) >= 10))
      )
        increment('rawHighZIndex');
      if (disallowed(prop, value)) reject(node, 'disallowedColorOrWeight', node.toString());
    }
  });
  return { counts, errors };
}

export function compareIsolation(actual: Baseline, baseline: Baseline) {
  const errors: string[] = [];
  for (const [path, counts] of Object.entries(actual)) {
    for (const key of dimensions) {
      const limit = baseline[path]?.[key] ?? 0;
      if ((counts[key] ?? 0) > limit) errors.push(path + ' ' + key + ' ' + counts[key] + ' > ' + limit);
    }
  }
  return errors;
}

const layers = new Set(
  ['reset', 'tokens', 'ui', 'patterns', 'shell', 'page', 'overlays'].map((name) => 'fasrun.' + name),
);

// Check every production chunk, including pages outside the browser route matrix.
export function inspectBuiltCss(path: string, source: string) {
  const root = postcss.parse(source, { from: path });
  const errors: string[] = [];
  root.walk((node) => {
    if (node.type === 'comment') return;
    const where = path + ':' + node.source?.start?.line;
    if (node.parent === root && (node.type !== 'atrule' || node.name !== 'layer'))
      errors.push(where + ' unlayered rule');
    if (node.type === 'atrule') {
      if (node.name === 'scope') errors.push(where + ' @scope');
      if (
        node.name === 'layer' &&
        (node.parent !== root || postcss.list.comma(node.params).some((name) => !layers.has(name)) || !node.params)
      )
        errors.push(where + ' unknown layer ' + node.params);
    }
    if (node.type === 'decl' && node.important) errors.push(where + ' !important');
  });
  return errors;
}
