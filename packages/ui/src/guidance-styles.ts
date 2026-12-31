export const GUIDANCE_CSS = `
.fr-guidance{
  position:relative;box-sizing:border-box;width:260px;max-width:100%;padding:10px;
  border-radius:var(--fasrun-radius);background:var(--fasrun-color-primary);color:var(--fasrun-color-text-inverse);box-shadow:var(--fasrun-shadow-overflow);
  font-size:14px;line-height:22px;overflow-wrap:anywhere;text-align:start;
}
.fr-guidance::before{content:'';position:absolute;width:10px;height:10px;transform:rotate(45deg);border-radius:1px;background:inherit}
.fr-guidance[data-arrow=top]::before{top:-5px;left:11px}
.fr-guidance[data-arrow=bottom]::before{bottom:-5px;left:11px}
.fr-guidance[data-arrow=left]::before{top:16px;left:-5px}
.fr-guidance[data-arrow=right]::before{top:16px;right:-5px}
.fr-guidance>header,.fr-guidance>footer{display:flex;align-items:center;justify-content:space-between;gap:6px}
.fr-guidance>header strong{font-size:16px;line-height:24px;font-weight:500;color:inherit}
.fr-guidance button{font:inherit;font-size:13px;line-height:18px;cursor:pointer;background:transparent;color:inherit;padding:3px 10px;border:1px solid color-mix(in srgb,currentColor 50%,transparent);border-radius:var(--fasrun-radius)}
.fr-guidance .fr-guidance-close{display:grid;place-items:center;padding:4px;border:0}
.fr-guidance>footer{margin-top:12px;font-size:13px;justify-content:flex-end;flex-wrap:wrap;min-height:26px}
.fr-guidance>footer>span{margin-inline-end:auto}
.fr-guidance .fr-guidance-primary{background:var(--fasrun-color-text-inverse);color:var(--fasrun-color-primary)}
.fr-guidance button:focus-visible{outline:2px solid var(--fasrun-color-text-inverse);outline-offset:2px}
.fr-guidance button:enabled:hover{background:color-mix(in srgb,currentColor 14%,transparent)}
.fr-guidance .fr-guidance-primary:enabled:hover{background:var(--fasrun-bg-selected)}
.fr-guidance button:disabled{cursor:not-allowed;opacity:var(--fasrun-opacity-disabled)}
`;
