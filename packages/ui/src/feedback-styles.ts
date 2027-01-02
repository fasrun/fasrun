export const FEEDBACK_CSS = `
.fr-form-error{color:var(--fasrun-alert-error-text);font:var(--fasrun-alert-compact);overflow-wrap:anywhere}
.fr-alert-title{font:var(--fasrun-alert-title)}
.fr-alert[data-density=compact]{padding:6px 10px;font:var(--fasrun-alert-compact);gap:6px}
.fr-alert{grid-auto-flow:column;grid-auto-columns:auto;
 display:grid;grid-template-columns:16px minmax(0,1fr);gap:10px;align-items:start;
 background:var(--fr-alert-bg);color:var(--fasrun-alert-text);font:var(--fasrun-alert-font);
 box-sizing:border-box;padding:10px 12px;border:1px solid var(--fr-alert-border);border-radius:var(--fasrun-alert-radius);
 overflow-wrap:anywhere
}
.fr-alert>svg{color:var(--fr-alert-icon);margin-top:3px;flex:none}
.fr-alert[data-tone=warning]>svg{color:var(--fasrun-alert-warning-icon)}
.fr-alert[data-tone=success]>svg{color:var(--fasrun-alert-success-icon)}
.fr-quantity{display:block;box-sizing:border-box;min-width:0;width:100%;height:6px;border:0;border-radius:var(--fasrun-radius-pill);overflow:hidden;background:var(--fasrun-border-default);color:var(--fasrun-color-primary);accent-color:currentColor;appearance:none}
.fr-quantity:is([data-risk=warn],[data-tone=warning]){color:var(--fasrun-color-warning)}
.fr-quantity:is([data-risk=full],[data-tone=danger]){color:var(--fasrun-color-danger)}
.fr-quantity::-webkit-progress-bar{background:var(--fasrun-border-default)}
.fr-quantity::-webkit-progress-value{background:currentColor;border-radius:inherit}
.fr-quantity::-moz-progress-bar{background:currentColor;border-radius:inherit}
.fr-meter{
 --fr-quantity-rail:var(--fasrun-border-default);color:var(--fasrun-color-primary);display:inline-flex;box-sizing:border-box;align-items:center;vertical-align:middle;gap:10px;
 width:100%;font-size:14px;line-height:20px;font-variant-numeric:tabular-nums
}
.fr-meter:is([data-status=success],[data-color=green]){color:var(--fasrun-color-success)}
.fr-meter[data-status=failed]{color:var(--fasrun-color-danger)}
.fr-meter[data-shape][data-custom-stroke]{color:var(--fr-progress-stroke)}
.fr-meter-rail,.fr-meter-rail>span{display:block;height:6px;border-radius:999px}
.fr-meter-rail{flex:1;background:var(--fr-quantity-rail)}
.fr-meter-rail>span{background:currentColor;height:100%}
.fr-meter[data-size=large] .fr-meter-rail{height:8px}
.fr-meter-number{color:var(--fasrun-color-text-primary)}
.fr-meter-mark{width:14px;height:14px}
.fr-meter[data-shape=circle]{display:inline-grid;place-items:center;width:88px;aspect-ratio:1;gap:0}
.fr-meter[data-shape=circle][data-size=large]{width:112px;font-size:16px}
.fr-meter[data-shape=circle]>*{grid-area:1/1}
.fr-meter-ring{width:100%;height:100%}
.fr-meter[data-shape=circle] .fr-meter-mark{width:40%;height:40%}
.fr-switch{position:relative;display:inline-flex;vertical-align:middle;width:28px;height:16px;flex:none}
.fr-switch>input[type=checkbox]{position:absolute;inset:0;margin:0;opacity:0;width:100%;height:100%;cursor:pointer;z-index:1}
.fr-switch>input:disabled{cursor:not-allowed}
.fr-switch>span{display:block;background:var(--fasrun-color-text-muted);border-radius:99px;width:100%;padding:2px;box-sizing:border-box}
.fr-switch>span>span{display:grid;place-items:center;width:12px;height:12px;border-radius:50%;background:var(--fasrun-color-text-inverse)}
.fr-switch>input:checked+span{background:var(--fasrun-color-success)}
.fr-switch>input:checked+span>span{transform:translateX(12px)}
.fr-switch>input:enabled:hover+span{background:var(--fasrun-color-text-muted)}
.fr-switch>input:enabled:checked:hover+span{background:var(--fasrun-color-success-hover)}
.fr-switch>input:disabled+span{opacity:var(--fasrun-opacity-disabled)}
.fr-switch>input:focus-visible+span{box-shadow:var(--fasrun-focus-ring);outline:1px solid var(--fasrun-border-focus);outline-offset:1px}
 .fr-switch>input[aria-busy=true]+span{opacity:var(--fasrun-opacity-loading)}
.fr-switch .fr-loading-indicator{width:10px;height:10px;color:var(--fasrun-color-text-muted)}
.fr-switch>input:checked+span svg{color:var(--fasrun-color-success)}
@media(prefers-reduced-motion:no-preference){
.fr-switch>span>span{transition:transform .16s}
.fr-meter-rail>span{transition:width .2s}
.fr-meter-ring circle{transition:stroke-dashoffset .2s}
}
.fr-textarea{display:inline-grid;align-self:start;position:relative;width:100%;min-width:0;vertical-align:top}
.fr-textarea>textarea{
 font:inherit;font-size:14px;line-height:22px;box-sizing:border-box;padding:7px 9px;resize:vertical;overflow:auto;
 min-height:38px;width:100%;border:1px solid var(--fasrun-border-control);border-radius:var(--fasrun-radius);
 background:var(--fasrun-color-surface);color:var(--fasrun-color-text-primary);scrollbar-width:thin
}
.fr-textarea[data-clearable]>textarea{padding-inline-end:34px}
.fr-textarea>textarea:enabled:hover{border-color:var(--fasrun-border-hover)}
.fr-textarea>textarea:enabled:focus{border-color:var(--fasrun-border-focus)}
.fr-textarea>textarea:focus{outline:none;box-shadow:var(--fasrun-focus-ring)}
.fr-textarea>textarea[aria-invalid=true]:enabled{border-color:var(--fasrun-color-danger);caret-color:var(--fasrun-color-danger)}
.fr-textarea>textarea[aria-invalid=true]:focus{box-shadow:var(--fasrun-focus-ring-danger)}
.fr-textarea>textarea:disabled{background:var(--fasrun-bg-subtle);color:var(--fasrun-color-text-muted);cursor:not-allowed;resize:none}
.fr-textarea>button{visibility:hidden;position:absolute;right:14px;top:10px;display:grid;place-items:center;border-radius:50%;width:13px;height:13px;background:var(--fasrun-color-text-muted);color:var(--fasrun-color-text-inverse);cursor:pointer;border:0;padding:0}
.fr-textarea:is(:hover,:focus-within)>textarea:enabled+button{visibility:visible}
.fr-textarea>small{justify-self:end;font-size:12px;color:var(--fasrun-color-text-muted)}
`;
