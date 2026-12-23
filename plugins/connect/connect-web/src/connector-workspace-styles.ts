// Only the connectors route owns this density and drawer width. Open Access keeps the shared defaults.
export const workspaceStyles = `
.c9-connectors {font-variant-numeric:tabular-nums;--cx-line:1px solid var(--fasrun-border-subtle);--cx-border:1px solid var(--fasrun-border-default);--cx-muted:var(--fasrun-color-text-muted);--cx-fill:var(--fasrun-bg-subtle);--cx-ink:var(--fasrun-color-text-secondary);
  --cx-caption:var(--cx-muted);--cx-faint:var(--cx-muted);--cx-label:var(--cx-ink);
  --cx-outline:var(--fasrun-border-default);--cx-hover:var(--fasrun-border-strong);--cx-hover-shadow:var(--fasrun-shadow-sm);
  --cx-warn:var(--fasrun-color-warning);--cx-amber:var(--cx-warn);--cx-warm:var(--fasrun-color-warning-bg);
  --cx-warn-border:color-mix(in srgb,var(--cx-warn) 45%,var(--fasrun-bg-surface));
  --cx-success:var(--fasrun-color-success);--cx-accent:var(--fasrun-brand-500);--cx-soft:var(--fasrun-brand-50);
  --cx-accent-line:var(--fasrun-border-default);--cx-pale:var(--fasrun-bg-canvas);
}
[data-theme='light'] .c9-connectors {
  --cx-caption:#64748b;--cx-faint:#94a3b8;--cx-label:#475569;--cx-outline:#e2e8f0;
  --cx-hover:#cbd5e1;--cx-hover-shadow:0 2px 6px rgb(15 23 42/.05),0 1px 2px rgb(15 23 42/.03);
  --cx-warn:#b45309;--cx-amber:#f59e0b;--cx-warm:#fffdf7;--cx-warn-border:#fde68a;
  --cx-success:#047857;--cx-accent:#2563eb;--cx-soft:#f0f6ff;--cx-accent-line:#dbeafe;--cx-pale:#f8fafc;
}
.c9-connectors [hidden]{display:none!important}
.c9-connectors .page-title-group .page-icon-badge{margin-top:0;border-color:var(--cx-outline);color:var(--cx-accent)}
.c9-connectors .page-header{align-items:center;gap:16px;margin-bottom:18px}
.c9-connectors .page-title-group{align-items:center;gap:13px;flex:auto}
.c9-connectors .page-title-group>div h1.page-title{font-size:20px!important}
.c9-connectors .page-subtitle{margin-top:2px;font-size:13px;line-height:1.5;color:var(--cx-caption)}
.c9-connectors .kpi-grid{margin-bottom:18px;grid-template-columns:repeat(5,minmax(0,1fr))}
.c9-connectors .kpi-card{border-radius:12px;min-height:108px;padding:14px 16px;gap:0;transition:border-color .15s,box-shadow .15s,transform .15s;color:var(--cx-caption);font-size:12px;line-height:1.5;border-color:var(--cx-outline)}
.c9-connectors .kpi-label{font-size:12.5px;font-weight:500;color:var(--cx-label)}
.c9-connectors .kpi-value-row{gap:6px;margin:7px 0 5px}
.c9-connectors .kpi-number{font-size:25px;font-weight:700;line-height:1.1;letter-spacing:-.03em;color:var(--fasrun-color-text-primary)}
.c9-connectors .kpi-top svg,.c9-connectors .cx-denominator,.c9-connectors .kpi-number.cx-zero{color:var(--cx-faint)}
.c9-connectors .cx-denominator{font-size:13px}
.c9-connectors .kpi-card.cx-alert{background:linear-gradient(var(--cx-warm),var(--fasrun-bg-surface));border-color:var(--cx-warn-border)}
.c9-connectors button.cx-alert .kpi-top svg{color:var(--cx-amber)}
.c9-connectors button.cx-alert .cx-between,.c9-connectors .degraded .cx-scope span{color:var(--cx-warn);font-weight:500}
.c9-connectors div.cx-alert .kpi-number{color:var(--cx-warn)}
.c9-connectors .cx-good .kpi-number,.c9-connectors .cx-good svg,.c9-connectors .kpi-card:last-child svg,.cx-head svg:first-child:not(button svg){color:var(--cx-success)}
.c9-connectors button.kpi-card:hover{border-color:var(--cx-accent-line);box-shadow:var(--cx-hover-shadow);transform:translateY(-1px)}
.c9-connectors .kpi-card .cx-between{gap:3px}
.cx-between,.cx-flex,.cx-tags,.cx-actions,.cx-identity,.cx-pages,.cx-tabs{display:flex;align-items:center;gap:10px;min-width:0}
.cx-between,.cx-flex,.cx-tags{flex-wrap:wrap}
.cx-between{justify-content:space-between}
.cx-head{padding:16px 20px 14px;border-bottom:var(--cx-line);gap:16px;color:var(--cx-muted);font-size:12px}
.cx-head h2{font-size:15px;margin:0 0 3px;color:var(--fasrun-color-text-primary)}
.cx-head>div:first-child .cx-flex{flex-wrap:nowrap;gap:6px}
.cx-toolbar,.cx-pages,.cx-batch{padding:12px 20px;border-bottom:var(--cx-line);background:var(--fasrun-bg-canvas);font-size:12px;color:var(--cx-caption)}
.c9-connectors .cx-toolbar .workspace-header{display:contents}
.cx-toolbar .workspace-toolbar{width:auto;flex:1;min-width:min(100%,300px)}
.c9-connectors .cx-toolbar .filter-pills{background:var(--cx-fill);gap:3px;padding:2px;border-radius:999px}
.c9-connectors .cx-toolbar .filter-pill{display:flex;align-items:center;gap:4px;background:none;border:0;height:25px;padding:4px 10px;font-size:12px;line-height:17px;color:var(--cx-label)}
.c9-connectors .cx-toolbar .filter-pill:hover{color:var(--fasrun-color-text-primary)}
.c9-connectors .cx-toolbar .filter-pill.active{background:var(--fasrun-color-text-primary);color:var(--fasrun-bg-surface)}
.cx-toolbar .filter-pill .tab-count{background:transparent;color:inherit;padding:0;min-width:0;height:auto;font:inherit;font-size:11px;font-variant-numeric:tabular-nums;opacity:.78}
.cx-head .segmented-tabs{border:var(--cx-border);background:var(--fasrun-bg-surface);padding:2px;width:auto}
.cx-head .tab-btn.active{background:var(--fasrun-brand-50);color:var(--fasrun-brand-700);box-shadow:none}
.c9-connectors .fr-select-list[role=listbox]{scrollbar-width:none}
.c9-connectors .fr-select-list[role=listbox]::-webkit-scrollbar{display:none}
.cx-toolbar button.fr-select[role=combobox]{flex:none;width:142px;min-width:142px;height:32px;font-size:12.5px}
.cx-pages button.fr-select[role=combobox]{height:30px;width:105px;font-size:12px;padding-inline:7px}
.c9-connectors .mapping-heading button.fr-select{width:min(180px,100%)}
.c9-connectors .c9-body .form-group>button.fr-select{width:100%}
.c9-connectors .cx-toolbar .search-box{width:min(300px,100%)}
.c9-connectors .cx-toolbar .search-box .field-input.search-input{height:32px;width:100%;font-size:12.5px;padding:0 46px 0 32px;background:var(--fasrun-bg-surface)}
.c9-connectors .cx-toolbar .search-box .field-input.search-input:not(:focus){border-color:var(--cx-outline)}
.c9-connectors .cx-toolbar .search-box>svg{color:var(--cx-faint)}
.cx-toolbar .kbd-hint{position:absolute;right:7px;top:50%;transform:translateY(-50%);font:inherit;font-size:11px;line-height:17px;color:var(--cx-faint);background:var(--cx-pale);border:1px solid var(--cx-outline);border-radius:5px;padding:0 5px;pointer-events:none}
.c9-connectors .cx-pages .btn{height:30px}
.cx-pages .cx-jump{display:inline-flex;align-items:center;gap:8px;white-space:nowrap;color:var(--cx-caption)}
.c9-connectors .cx-pages .cx-jump input.field-input{width:48px;height:30px;text-align:center;border-radius:8px;border:1px solid var(--cx-outline);color:var(--fasrun-color-text-primary);background:var(--fasrun-bg-surface);font-size:12px;padding:0 6px;font-variant-numeric:tabular-nums;appearance:textfield}
.cx-jump input::-webkit-inner-spin-button,.cx-jump input::-webkit-outer-spin-button{appearance:none;margin:0}
.cx-pages{border-bottom:0;border-top:var(--cx-line)}
.cx-batch{background:var(--fasrun-brand-50)}
.cx-list{display:grid;gap:10px;padding:16px}
.cx-table{overflow-x:auto;padding:0 16px 14px;gap:0;grid-template-columns:minmax(1060px,1fr)}
.cx-columns,.cx-row{display:grid;grid-template-columns:minmax(250px,2.15fr) minmax(190px,1.55fr) minmax(175px,1.35fr) minmax(92px,.7fr) minmax(195px,1.35fr) 168px;align-items:center;gap:14px;min-width:0}
.cx-table.batch .cx-columns,.cx-table.batch .cx-row{grid-template-columns:24px minmax(235px,2.05fr) minmax(185px,1.5fr) minmax(170px,1.3fr) minmax(90px,.7fr) minmax(190px,1.3fr) 168px}
.cx-columns{padding:15px 17px 9px;font-size:12px;font-weight:500;color:var(--cx-caption)}
.cx-columns span:last-child{text-align:right}
.cx-row{position:relative;padding:13px 16px;cursor:pointer;border:1px solid var(--cx-outline);border-radius:12px;color:var(--cx-label);font-size:12px;background:var(--fasrun-bg-surface);transition:border-color .15s,box-shadow .15s,background-color .15s}
.cx-table .cx-row+.cx-row{margin-top:10px}
.cx-row:hover{border-color:var(--cx-hover);box-shadow:var(--cx-hover-shadow)}
.cx-row.degraded{border-color:var(--cx-warn-border);background:linear-gradient(90deg,var(--cx-warm),var(--fasrun-bg-surface) 28%)}
.cx-row.degraded:before{content:'';position:absolute;inset:10px auto 10px 0;width:3px;border-radius:0 3px 3px 0;background:var(--cx-amber)}
.cx-row.disabled{background:var(--cx-pale)}
.cx-row.disabled :is(.cx-identity,.cx-scope,.cx-tags,.cx-health){opacity:.72}
.cx-row.selected{background:color-mix(in srgb,var(--cx-accent) 2%,var(--fasrun-bg-surface));border-color:var(--cx-accent);box-shadow:0 0 0 3px rgb(59 130 246/.11)}
.cx-identity{gap:12px}
.cx-stack{display:flex;min-width:0;flex-direction:column;gap:3px}
.cx-stack>*,.c9 .cx-row .connector-name{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;display:block}
.c9 .cx-row .connector-name{font-size:13.5px}
.cx-sha button,.cx-health,.cx-tabs button,.cx-menu div button{padding:0;color:inherit;border:0;background:none;font:inherit;text-align:left}
.cx-sha button:hover,.cx-row .connector-name:hover,.cx-health:hover{color:var(--fasrun-brand-700)}
.cx-scope span{font-size:11.5px;color:var(--cx-faint)}
.cx-identity .cx-sha{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--cx-caption)}
.cx-sha strong{font-weight:500;color:var(--cx-label)}
.cx-sha button.mono{display:inline-flex;align-items:center;gap:4px;min-width:0;padding:0 4px;margin:-1px -4px;border-radius:4px;font-size:11.5px;line-height:14px}
.cx-sha button:hover:not(:disabled){background:var(--cx-soft)}
.cx-sha button span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cx-sha svg{flex:none}
.cx-identity .platform-avatar{width:38px;height:38px;flex:none;border-radius:10px;border:1px solid var(--cx-outline);background:var(--cx-pale)}
.cx-scope code{font-size:12.5px}
.cx-tags{gap:6px}
.cx-table .cx-tags{max-width:180px;justify-self:start}
.cx-tags>*{border:1px solid var(--cx-outline);background:var(--cx-pale);color:var(--fasrun-color-text-primary);font-weight:500;font-size:11.5px;line-height:17.5px;border-radius:6px;padding:2px 8px}
.cx-tags button{color:var(--fasrun-brand-700);background:var(--cx-soft);border-color:var(--cx-accent-line)}
.cx-tags button:hover{border-color:var(--cx-accent)}
.c9-connectors .cx-row .status-badge{font-size:11.5px;font-weight:500;line-height:1.45;padding:2px 8px;gap:5px}
[data-theme='light'] .cx-row .status-badge.healthy{background:#ecfdf5;color:#047857;border-color:#a7f3d0}
[data-theme='light'] .cx-row .status-badge.healthy .pulse-dot{background:#10b981}
.cx-row .status-badge.disabled{background:var(--cx-fill);color:var(--cx-caption);border-color:var(--cx-outline)}
.cx-stack.cx-health{align-items:center;justify-content:space-between;flex-direction:row;gap:10px;color:var(--cx-caption)}
.cx-health .cx-bars{display:flex;flex:1;gap:3px;max-width:147px}
.cx-health>span:last-child{max-width:65%}
.cx-bars i{height:5px;flex:1;background:var(--cx-outline);border-radius:5px}
.cx-bars .processed,.cx-bars .delivered{background:#93c5fd}
.cx-bars .healthy{background:#3b82f6}
.cx-bars .degraded,.cx-bars .failed,.cx-bars .rejected{background:#f87171}
.cx-bars .pending,.cx-bars .received{background:#fbbf24}
.cx-actions{gap:6px;justify-content:flex-end}
.cx-actions .btn.btn-sm{width:30px;height:30px;padding:0;border-radius:8px;box-shadow:none;color:var(--cx-label);background:var(--cx-pale);border-color:var(--cx-outline);transition:background-color .15s,border-color .15s,color .15s}
.cx-actions .cx-divider{width:1px;height:18px;margin:0 3px;background:var(--cx-outline)}
.cx-actions .cx-switch{background:var(--cx-hover);border:none;padding:2px;border-radius:12px;width:38px;height:22px;transition:background-color .18s}
.cx-switch span{display:block;width:18px;height:18px;border-radius:50%;background:white;box-shadow:0 1px 2px rgb(15 23 42/.22);transition:transform .18s}
.cx-switch[aria-checked=true]{background:var(--cx-accent)}
.cx-switch[aria-checked=true] span{transform:translateX(16px)}
.cx-actions button:disabled{opacity:.55}
.cx-actions>.btn.btn-sm:not(:disabled){color:var(--cx-accent);background:var(--cx-soft);border-color:var(--cx-accent-line)}
.cx-actions>.btn.btn-sm:hover:not(:disabled){background:var(--cx-accent-line);border-color:color-mix(in srgb,var(--cx-accent) 30%,var(--cx-outline));color:var(--fasrun-brand-700)}
.cx-actions .cx-menu>.btn:hover{background:var(--cx-fill);color:var(--fasrun-color-text-primary)}
.cx-menu>div{position:fixed;z-index:45;width:160px;padding:5px;background:var(--fasrun-bg-surface);border:var(--cx-border);border-radius:10px;box-shadow:var(--fasrun-shadow-sm);max-height:75vh;overflow:auto}
.cx-menu div button{display:block;width:100%;padding:7px 11px;border-radius:6px;font-size:13px}
.cx-menu div button:hover{background:var(--cx-fill)}
.cx-sr{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden;white-space:nowrap}
.cx-cards{grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.cx-cards .cx-row{padding:18px;grid-template-columns:minmax(0,1fr) auto;gap:14px}
.cx-cards .cx-row>:is(.cx-scope,.cx-tags,.cx-health,.cx-actions){grid-column:1/-1}
.cx-cards .cx-row>div:nth-last-child(3){grid-column:2;grid-row:1}
.cx-cards .cx-actions{border-top:var(--cx-line);padding-top:12px}
.cx-cards.batch .cx-row{padding-left:42px}
.cx-cards.batch .cx-row>input{position:absolute;top:27px;left:14px}
.c9-connectors .fr-drawer{--fasrun-drawer-md:680px}
.c9-connectors .mapping-settings{background:var(--fasrun-bg-surface);border:var(--cx-border);border-radius:12px;padding:16px}
.c9-connectors .mapping-settings legend{float:left;grid-column:1/-1;margin:0}
.c9-connectors .mapping-grid{grid-template-columns:minmax(0,1fr)}
.c9-connectors .mapping-heading{border-top:var(--cx-line);padding-top:12px}
.c9-connectors .c9-body{padding:20px 24px;background:var(--fasrun-bg-canvas)}
.cx-section{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;padding:16px;border:var(--cx-border);border-radius:12px;background:var(--fasrun-bg-surface);font-size:13px}
.cx-tabs{padding:0 22px;border-bottom:var(--cx-line);gap:20px;flex:none;overflow:auto}
.cx-tabs button{font-size:13px;padding:12px 0;border-bottom:2px solid transparent;white-space:nowrap;color:var(--cx-muted)}
.cx-tabs button[aria-pressed=true]{color:var(--fasrun-brand-700);font-weight:600;border-color:var(--fasrun-brand-500)}
.c9-connectors .form-error{padding:10px 22px}
.c9-connectors .mapping-settings :is(input,button.fr-select):disabled{opacity:1;color:var(--cx-ink)}
@container connectors (max-width:1210px){
.cx-table .cx-row,.cx-table .cx-columns{grid-template-columns:minmax(210px,2.15fr) minmax(156px,1.55fr) minmax(143px,1.35fr) 79px minmax(158px,1.35fr) 165px;gap:10px}
.cx-table.batch .cx-row,.cx-table.batch .cx-columns{grid-template-columns:20px minmax(198px,2fr) minmax(158px,1.55fr) minmax(143px,1.35fr) 79px minmax(158px,1.35fr) 165px;gap:8px}
}
@container connectors (max-width:960px){.cx-cards{grid-template-columns:minmax(0,1fr)}}
@container connectors (max-width:820px){
.c9-connectors .page-title-group{flex-basis:100%}
.cx-head,.cx-toolbar,.cx-pages,.cx-batch,.cx-list{padding-inline:12px}
.c9-connectors .c9-body{padding:16px}
.cx-tabs{gap:13px;padding:0 14px}
.cx-head .tab-btn{padding:5px 8px}
.cx-cards .cx-row{padding:12px}
}

/* A single scrollport for both views. Keep the filters and footer outside it. */
.c9.c9-connectors{display:flex;flex-direction:column;min-height:0;height:100%}
.c9-connectors :is(.page-header,.kpi-grid,.cx-head,.cx-toolbar,.cx-batch,.cx-pages){flex:none}
.c9-connectors .c9-workspace{flex:1;min-height:0;display:flex;flex-direction:column}
.cx-list,.c9-connectors .empty-state{min-height:0;flex:1;overflow:auto;overscroll-behavior:contain}
.cx-list{align-content:start;grid-auto-rows:max-content}
.cx-columns{position:sticky;top:0;z-index:1;background:var(--fasrun-bg-surface)}
.c9-connectors .empty-state{justify-content:safe center;padding:24px 16px}
.c9-connectors .empty-state>*{flex:none}
@container connectors (max-width:1120px){
  .c9-connectors .kpi-grid{display:flex;overflow:auto;gap:10px;margin-bottom:12px;scrollbar-width:thin}
  .c9-connectors .kpi-card{flex:1 0 168px;padding:10px 12px;min-height:84px}
  .c9-connectors .kpi-value-row{margin:3px 0}
  .cx-head{padding-block:10px;gap:8px}
  .cx-head>div:first-child .cx-flex{display:none}
  .cx-toolbar,.cx-pages,.cx-batch{padding-block:8px}
}
@container connectors (max-width:850px){
  .c9-connectors .page-header{gap:10px;margin-bottom:12px}
  .c9-connectors .page-title-group{flex:1 0 auto}
  .c9-connectors .page-subtitle{display:none}
  .c9-connectors .page-actions{width:auto;gap:6px}
  .cx-toolbar .workspace-toolbar{display:contents}
  .cx-toolbar .search-box{flex:1;min-width:100px}
  .c9-connectors .cx-toolbar .filter-pills{order:1;flex-wrap:nowrap;max-width:100%;overflow-x:auto}
  .cx-toolbar .filter-pill{flex:none}
  .cx-toolbar button.fr-select[role=combobox]{min-width:0;width:110px}
  .cx-pages .cx-flex{gap:4px}
  .cx-pages button.btn-sm{padding-inline:7px}
}
@container connectors (max-width:540px){
  .c9-connectors .page-icon-badge{display:none}
  .c9-connectors .page-actions .btn{flex:none;padding:0 8px;height:32px;font-size:12px}
  .cx-head,.cx-pages,.cx-toolbar{gap:6px}
  .cx-head .cx-flex,.cx-batch .cx-flex{gap:4px}
  .cx-head h2{font-size:13px}
  .cx-head .btn,.cx-batch .btn,.cx-head .tab-btn{padding-inline:7px;height:28px}
  .cx-head .tab-btn svg{display:none}
  .cx-pages .cx-flex{width:100%;justify-content:space-between}
  .cx-pages .cx-jump{gap:4px}
}
@media(max-height:700px){
  .c9-connectors .page-subtitle,.cx-head>div:first-child .cx-flex{display:none}
  .c9-connectors .page-header,.c9-connectors .kpi-grid{margin-bottom:8px}
  .c9-connectors .kpi-card{padding:6px 10px;min-height:0}
  .c9-connectors .kpi-value-row{margin:0}
  .c9-connectors .kpi-number{font-size:20px}
  .cx-head,.cx-toolbar,.cx-pages,.cx-batch{padding-block:6px}
}
@media(max-height:570px){
  .c9-connectors .kpi-grid,.c9-connectors .page-title-group,.cx-head>div:first-child{display:none}
  .cx-head,.cx-toolbar,.cx-pages,.cx-batch{flex-wrap:nowrap;overflow-x:auto;padding-block:4px}
  .cx-toolbar .workspace-toolbar{display:contents}
  .c9-connectors .cx-toolbar .search-box{width:180px}
  .cx-toolbar .filter-pills,.cx-batch .cx-flex,.cx-toolbar .search-box,.cx-pages>*{flex:none;flex-wrap:nowrap}
}
@media(max-height:470px){
  .c9.c9-connectors{position:relative}
  @container connectors (min-width:520px){
    .c9-connectors .page-header{position:absolute;right:12px;top:5px;z-index:1}
    .c9-connectors .page-actions .btn{height:30px;font-size:12px;padding-inline:8px}
  }
  .cx-columns{padding-block:4px}
  .cx-table .cx-row{padding-block:7px}
}
`;
