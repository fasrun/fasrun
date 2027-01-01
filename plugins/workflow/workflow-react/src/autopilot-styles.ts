export const autopilotStyles = `
.ar{font:var(--fasrun-type-body);font-variant-numeric:tabular-nums;min-width:0;color:var(--fasrun-color-text-primary);overflow-wrap:anywhere;container-type:inline-size}
.ar-box,.ar-aside{padding:var(--fasrun-space-4);border-radius:var(--fasrun-radius-md);border:1px solid var(--fasrun-border-default);background:var(--fasrun-bg-surface);min-width:0}
.ar-aside{background:var(--fasrun-bg-subtle);align-self:start}
.ar-line,.ar-kpis{display:flex;align-items:center;gap:var(--fasrun-space-2);flex-wrap:wrap}
.ar-head{justify-content:space-between;border-bottom:1px solid var(--fasrun-border-subtle);padding-bottom:var(--fasrun-space-3)}
.ar-stack{display:flex;flex-direction:column;gap:var(--fasrun-space-3)}
.ar-fields,.ar-columns,.ar-entry{display:grid;gap:var(--fasrun-space-3);grid-template-columns:repeat(auto-fit,minmax(min(160px,100%),1fr))}
.ar-fields>label{display:grid;gap:var(--fasrun-space-1);min-width:0}
.ar-columns{grid-template-columns:minmax(0,1.8fr) minmax(250px,1fr)}
.ar-entry{grid-template-columns:minmax(0,1fr) auto}
@container(max-width:750px){.ar-columns{grid-template-columns:minmax(0,1fr)}}
.ar small,.ar-legend,.ar code,.ar summary{font-size:var(--fasrun-font-size-xs);color:var(--fasrun-color-text-secondary)}
.ar summary{cursor:pointer}
.ar code{font-family:var(--fasrun-font-mono);padding:var(--fasrun-space-1) var(--fasrun-space-2);background:var(--fasrun-bg-subtle);border-radius:var(--fasrun-radius)}
.ar-kpis{margin-block:var(--fasrun-space-4);gap:var(--fasrun-space-5);align-items:start}
.ar-kpis>div{display:grid;gap:var(--fasrun-space-1)}
.ar-kpis>div:first-child{padding-right:var(--fasrun-space-5);border-right:1px solid var(--fasrun-border-subtle)}
.ar-kpis strong{font-size:var(--fasrun-font-size-xl)}
.ar-kpis>div:first-child strong{color:var(--fasrun-color-primary);font-size:var(--fasrun-font-size-2xl)}
.ar progress{flex:1;accent-color:var(--fasrun-color-primary)}
.ar [data-result]{--ink:var(--fasrun-color-primary);--wash:var(--fasrun-color-primary-weak);color:var(--ink)}
.ar [data-result=kept]{--ink:var(--fasrun-color-success-text);--wash:var(--fasrun-color-success-bg)}
.ar [data-result=discarded]{--ink:var(--fasrun-color-warning-text);--wash:var(--fasrun-color-warning-bg)}
.ar [data-result=failed],.ar [data-result=crashed]{--ink:var(--fasrun-color-danger-text);--wash:var(--fasrun-color-danger-bg)}
.ar-plot{min-width:0}
.ar-pills,.ar-heat{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fasrun-space-1);margin-block:var(--fasrun-space-3)}
.ar-pills{max-height:132px;overflow:auto;padding:var(--fasrun-space-1)}
.ar-pills button,.ar-heat button,.ar-history button{cursor:pointer;border:1px solid var(--fasrun-border-subtle);border-radius:var(--fasrun-radius);background:var(--wash,var(--fasrun-bg-surface));font:inherit;min-height:var(--fasrun-control-height);padding-inline:var(--fasrun-space-2)}
.ar-heat{display:grid;grid-template-columns:repeat(21,minmax(0,1fr))}
.ar-heat button{aspect-ratio:1;padding:0;min-height:0;background:var(--ink)}
.ar-plot button:is(:hover,:focus-visible,[aria-pressed=true]){outline:2px solid var(--fasrun-border-focus);outline-offset:1px}
.ar-history{max-height:280px;overflow:auto}
.ar-history button{display:block;text-align:left;width:100%;color:inherit}
.ar-history button:is(:hover,[aria-pressed=true]){background:var(--fasrun-color-primary-weak);color:var(--fasrun-color-primary)}
.ar-plot svg{width:100%;display:block}
.ar-plot text{fill:var(--fasrun-color-text-secondary);font:var(--fasrun-type-label)}
.ar-plot circle{cursor:pointer;fill:currentColor;stroke:var(--fasrun-bg-surface);stroke-width:1.5}
.ar-plot circle:is([aria-pressed=true],:focus-visible){stroke:var(--fasrun-border-focus);stroke-width:3}
.ar-gridline{stroke:var(--fasrun-border-subtle)}
.ar-stair{stroke:var(--fasrun-color-success);stroke-width:2.5;fill:none}
.ar-target{stroke:var(--fasrun-color-warning);stroke-dasharray:5 4}
.ar-fill{stop-color:var(--fasrun-color-success)}
.ar-bar{fill:var(--fasrun-color-success)}
.ar-marker{fill:var(--fasrun-color-primary)}
.ar-pulse{width:var(--fasrun-space-2);height:var(--fasrun-space-2);background:var(--fasrun-color-primary);border-radius:var(--fasrun-radius-full)}
@media(prefers-reduced-motion:no-preference){.ar-pulse{animation:ar-pulse 1.2s infinite alternate}@keyframes ar-pulse{to{box-shadow:var(--fasrun-focus-ring);opacity:var(--fasrun-opacity-loading)}}}
.ar-evidence pre{white-space:pre-wrap;font-family:var(--fasrun-font-mono);background:var(--fasrun-bg-subtle);padding:var(--fasrun-space-3)}
.ar-evidence [data-mark="+"]{color:var(--fasrun-color-success-text)}
.ar-evidence [data-mark="-"]{color:var(--fasrun-color-danger-text)}
.ar-evidence [data-mark="@@"]{color:var(--fasrun-color-primary)}
`;
