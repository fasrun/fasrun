import { describe, expect, it } from 'vitest';
import { checkUiStyles } from './ui-style-checks.js';

function violations(source: string, ext = 'ts') {
  const found: string[] = [];
  checkUiStyles('packages/ui/src/sample.' + ext, source, (key, line) => found.push(key + ':' + line));
  return found;
}

describe('UI style source gates', () => {
  it('checks typography inside multiline CSS and TS objects without counting comments or geometry', () => {
    expect(
      violations(
        [
          '/* font-weight:700 */ const css = `',
          '.a {padding:12.5px; font-size:12.5px;}',
          '.b {font: 500 11.5px/18px sans-serif; font-weight:650}',
          '.c {font-weight:600; /* font-size:12.5px */}`;',
          'const style = {fontWeight:450};',
        ].join('\n'),
      ),
    ).toEqual(['halfPixelFonts:2', 'halfPixelFonts:3', 'disallowedWeights:3', 'disallowedWeights:5']);
  });

  it.each(['primary', 'info', 'success', 'warning', 'danger', 'discovery'])(
    'rejects %s text on background slots',
    (tone) => {
      const token = 'var(--fasrun-color-' + tone + '-text)';
      expect(violations('const css=`.a{background:' + token + '}.b{--toast:' + token + '}`;')).toEqual([
        'invalidBackgroundTokens:1',
        'invalidBackgroundTokens:1',
      ]);
      expect(violations('const view=<div style={{backgroundColor:"' + token + '"}}/>', 'tsx')).toEqual([
        'invalidBackgroundTokens:1',
      ]);
    },
  );

  it('rejects bare palette inks for avatars and backgrounds while allowing fill, bg and on-fill', () => {
    expect(violations("const AVATAR_COLORS = {blue:'var(--fasrun-palette-blue)'} as const;", 'tsx')).toEqual([
      'invalidBackgroundTokens:1',
    ]);
    expect(violations('const css=`.x{background:var(--fasrun-palette-${color})}`;')).toEqual([
      'invalidBackgroundTokens:1',
    ]);
    expect(violations('const css=`.x{background-color:var(--fasrun-palette-red)}`;')).toEqual([
      'invalidBackgroundTokens:1',
    ]);
    expect(
      violations(
        "const AVATAR_COLORS={blue:'var(--fasrun-palette-blue-fill)'};const style={background:'var(--fasrun-palette-blue-bg)',color:'var(--fasrun-palette-blue-on-fill)'};",
        'tsx',
      ),
    ).toEqual([]);
  });

  it('matches either declaration order in one rule only, including template expressions', () => {
    const fg = 'var(--fasrun-color-info-text)',
      bg = 'var(--fasrun-color-primary-weak)';
    expect(violations('const css=`.a{color:' + fg + ';\n padding:${space};background:' + bg + '}`;')).toEqual([
      'mixedPrimaryInfo:2',
    ]);
    expect(violations('const css=`.a{background:' + bg + '}.b{color:' + fg + '}`;')).toEqual([]);
    expect(violations("const style={backgroundColor:'" + bg + "',color:'" + fg + "'};", 'tsx')).toEqual([
      'mixedPrimaryInfo:1',
    ]);
  });
});
