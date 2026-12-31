export const TAG_CSS = `
.fr-tag[data-color=blue]{--tag-color:#06f}
.fr-tag[data-color=red]{--tag-color:#f23620}
.fr-tag[data-color=yellow]{--tag-color:#f79500}
.fr-tag[data-color=orange]{--tag-color:#fa6000}
.fr-tag[data-color=green]{--tag-color:#00ad68}
.fr-tag[data-color=teal]{--tag-color:#009ead}
.fr-tag[data-color=cyan]{--tag-color:#0696d8}
.fr-tag[data-color=kelly]{--tag-color:#70a308}
.fr-tag[data-color=purple]{--tag-color:#8552f3}
.fr-tag[data-color=magenta]{--tag-color:#df1a6b}
.fr-tag[data-color=gray]{--tag-color:#87888a}
.fr-tag{
  --tag-ink:var(--tag-color);
  --tag-tint:color-mix(in srgb,var(--tag-color) 11%,var(--fasrun-color-surface));
  display:inline-flex;align-items:center;gap:4px;box-sizing:border-box;vertical-align:middle;
  max-width:100%;height:20px;padding:0 6px;border:0;border-radius:3px;
  font:inherit;font-size:12px;line-height:18px;color:var(--tag-ink);background:var(--tag-tint);
}
[data-theme=dark] .fr-tag{--tag-ink:color-mix(in srgb,var(--tag-color) 65%,white)}
.fr-tag-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fr-tag[data-appearance=dark]{background:var(--tag-color);color:white}
.fr-tag[data-variant=system]{background:transparent;border:1px solid currentColor;border-radius:999px;padding:0 4px;gap:3px}
.fr-tag[data-variant=system][data-color=gray]{border-color:var(--fasrun-border-strong,#bfc0c2)}
button.fr-tag:enabled,.fr-tag-remove:enabled{cursor:pointer}
button.fr-tag:enabled:is(:hover,:active,[aria-expanded=true]){background:var(--tag-tint)}
.fr-tag[data-variant=selector]{height:24px;padding:0 4px;border:1px solid var(--fasrun-color-border);background:var(--fasrun-color-surface);color:var(--fasrun-color-text-primary);font-size:14px}
.fr-tag-icon,.fr-tag-remove{display:inline-grid;place-items:center;flex:none;width:16px;height:16px}
.fr-tag-icon>svg{width:16px;height:16px}
.fr-tag-remove{padding:0;border:0;border-radius:50%;color:var(--fasrun-color-text-secondary);background:transparent}
.fr-tag[data-variant=selector][data-invalid]{border-color:#ffd6d1;background:color-mix(in srgb,#f23620 5%,var(--fasrun-color-surface));color:var(--fasrun-color-danger,#f23620);--remove-ink:var(--fasrun-color-danger,#f23620)}
.fr-tag-remove:enabled:is(:hover,:focus-visible,:active){color:var(--remove-ink,#06f);background:color-mix(in srgb,currentColor 11%,transparent)}
.fr-tag-remove:enabled:active{background:color-mix(in srgb,currentColor 22%,transparent)}
.fr-tag[data-disabled]{opacity:.5}
.fr-tag[data-variant=selector][data-disabled]{background:var(--fasrun-bg-subtle)}
button.fr-tag:disabled,.fr-tag-remove:disabled{cursor:not-allowed}
button.fr-tag:focus-visible,.fr-tag-remove:focus-visible{outline:2px solid var(--fasrun-brand-500);outline-offset:1px}
`;
