export const proactiveStyles = `
.pw-page,.pw-form{display:flex;flex-direction:column;gap:16px;min-width:0;font-size:14px;color:var(--fasrun-color-text-primary)}
.wl .pw-discovery{display:flex;flex:1;flex-direction:column;min-height:0;min-width:0}
.wl .pw-discovery .wl-views{flex-wrap:nowrap}
.wl .pw-discovery .wl-tabs,.wl .pw-discovery .wl-tools{width:auto}
.wl .pw-discovery .wl-tabs button{height:48px}
.wl .pw-discovery .wl-tools{border:0;padding:0;color:var(--ink)}
.wl .pw-discovery .wl-tools button{font:var(--fasrun-type-body)}
.wl .pw-discovery .wl-tools button:hover:enabled{background:transparent}
.wl .pw-discovery .wl-controls small,.wl .pw-discovery .pw-hint{font-size:12px;color:var(--muted)}
.wl .pw-discovery .pw-hint{padding:10px 20px;background:var(--soft)}
.wl .pw-discovery .wl-table{scroll-padding-top:40px}
.wl-observation-table{min-height:100%;display:flex;flex-direction:column}
.wl .wl-observation-table .wl-empty{flex:1;min-height:auto}
.wl .wl-observation-table table{min-width:960px}
.wl .wl-observation-table .wl-group th{text-align:left}
.wl .wl-observation-table thead th{position:sticky;top:0;z-index:1;background:var(--fasrun-bg-canvas);font-size:12px;font-weight:500}
.wl .wl-observation-table thead th:first-child{width:155px}
.wl .wl-observation-table thead th:nth-child(3){width:17%}
.wl .wl-observation-table thead th:nth-child(4){width:84px}
.wl .wl-observation-table thead th:nth-child(5){width:25%}
.wl .wl-observation-table thead th:last-child{width:156px}
.wl .wl-observation-table :is(td,th[scope=col]){padding:6px 10px;text-align:left}
.wl .wl-observation-table :is(td,th[scope=col]):first-child{padding-left:16px}
.wl .wl-observation-table :is(td,th[scope=col]):last-child{text-align:right;padding-right:16px}
.wl .wl-observation-table td{height:36px;font-size:12px;color:var(--fasrun-color-text-secondary)}
.wl .wl-observation-table tr[data-target=true]{background:var(--blue)}
.wl .wl-observation-table .pw-triage{min-width:0;max-width:none}
.wl .wl-observation-table td small{display:block;color:var(--muted);font-size:11.5px}
.wl .wl-observation-table button.pw-title-link{display:block;color:var(--ink);font-size:13.5px;font-weight:500;text-align:left}
.wl .wl-observation-table button.pw-title-link:hover{color:var(--brand);background:transparent}
.wl .wl-observation-table .pw-actions{justify-content:flex-end;flex-wrap:nowrap;gap:4px}
.wl .wl-observation-table .pw-actions button{padding-inline:6px;white-space:nowrap}
@container (max-width:740px){
 .wl .wl-observation-table table{min-width:0;table-layout:auto}
 .wl .wl-observation-table :is(th[scope=col],td):is(:first-child,:nth-child(5)){display:none}
 .wl .wl-observation-table :is(th[scope=col],td):nth-child(2){padding-left:12px}
 .wl .wl-observation-table thead th:nth-child(3){width:25%}
 .wl .wl-observation-table :is(th[scope=col],td):last-child{padding-right:12px}
}
@container (max-width:540px){
 .wl .wl-observation-table :is(th[scope=col],td):is(:nth-child(3),:nth-child(4)){display:none}
}
.pw-page h1{font:var(--fasrun-type-title);margin:0;line-height:30px}
.pw-page h2{font-size:16px;margin:4px 0 0}
.pw-line,.pw-tabs,.pw-segment{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.pw-segment{gap:0}
.pw-tabs{border-bottom:1px solid var(--fasrun-border-default);gap:16px}
.pw-tabs button,.pw-segment button{font:inherit;color:inherit;background:transparent;cursor:pointer}
.pw-segment button{border:1px solid var(--fasrun-border-default);height:30px;padding:0 16px;margin-left:-1px}
.pw-segment button:first-child{border-radius:3px 0 0 3px}
.pw-segment button:last-child{border-radius:0 3px 3px 0}
.pw-tabs button{padding:10px 4px}
.pw-page button[aria-pressed=true],.pw-page a{color:var(--fasrun-brand-600)}
.pw-page button[aria-pressed=true]{border-color:var(--fasrun-brand-500);position:relative}
.pw-segment button[aria-pressed=true],.pw-page tr[data-target=true]{background:var(--fasrun-brand-50)}
.pw-page button:disabled{opacity:.5;cursor:not-allowed}
.pw-page button:not(:disabled):hover,.pw-page tbody tr:hover{background-color:var(--fasrun-bg-hover)}
.pw-pair,.pw-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:16px}
.pw-metrics{grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:0}
.pw-metrics,.pw-box,.pw-scroll{border:1px solid var(--fasrun-border-default);border-radius:var(--fasrun-radius);background:var(--fasrun-bg-surface)}
.pw-metrics>div,.pw-box{padding:14px 16px}
.pw-box .pw-line strong{margin-right:4px}
.pw-box .pw-line>.btn:last-child{margin-left:auto}
.pw-page p,.pw-metrics span,.pw-page small{color:var(--fasrun-color-text-muted);font-size:13px;line-height:20px;margin:6px 0 0}
.pw-page small,.pw-metrics strong{display:block;font-size:12px;margin-top:4px}
.pw-metrics strong{font-size:20px;font-weight:500}
.pw-scroll{overflow:auto}
.pw-scroll>p{text-align:center;padding:30px}
.pw-scroll table{width:100%;border-collapse:collapse;font-size:13px;text-align:left}
.pw-scroll :is(th[scope=col],td){padding:10px 12px;min-width:72px;overflow-wrap:anywhere}
.pw-scroll th{background:var(--fasrun-bg-canvas);white-space:nowrap;text-align:left}
.pw-scroll td{border-top:1px solid var(--fasrun-border-default)}
.pw-scroll .pw-line{flex-wrap:nowrap;white-space:nowrap;gap:6px}
.pw-page .pw-danger,.pw-page [data-full=true],.pw-form [role=alert],.pw-page [role=alert]{color:var(--fasrun-color-danger)}
.pw-badge{background:var(--fasrun-bg-canvas);border-radius:3px;padding:2px 8px}
.pw-badge[data-level=high]{color:var(--fasrun-color-success);background:var(--fasrun-color-success-bg)}
.pw-badge[data-level=medium]{color:var(--fasrun-brand-600);background:var(--fasrun-brand-50)}
.pw-form label{display:grid;gap:6px;min-width:0}
.pw-event-columns{display:grid;grid-template-columns:minmax(0, 0.9fr) minmax(0, 1.1fr);gap:20px;align-items:start}
.pw-event-columns>.pw-match{border-left:1px solid var(--fasrun-border-default);padding-left:20px}
.pw-event-columns>[role=alert]{color:var(--fasrun-color-danger);grid-column:1/-1}
.pw-event-columns .pw-form{gap:12px}
.pw-event-columns .pw-box .pw-line{justify-content:space-between}
.pw-templates{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));gap:10px;max-width:840px;margin:16px auto 0}
.pw-editor .pw-templates{margin:0;width:100%;grid-template-columns:1fr}
.pw-templates button{display:flex;flex-direction:column;gap:6px;align-items:start;padding:12px;text-align:left;background:var(--fasrun-bg-surface);color:var(--fasrun-color-text-primary);border:1px solid var(--fasrun-border-default);border-radius:var(--fasrun-radius);cursor:pointer;font:inherit}
.pw-templates button:is(:enabled:hover,[aria-pressed=true]){border-color:var(--fasrun-brand-500);color:var(--fasrun-brand-600);background:var(--fasrun-brand-50)}
.pw-templates code{font-size:12px;color:var(--fasrun-color-text-muted)}
.pw-empty>p{margin-bottom:14px}
@media(max-width:840px){.pw-event-columns{grid-template-columns:1fr}.pw-event-columns>.pw-match{border:0;padding:0}}
.pw-form :is(.field-input,.fr-select){width:100%}
.pw-recommend{display:flex;align-items:center;flex-wrap:wrap;gap:10px;background:var(--fasrun-brand-50);border-left:3px solid var(--fasrun-brand-500);padding:12px 16px;border-radius:var(--fasrun-radius);width:100%;box-sizing:border-box;line-height:22px}
.pw-recommend>div{flex:1 1 280px}
.pw-recommend strong{color:var(--fasrun-brand-600)}
.pw-triage{min-width:210px;max-width:380px;line-height:20px}
.pw-triage summary{cursor:pointer;color:var(--fasrun-brand-600);margin-top:4px}
.pw-triage ul{margin:4px 0;padding-left:18px}
.pw-duplicates{display:flex;flex-wrap:wrap;gap:6px;padding:6px 8px;margin-top:6px;border-left:3px solid var(--fasrun-color-danger);background:var(--fasrun-bg-canvas)}
.pw-duplicates strong{color:var(--fasrun-color-danger)}
.pw-labels{display:flex;flex-wrap:wrap;gap:4px}
.pw-guards,.pw-clause{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.pw-clause{grid-template-columns:minmax(0,1fr) 112px minmax(0,1fr) auto}
.pw-form label.pw-exclude{grid-template-columns:auto 1fr;align-items:start;overflow-wrap:anywhere}
.pw-form small{display:block;color:var(--fasrun-color-text-secondary);overflow-wrap:anywhere}
@media(max-width:600px){.pw-guards,.pw-clause{grid-template-columns:1fr 1fr}}
.pw-fields{display:grid;grid-template-columns:1fr 1fr auto;gap:8px}
.pw-page>.pw-line .fr-select{width:128px}
.pw-page>.pw-line .field-input{width:min(100%,300px)}

/* Team configuration only. The organization page keeps the original layout. */
.pw-team{display:flex;flex-direction:column;gap:20px;min-width:0;container-type:inline-size}
.pw-team .pw-head{justify-content:space-between}
.pw-team h1{line-height:28px}
.pw-team .pw-head>div:first-child{min-width:0}
.pw-team h2{margin:0}
.pw-team .pw-head span,.pw-team .pw-mode>span{font-size:12px;color:var(--fasrun-color-text-muted)}
.pw-team .pw-head button span{color:inherit;font-size:16px}
.pw-overview{font-size:13px}
.pw-mode>.pw-line{display:contents}
.pw-ceiling{margin-bottom:10px}
.pw-ceiling strong,.pw-mode>.pw-line>strong{min-width:78px}
.pw-info button{border:0;padding:0;cursor:pointer;font:inherit;background:none;color:var(--fasrun-brand-600)}
.pw-sources button,.pw-detail .pw-badge,.pw-team .pw-badge{display:inline-flex;align-items:center;gap:5px;flex-wrap:wrap;border-radius:var(--fasrun-radius);background:var(--fasrun-bg-canvas);border:1px solid var(--fasrun-border-default);padding:3px 7px;font-size:12px;line-height:16px;overflow-wrap:anywhere}
.pw-overview-body{display:grid;grid-template-columns:1.05fr 1fr;align-items:center;margin-top:16px;border-top:1px solid var(--fasrun-border-default);padding-top:16px;gap:18px}
.pw-kpis{display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px}
.pw-kpis button,.pw-sources button,.pw-switch,.pw-title-link{font:inherit;cursor:pointer;color:inherit;border:0;background:none;padding:0}
.pw-kpis button{display:inline-flex;gap:5px;align-items:baseline;font-size:12px;padding:4px 0;color:var(--fasrun-color-text-secondary)}
.pw-kpis strong{font-size:24px;line-height:30px;font-weight:600;color:var(--fasrun-color-text-primary);font-variant-numeric:tabular-nums}
.pw-kpis [data-metric=pending] strong,.pw-capacity [data-full=false]{color:var(--fasrun-color-warning)}
.pw-kpis [data-metric=converted] strong,.pw-sources [data-ready=true] span{color:var(--fasrun-color-success)}
.pw-kpis [data-metric=ignored] strong{color:var(--fasrun-color-text-muted)}
.pw-capacity{padding-left:20px;border-left:1px solid var(--fasrun-border-default);font-size:12px}
.pw-capacity progress{flex:1;min-width:60px;max-width:160px;height:10px;accent-color:var(--fasrun-brand-500)}
.pw-capacity progress[data-risk=warn]{accent-color:var(--fasrun-color-warning)}
.pw-capacity progress[data-risk=full]{accent-color:var(--fasrun-color-danger)}
.pw-capacity .pw-line>button:only-of-type{margin-left:auto}
.pw-team .pw-sources{margin-top:10px;gap:8px}
.pw-sources button{padding:4px 7px;border:1px solid var(--fasrun-border-default);background:var(--fasrun-bg-canvas);color:var(--fasrun-color-text-secondary)}
.pw-sources button::before{content:"";width:6px;height:6px;border-radius:50%;background:var(--fasrun-color-text-muted)}
.pw-sources [data-ready=true]::before{background:var(--fasrun-color-success)}
.pw-sources em{font-style:normal;color:var(--fasrun-brand-600);background:var(--fasrun-brand-50)}
.pw-info{display:flex;align-items:center;gap:10px;border:1px solid var(--fasrun-border-default);border-left:3px solid var(--fasrun-brand-600);border-radius:var(--fasrun-radius);padding:10px 14px;color:var(--fasrun-color-text-secondary);font-size:13px;line-height:21px}
.pw-info svg{flex:none;color:var(--fasrun-brand-600)}
.pw-team .pw-rule-list{border:1px solid var(--fasrun-border-default);border-radius:var(--fasrun-radius);overflow:hidden}
.pw-team .pw-tabs{padding:0 10px;gap:0;flex-wrap:nowrap;overflow:auto;border-color:var(--fasrun-border-subtle)}
.pw-team .pw-tabs button{padding:0 10px;display:flex;align-items:center;gap:6px;height:48px}
.pw-team .pw-tabs button span{font-size:11px;font-variant-numeric:tabular-nums}
.pw-rule-toolbar{padding:9px 20px;color:var(--fasrun-color-text-muted);font-size:12.5px;border-bottom:1px solid var(--fasrun-border-subtle)}
.pw-team .pw-rule-list .pw-scroll{margin:0;border:none;border-radius:0}
.pw-rule-toolbar button{height:30px}
.pw-rule-toolbar .wl-search{margin-left:auto;display:flex;align-items:center;gap:6px;width:min(100%,300px);height:30px;padding-inline:8px;border:1px solid var(--fasrun-border-strong);border-radius:var(--fasrun-radius);background:var(--fasrun-bg-surface)}
.pw-rule-toolbar .wl-search input{flex:1;min-width:0;font-size:13px;color:var(--fasrun-color-text-primary)}
.pw-rule-toolbar .wl-search svg{flex:none}
.pw-team .pw-rule-list .pw-scroll th[scope=col]{height:37px;box-sizing:border-box;text-align:left;padding:8px;color:var(--fasrun-color-text-muted);border-bottom:1px solid var(--fasrun-border-default)}
.pw-team .pw-rule-list .pw-scroll td{padding-inline:8px}
.pw-rule-list th:first-child{width:14.5%}
.pw-rule-list th:nth-child(2){width:16%}
.pw-rule-list[data-kind=rules] th:nth-child(4){width:9.5%}
.pw-rule-list[data-kind=rules] th:nth-child(5){width:8%}
.pw-rule-list th:last-child{width:5%}
.pw-team .pw-rule-list .pw-scroll td:last-child .pw-line{justify-content:flex-start}
.pw-team .pw-rule-list .pw-scroll td:last-child button{padding-inline:4px}
.pw-team .pw-rule-list .pw-scroll td:last-child{text-align:left}
.pw-team .pw-segment{display:inline-flex;flex-wrap:nowrap;padding:2px;gap:2px;background:var(--fasrun-bg-subtle);border-radius:var(--fasrun-radius)}
.pw-team .pw-segment button{margin:0;border:1px solid transparent;border-radius:var(--fasrun-radius);font-size:12px;padding:0 12px;height:28px}
.pw-team .pw-segment button[aria-pressed=true]{background:var(--fasrun-bg-surface);border-color:var(--fasrun-border-default)}
.pw-team .pw-filters,.pw-team .pw-scroll{margin-top:10px}
.pw-team .pw-head + .pw-scroll{margin-top:9px}
.pw-filters .fr-select{width:min(100%,144px)}
.pw-filters input[type=search]{width:min(100%,300px)}
.pw-team .pw-scroll :is(th[scope=col],td){min-width:64px;padding:12px;line-height:20px}
.pw-team .pw-scroll td:first-child{min-width:104px}
.pw-team .pw-scroll th{font-size:12px;font-weight:500;color:var(--fasrun-color-text-secondary)}
.pw-team .pw-scroll td:last-child,.pw-team .pw-scroll th:last-child{text-align:right}
.pw-team .pw-scroll td:last-child .pw-line{justify-content:flex-end;gap:2px}
.pw-team .pw-scroll td:last-child button{padding-inline:6px}
.pw-team .pw-scroll .pw-actions button{color:var(--fasrun-brand-600)}
.pw-title-link{text-align:left;overflow-wrap:anywhere;color:var(--fasrun-brand-600)}
.pw-title-link:hover{text-decoration:underline}
.pw-team .pw-labels{min-width:175px}
.pw-labels+.pw-labels{margin-top:5px}
.pw-labels [data-group=must]{color:var(--fasrun-color-success);background:var(--fasrun-color-success-bg)}
.pw-labels [data-group=should]{color:var(--fasrun-brand-600);background:var(--fasrun-brand-50)}
.pw-labels [data-group=mustNot]{color:var(--fasrun-color-danger);background:var(--fasrun-color-danger-bg)}
.pw-switch{display:inline-flex;white-space:nowrap;align-items:center;gap:6px;font-size:12px;min-height:28px}
.pw-switch span{display:flex;width:32px;height:16px;padding:2px;box-sizing:border-box;border-radius:10px;background:var(--fasrun-color-text-muted)}
.pw-switch span::after{content:"";width:12px;height:12px;border-radius:50%;background:var(--fasrun-color-accent-contrast)}
.pw-switch[aria-checked=true] span{justify-content:flex-end;background:var(--fasrun-color-success)}
.pw-empty{text-align:center;padding:36px 16px}

.pw-guide p{margin:6px 0 18px;color:var(--fasrun-color-text-secondary);line-height:1.65}
.pw-detail{margin:0 0 20px;overflow-wrap:anywhere}
.pw-detail dt{font-size:12px;color:var(--fasrun-color-text-muted);margin-top:16px}
.pw-detail dd{font-size:14px;line-height:22px;margin:4px 0 0}
.pw-detail .pw-triage{max-width:none;min-width:0}
@container (max-width:1024px){
.pw-overview-body{grid-template-columns:1fr;gap:12px}
.pw-capacity{padding-left:0;border:0}
.pw-team .pw-mode{row-gap:14px}
.pw-mode>span:first-of-type{flex:1 0 50%}
.pw-kpis{justify-content:flex-start;gap:8px 24px}
}
@container (max-width:600px){
.pw-team .pw-segment button{padding:0 8px}
.pw-team .pw-tabs{padding-inline:2px}
.pw-rule-toolbar{padding-inline:12px}
.pw-rule-toolbar .wl-search{width:100%}
.pw-team .pw-scroll :is(th[scope=col],td){padding:8px}
.pw-overview .pw-mode .pw-segment{flex-wrap:wrap}
}
`;
