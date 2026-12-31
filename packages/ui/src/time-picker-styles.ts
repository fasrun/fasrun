export const TIME_PICKER_CSS = `
.fr-time{position:relative;display:inline-flex;box-sizing:border-box;align-items:center;vertical-align:middle;gap:8px;min-width:0;width:160px;max-width:100%;padding:0 8px;height:32px;border:1px solid var(--fr-input-border,#bfc0c2);border-radius:3px;color:var(--fasrun-color-text-primary);background:var(--fasrun-color-surface);font-size:14px;font-variant-numeric:tabular-nums}
.fr-time[data-range]{width:300px}
.fr-time:not([data-disabled]):is(:hover,:focus-within){border-color:#06f}
.fr-time:focus-within{box-shadow:0 0 0 2px #0066ff33}
.fr-time.fr-time[data-invalid]{border-color:#f23620}
.fr-time[data-invalid]:focus-within{box-shadow:0 0 0 2px #f2362033}
.fr-time[data-disabled]{color:var(--fasrun-color-text-muted);background:var(--fasrun-bg-subtle);border-color:var(--fasrun-color-border)}
.fr-time>input[data-fr-input=embedded]{min-width:0;flex:1;height:100%;font:inherit;margin:0;border:0;background:transparent;padding:0;outline:0;box-shadow:none;color:inherit}
.fr-time[data-range]>input[aria-expanded=true]{box-shadow:inset 0 -2px #06f}
.fr-time button{cursor:pointer;font:inherit;padding:0;margin:0;border:none;border-radius:0;background:none;color:inherit}
.fr-time button:disabled{cursor:not-allowed;opacity:.5}
.fr-time>button{display:grid;place-items:center;flex:none}
.fr-time .fr-time-clear{color:white;background:#87888a;border-radius:50%;height:13px;width:13px;visibility:hidden}
.fr-time:is(:hover,:focus-within,[data-invalid]) .fr-time-clear{visibility:visible}
.fr-time-panel{position:absolute;left:-1px;top:calc(100% + 3px);z-index:1010;width:100%;min-width:148px;border:1px solid var(--fasrun-color-border);border-radius:3px;background:var(--fasrun-color-surface);box-shadow:0 8px 22px #0002}
.fr-time-panel[data-above=true]{bottom:calc(100% + 3px);top:auto}
.fr-time-columns{display:flex;padding:10px 0}
.fr-time-columns>span{flex:1;position:relative;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:none;max-height:min(210px,35vh)}
.fr-time-columns button{display:block;width:100%;height:30px}
.fr-time-columns button:hover{background:var(--fasrun-bg-subtle)}
.fr-time-columns button[aria-pressed=true]{background:var(--fasrun-brand-50)}
.fr-time-columns button:focus-visible{outline-offset:-2px}
.fr-time-actions{display:flex;justify-content:flex-end;gap:10px;padding:10px;border-top:1px solid var(--fasrun-color-border)}
.fr-time-actions button{font-size:12px;color:#06f;padding:4px 6px}
.fr-time-actions button:last-child{background:#06f;color:white;border-radius:3px;padding:4px 10px}
`;
