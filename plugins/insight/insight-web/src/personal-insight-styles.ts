// Scoped to the three report slots. The portal already supplies the outer gutters.
export const insightStyles = `
.ins-page{--ink:var(--fasrun-color-text-primary);--muted:#526680;--line:#dfe7f2;--soft:#f7f9fc;--surface:var(--fasrun-color-surface);--blue:var(--fasrun-brand-500,#2563eb);--textblue:#1d4ed8;--tint:#eff6ff;--amber:#b45309;--violet:#6d28d9;--green:#047857;--orangebg:#fffaf4;--r:16px;width:100%;min-width:0;display:grid;grid-template-columns:minmax(0,1fr);align-content:start;gap:16px;font:400 13.5px/1.5 var(--fasrun-font-sans,system-ui);color:var(--ink);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
[data-theme=dark] .ins-page{--muted:#b1bfd4;--soft:var(--fasrun-color-surface-elevated);--line:var(--fasrun-color-border);--tint:#1a3051;--textblue:#91baff;--amber:#ffd18d;--green:#6ee7b7;--violet:#c4b5fd;--orangebg:#382613}
.ins-page.ins-costs{--r:14px}
.ins-page.ins-activity{--r:15px;gap:14px}
.ins-page *{box-sizing:border-box;min-width:0}
.ins-page :is(.ip-line,.ip-between,.ip-head,.ip-switch){display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ins-page :is(.ip-head,.ip-between){justify-content:space-between}
.ins-page .ip-head{min-height:46px;gap:16px}
.ins-page .ip-head>.ip-line:first-child{gap:13px;flex-wrap:nowrap}
.ins-page .ip-badge,.ins-page .ip-dot{width:40px;height:40px;flex:none;border:1px solid var(--line);background:var(--tint);color:var(--textblue);display:inline-grid;place-items:center;border-radius:11px}
.ins-page[data-testid] .ip-head>.ip-line h1{font-size:20px!important;line-height:1.25;margin:0 0 3px;font-weight:700;letter-spacing:-.02em;color:var(--ink)}
.ins-page.ins-costs .ip-head{min-height:44px}
.ins-page.ins-costs[data-testid] .ip-head>.ip-line h1{font-size:19px!important}
.ins-page.ins-costs .ip-badge{width:38px;height:38px;background:var(--surface);color:var(--ink)}
.ins-page .ip-sub,.ins-page small,.ins-page .ip-empty{font-size:12px;font-weight:400;line-height:1.5;color:var(--muted)}
.ins-page h2,.ins-page h3{font-size:15px;font-weight:700;color:var(--ink);line-height:1.5;margin:0}
.ins-page.ins-costs h3{font-size:14px}
.ins-page :where(input:not([type=checkbox]),select,textarea,button){border-radius:8px;font-family:inherit;font-size:12.5px;font-weight:500;line-height:1.5;max-width:100%;padding:0 11px;color:var(--ink);background:var(--surface);border:1px solid var(--line);height:32px}
.ins-page button{display:inline-flex;justify-content:center;align-items:center;gap:6px;cursor:pointer;box-shadow:0 1px 2px #0f172a08}
.ins-page button:disabled{opacity:.62;cursor:not-allowed}
.ins-page button:not(:disabled):hover{background:var(--tint);color:var(--textblue)}
.ins-page button:focus-visible,.ins-page summary:focus-visible{outline:2px solid var(--blue);outline-offset:1px}
.ins-page button.ip-bare{background:none;border:0;box-shadow:none;padding:0;height:auto;color:inherit;font:inherit;text-align:left}
.ins-page .ip-switch{background:var(--fasrun-color-surface-elevated);padding:2px;border-radius:9px;border:1px solid var(--line);gap:1px}
.ins-page .ip-switch button{height:26px;padding:0 10px;color:var(--muted);background:transparent;border:0;box-shadow:none;font-size:12px;border-radius:6px}
.ins-page .ip-switch [aria-pressed=true]{background:var(--surface);color:var(--ink);font-weight:600;box-shadow:0 1px 3px #0f172a0e}
.ins-page .ip-tag{display:inline-flex;align-items:center;gap:4px;font:500 11.5px/1.45 system-ui;padding:2px 7px;border-radius:6px;color:var(--muted);background:var(--soft);border:1px solid var(--line);vertical-align:middle}
.ins-page .ip-box{background:var(--surface);border:1px solid var(--line);border-radius:var(--r);box-shadow:0 1px 2px #0f172a09}
.ins-page .ip-pad{padding:18px 20px}
.ins-page .ip-trio,.ins-page .ip-pair{display:grid;gap:14px;grid-template-columns:repeat(3,minmax(0,1fr))}
.ins-page .ip-pair{gap:16px;grid-template-columns:repeat(2,minmax(0,1fr))}
.ins-page .ip-number{font-size:28px;line-height:1.25;font-weight:700;letter-spacing:-.025em}
.ins-page .ip-scroll{overflow:auto}
.ins-page table{border-collapse:collapse;width:100%;font:inherit;font-size:12.5px;text-align:left;color:var(--ink);white-space:nowrap}
.ins-page :is(td,th){border:0;border-top:1px solid var(--line);padding:0 16px;height:47px;text-align:left}
.ins-page th{height:39px;font-size:12px;font-weight:500;color:var(--muted);background:var(--soft)}
.ins-page .ip-meter{flex:1;display:block;min-width:48px;height:7px;border-radius:8px;background:var(--fasrun-color-surface-elevated);overflow:hidden}
.ins-page .ip-meter i{display:block;height:100%;background:var(--blue);border-radius:inherit}
.ins-page .ip-empty{padding:36px 12px;text-align:center}
.ins-page .ip-stack{display:grid;align-content:start;gap:12px}
.ins-page .ip-drawer{color:var(--ink);background:var(--soft);width:min(680px,100vw);height:100dvh;max-height:100dvh;max-width:100vw;border:0;inset:0 0 0 auto;padding:0;margin:0;box-shadow:-6px 0 40px #0f172a29}
.ins-page.ins-activity .ip-drawer{width:min(660px,100vw)}
.ins-page .ip-drawer>.ip-between{position:sticky;top:0;background:var(--surface);padding:18px 22px;border-bottom:1px solid var(--line);z-index:2;flex-wrap:nowrap}
.ins-page .ip-drawer h2{font-size:17px}
.ins-page .ip-drawer .fr-drawer-close{width:32px;flex:none;border:0;box-shadow:none;padding:0}
.ins-page .ip-drawer section{display:grid;gap:14px;padding:18px 22px}
.ins-page .ip-drawer textarea{height:100px;width:100%;padding:10px}
.ins-page summary{cursor:pointer}
.ins-page .ip-link{color:var(--textblue);font-weight:600}
.ins-page .ip-popup{position:relative}
.ins-page .ip-menu{position:absolute;top:calc(100% + 6px);left:0;width:min(280px,80vw);z-index:5;max-height:330px;overflow:auto;background:var(--surface);border:1px solid var(--line);padding:12px;border-radius:12px;box-shadow:0 8px 30px #0f172a20}
.ins-page .ip-menu label{display:flex;align-items:center;gap:7px;padding:6px;cursor:pointer}
.ins-page .ip-bars{display:flex;align-items:stretch;gap:6px;height:198px;margin-top:15px;border-bottom:1px solid var(--line)}
.ins-page .ip-bars button{flex:1;display:flex;flex-direction:column;justify-content:flex-end;height:100%;gap:5px}
.ins-page .ip-bars button[aria-pressed=true]{background:var(--tint)}
.ins-page .ip-bars i{display:block;background:var(--blue);width:min(36px,72%);border-radius:6px 6px 0 0}
@media(max-width:1080px){.ins-page .ip-trio{grid-template-columns:1fr 1fr}.ins-page .ip-pair{grid-template-columns:1fr}}
@media(max-width:700px){.ins-page .ip-trio{grid-template-columns:1fr}.ins-page .ip-pad{padding:14px}.ins-page .ip-menu{position:fixed;top:30%;left:10vw}.ins-page .ip-bars small{font-size:10px}}
.ins-page .ip-period{display:flex;align-items:center;border:1px solid var(--line);background:var(--surface);border-radius:9px;overflow:hidden}
.ins-page .ip-period :is(button,select){height:34px;border:0;box-shadow:none;border-radius:0}
.ins-page .ip-period select{text-align:center;width:230px;border-inline:1px solid var(--line)}
.ins-page .ip-period button{width:32px}
.ins-analytics .ip-head>div:last-child>button{height:36px;width:72px}
.ins-page .ip-scope{padding:10px 14px;min-height:56px}
.ins-page .ip-scope .ip-switch button{height:28px}
.ins-page .ip-scope .ip-popup>button{width:208px;justify-content:space-between}
.ins-page button.ip-stat{position:relative;flex-direction:column;align-items:flex-start;text-align:left;min-height:126.5px;height:auto;gap:6px;padding:16px 18px;border-radius:16px}
.ins-page .ip-stat .ip-dot{width:26px;height:26px;border-radius:7px}
.ins-page .ip-stat .ip-tag{position:absolute;right:14px;top:15px;color:var(--amber);background:var(--orangebg)}
.ins-page .ip-stat:nth-child(3) .ip-dot,.ins-page .ip-stat:nth-child(5) .ip-dot{color:var(--amber);background:var(--orangebg)}
.ins-page .ip-stat:nth-child(4) .ip-dot{color:var(--green)}
.ins-page .ip-stat small strong{font-weight:600;font-size:13px}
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
.ins-analytics .ip-pair:has(.ip-bars){min-height:380.75px}
.ins-analytics .ip-pair:has(.ip-bars) .ip-stack{align-content:space-between}
.ins-analytics .ip-pair:has(.ip-bars) .ip-meter{height:10px}
.ins-analytics .ip-bars{height:260px}
.ins-page .ip-overview{margin-top:17px}
.ins-costs .ip-overview .ip-subscription{border-color:color-mix(in srgb,var(--violet) 30%,var(--line));box-shadow:inset 0 2px var(--violet)}
.ins-costs .ip-overview .ip-subscription button{color:var(--textblue);background:var(--soft)}
.ins-costs .ip-overview .ip-stack>.ip-meter i{background:var(--green)}
.ins-costs .ip-trends>section:first-child>.ip-pad{padding:13px 18px}
.ins-costs .ip-model{background:var(--soft)}
.ins-costs .ip-totals>div+div{border-left:1px solid var(--line);padding-left:12px}
.ins-costs .ip-totals h2{font:700 18px/1.25 var(--fasrun-font-mono,monospace)}
.ins-costs .ip-head .ip-switch button{min-width:121px}
.ins-costs .ip-model .ip-meter{height:6px}

.ins-page .ip-overview>section{min-height:231px;padding:16px 18px;gap:10px}
.ins-page .ip-overview button.ip-line{width:100%}
.ins-page .ip-subscription .ip-number,.ins-page .ip-subscription .ip-tag{color:var(--violet)}
.ins-page .ip-trends{grid-template-columns:minmax(0,1.55fr) minmax(0,1fr);gap:14px;min-height:398.5px}
.ins-page .ip-totals{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));padding:12px 18px;border-block:1px solid var(--line);background:var(--soft);gap:8px}
.ins-page .ip-column{width:min(34px,85%);display:flex;flex-direction:column-reverse;border-radius:5px 5px 0 0;overflow:hidden}
.ins-page button.ip-model{display:grid;grid-template-columns:1fr;width:100%;height:auto;gap:5px;padding:10px 12px;text-align:left}
.ins-page button.ip-model[aria-pressed=true]{background:var(--tint);border-color:var(--blue)}
.ins-page .ip-tools{background:var(--soft);padding:10px 18px;border-block:1px solid var(--line)}
.ins-page .ip-live{color:var(--green);background:var(--soft);padding:4px 10px;border-radius:20px}
.ins-page .ip-tabs{border-bottom:1px solid var(--line)}
.ins-page .ip-tabs .ip-line{gap:4px}
.ins-page .ip-tabs button{font-size:13.5px;height:40px;border:0;border-bottom:2px solid transparent;background:none;box-shadow:none;color:var(--muted);border-radius:0;padding:8px 13px 11px;gap:7px}
.ins-page .ip-tabs [aria-pressed=true]{font-weight:600;color:var(--textblue);border-color:var(--blue)}
.ins-activity .ip-tools{background:none;border-top:0;min-height:57px;padding:12px 16px}
.ins-activity .ip-tools input[type=search]{width:220px}
.ins-page .ip-day{min-height:35px;border-bottom:1px solid var(--line);background:var(--soft);padding:6px 18px;font-size:12px;color:var(--muted)}
.ins-page .ip-event{position:relative;display:flex;align-items:center;padding:10px 18px;gap:14px;min-height:71px;border-bottom:1px solid var(--line)}
.ins-page .ip-event:hover{background:var(--soft)}
.ins-page button.ip-event-main{flex:1;justify-content:flex-start;gap:12px;align-items:flex-start}
.ins-page .ip-event .ip-dot{border-radius:50%;width:30px;height:30px;z-index:1}
.ins-page .ip-event[data-last=false]:before{content:"";position:absolute;top:28px;bottom:-26px;left:32px;background:var(--line);width:2px}
.ins-page .ip-description{display:grid;gap:5px}
.ins-page button.ip-answer{color:var(--amber);background:var(--orangebg);border-radius:18px;height:26px}
@media(max-width:1080px){.ins-page .ip-pair.ip-trends{grid-template-columns:minmax(0,1fr)}.ins-page .ip-overview{margin-top:0}}
@media(max-width:700px){.ins-page .ip-event{gap:6px;padding-inline:10px}.ins-page .ip-event[data-last=false]:before{left:24px}.ins-page .ip-totals{grid-template-columns:1fr 1fr}.ins-page .ip-tabs button{font-size:12px;padding-inline:6px}.ins-page .ip-period select{width:160px}}
`;
