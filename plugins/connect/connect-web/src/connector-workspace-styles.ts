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
.c9-connectors [hidden]{display:none!important}
.cx-heading{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px}
.cx-heading h1{margin:0;font:var(--fasrun-type-title);line-height:30px}
.c9-connectors .org-hint a{color:var(--fasrun-brand-600);text-decoration:none}
.c9-connectors .org-hint a:hover{text-decoration:underline}
.c9-connectors .kpi-grid{margin:0;gap:0;grid-template-columns:repeat(5,minmax(0,1fr));border:var(--cx-border);border-radius:var(--fasrun-radius);overflow:auto}
.c9-connectors .kpi-card{min-width:0;gap:4px;padding:12px 16px;box-shadow:none;border:0;border-radius:0;color:var(--cx-muted);font-size:12px;line-height:18px;text-align:left}
.c9-connectors .kpi-card+.kpi-card{border-left:var(--cx-line)}
.c9-connectors button.kpi-card:hover{background:var(--fasrun-bg-hover)}
.c9-connectors .kpi-label{font-size:14px;font-weight:400;color:var(--cx-label)}
.c9-connectors .kpi-value-row{gap:6px}
.c9-connectors .kpi-number{font-size:20px;font-weight:500;line-height:26px;letter-spacing:normal}
.cx-metric-note{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.c9-connectors .cx-alert .cx-metric-note,.c9-connectors .degraded .cx-scope span,.c9-connectors div.cx-alert .kpi-number{color:var(--cx-warn)}
.c9-connectors .cx-good .kpi-number{color:var(--cx-success)}
.cx-between,.cx-flex,.cx-tags,.cx-actions,.cx-identity,.cx-pages,.cx-tabs{display:flex;align-items:center;gap:10px;min-width:0}
.cx-between,.cx-flex,.cx-tags{flex-wrap:wrap}
.cx-between{justify-content:space-between}
.cx-head{display:flex;align-items:center;gap:10px}
.c9-connectors .c9-workspace{border:0;border-radius:0;box-shadow:none}
.c9-connectors .btn{height:30px;border-radius:var(--fasrun-radius);font-size:13px;font-weight:400;box-shadow:none}
.cx-toolbar{padding:16px 0;gap:10px;font-size:13px}
.cx-pages,.cx-batch{padding:10px 0;border-top:var(--cx-border);font-size:13px;color:var(--cx-caption)}
.cx-pages{background:var(--cx-pale);border:var(--cx-border);border-radius:0 0 var(--fasrun-radius) var(--fasrun-radius);font-size:12px;line-height:18px;padding:10px 16px}
.cx-shortcuts{display:inline-flex;align-items:center;gap:5px}
.cx-shortcuts kbd{background:var(--fasrun-bg-surface);border:var(--cx-border);border-radius:var(--fasrun-radius);padding:0 5px;font:11px/16px monospace}
.cx-shortcuts kbd:not(:first-child){margin-left:6px}
.cx-row:has(.connector-name:focus-visible){background:var(--cx-soft)}
.c9-connectors .cx-toolbar :is(.workspace-header,.workspace-toolbar){display:contents}
.c9-connectors .cx-toolbar .filter-pills{order:-1;flex-wrap:nowrap;overflow:auto;gap:0;margin-right:auto}
.c9-connectors .cx-toolbar .filter-pill{display:flex;align-items:center;gap:4px;white-space:nowrap;border-radius:var(--fasrun-radius);border:0;background:none;height:30px;padding:0 9px;font:inherit;color:var(--cx-label)}
.c9-connectors .cx-toolbar .filter-pill:hover{background:var(--fasrun-bg-hover)}
.c9-connectors .cx-toolbar .filter-pill.active{background:var(--cx-soft);color:var(--fasrun-brand-600)}
.cx-toolbar .filter-pill .tab-count{background:transparent;color:inherit;padding:0;min-width:0;height:auto;font:inherit;font-size:12px}
.cx-head .segmented-tabs{background:var(--fasrun-bg-surface);padding:0;gap:0;width:auto;flex-wrap:nowrap}
.cx-head .tab-btn{height:30px;border:var(--cx-border);border-radius:0;padding:0 10px;font:inherit;white-space:nowrap}
.cx-head .tab-btn:first-child{border-radius:var(--fasrun-radius) 0 0 var(--fasrun-radius)}
.cx-head .tab-btn:last-child{border-radius:0 var(--fasrun-radius) var(--fasrun-radius) 0;margin-left:-1px}
.cx-head .tab-btn.active{position:relative;background:var(--cx-soft);color:var(--fasrun-brand-600);border-color:currentColor;box-shadow:none;font-weight:400}
.cx-toolbar button.fr-select[role=combobox]{width:120px;height:30px;font-size:13px}
.cx-pages button.fr-select[role=combobox]{height:30px;width:105px;font-size:12px;padding-inline:7px}
.c9-connectors .mapping-heading button.fr-select{width:min(180px,100%)}
.c9-connectors .c9-body .form-group>button.fr-select{width:100%}
.c9-connectors .cx-toolbar .search-box{flex:1 1 170px;max-width:300px;min-width:0}
.c9-connectors .cx-toolbar .search-box .field-input.search-input{width:100%;height:30px;padding:0 32px;background:var(--fasrun-bg-surface);font-size:13px;border-radius:var(--fasrun-radius)}
.c9-connectors .cx-toolbar .search-box .field-input.search-input:not(:focus){border-color:var(--cx-outline)}
.c9-connectors .cx-toolbar .search-box>svg{color:var(--cx-faint)}
.cx-toolbar .kbd-hint{position:absolute;right:7px;top:50%;transform:translateY(-50%);font:inherit;font-size:12px;line-height:17px;color:var(--cx-faint);background:var(--cx-pale);border:1px solid var(--cx-outline);border-radius:var(--fasrun-radius);padding:0 5px;pointer-events:none}
.c9-connectors .cx-pages .btn{height:30px}
.cx-pages .cx-jump{display:inline-flex;align-items:center;gap:8px;white-space:nowrap;color:var(--cx-caption)}
.c9-connectors .cx-pages .cx-jump input.field-input{width:48px;height:30px;text-align:center;border-radius:var(--fasrun-radius,3px);border:1px solid var(--cx-outline);color:var(--fasrun-color-text-primary);background:var(--fasrun-bg-surface);font-size:12px;padding:0 6px;font-variant-numeric:tabular-nums;appearance:textfield}
.cx-jump input::-webkit-inner-spin-button,.cx-jump input::-webkit-outer-spin-button{appearance:none;margin:0}
.cx-batch{background:var(--cx-soft);padding-inline:10px}
.cx-list{display:grid;min-width:0}
.cx-table{border-inline:var(--cx-border);grid-template-columns:minmax(0,1fr);--cx-cols:minmax(0,2.35fr) minmax(0,1.7fr) minmax(112px,1.25fr) 72px minmax(0,1.15fr) 146px}
.cx-columns,.cx-row{display:grid;align-items:center;gap:12px;min-width:0}
.cx-table :is(.cx-columns,.cx-row){grid-template-columns:var(--cx-cols);border-bottom:var(--cx-border);padding:10px 12px}
.cx-table.batch :is(.cx-columns,.cx-row){grid-template-columns:16px var(--cx-cols)}
.cx-table .cx-columns{background:var(--fasrun-bg-canvas);border-top:var(--cx-border);font-weight:500;font-size:13px;color:var(--cx-label);padding-block:8px}
.cx-columns>span:last-child{text-align:right}
.cx-select-page{display:flex;gap:8px;align-items:center;cursor:pointer}
.cx-select-page span{display:none}
.cx-list input[type=checkbox]{margin:0;width:14px;height:14px;accent-color:var(--fasrun-brand-600)}
.cx-row{position:relative;cursor:pointer;color:var(--cx-label);font-size:13px;background:var(--fasrun-bg-surface)}
.cx-row:hover{background:var(--fasrun-bg-hover)}
.cx-row.disabled :is(.cx-identity,.cx-scope,.cx-tags,.cx-health){opacity:.72}
.cx-row.selected{background:var(--cx-soft)}
.cx-identity{gap:8px}
.cx-stack{display:flex;min-width:0;flex-direction:column;gap:3px}
.cx-stack>*,.c9 .cx-row .connector-name{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;display:block}
.c9 .cx-row .connector-name{font-size:14px;line-height:1.5;font-weight:500;letter-spacing:normal}
.cx-sha button,.cx-health,.cx-tabs button,.cx-menu div button{padding:0;color:inherit;border:0;background:none;font:inherit;text-align:left}
.cx-sha button:hover,.cx-row .connector-name:hover,.cx-health:hover{color:var(--fasrun-brand-700)}
.cx-scope span{font-size:12px;color:var(--cx-muted)}
.cx-identity .cx-sha{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--cx-caption)}
.cx-sha strong{font-weight:500;color:var(--cx-label)}
.cx-sha button.mono{display:inline-flex;align-items:center;gap:4px;min-width:0;padding:0 4px;margin:-1px -4px;border-radius:var(--fasrun-radius);font-size:12px;line-height:14px}
.cx-sha button:hover:not(:disabled){background:var(--cx-soft)}
.cx-sha button span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cx-sha svg{flex:none}
.cx-identity .platform-avatar{width:32px;height:32px;flex:none;border-radius:var(--fasrun-radius);border:1px solid var(--cx-outline);background:var(--cx-pale)}
.cx-scope code{font-size:13px}
.cx-tags{gap:6px}
.cx-table .cx-tags{max-width:180px;justify-self:start}
.cx-tags>*{border:1px solid var(--cx-outline);background:var(--cx-pale);color:var(--fasrun-color-text-primary);font-weight:400;font-size:12px;line-height:18px;border-radius:var(--fasrun-radius);padding:1px 6px}
.cx-tags button{color:var(--fasrun-brand-700);background:var(--cx-soft);border-color:var(--cx-accent-line)}
.cx-tags button:hover{border-color:var(--cx-accent)}
.c9-connectors :is(.cx-row,.fr-provider-heading,.cx-vault) .status-badge{font-size:12px;font-weight:500;line-height:1.45;padding:2px 8px;gap:5px}
[data-theme='light'] :is(.cx-row,.fr-provider-heading,.cx-vault) .status-badge.healthy{background:#ecfdf5;color:#047857;border-color:#a7f3d0}
[data-theme='light'] :is(.cx-row,.fr-provider-heading,.cx-vault) .status-badge.healthy .pulse-dot{background:#10b981}
:is(.cx-row,.fr-provider-heading,.cx-vault) .status-badge.disabled{background:var(--cx-fill);color:var(--cx-caption);border-color:var(--cx-outline)}
.cx-stack.cx-health{align-items:center;justify-content:space-between;flex-direction:row;gap:10px;color:var(--cx-caption)}
.cx-health .cx-bars{display:flex;flex:1;gap:3px;max-width:147px}
.cx-health>span:last-child{max-width:65%}
.cx-bars i{height:5px;flex:1;background:var(--cx-outline);border-radius:5px}
.cx-bars .processed,.cx-bars .delivered{background:#93c5fd}
.cx-bars .healthy{background:#3b82f6}
.cx-bars .degraded,.cx-bars .failed,.cx-bars .rejected{background:#f87171}
.cx-bars .pending,.cx-bars .received{background:#fbbf24}
.cx-actions{gap:2px;justify-content:flex-end}
.cx-actions .btn.btn-sm{width:30px;height:30px;padding:0;color:var(--cx-label);background:transparent;border-color:transparent}
.cx-actions .btn.btn-sm:hover:not(:disabled){background:var(--cx-soft);border-color:transparent;color:var(--fasrun-brand-600)}
.cx-actions .cx-divider{width:1px;height:16px;margin:0 6px;background:var(--cx-outline)}
.cx-actions .cx-switch{background:var(--cx-muted);border:none;padding:2px;border-radius:12px;width:32px;height:16px;transition:background-color .18s}
.cx-switch span{display:block;width:12px;height:12px;border-radius:50%;background:white;transition:transform .18s}
.cx-switch[aria-checked=true]{background:var(--cx-success)}
.cx-switch[aria-checked=true] span{transform:translateX(16px)}
.cx-actions button:disabled{opacity:.55}
.cx-menu>div{position:fixed;z-index:45;width:160px;padding:5px;background:var(--fasrun-bg-surface);border:var(--cx-border);border-radius:var(--fasrun-radius);box-shadow:var(--fasrun-shadow-sm);max-height:75vh;overflow:auto}
.cx-menu div button{display:block;width:100%;padding:7px 11px;border-radius:var(--fasrun-radius);font-size:13px}
.cx-menu div button:hover{background:var(--cx-fill)}
.cx-sr{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden;white-space:nowrap}
.cx-cards{grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.cx-cards .cx-row{border:var(--cx-border);border-radius:var(--fasrun-radius);padding:16px;grid-template-columns:minmax(0,1fr) auto;gap:14px}
.cx-cards .cx-row>:is(.cx-scope,.cx-tags,.cx-health,.cx-actions){grid-column:1/-1}
.cx-cards .cx-row>.cx-status{grid-column:2;grid-row:1}
.cx-cards .cx-actions{border-top:var(--cx-line);padding-top:12px}
.cx-cards.batch .cx-row{padding-left:42px}
.cx-cards.batch .cx-row>input{position:absolute;top:27px;left:14px}
.c9-connectors .mapping-settings{gap:16px}
.c9-connectors .fr-drawer.cx-drawer{--fr-drawer-action-size:30px;--fr-drawer-action-radius:var(--fasrun-radius)}
.cx-drawer .c9-form{min-height:0;flex:1;gap:0}
.cx-drawer .c9-form .fr-form-body{min-height:0;padding:16px var(--fr-drawer-inset)}
.cx-drawer .c9-form .drawer-footer{flex:none;padding:var(--fr-drawer-footer)}
.cx-drawer .policy-banner{margin:0}
.c9-connectors .cx-drawer :is(.policy-banner,.auth-choice,.guide-card){border-radius:var(--fasrun-radius)}
.cx-drawer .mapping-grid:not(.cx-status-grid){grid-template-columns:repeat(auto-fit,minmax(min(100%,310px),1fr))}
.c9-connectors .mapping-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.c9-connectors .mapping-grid.cx-status-grid{gap:14px}
.c9-connectors .mapping-grid .map-line{grid-template-columns:56px minmax(0,1fr) 76px;gap:6px;border:var(--cx-line);border-radius:var(--fasrun-radius);background:var(--cx-pale);color:var(--cx-label);padding:7px 9px;font-size:12px;font-weight:500}
.c9-connectors .mapping-grid .status-line{display:flex;align-items:stretch;flex-direction:column;background:none;color:inherit;border:none;padding:0}
.c9-connectors .c9-body .mapping-grid input.field-input,.c9-connectors .mapping-grid button.fr-select[role=combobox]{width:100%;min-width:0;height:30px;font-size:13px;padding:0 9px;font-weight:400;color:var(--fasrun-color-text-primary);border-color:var(--cx-outline);border-radius:var(--fasrun-radius)}
.c9-connectors .c9-body .mapping-grid .fr-input > input,.c9-connectors .c9-body textarea.mono{font-family:var(--fasrun-font-mono,monospace)}
.c9-connectors .form-section{gap:16px}
.cx-app-ids{display:grid;gap:12px;grid-template-columns:repeat(2,minmax(0,1fr))}
.cx-platforms .platform-option{border:1px solid var(--cx-outline);border-radius:var(--fasrun-radius);min-height:61px;gap:11px;line-height:1.3;cursor:pointer}
.c9 .cx-platforms .platform-option.selected{background:var(--cx-soft);border-color:var(--cx-accent);box-shadow:none}
.c9 .cx-platforms .platform-avatar{width:36px;height:36px;border-radius:var(--fasrun-radius);margin:0}
.c9 .cx-platforms .platform-option-desc{color:var(--cx-caption);line-height:1.45}
[data-theme=light] .cx-platforms .platform-avatar.github{background:#f8fafc;border-color:#e2e8f0}
[data-theme=light] .cx-platforms .platform-avatar.jira{background:#eff6ff;border-color:#dbeafe}
[data-theme=light] .cx-platforms .platform-avatar.feishu{background:#ecfeff;border-color:#cffafe}
[data-theme=light] .cx-platforms .platform-avatar.gitlab{background:#fff7ed;border-color:#fed7aa}
.c9-connectors .guide-title{cursor:pointer}
.c9-connectors .guide-steps{margin-top:10px}
.c9-connectors .cx-base{gap:14px}
.c9-connectors .cx-base .form-group{display:grid;gap:6px;min-width:0;margin:0;font:var(--fasrun-type-body)}
.c9-connectors .cx-base .form-group strong{font:var(--fasrun-type-label)}
.cx-base .form-group strong span{color:var(--fasrun-color-danger)}
.c9-connectors .cx-base .form-hint{font-size:12px;color:var(--cx-caption);line-height:1.5}
.cx-drawer .fr-drawer-form .cx-base textarea.field-input{height:auto;min-height:30px;padding:4px 9px;line-height:20px;font-size:14px;border-radius:var(--fasrun-radius);border-color:var(--fasrun-border-strong);resize:vertical}
.cx-encryption{color:var(--cx-success);font-size:12px;font-weight:500}
.cx-key{color:var(--cx-label);background:var(--cx-pale);padding:9px 12px;border:1px solid var(--cx-outline);border-radius:var(--fasrun-radius)}
.cx-key span{color:var(--cx-caption);font-size:12px}
.cx-policies{display:flex;gap:8px;flex-wrap:wrap}
.cx-policies label{display:inline-flex;align-items:center;gap:6px;color:var(--cx-label);background:var(--cx-pale);border:1px solid var(--cx-outline);border-radius:var(--fasrun-radius);padding:5px 10px;font-size:12px;line-height:18px}
.cx-policies input{width:13px;height:13px;margin:0;accent-color:var(--cx-accent)}
.c9-connectors .btn.cx-back{background:transparent;color:var(--cx-ink);border:0;box-shadow:none;font-size:13px;flex:none;gap:6px;padding:0 8px;height:30px}
.c9-connectors .btn.cx-back:hover{background:var(--cx-fill)}
@media(max-width:650px){.c9-connectors .mapping-grid{grid-template-columns:minmax(0,1fr)}.c9-connectors .mapping-grid .map-line{grid-template-columns:50px minmax(0,1fr) 75px}}
@media(max-width:470px){.c9-connectors .btn.cx-back{padding:0;font-size:12px}}

.c9-connectors .mapping-heading{border-top:var(--cx-line);padding-top:12px}
.c9-connectors .fr-provider-heading .platform-avatar{width:40px;height:40px;border:1px solid var(--cx-outline)}
.c9-connectors .fr-provider-heading .platform-avatar.github{background:var(--cx-pale)}
.cx-tabs{padding:0 var(--fr-drawer-inset,22px);border-bottom:1px solid var(--cx-outline);gap:4px;flex:none;overflow:auto;scrollbar-width:none}
.cx-tabs button{position:relative;height:44px;flex:none;font-size:14px;line-height:1.5;font-weight:400;padding:0 10px;white-space:nowrap;color:var(--cx-caption)}
.cx-tabs button:hover{color:var(--fasrun-color-text-primary)}
.cx-tabs button[aria-pressed=true]{color:var(--cx-accent);font-weight:500}
.cx-tabs button[aria-pressed=true]:after{content:'';position:absolute;inset:auto 10px 0;height:2px;border-radius:2px 2px 0 0;background:currentColor}
.c9-connectors .c9-body{padding:20px 22px 28px;background:var(--cx-pale);gap:16px}
.cx-section{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;padding:16px;border:1px solid var(--cx-outline);border-radius:var(--fasrun-radius);background:var(--fasrun-bg-surface);font-size:13px;line-height:1.5;overflow-wrap:anywhere}
.cx-section h3{display:flex;align-items:center;gap:7px;color:var(--fasrun-color-text-primary);font-weight:500;font-size:14px;margin:0}
.cx-section h3 svg{flex:none}
.cx-section p,.cx-overview>.cx-between>span,.cx-vault-box{margin:0;color:var(--cx-caption);font-size:12px}
.cx-degraded{grid-template-columns:14px minmax(0,1fr);gap:10px;padding:14px 16px 13px;background:var(--fasrun-color-warning-bg);color:var(--cx-warn);border-color:var(--cx-warn-border)}
[data-theme='light'] .cx-degraded{background:#fffbeb}
.cx-degraded>svg{margin-top:3px}
.cx-degraded h3,.cx-degraded p{color:inherit}
.cx-degraded h3{font-size:13px}
.cx-degraded p{margin:4px 0 10px;line-height:18px}
.cx-repair{display:flex;gap:8px;flex-wrap:wrap}
.c9-connectors .cx-repair .btn.btn-sm{padding:0 9px;font-size:12px}
.c9-connectors .cx-recheck{background:color-mix(in srgb,var(--cx-amber) 14%,transparent);color:var(--cx-warn);border:1px solid var(--cx-warn-border)}
.c9-connectors .cx-recheck:hover{background:color-mix(in srgb,var(--cx-amber) 24%,transparent)}
.cx-overview dl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 16px;margin:0}
.cx-overview .cx-full{grid-column:1/-1}
.cx-overview dt{font-size:12px;font-weight:500;color:var(--cx-caption)}
.cx-overview dd{margin:3px 0 0;font-weight:500}
.cx-overview .cx-tags{margin-top:6px;gap:8px}
.cx-overview .cx-tags span,.cx-direction{display:inline-flex;background:var(--cx-fill);color:var(--cx-label);border:1px solid var(--cx-outline);border-radius:var(--fasrun-radius);padding:2px 8px;font-size:12px;font-weight:500;line-height:1.45}
.cx-overview .cx-trajectory{padding:8px 10px;background:var(--cx-pale);border-radius:var(--fasrun-radius);margin-top:7px;color:var(--cx-caption);font-size:12px;font-weight:400}
.cx-trajectory .cx-bars{display:flex;gap:3px;flex:1;max-width:147px}
.cx-vault-box{display:grid;gap:10px;padding:12px 13px;background:var(--cx-pale);border:1px solid var(--cx-outline);border-radius:var(--fasrun-radius);grid-template-columns:minmax(0,1fr)}
.cx-vault-box>.cx-between{gap:10px}
.cx-fingerprints{display:grid;gap:5px;min-width:0;flex:1 1 200px;font-size:12px;font-weight:500}
.cx-fingerprints>div{display:grid;gap:3px;min-width:0;justify-items:start}
.cx-vault .fingerprint-pill{justify-self:start;background:var(--fasrun-bg-surface);border-color:var(--cx-outline);color:var(--cx-label)}
.cx-vault .cx-flex{font-size:12px}
.cx-mappings{display:grid;gap:16px;grid-template-columns:minmax(0,1fr)}
.cx-mappings .cx-between>div{flex:1 1 220px}
.c9-connectors :is(.cx-mappings,.cx-logs) .btn.btn-sm{padding:0 9px;font-size:12px}
.cx-fields{border:var(--cx-line);border-radius:var(--fasrun-radius);overflow:hidden}
.cx-fields table{width:100%;table-layout:fixed;border-collapse:collapse;color:var(--fasrun-color-text-primary);font-size:13px}
.cx-fields :is(th,td){padding:8px 10px;text-align:left;font-weight:400;overflow-wrap:anywhere}
.cx-fields th{font-weight:500}
.cx-fields thead th{font-size:12px;background:var(--cx-pale);color:var(--cx-caption)}
.cx-fields thead th:first-child{width:28%}
.cx-fields thead th:last-child{width:26%}
.cx-fields tbody tr{border-top:var(--cx-line)}
.cx-direction.both{background:var(--cx-soft);color:var(--fasrun-brand-700);border-color:var(--cx-accent-line)}
.cx-direction.write{color:var(--fasrun-brand-700);background:var(--cx-soft)}
[data-theme=light] .cx-direction.write{background:#f5f3ff;border-color:#ddd6fe;color:#6d28d9}
.c9-connectors .cx-mappings .cx-between button.fr-select[role=combobox]{width:152px;height:30px;font-size:13px;font-weight:400}
.cx-state-map{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.cx-state-map>div{display:flex;align-items:center;justify-content:space-between;gap:8px;color:var(--cx-label);background:var(--cx-pale);padding:10px 11px;border-radius:var(--fasrun-radius);border:var(--cx-line);font-size:13px}
.cx-state-map :is(strong,svg){flex:none}
.cx-state-map svg{color:var(--cx-faint)}
.cx-state-map code{color:var(--fasrun-color-text-primary)}
.cx-logs ol{list-style:none;padding:0;margin:0;display:grid;gap:9px}
.cx-logs li{display:flex;align-items:flex-start;gap:10px;padding:10px 12px;background:var(--cx-pale);border-radius:var(--fasrun-radius);border:var(--cx-line);font-size:13px}
.cx-logs li:before{content:'';width:8px;height:8px;flex:none;margin-top:6px;background:var(--cx-accent);border-radius:50%}
.cx-logs li.ok:before{background:var(--cx-success)}
.cx-logs li.failed:before{background:var(--fasrun-color-danger)}
.cx-logs time{margin-left:auto;flex:none;font-size:12px;color:var(--cx-caption);font-family:var(--fasrun-font-mono)}
.cx-logs p{margin-top:2px;color:var(--cx-label)}
.c9-connectors .drawer-footer{padding:13px 22px;gap:12px;border-color:var(--cx-outline);background:var(--fasrun-bg-surface)}
@media(max-width:640px){
  .c9-connectors .cx-platforms .credential-platforms{grid-template-columns:minmax(0,1fr)}
  .cx-platforms .cx-between{gap:3px}
}
@media(max-width:540px){
  .cx-app-ids{grid-template-columns:minmax(0,1fr)}
  .cx-overview dl,.cx-state-map{grid-template-columns:minmax(0,1fr)}
  .c9-connectors .drawer-footer{padding-inline:14px}
  .c9-connectors .drawer-footer,.c9-connectors .drawer-footer .connector-actions{gap:5px}
  .c9-connectors .drawer-footer .btn.btn-sm{padding-inline:6px;font-size:12px}
  .cx-section{padding:12px}
  .cx-fields :is(th,td){padding-inline:6px}
  .cx-tabs{padding-inline:8px;gap:0}
  .cx-tabs button{padding-inline:8px}
}
@media(max-width:360px){
  .cx-tabs button{padding-inline:5px;font-size:13px}
  .cx-tabs button[aria-pressed=true]:after{inset-inline:5px}
}
.c9-connectors .form-error{padding:10px var(--fr-drawer-inset,22px)}
.c9-connectors .mapping-settings :is(input,button.fr-select):disabled{opacity:1;color:var(--cx-ink)}
/* A single scrollport for both views. Keep the filters and footer outside it. */
.c9.c9-connectors{display:flex;flex-direction:column;min-height:0;height:100%}
.c9-connectors :is(.cx-heading,.org-hint,.kpi-grid,.cx-toolbar,.cx-batch,.cx-pages){flex:none}
.c9-connectors .c9-workspace{flex:1;min-height:0;display:flex;flex-direction:column}
.cx-list,.c9-connectors .empty-state{min-height:0;flex:1;overflow:auto;overscroll-behavior:contain}
.cx-list{align-content:start;grid-auto-rows:max-content}
.cx-columns{position:sticky;top:0;z-index:1;background:var(--fasrun-bg-surface)}
.c9-connectors .empty-state{justify-content:safe center;padding:24px 16px}
.c9-connectors .empty-state>*{flex:none}
@container connectors (max-width:960px){
  .c9-connectors .kpi-card{padding:10px}
  .cx-head .tab-btn svg{display:none}
  .cx-table :is(.cx-columns,.cx-row){gap:8px;padding-inline:8px}
}
@container connectors (max-width:840px){
  .cx-cards{grid-template-columns:minmax(0,1fr)}
  .c9-connectors .kpi-card:last-child{grid-column:auto}
  .c9-connectors .cx-toolbar .filter-pills{flex-basis:100%}
  .cx-head{margin-left:auto}
  .c9-connectors .cx-toolbar .search-box{max-width:none}
  .cx-pages{gap:6px}
  .cx-pages .cx-flex{gap:6px}
}
@container connectors (max-width:789px){
  .cx-table:not(.batch){border-top:var(--cx-border)}
  .cx-table:not(.batch) .cx-columns,.cx-table .cx-columns>span{display:none}
  .cx-select-page span{display:inline}
  .cx-table.batch .cx-columns{display:flex}
  .cx-table .cx-row,.cx-table.batch .cx-row{grid-template-columns:minmax(0,1fr) auto;gap:8px;padding:12px 8px}
  .cx-table .cx-status{grid-column:2;grid-row:1;justify-self:end}
  .cx-table .cx-tags{grid-column:1/-1;max-width:none}
  .cx-table .cx-health{grid-row:4;grid-column:1}
  .cx-table .cx-scope{grid-column:1/-1}
  .cx-table .cx-actions{grid-area:4/2}
  .cx-table.batch .cx-row{padding-left:30px}
  .cx-table .cx-row>input{position:absolute;top:22px;left:4px}
}
@container connectors (560px <= width < 790px){
  .cx-table .cx-scope{grid-column:1}
  .cx-table .cx-tags{grid-area:2/2;justify-self:end;max-width:210px}
  .cx-table .cx-health,.cx-table .cx-actions{grid-row:3}
}
@container connectors (max-width:610px){
  .c9-connectors .kpi-grid{grid-template-columns:repeat(6,minmax(0,1fr))}
  .c9-connectors button.kpi-card{grid-column:span 3}
  .c9-connectors .kpi-grid div.kpi-card{grid-column:span 2;border-top:var(--cx-line)}
  .c9-connectors div.kpi-card:nth-child(3){border-left:0}
  .c9-connectors .kpi-label{font-size:12px}
  .c9-connectors .kpi-number{font-size:16px;line-height:20px}
  .c9-connectors .kpi-card{gap:2px;padding:8px}
  .c9-connectors .cx-metric-note{white-space:normal}
}
@container connectors (max-width:540px){
  .c9-connectors .page-actions{width:auto;gap:6px}
  .cx-head{flex-basis:100%;justify-content:space-between}
  .cx-toolbar{gap:6px;padding:10px 0}
  .cx-toolbar button.fr-select[role=combobox]{width:110px}
  .cx-cards .cx-row{padding:12px}
  .c9-connectors .cx-pages .btn{padding-inline:6px}
}
@media(max-height:700px){
  .c9-connectors .kpi-card{padding-block:6px}
  .c9-connectors .org-hint{margin:10px 0}
  .cx-toolbar,.cx-pages,.cx-batch{padding-block:8px}
}
@media(max-height:640px), (max-width:760px){
  .c9.c9-connectors{height:auto;min-height:100%}
  .c9-connectors .c9-workspace{flex:auto}
  .cx-list,.c9-connectors .empty-state{flex:auto}
}
`;
