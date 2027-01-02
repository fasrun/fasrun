import { FASRUN_PALETTE_COLORS } from './token-source.js';
export const TAG_CSS =
  FASRUN_PALETTE_COLORS.map((c) => {
    const key = '--fasrun-palette-' + c;
    return (
      '.fr-tag[data-color=' +
      c +
      ']{--fr-tag-color:var(' +
      key +
      ');--fr-tag-tint:var(' +
      key +
      '-bg);--fr-tag-fill:var(' +
      key +
      '-fill);--fr-tag-contrast:var(' +
      key +
      '-on-fill)}'
    );
  }).join('\n') +
  `
.fr-tag{
  --fr-tag-ink:var(--fr-tag-color);
  display:inline-flex;align-items:center;gap:4px;box-sizing:border-box;vertical-align:middle;
  max-width:100%;height:20px;padding:0 6px;border:0;border-radius:var(--fasrun-radius);
  font:inherit;font-size:12px;line-height:18px;color:var(--fr-tag-ink);background:var(--fr-tag-tint);
}
.fr-tag-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fr-tag[data-appearance=dark]{background:var(--fr-tag-fill);color:var(--fr-tag-contrast)}
.fr-tag[data-variant=system]{background:transparent;border:1px solid currentColor;border-radius:999px;padding:0 4px;gap:3px}
.fr-tag[data-variant=system][data-color=gray]{border-color:var(--fasrun-border-strong)}
button.fr-tag:enabled,.fr-tag-remove:enabled{cursor:pointer}
button.fr-tag:enabled:is(:hover,:active,[aria-expanded=true]){background:var(--fr-tag-tint)}
.fr-tag[data-variant=selector]{height:var(--fasrun-control-height-xs);padding:0 4px;border:1px solid var(--fasrun-color-border);background:var(--fasrun-color-surface);color:var(--fasrun-color-text-primary);font-size:14px}
.fr-tag-icon,.fr-tag-remove{display:inline-grid;place-items:center;flex:none;width:16px;height:16px}
.fr-tag-icon>svg{width:16px;height:16px}
.fr-tag-remove{padding:0;border:0;border-radius:50%;color:var(--fasrun-color-text-secondary);background:transparent}
.fr-tag[data-variant=selector][data-invalid]{border-color:var(--fasrun-color-danger-border);background:var(--fasrun-color-danger-bg);color:var(--fasrun-color-danger-text);--fr-tag-remove-ink:var(--fasrun-color-danger)}
.fr-tag-remove:enabled:is(:hover,:focus-visible,:active){color:var(--fr-tag-remove-ink,var(--fasrun-color-primary));background:color-mix(in srgb,currentColor 11%,transparent)}
.fr-tag-remove:enabled:active{background:color-mix(in srgb,currentColor 22%,transparent)}
.fr-tag[data-disabled]{color:var(--fasrun-color-text-muted)}
.fr-tag[data-disabled] :is(svg,.fr-tag-icon){opacity:var(--fasrun-opacity-disabled)}
.fr-tag[data-variant=selector][data-disabled]{background:var(--fasrun-bg-subtle)}
button.fr-tag:disabled,.fr-tag-remove:disabled{cursor:not-allowed}
button.fr-tag:focus-visible,.fr-tag-remove:focus-visible{outline:2px solid var(--fasrun-color-primary);outline-offset:1px}
`;
