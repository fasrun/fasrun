export const TIME_PICKER_CSS = `
.fr-time{position:relative;display:inline-flex;box-sizing:border-box;align-items:center;vertical-align:middle;gap:8px;min-width:0;width:160px;max-width:100%;padding:0 8px;height:var(--fasrun-control-height);border:1px solid var(--fasrun-border-control);border-radius:var(--fasrun-radius);color:var(--fasrun-color-text-primary);background:var(--fasrun-color-surface);font-size:14px;font-variant-numeric:tabular-nums}
.fr-time[data-range]{width:300px}
.fr-time:not([data-disabled]):hover{border-color:var(--fasrun-border-hover)}
.fr-time:not([data-disabled]):focus-within{border-color:var(--fasrun-border-focus)}
.fr-time:focus-within{box-shadow:var(--fasrun-focus-ring)}
.fr-time.fr-time[data-invalid]{border-color:var(--fasrun-color-danger)}
.fr-time[data-invalid]:focus-within{box-shadow:var(--fasrun-focus-ring-danger)}
.fr-time[data-disabled]{color:var(--fasrun-color-text-muted);background:var(--fasrun-bg-subtle);border-color:var(--fasrun-color-border)}
.fr-time>input[data-fr-input=embedded]{min-width:0;flex:1;height:100%;font:inherit;margin:0;border:0;background:transparent;padding:0;outline:0;box-shadow:none;color:inherit}
.fr-time[data-range]>input[aria-expanded=true]{box-shadow:inset 0 -2px var(--fasrun-color-primary)}
.fr-time button{cursor:pointer;font:inherit;padding:0;margin:0;border:none;border-radius:0;background:none;color:inherit}
.fr-time button:disabled{cursor:not-allowed;opacity:var(--fasrun-opacity-disabled)}
.fr-time>button{display:grid;place-items:center;flex:none}
.fr-time .fr-time-clear{color:var(--fasrun-color-text-inverse);background:var(--fasrun-color-text-muted);border-radius:50%;height:13px;width:13px;visibility:hidden}
.fr-time:is(:hover,:focus-within,[data-invalid]) .fr-time-clear{visibility:visible}
.fr-time-panel{position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box;color:inherit;max-width:calc(100vw - 12px);max-height:var(--fr-floating-height);overflow:auto;z-index:var(--fasrun-z-dropdown);width:100%;min-width:148px;border:1px solid var(--fasrun-color-border);border-radius:var(--fasrun-radius);background:var(--fasrun-color-surface);box-shadow:var(--fasrun-shadow-overflow)}

.fr-time-columns{display:flex;padding:10px 0}
.fr-time-columns>span{flex:1;position:relative;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:none;max-height:min(210px,35vh)}
.fr-time-columns button{display:block;width:100%;height:var(--fasrun-control-height-md)}
.fr-time-columns button:hover{background:var(--fasrun-bg-subtle)}
.fr-time-columns button[aria-pressed=true]{background:var(--fasrun-color-primary-weak)}
.fr-time-columns button:focus-visible{outline-offset:-2px}
.fr-time-actions{display:flex;justify-content:flex-end;gap:10px;padding:10px;border-top:1px solid var(--fasrun-color-border)}
.fr-time-actions button{font-size:12px;color:var(--fasrun-color-primary);padding:4px 6px}
.fr-time-actions button:last-child{background:var(--fasrun-color-primary);color:var(--fasrun-color-text-inverse);border-radius:var(--fasrun-radius);padding:4px 10px}
`;
