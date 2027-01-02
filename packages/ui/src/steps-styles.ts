export const STEPS_CSS = `
.fr-steps{display:flex;list-style:none;padding:0;margin:0;min-width:0;gap:10px;overflow-x:auto;line-height:var(--fasrun-line-height-md);font-size:var(--fasrun-font-size-md);color:var(--fasrun-color-text-primary)}
.fr-steps>li{position:relative;flex:1;min-width:min-content;--fr-steps-line:var(--fasrun-border-default);--fr-steps-marker:var(--fasrun-bg-disabled);--fr-btn-ink:var(--fasrun-color-text-secondary);--fr-steps-hint:var(--fasrun-color-text-muted)}
.fr-steps>li[data-status=process]{color:var(--fasrun-color-primary);--fr-steps-hint:currentColor;--fr-steps-marker:var(--fasrun-color-primary);--fr-btn-ink:var(--fasrun-color-text-inverse)}
.fr-steps>li[data-status=finish]{--fr-steps-line:var(--fasrun-color-primary);--fr-steps-marker:var(--fasrun-color-primary-weak-hover);--fr-btn-ink:var(--fasrun-color-primary)}
.fr-steps>li>:is(span,button){display:grid;grid-template-columns:auto auto 1fr;grid-template-rows:26px auto;align-items:center;gap:2px 10px;width:100%;color:inherit;font:inherit;text-align:start;background:none;padding:0;border:none;box-sizing:border-box}
.fr-step-marker{height:26px;min-width:26px;display:inline-grid;place-items:center;background:var(--fr-steps-marker);color:var(--fr-btn-ink);border-radius:50%;font-size:var(--fasrun-font-size-xs)}
.fr-step-marker>svg{width:18px;height:18px}
.fr-step-title{white-space:nowrap}
.fr-step-state{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
.fr-step-description{grid-column:2/-1;grid-row:2;font-size:var(--fasrun-font-size-xs);color:var(--fr-steps-hint);overflow-wrap:anywhere}
.fr-steps button:enabled{cursor:pointer}
.fr-steps button:disabled{cursor:not-allowed;opacity:var(--fasrun-opacity-disabled)}
.fr-steps button:enabled:hover .fr-step-title{color:var(--fasrun-color-link-hover-text)}
.fr-steps button:focus-visible{outline:2px solid var(--fasrun-border-focus);outline-offset:-2px;border-radius:var(--fasrun-radius)}
.fr-steps[data-layout=horizontal]>li:last-child{flex:none}
.fr-steps[data-layout=horizontal]>li:not(:last-child)>:after{content:'';grid-area:1/3;min-width:16px;height:1px;background:var(--fr-steps-line)}
.fr-steps[data-layout=below]>li>*{grid-template-columns:minmax(80px,1fr);justify-items:center;gap:6px;text-align:center}
.fr-steps[data-layout=below] .fr-step-description{grid-area:auto}
.fr-steps[data-layout=below]>li:not(:last-child):after,.fr-steps[data-layout=vertical]>li:not(:last-child):after{content:'';position:absolute;background:var(--fr-steps-line);pointer-events:none}
.fr-steps[data-layout=below]>li:not(:last-child):after{height:1px;inset-inline-start:calc(50% + 20px);width:calc(100% - 30px);top:13px}
.fr-steps[data-layout=vertical]{flex-direction:column}
.fr-steps[data-layout=vertical]>li:not(:last-child){padding-bottom:24px}
.fr-steps[data-layout=vertical]>li:not(:last-child):after{width:1px;inset-inline-start:13px;top:30px;bottom:-6px}
.fr-steps[data-layout=navigation]{gap:0;border-block:1px solid var(--fasrun-border-default)}
.fr-steps[data-layout=navigation]>li{--fr-step-bg:var(--fasrun-bg-surface);background:var(--fr-step-bg);--fr-steps-marker:var(--fasrun-color-text-muted);--fr-btn-ink:var(--fasrun-color-text-inverse)}
.fr-steps[data-layout=navigation]>li:not([data-status=wait]){--fr-step-bg:var(--fasrun-color-primary-weak);--fr-steps-marker:var(--fasrun-color-primary);color:var(--fasrun-color-primary)}
.fr-steps[data-layout=navigation]>li>*{min-height:34px;grid-template-columns:auto auto;justify-content:center;padding:3px 24px;gap:0 6px;font-size:var(--fasrun-font-size-sm)}
.fr-steps[data-layout=navigation] .fr-step-marker{height:16px;min-width:16px}
.fr-steps[data-layout=navigation] .fr-step-marker>svg{width:12px;height:12px}
.fr-steps[data-layout=navigation] .fr-step-marker>span{width:8px;height:8px;background:var(--fr-step-bg);border-radius:50%}
.fr-steps[data-layout=navigation]>li:not(:last-child):after{content:'';position:absolute;inset-inline-end:-10px;top:0;width:11px;height:100%;background:linear-gradient(to top right,var(--fr-step-bg) 48%,var(--fasrun-border-default) 49% 52%,transparent 53%) top/100% 50% no-repeat,linear-gradient(to bottom right,var(--fr-step-bg) 48%,var(--fasrun-border-default) 49% 52%,transparent 53%) bottom/100% 50% no-repeat;z-index:1;pointer-events:none}
`;
