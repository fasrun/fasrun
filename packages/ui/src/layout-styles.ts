export const LAYOUT_CSS = [
  `.fr-layout{box-sizing:border-box;min-width:0}
.fr-layout.fr-inline,.fr-layout.fr-stack{display:flex}
.fr-layout.fr-stack{flex-direction:column}
.fr-layout.fr-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,calc(var(--fr-grid-min)*1px)),1fr))}
.fr-layout.fr-bordered{border:1px solid var(--fasrun-border-default)}`,
  ...[0, 1, 2, 3, 4, 5, 6, 8].map(
    (n) =>
      '.fr-layout.fr-gap-' +
      n +
      '{gap:var(--fasrun-space-' +
      n +
      ')} .fr-layout.fr-pad-' +
      n +
      '{padding:var(--fasrun-space-' +
      n +
      ')}',
  ),
  ...['canvas', 'surface', 'subtle', 'raised'].map(
    (key) => '.fr-layout.fr-surface-' + key + '{background:var(--fasrun-bg-' + key + ')}',
  ),
  ...['control', 'card', 'overlay'].map(
    (key) => '.fr-layout.fr-radius-' + key + '{border-radius:var(--fasrun-radius-' + key + ')}',
  ),
].join('\n');
