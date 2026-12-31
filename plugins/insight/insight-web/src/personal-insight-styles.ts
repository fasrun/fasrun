// Scoped to the three report slots. The portal already supplies the outer gutters.
export const insightStyles = `
.ins-page{--ink:var(--fasrun-color-text-primary);--muted:var(--fasrun-color-text-muted);--line:var(--fasrun-border-default,var(--fasrun-color-border));--soft:var(--fasrun-bg-subtle);--surface:var(--fasrun-color-surface);--blue:var(--fasrun-color-accent);--textblue:var(--fasrun-color-primary-hover);--tint:var(--fasrun-color-primary-weak);--amber:var(--fasrun-color-warning-text);--violet:var(--fasrun-color-waiting);--green:var(--fasrun-color-success-text);--orangebg:var(--fasrun-color-warning-bg);--r:var(--fasrun-radius,3px);width:100%;min-width:0;display:grid;grid-template-columns:minmax(0,1fr);align-content:start;gap:16px;font:400 13px/1.5 var(--fasrun-font-sans,system-ui);color:var(--ink);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
[data-theme=dark] .ins-page{--muted:var(--fasrun-color-text-muted);--soft:var(--fasrun-color-surface-elevated);--line:var(--fasrun-color-border);--tint:var(--fasrun-color-primary-weak);--textblue:var(--fasrun-color-primary-hover);--amber:var(--fasrun-color-warning-text);--green:var(--fasrun-color-success-text);--violet:var(--fasrun-color-waiting);--orangebg:var(--fasrun-color-warning-bg)}

.ins-page,.ins-page *{box-sizing:border-box;min-width:0}
.ins-page :is(.ip-line,.ip-between,.ip-head,.ip-switch){display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ins-page :is(.ip-head,.ip-between){justify-content:space-between}
.ins-page .ip-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.ins-page .ip-dot{flex:none;border:1px solid var(--line);background:var(--tint);color:var(--textblue);display:inline-grid;place-items:center}
.ins-page .ip-actions{gap:10px;margin-left:auto}
.ins-analytics .ip-head{gap:10px 20px;padding:10px 20px;background:var(--surface);border:1px solid var(--fasrun-border-subtle);border-radius:var(--r);box-shadow:var(--fasrun-shadow-sm)}
.ins-analytics .ip-heading{flex:1 1 320px}
.ins-analytics .ip-heading h1{font-size:18px;line-height:1.35;font-weight:600;margin:0 0 3px}
.ins-analytics .ip-heading .ip-sub{font-size:12.5px}
.ins-page:is(.ins-costs,.ins-activity){display:flex;flex-direction:column;height:100%;min-height:0;gap:0;background:var(--surface);border:1px solid var(--line);border-radius:var(--r);box-shadow:var(--fasrun-shadow-sm);overflow:auto}
.ins-page:is(.ins-costs,.ins-activity)>.ip-head{flex:none;min-height:49px;padding-inline:20px;border-bottom:1px solid var(--line);flex-wrap:wrap;row-gap:0}
.ins-page .ip-tabs{display:flex;overflow-x:auto;scrollbar-width:none}
.ins-page .ip-tabs button{flex:none;padding:0 10px;height:48px}
.ins-page .ip-tabs button:focus-visible{outline-offset:-2px}
.ins-page .ip-tabs :is(small,.ip-count){font-size:11px;color:inherit}
.ins-page .ip-tabs+.ip-actions{gap:10px;max-width:100%;flex-shrink:0;padding-block:8px}
.ins-page [role=alert]{padding:8px 20px;color:var(--fasrun-color-danger)}
.ins-page details>summary{padding:14px 20px;font-weight:600;font-size:14px}
.ins-analytics>details{background:var(--surface);border:1px solid var(--line);border-radius:var(--r)}
.ins-page .ip-sub,.ins-page small,.ins-page .ip-empty{font-size:12px;font-weight:400;line-height:1.5;color:var(--muted)}
.ins-page h2,.ins-page h3{font-size:15px;font-weight:700;color:var(--ink);line-height:1.5;margin:0}
.ins-page.ins-costs h3{font-size:14px}
.ins-page :where(input:not([type=checkbox]),select,textarea,button):not(:where(.fr-date-picker *)){border-radius:var(--r);font-family:inherit;font-size:12.5px;font-weight:500;line-height:1.5;max-width:100%;padding:0 11px;color:var(--ink);background:var(--surface);border:1px solid var(--line);height:30px}
.ins-page button:not(:where(.fr-date-picker *)){display:inline-flex;justify-content:center;align-items:center;gap:6px;cursor:pointer;box-shadow:0 1px 2px color-mix(in srgb,var(--fasrun-color-text-primary) 3%,transparent)}
.ins-page button:disabled{opacity:.62;cursor:not-allowed}
.ins-page button:not(:disabled):not(:where(.fr-date-picker *)):hover{background:var(--tint);color:var(--textblue)}
.ins-page button:focus-visible,.ins-page summary:focus-visible{outline:2px solid var(--blue);outline-offset:1px}
.ins-page button.ip-bare{background:none;border:0;box-shadow:none;padding:0;height:auto;color:inherit;font:inherit;text-align:left}
.ins-page .ip-switch{background:var(--fasrun-color-surface-elevated);padding:2px;border-radius:var(--r);border:1px solid var(--line);gap:1px}
.ins-page .ip-switch button{height:24px;padding:0 10px;color:var(--muted);background:transparent;border:0;box-shadow:none;font-size:12px;border-radius:var(--r)}
.ins-page .ip-switch [aria-pressed=true]{background:var(--surface);color:var(--ink);font-weight:600;box-shadow:0 1px 3px color-mix(in srgb,var(--fasrun-color-text-primary) 6%,transparent)}
.ins-page .ip-tag{display:inline-flex;align-items:center;gap:4px;font:500 11.5px/1.45 system-ui;padding:2px 7px;border-radius:var(--r);color:var(--muted);background:var(--soft);border:1px solid var(--line);vertical-align:middle}
.ins-page .ip-box{background:var(--surface);border:1px solid var(--line);border-radius:var(--r);box-shadow:0 1px 3px rgb(15 23 42 / 4%)}
.ins-page .ip-pad{padding:16px}
.ins-page .ip-trio,.ins-page .ip-pair{display:grid;gap:14px;grid-template-columns:repeat(3,minmax(0,1fr))}
.ins-page .ip-pair{gap:16px;grid-template-columns:repeat(2,minmax(0,1fr))}
.ins-page .ip-number{font-size:28px;line-height:1.25;font-weight:700;letter-spacing:-.025em}
.ins-page .ip-scroll{overflow:auto}
.ins-page table{border-collapse:collapse;width:100%;font:inherit;font-size:12.5px;text-align:left;color:var(--ink);white-space:nowrap}
.ins-page :is(td,th){border:0;border-top:1px solid var(--line);padding:0 16px;height:47px;text-align:left}
.ins-page th{height:39px;font-size:12px;font-weight:500;color:var(--muted);background:var(--soft)}
.ins-page .ip-meter{flex:1;display:block;min-width:48px;height:7px;border-radius:var(--r);background:var(--fasrun-color-surface-elevated);overflow:hidden}
.ins-page .ip-meter i{display:block;height:100%;background:var(--blue);border-radius:inherit}
.ins-page .ip-empty{padding:36px 12px;text-align:center}
.ins-page .ip-stack{display:grid;align-content:start;gap:12px}
.ins-page .ip-drawer h2{font-size:17px}
.ins-page .ip-drawer textarea{height:100px;width:100%;padding:10px}
.ins-page summary{cursor:pointer}
.ins-page .ip-link{color:var(--textblue);font-weight:600}
.ins-page .ip-popup{position:relative}
.ins-page .ip-menu{position:absolute;top:calc(100% + 6px);left:0;width:min(280px,80vw);z-index:5;max-height:330px;overflow:auto;background:var(--surface);border:1px solid var(--line);padding:12px;border-radius:var(--r);box-shadow:0 8px 30px color-mix(in srgb,var(--fasrun-color-text-primary) 13%,transparent)}
.ins-page .ip-menu label{display:flex;align-items:center;gap:7px;padding:6px;cursor:pointer}
.ins-page .ip-bars{display:flex;align-items:stretch;gap:6px;height:198px;margin-top:15px;border-bottom:1px solid var(--line)}
.ins-page .ip-bars button{flex:1;display:flex;flex-direction:column;justify-content:flex-end;height:100%;gap:5px}
.ins-page .ip-bars button[aria-pressed=true]{background:var(--tint)}
.ins-page .ip-bars i{display:block;background:var(--blue);width:min(36px,72%);border-radius:6px 6px 0 0}
@media(max-width:1080px){.ins-page .ip-trio{grid-template-columns:1fr 1fr}.ins-page .ip-pair{grid-template-columns:1fr}}
@media(max-width:700px){.ins-page .ip-trio{grid-template-columns:1fr}.ins-page .ip-pad{padding:14px}.ins-page .ip-menu{position:fixed;top:30%;left:10vw}.ins-page .ip-bars small{font-size:10px}}
.ins-page .ip-scope{padding:10px 20px}
.ins-analytics .ip-kpis{gap:1px;background:var(--line);overflow:hidden}
.ins-analytics .ip-kpis .ip-number{font:700 26px/1.15 var(--fasrun-font-mono,monospace)}
.ins-analytics .ip-kpis small{font-size:11.5px}
.ins-page .ip-scope .ip-popup>button{width:208px;justify-content:space-between}
.ins-page button.ip-stat{position:relative;flex-direction:column;align-items:flex-start;text-align:left;height:auto;gap:6px;padding:14px 16px;border:0;border-radius:0;box-shadow:none}
.ins-page button.ip-stat:focus-visible{outline-offset:-2px}
.ins-page .ip-stat .ip-dot{width:20px;height:20px;border-radius:var(--r)}
.ins-page .ip-stat .ip-tag{position:absolute;right:14px;top:15px;color:var(--amber);background:var(--orangebg)}
.ins-page .ip-stat:nth-child(3) .ip-dot,.ins-page .ip-stat:nth-child(5) .ip-dot{color:var(--amber);background:var(--orangebg)}
.ins-page .ip-stat:nth-child(4) .ip-dot{color:var(--green)}
.ins-page .ip-stat small strong{font-weight:600;font-size:12.5px}
.ins-page button.ip-stage{display:grid;grid-template-columns:75px minmax(0,1fr) 48px;gap:12px;width:100%;font-size:13px}

.ins-analytics .ip-scroll>.ip-pad{padding-block:13px}
.ins-analytics .ip-scroll tbody tr{cursor:pointer}
.ins-analytics .ip-scroll tbody tr:hover{background:var(--tint)}
.ins-analytics .ip-scroll td:first-child button{font-weight:600}
.ins-analytics .ip-scroll :is(td,th):last-child{text-align:right}
.ins-analytics .ip-scroll td .ip-meter{max-width:112px}
.ins-analytics .ip-stat:has(.ip-tag){border-color:var(--amber);background:var(--orangebg)}
.ins-analytics .ip-stat:has(.ip-tag) .ip-number{color:var(--amber)}
.ins-analytics .ip-stat .ip-number small{font-size:15px;color:inherit;font-weight:600}

.ins-analytics .ip-legend{gap:14px}
.ins-analytics .ip-legend i{display:inline-block;width:9px;height:9px;border-radius:3px;background:var(--fasrun-color-primary);margin-right:6px}
.ins-analytics .ip-stage-times .ip-legend small+small i{background:var(--fasrun-color-needs-human)}
.ins-analytics .ip-stage-times{gap:8px;align-content:space-between}
.ins-analytics .ip-stage-times button.ip-stage{grid-template-columns:74px 1fr 49px 35px;color:var(--muted);font-size:12.5px;font-weight:500}
.ins-analytics .ip-stage b,.ins-analytics .ip-stage small{text-align:right;white-space:nowrap}
.ins-analytics .ip-stage b{color:var(--ink)}
.ins-analytics .ip-stage[data-peak=true] :is(span,b){color:var(--amber);font-weight:600}
.ins-analytics .ip-meter{border-radius:10px}
.ins-analytics .ip-stage .ip-meter{height:10px;min-width:0}
.ins-analytics .ip-stage[data-nonzero=true] .ip-meter i{min-width:9px}
.ins-analytics .ip-stage[data-peak=true] .ip-meter i{background:linear-gradient(90deg,var(--fasrun-color-needs-human),var(--fasrun-color-needs-human))!important}
.ins-analytics .ip-note{display:flex;align-items:center;color:var(--muted);background:var(--soft);padding:9px 12px;border:1px solid var(--line);border-radius:10px;gap:7px;font-size:11.5px;margin-top:6px}
.ins-analytics .ip-note svg,.ins-analytics .ip-note button{flex:none}
.ins-analytics .ip-note button{margin-left:auto;height:26px;border-radius:7px;font-size:11px}
.ins-analytics .ip-note.ip-peak{background:var(--orangebg);color:var(--amber);border-color:color-mix(in srgb,var(--fasrun-color-needs-human) 50%,var(--line))}
.ins-analytics .ip-throughput{display:flex;flex-direction:column;overflow-x:auto}
.ins-analytics .ip-throughput .ip-bars{position:relative;flex:1;min-height:190px;height:auto;margin-bottom:30px;gap:0}
.ins-analytics .ip-throughput .ip-bars button{position:relative;height:auto;font-size:12px;color:var(--muted);justify-content:end;gap:6px;padding:0}
.ins-analytics .ip-throughput .ip-bars button:hover{background:none;color:var(--textblue)}
.ins-analytics .ip-bars button:hover i{filter:brightness(.9)}
.ins-analytics .ip-bars i{background:linear-gradient(var(--fasrun-color-primary),var(--fasrun-color-primary));width:min(34px,72%);border-radius:7px 7px 2px 2px;z-index:1}
.ins-analytics i.ip-current{background:repeating-linear-gradient(135deg,var(--fasrun-color-primary-hover) 0 4px,var(--fasrun-brand-200) 4px 8px);border:1px dashed var(--fasrun-color-primary)}
.ins-analytics .ip-bars small{position:absolute;top:calc(100% + 5px);white-space:nowrap;font-size:11px}
.ins-analytics .ip-bars [data-active=true] small{color:var(--textblue);font-weight:700}
.ins-analytics .ip-bars b{z-index:2;background:var(--surface);padding-inline:2px}
.ins-analytics .ip-mean{position:absolute;right:0;left:0;border-bottom:1px dashed var(--fasrun-color-primary);color:var(--textblue);font-size:11px;text-align:right;pointer-events:none;font-weight:600}
.ins-analytics .ip-mean span{position:relative;z-index:3;background:var(--surface);padding-inline:4px;border-radius:3px}
.ins-analytics .ip-funnel .ip-tag,.ins-analytics .ip-funnel>small b{color:var(--green)}
.ins-analytics .ip-funnel .ip-tag{background:color-mix(in srgb,var(--fasrun-color-success) 9%,var(--surface));border-color:color-mix(in srgb,var(--fasrun-color-success) 35%,var(--line));border-radius:6px}
.ins-analytics .ip-funnel button.ip-bare{display:grid;grid-template-columns:1fr;width:100%;margin-top:11px;font-size:12.5px;font-weight:500}
.ins-analytics .ip-funnel button>span:first-child{display:flex;gap:8px;align-items:center}
.ins-analytics .ip-funnel button svg{color:var(--muted)}
.ins-analytics .ip-funnel button em{font:500 11px/1.5 var(--fasrun-font-sans);padding:0 6px;background:var(--orangebg);color:var(--amber);border:1px solid color-mix(in srgb,var(--fasrun-color-warning) 40%,transparent);border-radius:5px;margin-left:auto}
.ins-analytics .ip-funnel button span:not(:has(em)) b{margin-left:auto}
.ins-analytics .ip-funnel button .ip-meter{height:9px}
.ins-analytics .ip-funnel button .ip-meter i{background:linear-gradient(90deg,var(--fasrun-color-primary),var(--fasrun-color-primary))}
.ins-analytics .ip-funnel button:last-of-type .ip-meter i{background:linear-gradient(90deg,var(--fasrun-color-success),var(--fasrun-color-success))}
.ins-analytics .ip-funnel .ip-note{margin-top:15px}
.ins-analytics .ip-pass-table{overflow:hidden}
.ins-analytics .ip-pass-table>.ip-between{padding:12px}
.ins-analytics .ip-pass-table :is(td,th){padding-inline:12px}
.ins-analytics .ip-pass-table .ip-scroll td:first-child button{white-space:normal;min-width:90px}
.ins-analytics .ip-pass-table :is(tfoot,th){background:var(--soft)}
.ins-analytics .ip-pass-table tfoot{font-weight:700}
.ins-analytics .ip-pass{display:grid;grid-template-columns:minmax(64px,140px) 44px;gap:12px;align-items:center}
.ins-analytics .ip-pass .ip-meter{height:8px;max-width:none!important}
.ins-analytics .ip-pass[data-level=high]{color:var(--green)}
.ins-analytics .ip-pass[data-level=high] i{background:var(--fasrun-color-success)}
.ins-analytics .ip-pass[data-level=low]{color:var(--amber)}
.ins-analytics .ip-pass[data-level=low] i{background:var(--fasrun-color-needs-human);min-width:4px}
@media(max-width:700px){.ins-analytics .ip-stage-times button.ip-stage{grid-template-columns:58px 1fr 38px 33px;gap:6px}.ins-analytics .ip-bars small{font-size:9px}.ins-analytics .ip-note{flex-wrap:wrap}}
.ins-costs .ip-cost-content{flex:1 1 auto;min-height:0;overflow:auto;overscroll-behavior:contain}
.ins-costs .ip-cost-content>section,.ins-costs .ip-cost-content>div>section{border:0;border-radius:0;box-shadow:none}
.ins-costs .ip-cost-content>*+*{border-top:1px solid var(--line)}
.ins-costs .ip-cost-content>.ip-scroll{border-top:1px solid var(--line)}
.ins-costs .ip-cost-content :is(.ip-overview,.ip-trends){gap:1px;background:var(--line)}
.ins-costs{--mono:var(--fasrun-font-mono,monospace);--subtle:color-mix(in srgb,var(--muted) 76%,var(--surface));--wash:color-mix(in srgb,var(--soft) 55%,var(--surface))}
.ins-costs .ip-overview>section{padding:14px;display:flex;flex-direction:column;min-height:212px;gap:10px}
.ins-costs .ip-tag,.ins-costs .ip-switch{border-radius:6px}
.ins-costs .ip-cost-icon{display:grid;place-items:center;width:26px;height:26px;border-radius:7px;background:var(--tint);color:var(--textblue)}
.ins-costs .ip-amount{display:flex;align-items:baseline;flex-wrap:wrap;gap:0 8px}
.ins-costs .ip-number{font:700 28px/1.1 var(--mono)}
.ins-costs .ip-overview .ip-meter{flex:none;height:6px;border-radius:12px;background:var(--soft)}
.ins-costs .ip-overview .ip-segments{display:flex}
.ins-costs .ip-segments i{border-radius:0}
.ins-costs .ip-cost-bottom{border-top:1px solid var(--line);margin-top:auto;padding-top:10px;display:grid;gap:11px;font-size:11.5px}
.ins-costs .ip-overview .ip-executor{display:grid;grid-template-columns:96px minmax(28px,1fr) auto 36px;width:100%;gap:6px;font-size:12px}
.ins-costs .ip-executor i,.ins-costs .ip-totals i,.ins-costs .ip-plot i{display:inline-block;width:6px;height:6px;border-radius:100%;margin-right:6px;vertical-align:2px}
.ins-costs .ip-executor .ip-meter{height:5px;min-width:0;margin-right:4px}
.ins-costs .ip-executor .ip-meter i{height:100%;vertical-align:top;border-radius:inherit}
.ins-costs .ip-executor b,.ins-costs .ip-executor small,.ins-costs .ip-work-total span{font-family:var(--mono)}
.ins-costs .ip-subscription{background:linear-gradient(color-mix(in srgb,var(--violet) 4%,var(--surface)),var(--surface) 45%)}
.ins-costs .ip-subscription :is(.ip-tag,.ip-cost-icon){color:var(--violet);background:color-mix(in srgb,var(--violet) 8%,var(--surface));border-color:color-mix(in srgb,var(--violet) 23%,var(--surface))}
.ins-costs .ip-subscription .ip-number{color:var(--violet)}
.ins-costs .ip-sub-list{max-height:86px;overflow:auto;display:grid;gap:4px}
.ins-costs .ip-sub-list>small,.ins-costs .ip-sub-list button{border:1px dashed color-mix(in srgb,var(--violet) 25%,var(--surface));padding:8px 10px;border-radius:8px;height:auto}
.ins-costs .ip-sub-list>div:empty{display:none}
.ins-costs .ip-team-budget .ip-cost-icon{color:var(--green);background:color-mix(in srgb,var(--fasrun-color-success) 9%,var(--surface))}
.ins-costs .ip-team-budget button,.ins-costs .ip-work-costs .ip-empty button{height:25px;font-size:11.5px;padding-inline:9px;border-radius:7px}
.ins-costs .ip-warning{position:relative;margin:10px 0 26px;color:var(--amber);font:500 11px/1.5 var(--fasrun-font-sans)}
.ins-costs .ip-warning>i{position:absolute;left:var(--threshold);top:-1px;width:2px;height:22px;background:var(--fasrun-color-needs-human)}
.ins-costs .ip-warning>span:last-child{position:absolute;left:clamp(32px,var(--threshold),100% - 32px);top:9px;transform:translateX(-50%);white-space:nowrap}
.ins-costs .ip-warning+.ip-between{font-size:12px;color:var(--muted)}
.ins-costs .ip-warning+.ip-between b{color:var(--ink)}
.ins-costs .ip-panel-title{padding:9px 12px;min-height:58px}
.ins-costs .ip-panel-title small{font-size:11.5px}
.ins-costs .ip-panel-title small b{color:var(--ink);font-family:var(--mono)}
.ins-page .ip-trends{grid-template-columns:minmax(0,1.56fr) minmax(0,1fr)}
.ins-costs .ip-totals{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border-block:1px solid var(--line);background:var(--wash)}
.ins-costs .ip-totals>div{padding:11px 14px}
.ins-costs .ip-totals>div+div{border-left:1px solid var(--line)}
.ins-costs .ip-totals b{font:700 19px/1.5 var(--mono)}
.ins-costs .ip-totals span,.ip-budget-badges span{background:var(--soft);padding:1px 5px;border-radius:4px;font-size:11px;color:var(--muted);margin-left:6px;white-space:nowrap}
.ins-costs .ip-totals>div:nth-child(3) span{color:var(--green);background:color-mix(in srgb,var(--fasrun-color-success) 8%,var(--surface))}
.ins-costs .ip-totals small:last-child,.ins-costs .ip-executor small,.ins-costs .ip-plot small{color:var(--subtle);font-size:11px}
.ins-costs .ip-plot{overflow-x:auto;padding:16px 12px 35px;font:400 11.5px/1.5 var(--fasrun-font-sans);color:var(--muted)}
.ins-costs .ip-plot i{border-radius:2px;width:8px;height:8px;margin-right:5px;vertical-align:0}
.ins-costs .ip-chart{position:relative;margin:17px 0 0 54px;height:134px;font-family:var(--mono)}
.ins-costs .ip-chart>div:not(:last-child){position:relative;height:50%;border-top:1px dashed var(--line)}
.ins-costs .ip-chart>div:nth-child(3){height:0;border-top-style:solid}
.ins-costs .ip-chart>div>span{position:absolute;right:calc(100% + 8px);top:-9px;color:var(--subtle);white-space:nowrap;font-size:11px}
.ins-costs .ip-chart>div:last-child{position:absolute;inset:0;display:flex;justify-content:space-around}
.ins-costs .ip-chart button{position:relative;height:100%;flex:1;align-items:end}
.ins-costs .ip-chart button[aria-pressed=true]{background:var(--tint)}
.ins-costs .ip-chart button small{position:absolute;top:calc(100% + 7px);font-family:var(--mono);color:var(--muted);white-space:nowrap}
.ins-costs .ip-column{min-height:1px;background:var(--line);width:min(34px,72%);display:flex;flex-direction:column-reverse;border-radius:4px 4px 0 0;overflow:hidden}
.ins-costs .ip-model-panel{display:flex;flex-direction:column}
.ins-costs .ip-model-list{flex:1 1 180px;overflow:auto;display:flex;flex-direction:column;gap:8px;padding:12px;border-top:1px solid var(--line)}
.ins-costs button.ip-model{display:grid;grid-template-columns:1fr;width:100%;height:auto;gap:5px;padding:10px 12px;text-align:left;background:var(--wash)}
.ins-costs button.ip-model[aria-pressed=true]{background:var(--tint);border-color:var(--blue)}
.ins-costs .ip-efficiency{display:grid;grid-template-columns:1fr 1fr;background:var(--wash);padding:10px;border-top:1px solid var(--line)}
.ins-costs .ip-efficiency b{display:inline-flex;align-items:center;gap:4px;font:700 13px/1.5 var(--mono)}
.ins-costs .ip-efficiency>div:first-child b,.ins-costs .ip-work-total small{color:var(--green)}
.ins-costs .ip-efficiency small{font-size:11px}
.ins-costs .ip-work-costs .ip-tools{padding:10px;background:var(--wash)}
.ins-costs .ip-work-costs .ip-tools :is(input,select,button):not(:where(.fr-date-picker *)){font-size:11.5px}
.ins-costs .ip-tools .ip-switch button{padding-inline:9px}
.ins-costs .ip-tools .ip-switch small{font-size:10px;padding:1px 5px}
.ins-costs .ip-switch [aria-pressed=true] small{color:var(--textblue);border-radius:12px;background:var(--tint)}
.ins-costs .ip-work-costs :is(td,th){padding-inline:10px;border:0;border-bottom:1px solid var(--line)}
.ins-costs .ip-work-costs th{height:38px;font-size:11.5px;background:var(--wash)}
.ins-costs .ip-work-costs :is(td,th):first-child{width:28%}
.ins-costs .ip-work-costs td:first-child button{display:flex;justify-content:start;color:var(--textblue)}
.ins-costs .ip-work-costs td:first-child span{max-width:min(26vw,430px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ins-costs .ip-work-costs .ip-empty{min-height:198px;display:grid;align-content:center;justify-items:center;gap:10px;background:var(--wash)}
.ins-costs .ip-work-total{display:grid;grid-template-columns:2fr 1.4fr 1fr auto;padding:12px 5% 12px 10px;gap:8px;background:var(--wash);border-top:1px solid var(--line);font-size:12.5px}
.ins-costs .ip-work-total span{color:var(--muted)}
.ip-budget-drawer{--soft:var(--fasrun-bg-subtle);--muted:var(--fasrun-color-text-muted);--line:var(--fasrun-color-border);--surface:var(--fasrun-color-surface);--ink:var(--fasrun-color-text-primary)}
.ip-budget-badges{display:flex;gap:7px;margin-bottom:6px}
.ip-budget-badges span,.ip-budget-fields b span{display:inline-flex;align-items:center;gap:4px;margin:0;border:1px solid var(--line);padding:2px 7px;border-radius:6px;font-size:11px;font-weight:500;color:var(--muted)}
.ip-budget-badges span:first-child{color:var(--fasrun-color-accent);background:color-mix(in srgb,currentColor 7%,var(--surface))}
.ip-budget-drawer form{display:flex;flex-direction:column;height:100%;width:100%}
.ip-budget-fields{flex:1;overflow:auto;padding:18px;background:var(--soft)}
.ip-budget-fields section{background:var(--surface);border:1px solid var(--line);padding:15px 16px;border-radius:12px;margin-bottom:14px}
.ip-budget-fields b{display:flex;align-items:center;gap:7px;font-size:13px}
.ip-budget-fields b span{margin-left:auto}
.ip-budget-fields b span:not(.ip-tag){color:var(--fasrun-color-success-text);background:var(--fasrun-color-success-bg);border-color:var(--fasrun-color-success-border)}
.ip-budget-fields label{display:grid;gap:6px;margin:12px 0 6px;font-size:12px;font-weight:600}
.ip-budget-fields input{border-radius:8px;padding:6px 10px;height:32px;border:1px solid var(--line);background:var(--surface);color:var(--ink);font:13px var(--fasrun-font-mono)}
.ip-budget-fields input:disabled{color:var(--muted);background:var(--soft)}
.ip-budget-drawer small{font-size:11px;color:var(--muted)}
.ip-budget-drawer footer{display:flex;align-items:center;gap:8px;padding:12px 18px;border-top:1px solid var(--line)}
.ip-budget-drawer footer small{margin-right:auto}
@media(max-width:700px){.ins-costs .ip-tools>.ip-line{width:100%}.ins-costs .ip-work-total{grid-template-columns:1fr 1fr}.ins-costs .ip-chart{margin-left:39px}.ins-costs .ip-chart button small{font-size:9px}.ins-costs .ip-efficiency{grid-template-columns:1fr}.ins-costs .ip-model-list{flex-basis:auto}.ins-costs .ip-totals>div{padding:8px}}
.ins-page .ip-tools{padding:9px 20px;min-height:49px;gap:10px;border-block:1px solid var(--line)}
.ins-activity .ip-live{display:inline-flex;align-items:center;gap:6px;white-space:nowrap;font-size:12px;color:var(--muted)}
.ins-activity .ip-live::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--fasrun-color-success);box-shadow:0 0 0 3px rgb(16 185 129 / 18%)}
.ins-activity .ip-live[data-error=true]{color:var(--fasrun-color-danger)}
.ins-activity .ip-live[data-error=true]::before{background:currentColor;box-shadow:none}
.ins-page .ip-head button.fr-select{width:120px;height:30px;justify-content:space-between}
.ins-activity .ip-tabs-meta{display:inline-flex;align-items:center;gap:8px}
.ins-activity .ip-tabs-meta strong,.ins-activity .ip-tabs .ip-count[data-pending=true]{color:var(--amber);font-weight:600}
.ins-activity .ip-tools{border-top:0}
.ins-activity .ip-tools>.ip-line{flex:1 1 260px;container:activity-filters / inline-size}
.ins-page .ip-search{display:inline-flex;align-items:center;gap:7px;width:250px;max-width:100%;padding:0 7px 0 10px;height:30px;background:var(--soft);border:1px solid var(--fasrun-border-subtle);border-radius:var(--r)}
.ins-page .ip-search input[type=search]{flex:1;width:0;min-width:0;height:100%;padding:0;border:0;background:none}
.ins-page .ip-search kbd{background:var(--surface);border:1px solid var(--line);border-radius:4px;padding:0 4px;font:10px/1.5 var(--fasrun-font-sans)}
.ins-page .ip-search :is(kbd,svg){flex:none}
.ins-activity .ip-work-picker{width:227px}
.ins-activity .ip-repo-picker{width:118px}
.ins-activity .ip-type-picker{width:228px}
.ins-activity .ip-popup{max-width:100%}
.ins-activity .ip-popup>button{font-weight:400;width:100%;justify-content:space-between;box-shadow:none;gap:5px;padding-inline:10px}
.ins-activity .ip-popup>button span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ins-activity .ip-popup>button svg{flex:none}
.ins-activity .ip-popup>button[aria-expanded=true] svg:last-child{transform:rotate(180deg)}
.ins-activity .ip-type-picker>button{font-size:12px;color:var(--fasrun-color-text-muted)}
@container activity-filters (max-width:510px){
  .ins-activity .ip-search,.ins-activity .ip-type-picker{width:100%}
  .ins-activity .ip-work-picker{flex:1 1 135px}
  .ins-activity .ip-repo-picker{flex:1 1 110px}
}
.ins-activity .ip-tools .ip-switch{flex-wrap:nowrap;background:var(--soft);margin-left:auto}
.ins-activity .ip-switch button{white-space:nowrap;gap:5px;font-weight:500}
.ins-activity{--subline:var(--fasrun-border-subtle,var(--line));--mono:var(--fasrun-font-mono,ui-monospace,monospace)}
.ins-activity .ip-audit{color:var(--muted);background:var(--soft);font-size:12px;padding:8px 20px;gap:9px;border-bottom:1px solid var(--subline)}
.ins-activity .ip-audit span{flex:1 1 270px}
.ins-activity .ip-audit a{display:inline-flex;align-items:center;gap:6px;font-weight:500;color:var(--textblue);text-decoration:none;margin-left:auto}
.ins-activity .ip-audit a:hover{text-decoration:underline}
.ins-activity .ip-type-picker>button{font-weight:400;padding-inline:8px;gap:4px;letter-spacing:0}
.ins-activity .ip-type-picker>button[data-filtered=true]{color:var(--textblue);background:var(--tint);border-color:var(--blue)}
.ins-activity .ip-type-picker .ip-menu{padding:7px;width:min(224px,80vw);border-radius:var(--r)}
.ins-activity .ip-type-picker .ip-menu label{border-radius:var(--r);font-size:12px;padding:8px;min-height:34px}
.ins-activity .ip-type-picker .ip-menu label:hover{background:var(--soft)}
.ins-activity .ip-type-picker input{margin:0;width:13px;height:13px;accent-color:var(--blue)}
.ins-activity .ip-type-picker label small{margin-left:auto;font-size:11px}
.ins-activity .ip-type-picker .ip-between{margin-top:5px;padding:6px 2px 0;border-top:1px solid var(--subline)}
.ins-activity .ip-type-picker .ip-between button{height:26px;padding:0 8px;font-size:11.5px;border-radius:var(--r)}
.ins-activity .ip-feed{flex:1 0 245px;display:flex;flex-direction:column;min-height:0}
.ins-activity .ip-feed>*{flex:none}
.ins-activity .ip-feed-scroll{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;scroll-padding-top:36px}
.ins-activity .ip-feed-scroll[data-grouped=true]{padding:14px 16px 16px;scroll-padding-top:48px}
.ins-activity [data-grouped=true] .ip-group{border:1px solid var(--line);border-radius:var(--r);overflow:clip}
.ins-activity [data-grouped=true] .ip-group+.ip-group{margin-top:12px}
.ins-activity :is(.ip-day,.ip-work-head){position:sticky;top:0;z-index:2;border-bottom:1px solid var(--subline);background:var(--soft);min-height:35px;padding:7px 18px;font-size:12px;color:var(--muted);font-weight:600}
.ins-activity .ip-day{background:color-mix(in srgb,var(--soft) 65%,var(--surface))}
.ins-activity .ip-work-head{min-height:44px;padding:10px 15px;font-size:13px;color:var(--ink)}
.ins-activity .ip-work-head small{margin-left:auto}
.ins-activity :is(.ip-kind,.ip-work-key,.ip-repo,.ip-answer){display:inline-flex;align-items:center;gap:3px;color:var(--muted);background:var(--soft);border:1px solid var(--subline);font:400 11.5px/1.45 var(--mono);padding:1px 7px;border-radius:var(--r)}
.ins-activity .ip-kind{background:var(--fasrun-bg-subtle);font-family:inherit;font-weight:500;font-size:11px}
.ins-activity :is(.ip-work-key,.ip-kind[data-kind=部署]){color:var(--textblue);background:var(--tint);border-color:color-mix(in srgb,var(--blue) 18%,var(--surface))}
.ins-activity .ip-kind:is([data-kind=规格],[data-kind=评审]){background:color-mix(in srgb,var(--green) 8%,var(--surface));color:var(--green)}
.ins-activity .ip-answer{font-family:inherit;color:var(--amber);background:var(--orangebg);border-color:color-mix(in srgb,var(--fasrun-color-needs-human) 36%,var(--surface));font-weight:500;white-space:nowrap}
.ins-activity button.ip-event{--row-inset:18px;--dot-size:30px;--dot-top:13px;position:relative;display:flex;align-items:flex-start;width:100%;padding:var(--dot-top) var(--row-inset) 12px;gap:13px;min-height:71px;border-radius:0;border-bottom:1px solid var(--subline);color:var(--fasrun-color-text-muted,var(--muted));--tone:var(--textblue);--accent:var(--tone)}

.ins-activity [data-grouped=true] .ip-event:last-child{border-bottom:0}
.ins-activity .ip-event[data-pending=true]{background:linear-gradient(90deg,var(--orangebg),transparent 26%)}
.ins-activity button.ip-event:enabled:hover{background:var(--soft);color:var(--muted)}
.ins-activity button.ip-event[data-pending=true]:enabled:hover{background:var(--orangebg)}
.ins-activity button.ip-event:is([data-active=true],:focus-visible){background:color-mix(in srgb,var(--tint) 70%,var(--surface));box-shadow:inset 3px 0 var(--blue);outline:0}
.ins-activity button.ip-event[data-pending=true]:is([data-active=true],:focus-visible){background:var(--orangebg)}
.ins-activity button.ip-event:focus-visible{outline:2px solid var(--blue);outline-offset:-2px}
.ins-activity .ip-event:is([data-tone=completed],[data-tone=部署]){--tone:var(--green)}
.ins-activity .ip-event[data-tone=started]{--tone:var(--violet)}
.ins-activity .ip-event[data-tone=failed]{--tone:var(--fasrun-color-danger)}
.ins-activity .ip-event[data-tone=cancelled]{--tone:var(--muted);--accent:var(--line)}
.ins-activity .ip-event[data-tone=question]{--tone:var(--amber)}
.ins-activity .ip-event[data-pending=true]{--accent:var(--fasrun-color-needs-human)}
.ins-activity .ip-event .ip-dot{position:relative;border-radius:50%;width:var(--dot-size);height:var(--dot-size);color:var(--tone);background:color-mix(in srgb,var(--tone) 7%,var(--surface));border-color:color-mix(in srgb,var(--tone) 24%,var(--surface))}
.ins-activity .ip-event[data-pending=true] .ip-dot:after{content:"";position:absolute;right:0;top:0;width:5px;height:5px;background:var(--fasrun-color-needs-human);border-radius:50%;box-shadow:0 0 0 1.5px var(--surface)}
/* Each row paints its own segments so hover backgrounds never cover a neighbour's connector. */
.ins-activity .ip-event+.ip-event::before,
.ins-activity .ip-event[data-last=false]::after{content:"";position:absolute;left:calc(var(--row-inset) + var(--dot-size) / 2 - 1px);width:2px;pointer-events:none;background:var(--line)}
.ins-activity .ip-event+.ip-event::before{top:0;height:var(--dot-top)}
.ins-activity .ip-event[data-last=false]::after{top:calc(var(--dot-top) + var(--dot-size));bottom:-1px}
.ins-activity .ip-description{flex:1;display:flex;flex-direction:column;align-items:flex-start;gap:5px}
.ins-activity .ip-headline b{color:var(--ink);font-weight:600}
.ins-activity .ip-run{font-family:var(--mono)}
.ins-activity .ip-quote{padding:6px 10px;font-size:12.5px;line-height:1.45;border-radius:var(--r);border:1px solid var(--subline);border-left:3px solid var(--accent);background:var(--soft);color:var(--ink);max-width:100%;white-space:pre-wrap}
.ins-activity [data-tone=failed] .ip-quote{border-color:color-mix(in srgb,var(--tone) 30%,var(--surface));border-left-color:var(--tone);background:color-mix(in srgb,var(--tone) 4%,var(--surface));color:var(--tone)}
.ins-activity .ip-event-meta{flex-wrap:nowrap;color:var(--textblue);font:400 12px/1.5 var(--mono);max-width:100%}
.ins-activity .ip-event-meta .ip-kind{flex:none;font-family:var(--fasrun-font-sans)}
.ins-activity .ip-event-meta :is(.ip-event-work,.ip-repo){display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ins-activity .ip-event-meta .ip-repo{flex:none;max-width:35%}
.ins-activity .ip-event-end{display:flex;align-items:center;gap:10px;color:var(--muted);padding-top:2px;font:400 12px/1.5 var(--mono);flex:none}
.ins-activity .ip-event-end .ip-answer{font-family:var(--fasrun-font-sans);padding:3px 8px}
.ins-activity .ip-event:hover .ip-event-end{color:var(--textblue)}
.ins-activity .ip-feed-footer{background:var(--soft);border-top:1px solid var(--subline);border-radius:0 0 var(--r) var(--r);font-size:12px;min-height:39px;padding:8px 18px;color:var(--muted)}
.ins-activity .ip-feed-footer button{color:var(--textblue)}
.ins-activity .ip-keys{display:flex;align-items:center;gap:4px;font-size:11px}
.ins-activity .ip-keys kbd{font:11px/1.15 var(--mono);border:1px solid var(--line);background:var(--surface);padding:0 4px;border-radius:4px}
.ins-activity .ip-keys kbd:nth-child(n+3){margin-left:6px}
@media(max-width:700px){
.ins-activity .ip-keys{display:none}
.ins-activity .ip-feed{flex-basis:410px}
.ins-activity .ip-feed-scroll[data-grouped=true]{padding:8px;scroll-padding-top:110px}
.ins-activity .ip-event-end{flex-direction:column;gap:5px;align-items:flex-end}
.ins-activity .ip-event-end>svg{display:none}
.ins-activity .ip-event-meta{gap:4px}
.ins-activity .ip-event-end .ip-answer{padding:2px 4px}
.ins-activity .ip-audit{padding:9px}
.ins-activity .ip-audit span{flex-basis:190px}
}
@media(max-width:1080px){.ins-page .ip-pair.ip-trends{grid-template-columns:minmax(0,1fr)}.ins-page:is(.ins-costs,.ins-activity)>.ip-head{flex-wrap:wrap;gap:0;padding-inline:12px}.ins-page .ip-tabs+.ip-actions{padding-block:8px;flex-shrink:1;gap:8px}.ins-page .ip-tools{padding-inline:12px}.ins-costs .ip-overview{grid-template-columns:1fr}}
@media(max-width:700px){.ins-activity button.ip-event{gap:6px;--row-inset:10px}.ins-page .ip-totals{grid-template-columns:1fr 1fr}.ins-page .ip-tabs button{font-size:12px;padding-inline:6px}}
`;
