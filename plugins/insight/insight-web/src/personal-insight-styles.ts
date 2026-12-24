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
.ins-activity [data-fasrun-page-actions]{--fasrun-page-action-radius:8px;--fasrun-page-action-fg:var(--ink)}
.ins-activity .ip-live{display:inline-flex;align-items:center;gap:6px;white-space:nowrap;height:var(--fasrun-page-action-height,30px);padding:0 11px;border-radius:9px;border:1px solid var(--line);background:var(--surface);box-shadow:var(--fasrun-shadow-sm);font-size:12px;font-weight:500;color:var(--fasrun-color-text-muted)}
.ins-activity .ip-live::before{content:"";width:7px;height:7px;border-radius:50%;background:#10b981;box-shadow:0 0 0 3px rgb(16 185 129 / 18%)}
.ins-activity .ip-live[data-error=true]{color:var(--fasrun-color-danger)}
.ins-activity .ip-live[data-error=true]::before{background:currentColor;box-shadow:none}
.ins-activity .ip-head button.fr-select{width:104px;justify-content:space-between}
.ins-activity .ip-head button:not(.fr-select){min-width:70px;--fasrun-page-action-shadow:var(--fasrun-shadow-sm)}
.ins-activity .ip-head button:not(.fr-select) svg{transform:scaleX(-1)}
.ins-activity .ip-tabs{border-bottom:1px solid var(--line);column-gap:16px}
.ins-activity .ip-tabs .ip-line{gap:4px;margin-bottom:-1px}
.ins-activity .ip-tabs button{font-size:13.5px;height:40px;border:0;border-bottom:2px solid transparent;background:none;box-shadow:none;color:var(--muted);border-radius:0;padding:8px 13px 11px;gap:7px;white-space:nowrap}
.ins-activity .ip-tabs button:enabled:hover{background:none;color:var(--ink)}
.ins-activity .ip-tabs [aria-pressed=true]{font-weight:600;color:var(--blue);border-color:var(--blue)}
.ins-activity .ip-count{padding:0 7px;border-radius:999px;font:600 11px/1.65 var(--fasrun-font-sans);background:var(--fasrun-bg-subtle);color:var(--muted)}
.ins-activity [aria-pressed=true] .ip-count{background:var(--tint);color:var(--blue)}
.ins-activity .ip-tabs-meta{display:inline-flex;align-items:center;gap:8px;padding-bottom:8px}
.ins-activity .ip-tabs .ip-count[data-pending=true]{background:#ffedd5;color:#c2410c}
.ins-activity .ip-tabs-meta strong{color:#c2410c;font-weight:600}
[data-theme=dark] .ins-activity .ip-tabs .ip-count[data-pending=true]{background:var(--fasrun-color-warning-bg);color:var(--amber)}
[data-theme=dark] .ins-activity .ip-tabs-meta strong{color:var(--amber)}
.ins-activity .ip-tools{background:none;border-top:0;min-height:57px;padding:12px 16px;gap:10px}
.ins-activity .ip-tools>.ip-line{flex:1 1 260px;container:activity-filters / inline-size}
.ins-activity .ip-search{display:inline-flex;align-items:center;gap:7px;width:250px;max-width:100%;padding:0 7px 0 10px;height:32px;background:var(--soft);border:1px solid var(--fasrun-border-subtle);border-radius:8px}
.ins-activity .ip-search input[type=search]{flex:1;width:0;min-width:0;height:100%;padding:0;border:0;background:none}
.ins-activity .ip-search kbd{background:var(--surface);border:1px solid var(--line);border-radius:4px;padding:0 4px;font:10px/1.5 var(--fasrun-font-sans)}
.ins-activity .ip-search :is(kbd,svg){flex:none}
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
.ins-page.ins-activity{display:flex;flex-direction:column;height:100%;--subline:var(--fasrun-border-subtle,var(--line));--mono:var(--fasrun-font-mono,ui-monospace,monospace)}
.ins-activity> :not(.ip-feed){flex-shrink:0}
.ins-activity .ip-audit{border:1px solid color-mix(in srgb,var(--blue) 22%,var(--surface));background:var(--tint);border-radius:12px;color:var(--textblue);font-size:12px;padding:11px 15px;gap:9px}
.ins-activity .ip-audit span{flex:1 1 270px}
.ins-activity .ip-audit a{display:inline-flex;align-items:center;gap:6px;background:var(--surface);padding:3px 9px;border:1px solid color-mix(in srgb,var(--blue) 30%,var(--surface));border-radius:6px;font-size:11.5px;font-weight:500;color:inherit;text-decoration:none;margin-left:auto}
.ins-activity .ip-audit a:hover{text-decoration:underline}
.ins-activity .ip-type-picker>button{font-weight:400;padding-inline:8px;gap:4px;letter-spacing:0}
.ins-activity .ip-type-picker>button[data-filtered=true]{color:var(--textblue);background:var(--tint);border-color:var(--blue)}
.ins-activity .ip-type-picker .ip-menu{padding:7px;width:min(224px,80vw);border-radius:11px}
.ins-activity .ip-type-picker .ip-menu label{border-radius:7px;font-size:12px;padding:8px;min-height:34px}
.ins-activity .ip-type-picker .ip-menu label:hover{background:var(--soft)}
.ins-activity .ip-type-picker input{margin:0;width:13px;height:13px;accent-color:var(--blue)}
.ins-activity .ip-type-picker label small{margin-left:auto;font-size:11px}
.ins-activity .ip-type-picker .ip-between{margin-top:5px;padding:6px 2px 0;border-top:1px solid var(--subline)}
.ins-activity .ip-type-picker .ip-between button{height:26px;padding:0 8px;font-size:11.5px;border-radius:6px}
.ins-activity .ip-feed{flex:1 0 245px;display:flex;flex-direction:column;min-height:0}
.ins-activity .ip-feed>*{flex:none}
.ins-activity .ip-feed-scroll{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;scroll-padding-top:36px}
.ins-activity .ip-feed-scroll[data-grouped=true]{padding:14px 16px 16px;scroll-padding-top:48px}
.ins-activity [data-grouped=true] .ip-group{border:1px solid var(--line);border-radius:12px;overflow:clip}
.ins-activity [data-grouped=true] .ip-group+.ip-group{margin-top:12px}
.ins-activity :is(.ip-day,.ip-work-head){position:sticky;top:0;z-index:2;border-bottom:1px solid var(--subline);background:var(--soft);min-height:35px;padding:7px 18px;font-size:12px;color:var(--muted);font-weight:600}
.ins-activity .ip-day{background:color-mix(in srgb,var(--soft) 65%,var(--surface))}
.ins-activity .ip-work-head{min-height:44px;padding:10px 15px;font-size:13px;color:var(--ink)}
.ins-activity .ip-work-head small{margin-left:auto}
.ins-activity :is(.ip-kind,.ip-work-key,.ip-repo,.ip-answer){display:inline-flex;align-items:center;gap:3px;color:var(--muted);background:var(--soft);border:1px solid var(--subline);font:400 11.5px/1.45 var(--mono);padding:1px 7px;border-radius:6px}
.ins-activity .ip-kind{background:var(--fasrun-bg-subtle);font-family:inherit;font-weight:500;font-size:11px}
.ins-activity :is(.ip-work-key,.ip-kind[data-kind=部署]){color:var(--textblue);background:var(--tint);border-color:color-mix(in srgb,var(--blue) 18%,var(--surface))}
.ins-activity .ip-kind:is([data-kind=规格],[data-kind=评审]){background:color-mix(in srgb,var(--green) 8%,var(--surface));color:var(--green)}
.ins-activity .ip-answer{font-family:inherit;color:var(--amber);background:var(--orangebg);border-color:color-mix(in srgb,#f97316 36%,var(--surface));font-weight:500;white-space:nowrap}
.ins-activity button.ip-event{position:relative;display:flex;align-items:flex-start;width:100%;padding:12px 18px;gap:13px;min-height:71px;border-radius:0;border-bottom:1px solid var(--subline);color:var(--fasrun-color-text-muted,var(--muted));--tone:var(--textblue);--accent:var(--tone)}

.ins-activity [data-grouped=true] .ip-event:last-child{border-bottom:0}
.ins-activity .ip-event[data-pending=true]{background:linear-gradient(90deg,var(--orangebg),transparent 26%)}
.ins-activity button.ip-event:enabled:hover{background:var(--soft);color:var(--muted)}
.ins-activity button.ip-event[data-pending=true]:enabled:hover{background:var(--orangebg)}
.ins-activity button.ip-event:is([data-active=true],:focus-visible){background:color-mix(in srgb,var(--tint) 70%,var(--surface));box-shadow:inset 3px 0 var(--blue);outline:0}
.ins-activity button.ip-event[data-pending=true]:is([data-active=true],:focus-visible){background:var(--orangebg)}
.ins-activity button.ip-event:focus-visible{outline:2px solid var(--blue);outline-offset:-2px}
.ins-activity .ip-event:is([data-tone=completed],[data-tone=部署]){--tone:var(--green)}
.ins-activity .ip-event[data-tone=started]{--tone:var(--violet)}
.ins-activity .ip-event[data-tone=failed]{--tone:var(--fasrun-color-danger,#dc2626)}
.ins-activity .ip-event[data-tone=cancelled]{--tone:var(--muted);--accent:var(--line)}
.ins-activity .ip-event[data-tone=question]{--tone:var(--amber)}
.ins-activity .ip-event[data-pending=true]{--accent:#f97316}
.ins-activity .ip-event .ip-dot{position:relative;border-radius:50%;width:30px;height:30px;margin-top:1px;color:var(--tone);background:color-mix(in srgb,var(--tone) 7%,var(--surface));border-color:color-mix(in srgb,var(--tone) 24%,var(--surface))}
.ins-activity .ip-event[data-pending=true] .ip-dot:after{content:"";position:absolute;right:0;top:0;width:5px;height:5px;background:#f97316;border-radius:50%;box-shadow:0 0 0 1.5px var(--surface)}
.ins-activity .ip-event[data-last=false]:before{content:"";position:absolute;top:46px;bottom:3px;left:32px;background:var(--subline);width:2px}
.ins-activity .ip-description{flex:1;display:flex;flex-direction:column;align-items:flex-start;gap:5px}
.ins-activity .ip-headline b{color:var(--ink);font-weight:600}
.ins-activity .ip-run{font-family:var(--mono)}
.ins-activity .ip-quote{padding:6px 10px;font-size:12.5px;line-height:1.45;border-radius:6px;border:1px solid var(--subline);border-left:3px solid var(--accent);background:var(--soft);color:var(--ink);max-width:100%;white-space:pre-wrap}
.ins-activity [data-tone=failed] .ip-quote{border-color:color-mix(in srgb,var(--tone) 30%,var(--surface));border-left-color:var(--tone);background:color-mix(in srgb,var(--tone) 4%,var(--surface));color:var(--tone)}
.ins-activity .ip-event-meta{color:var(--textblue);font:400 12px/1.5 var(--mono);max-width:100%}
.ins-activity .ip-event-meta .ip-kind{font-family:var(--fasrun-font-sans)}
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
@media(max-width:1080px){.ins-page .ip-pair.ip-trends{grid-template-columns:minmax(0,1fr)}.ins-page .ip-overview{margin-top:0}}
@media(max-width:700px){.ins-activity button.ip-event{gap:6px;padding-inline:10px}.ins-page .ip-event[data-last=false]:before{left:24px}.ins-page .ip-totals{grid-template-columns:1fr 1fr}.ins-page .ip-tabs button{font-size:12px;padding-inline:6px}.ins-page .ip-period select{width:160px}}
`;
