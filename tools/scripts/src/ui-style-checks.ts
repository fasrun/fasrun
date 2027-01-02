import ts from 'typescript';

type Violation = 'halfPixelFonts' | 'disallowedWeights' | 'invalidBackgroundTokens' | 'mixedPrimaryInfo';
const ink = /--fasrun-(?:color-(?:primary|info|success|warning|danger|discovery)-text|palette-[a-z]+)(?![\w-])/;
const primary = /--fasrun-color-primary-weak(?:-hover)?(?![\w-])/;
const info = /--fasrun-color-info-text(?![\w-])/;

// Keep TS object properties and embedded CSS declarations scoped to their own rule.
export function checkUiStyles(
  path: string,
  source: string,
  report: (key: Violation, line: number, reason: string) => void,
) {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest);
  const typography = path.endsWith('.ts');
  const issue = (key: Violation, pos: number, reason: string) =>
    report(key, file.getLineAndCharacterOfPosition(pos).line + 1, reason);

  function rule() {
    let hasPrimary = false;
    let hasInfo = false;
    return (name: string, value: string, pos: number) => {
      if (typography && /^(?:font|font-size|fontSize)$/.test(name) && /\b\d+\.5px\b/.test(value))
        issue('halfPixelFonts', pos, '请使用整像素字号令牌');
      if (
        typography &&
        /^(?:font|font-weight|fontWeight)$/.test(name) &&
        /^(?:300|450|550|650|700)(?:\s|!|$)/.test(value)
      )
        issue('disallowedWeights', pos, '请使用 400、500 或 600 字重');
      const background = /^(?:background|background-color|backgroundColor|--toast|--fr-toast-fill|AVATAR_COLORS)$/.test(
        name,
      );
      if (background && ink.test(value))
        issue('invalidBackgroundTokens', pos, name + ' 不可使用文字色作背景，请使用语义底色或调色板 -fill');
      hasPrimary ||= primary.test(value);
      hasInfo ||= info.test(value);
      if (hasPrimary && hasInfo) {
        issue('mixedPrimaryInfo', pos, '主色浅底请搭配 --fasrun-color-primary-text');
        hasInfo = hasPrimary = false;
      }
    };
  }

  function css(text: string, start: number) {
    // Mask comments without losing the original source offsets.
    const clean = text.replace(/\/\*[\s\S]*?\*\//g, (match) => ' '.repeat(match.length));
    for (const block of clean.matchAll(/[^{}]+/g)) {
      const declaration = rule();
      for (const m of block[0].matchAll(/(?:^|;)\s*([\w-]+)\s*:\s*([^;]*)/g)) {
        declaration(m[1]!, m[2]!.trim(), start + block.index + m.index + m[0].indexOf(m[1]!));
      }
    }
  }

  function visit(node: ts.Node) {
    if (ts.isObjectLiteralExpression(node)) {
      const declaration = rule();
      for (const prop of node.properties) {
        if (!ts.isPropertyAssignment(prop)) continue;
        const name = prop.name.getText(file).replace(/^['"]|['"]$/g, '');
        if (ts.isObjectLiteralExpression(prop.initializer)) continue;
        const value = prop.initializer.getText(file).replace(/^['"`]|['"`]$/g, '');
        declaration(name, value, prop.getStart(file));
      }
    } else if (ts.isVariableDeclaration(node) && node.name.getText(file) === 'AVATAR_COLORS' && node.initializer) {
      rule()('AVATAR_COLORS', node.initializer.getText(file), node.getStart(file));
    } else if (ts.isStringLiteralLike(node) || ts.isTemplateExpression(node)) {
      const start = node.getStart(file) + 1;
      let text = source.slice(start, node.end - 1);
      if (ts.isTemplateExpression(node)) {
        // Keep interpolations inside their CSS rule, including dynamic palette names.
        let offset = node.head.end - start - 2;
        for (const { literal } of node.templateSpans) {
          const end = literal.getStart(file) + 1 - start;
          text = text.slice(0, offset) + 'x'.repeat(end - offset) + text.slice(end);
          offset = literal.end - start - 2;
        }
      }
      if (text.includes(':')) css(text, start);
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
}
