export const repositoryStyles = `
.repo-page {
 --rp-bg:var(--fasrun-bg-surface); --rp-line:var(--fasrun-border-default); --rp-sub:var(--fasrun-color-text-muted);
 --rp-ink:var(--fasrun-color-text-primary); --rp-blue:var(--fasrun-brand-700);
 --rp-pale:var(--fasrun-brand-50); --rp-gray:var(--fasrun-bg-subtle);
 display:flex;flex-direction:column;container:repos / inline-size; color:var(--rp-ink); width:100%; min-width:0; font:400 14px/1.5 var(--fasrun-font-sans);
}
.repo-page * {box-sizing:border-box}
.repo-page :where(h1,h2,h3,p) {margin:0}
.repo-page :where(button,select,input){font:inherit;color:inherit}
.repo-page :where(button){border:0;background:none;padding:0;cursor:pointer}
.repo-page :where(button,select,input):disabled{cursor:not-allowed}
.repo-page :focus-visible{outline:2px solid var(--fasrun-brand-500);outline-offset:2px}
.repo-page :is(.repo-heading,.repo-actions,.repo-title,.cap,.repo-tabs,.repo-toolbar,.repo-search,.repo-id,.repo-name,.repo-stamp,.repo-foot,.ins-foot,.ins-perm-bar,.repo-form footer){display:flex;align-items:center;gap:10px}
.repo-page :is(.repo-heading,.repo-toolbar,.repo-foot,.ins-foot){justify-content:space-between}
.repo-page :is(.repo-heading,.repo-actions,.repo-id,.repo-foot,.ins-foot){flex-wrap:wrap}
.repo-page .repo-heading{gap:20px;margin-bottom:22px}
.repo-page .repo-heading .repo-title{gap:14px;min-width:0}
.repo-page .repo-title h1{font-size:22px;line-height:1.25;font-weight:700;letter-spacing:-.02em}
.repo-page .repo-title p{font-size:13px;color:var(--rp-sub);line-height:1.45;margin-top:3px}
.repo-page .repo-page-icon{display:grid;place-items:center;width:44px;height:44px;flex:none;border-radius:12px;border:1px solid var(--fasrun-brand-100);background:var(--rp-pale);box-shadow:0 1px 2px rgba(29,78,216,.05);color:var(--rp-blue)}
.repo-page .repo-heading .repo-actions>button{box-shadow:0 1px 2px rgba(29,78,216,.24),0 4px 10px -2px rgba(29,78,216,.2)}
[data-theme=light] .repo-page .repo-title p{color:#64748b}
[data-theme=light] .repo-page .repo-page-icon{background:#eff6ff;color:#1d4ed8}
[data-theme=light] .repo-page .repo-heading .repo-actions>button{background:#1d4ed8}
[data-theme=light] .repo-page .repo-heading .repo-actions>button:hover{background:#1e40af}
.repo-page .repo-tag,.repo-page .repo-count {display:inline-flex;max-width:100%;align-items:center;border:1px solid var(--rp-line);border-radius:6px;padding:4px 10px;color:var(--rp-sub);background:var(--rp-gray);font:500 12px/16px var(--fasrun-font-sans);gap:6px;overflow-wrap:anywhere}
.repo-page .repo-count,.repo-page .lvl-L2{background:var(--rp-pale);color:var(--rp-blue);border-color:var(--fasrun-brand-100);border-radius:999px}

.repo-page .repo-actions .cap{height:38px;border:1px solid var(--rp-line);border-radius:8px;background:var(--rp-bg);padding:0 13px;position:relative;font:500 13px/18px var(--fasrun-font-sans);color:var(--rp-sub);gap:7px;box-shadow:var(--fasrun-shadow-xs);cursor:help}
[data-theme=light] .repo-page .cap{color:#475569;border-color:#e2e8f0}
[data-theme=light] .repo-page .cap>svg{color:#c2410c}
.repo-page .cap strong{margin-left:3px;color:var(--rp-ink)}
.repo-page .cap>svg{color:var(--fasrun-color-warning)}
.repo-page .cap [role=tooltip]{display:none;position:absolute;top:100%;left:0;z-index:2;width:min(260px,80vw);border-radius:8px;background:var(--rp-ink);color:var(--rp-bg);padding:12px;text-align:left}
.repo-page .cap:is(:focus,:hover) [role=tooltip]{display:block}
.repo-page .repo-panel{border-radius:12px;border:1px solid var(--rp-line);background:var(--rp-bg);box-shadow:var(--fasrun-shadow-xs)}
.repo-page .repo-icon{display:grid;place-items:center;width:32px;height:32px;border-radius:8px;background:var(--tint,var(--rp-gray));color:var(--tone,var(--rp-sub));flex:none}
.repo-page .repo-instructions{padding-left:20px;margin:0;line-height:1.65}
.repo-page .repo-instructions li+li{margin-top:14px}
.repo-page .repo-instructions p{font-size:13px;color:var(--rp-sub)}
.repo-page>.repo-heading,.repo-page .repo-toolbar,.repo-page .repo-foot{flex:none}
.repo-page .repo-panel{display:flex;flex-direction:column;flex:1 0 auto;overflow:hidden;box-shadow:var(--fasrun-shadow-sm)}
.repo-page .repo-toolbar{padding:14px 18px;gap:12px;flex-wrap:wrap;border-bottom:1px solid var(--fasrun-border-subtle);background:var(--rp-bg)}
.repo-page .repo-subnav{display:flex;flex:none;align-items:flex-end;justify-content:space-between;flex-wrap:wrap;gap:24px;margin-bottom:18px;border-bottom:1px solid var(--rp-line);--tab-color:var(--rp-blue);--tab-text:var(--rp-sub);--tab-count:var(--rp-sub)}
[data-theme=light] .repo-page .repo-subnav{--tab-color:#1d4ed8;--tab-text:#475569;--tab-count:#64748b;border-color:#e2e8f0}
.repo-page .repo-subnav .repo-tabs{gap:24px;max-width:100%;overflow-x:auto}
.repo-page .repo-tabs button{display:flex;align-items:center;gap:7px;padding:2px 2px 12px;position:relative;font-size:14px;line-height:20px;white-space:nowrap;color:var(--tab-text);font-weight:500}
.repo-page .repo-tabs button:focus-visible{outline-offset:-2px}
.repo-page .repo-tabs button:enabled:hover{color:var(--rp-ink)}
.repo-page .repo-tabs button[aria-pressed=true]{font-weight:600;color:var(--tab-color)}
.repo-page .repo-tabs button[aria-pressed=true]::after{content:"";position:absolute;inset:auto 0 0;height:2px;background:currentColor;border-radius:2px 2px 0 0}
.repo-page .repo-tabs button span{background:var(--rp-gray);color:var(--tab-count);border-radius:99px;font-size:12px;font-weight:600;min-width:22px;line-height:20px;padding-inline:7px;font-variant-numeric:tabular-nums}
.repo-page .repo-tabs button[aria-pressed=true] span{color:var(--tab-color);background:var(--rp-pale)}
.repo-page .repo-tabs button span.has-l3{color:var(--fasrun-color-success);background:var(--fasrun-color-success-bg)}
.repo-page .repo-header-stats{display:flex;align-items:center;padding-bottom:12px;font-size:13px;gap:12px;color:var(--tab-count);font-variant-numeric:tabular-nums}
.repo-page .repo-header-stats strong{font-weight:600;color:var(--rp-ink)}
.repo-page .repo-header-stats span+span{display:flex;align-items:center}
.repo-page .repo-header-stats span+span::before{content:"";width:1px;height:12px;margin-right:12px;background:var(--rp-line)}
.repo-page .repo-platform-filter{display:flex;align-items:center;gap:2px;padding:3px;border-radius:10px;background:var(--fasrun-bg-canvas);border:1px solid var(--fasrun-border-subtle);overflow-x:auto;max-width:100%}
.repo-page .repo-platform-filter button{display:inline-flex;flex:none;align-items:center;gap:6px;padding:0 11px;height:28px;border-radius:7px;font-size:12.5px;font-weight:500;color:var(--rp-sub)}
.repo-page .repo-platform-filter button:hover{color:var(--rp-ink)}
.repo-page .repo-platform-filter button[aria-pressed=true]{background:var(--rp-bg);color:var(--rp-ink);font-weight:600;box-shadow:var(--fasrun-shadow-xs)}
.repo-page .repo-platform-filter span{font-size:11px;line-height:1.6;padding:0 6px;border-radius:99px;background:var(--rp-gray);color:var(--rp-sub)}
.repo-page .repo-platform-filter button[aria-pressed=true] span{background:var(--rp-pale);color:var(--rp-blue)}
.repo-page .repo-query kbd{position:absolute;right:9px;top:50%;transform:translateY(-50%);font:11px/16px var(--fasrun-font-mono);background:var(--rp-gray);padding:0 4px;border:1px solid var(--rp-line);border-radius:4px;pointer-events:none}
.repo-page .repo-search button.fr-select.repo-sort{width:140px;justify-content:space-between}

@container repos (max-width:820px){.repo-page .repo-heading{align-items:flex-start;flex-direction:column}.repo-page .repo-header-stats{display:none}}
.repo-page .repo-search{min-width:0;flex-wrap:nowrap;gap:8px;--fasrun-control-height:34px;max-width:100%}
.repo-page .repo-query{position:relative;flex:1 1 260px;width:260px;min-width:0}
.repo-page .repo-query>svg,.repo-page .repo-query button{position:absolute;top:50%;transform:translateY(-50%);display:flex}
.repo-page .repo-query>svg{left:10px}
.repo-page .repo-query button{right:10px;color:var(--fasrun-color-placeholder)}
.repo-page :is(.field-input,.field-select){color:var(--rp-ink);background:var(--rp-bg);border:1px solid var(--rp-line)}
.repo-page .repo-search input.field-input{padding-inline:32px 44px;height:32px;font-size:13px;text-overflow:ellipsis}

.repo-page .repo-search button.fr-select{width:auto;flex:none;padding-inline:10px;gap:6px;height:32px;font-size:13px;font-weight:400;border-color:var(--rp-line);color:var(--rp-ink)}
.repo-page .repo-scroll{overflow:auto;flex:1;min-height:160px;contain:size;contain-intrinsic-block-size:160px}
.repo-page .repo-table{width:100%;min-width:1050px;border-collapse:separate;border-spacing:0;font-size:12px;line-height:18px;text-align:left}
.repo-page .repo-table :is(td,th){padding:14px 16px;vertical-align:middle;border-bottom:1px solid var(--fasrun-border-subtle)}
.repo-page .repo-table th{position:sticky;top:0;z-index:1;background:var(--fasrun-bg-canvas);color:var(--rp-sub);font-size:11.5px;letter-spacing:.02em;font-weight:600;padding-block:11px;white-space:nowrap}
.repo-page .repo-table td{max-width:240px;overflow-wrap:anywhere}
.repo-page .repo-table :is(td,th):first-child{padding-left:20px;max-width:450px;min-width:314px}
.repo-page .repo-table :is(td,th):last-child{padding-right:20px;text-align:right}
.repo-page .repo-table .repo-actions{gap:6px;flex-wrap:nowrap;justify-content:end}
.repo-page .repo-table .repo-actions button{white-space:nowrap}
.repo-page .repo-table .repo-actions [data-fasrun-button-variant=ghost]{box-shadow:none}
.repo-page .repo-table .repo-actions [data-fasrun-button-variant=secondary]{box-shadow:var(--fasrun-shadow-xs)}
.repo-page .repo-table tbody tr{cursor:pointer}
.repo-page .repo-table tbody tr:is(:hover,.selected){background:var(--fasrun-bg-canvas)}
.repo-page .repo-name{gap:12px;text-align:left;align-items:flex-start;max-width:100%;overflow-wrap:anywhere}
.repo-page .repo-name>span{min-width:0}
.repo-page .repo-name .repo-icon,.repo-page .repo-detail-icon{width:34px;height:34px;border-radius:9px;background:var(--fasrun-bg-canvas);border:1px solid var(--rp-line);color:var(--rp-ink);margin-top:2px}
.repo-page .repo-id{font:600 13px/20px var(--fasrun-font-mono);gap:8px}
.repo-page .repo-id .repo-tag{font:500 11px/16px var(--fasrun-font-sans);padding:1px 6px;border-radius:4px}
.repo-page .repo-stamp{font-size:12px;color:var(--rp-sub);gap:6px;flex-wrap:wrap;row-gap:1px;margin-top:3px}
.repo-page .repo-host,.repo-page .repo-branch{font:400 11.5px/18px var(--fasrun-font-mono);display:inline-flex;align-items:center;gap:3px}
.repo-page .repo-flow{display:block;font-size:12.5px;font-weight:500}
.repo-page .repo-env{display:block;width:fit-content;background:var(--fasrun-bg-canvas);color:var(--rp-sub);border:1px solid var(--rp-line);border-radius:5px;margin-top:4px;font-size:11.5px;padding:1px 7px}
.repo-page .repo-level{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.repo-page .repo-level .repo-tag{border-radius:6px;padding:2px 8px;font-weight:600;line-height:18px}
.repo-page .lvl-L3{background:var(--fasrun-color-success-bg);color:var(--fasrun-color-success);border-color:color-mix(in srgb,var(--fasrun-color-success) 35%,var(--rp-bg))}
.repo-page .repo-cap-hint{border-radius:5px;padding:2px 6px;font-size:11px;color:var(--fasrun-color-warning);background:var(--fasrun-color-warning-bg)}
.repo-page .repo-ci{display:inline-flex;align-items:center;gap:6px;white-space:nowrap;color:var(--rp-sub)}
.repo-page .repo-ci:before{content:'';background:var(--rp-line);width:7px;height:7px;border-radius:50%}
.repo-page .repo-zero{color:var(--rp-sub);padding-inline:10px}
.repo-page .repo-count{font-size:12.5px;font-weight:600}
.repo-page .repo-sync-note{margin-inline-start:auto}
.repo-page .repo-foot{padding:8px 20px;font:400 12px/16px var(--fasrun-font-sans);font-variant-numeric:tabular-nums;background:var(--fasrun-bg-canvas);color:var(--rp-sub)}
.repo-page .empty{flex:1 0 auto;justify-content:center;padding:64px 24px;display:flex;flex-direction:column;align-items:center;text-align:center}
.repo-page .repo-illustration{display:flex;gap:10px;margin-bottom:20px}
.repo-page .repo-illustration span{display:grid;place-items:center;width:44px;height:44px;border:1px solid var(--rp-line);border-radius:12px;background:var(--rp-bg);box-shadow:var(--fasrun-shadow-xs)}
.repo-page :is(.repo-illustration,.repo-platforms,.repo-name,.fr-drawer>header) .gitlab{color:#ea580c;background:#fff7ed;border-color:#fed7aa}
.repo-page :is(.repo-illustration,.repo-platforms,.repo-name,.fr-drawer>header) .gitee{color:#dc2626;background:#fef2f2;border-color:#fecaca}
.repo-page :is(.repo-illustration,.repo-platforms,.repo-name,.fr-drawer>header) .custom{color:#4f46e5;background:#eef2ff;border-color:#c7d2fe}
[data-theme=dark] .repo-page .repo-illustration span{background:var(--rp-gray);border-color:var(--rp-line)}
.repo-page .empty .repo-guide{color:var(--rp-blue);font-weight:500}
.repo-page .repo-guide:hover{text-decoration:underline}
.repo-page .empty h2{font-size:16px;font-weight:600;margin-bottom:8px}
.repo-page .empty p{max-width:448px;font-size:13.5px;line-height:1.6;color:var(--rp-sub);margin-bottom:24px}
.repo-page .empty code{font-family:var(--fasrun-font-mono,monospace)}
[data-theme=dark] .repo-page :is(.repo-name,.fr-drawer>header) :is(.gitlab,.gitee,.custom){background:var(--rp-gray);border-color:var(--rp-line);color:var(--rp-ink)}
.repo-page .fr-drawer{--rp-line:var(--fasrun-border-default);--rp-canvas:var(--fasrun-bg-canvas)}
[data-theme=light] .repo-page .fr-drawer{--rp-line:#e2e8f0;--rp-canvas:#f8fafc;--rp-sub:#64748b}
.repo-page .fr-drawer:not(:has(.ins-tabs))>header{border-bottom:1px solid var(--rp-line)}
.repo-page .repo-detail-icon{width:40px;height:40px;border-radius:10px;border:1px solid var(--rp-line);color:var(--rp-ink);background:var(--rp-canvas)}
.repo-page .repo-back{white-space:nowrap;flex:none}
.repo-page .repo-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.repo-page .repo-summary>div{display:grid;gap:4px}
.repo-page .ins-autonomy{grid-column:1/-1}
.repo-page .fr-drawer-heading{min-width:0;overflow-wrap:anywhere}
.repo-page .fr-drawer>.fr-overlay-content{display:flex;flex-direction:column;overflow:hidden}
.repo-page .repo-drawer-panel{min-height:0;flex:1}
.repo-page .ins-tabs{display:flex;gap:4px;padding-inline:22px;flex:0 0 40px;overflow-x:auto;scrollbar-width:none;border-bottom:1px solid var(--rp-line)}
.repo-page .ins-tabs button{display:flex;align-items:center;gap:6px;position:relative;white-space:nowrap;padding:0 12px;font-size:13px;font-weight:500;color:var(--rp-sub);outline-offset:-2px}
.repo-page .ins-tabs button[aria-selected=true]{color:var(--rp-blue);font-weight:600}
.repo-page .ins-tabs button[aria-selected=true]:after{position:absolute;content:'';bottom:0;inset-inline:10px;height:2px;border-radius:2px 2px 0 0;background:var(--fasrun-brand-500)}
.repo-page .ins-tabs button i{width:6px;height:6px;background:var(--fasrun-color-warning);border-radius:50%}
.repo-page .inspector-card{container:details / inline-size;display:flex;flex-direction:column;height:100%;background:var(--rp-canvas);overflow-wrap:anywhere}
.repo-page .ins-body{min-height:0;overflow:auto;flex:1;padding:20px 22px 28px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-content:start;container:inspector / inline-size}
.repo-page .ins-perm-bar,.repo-page .rt-sub,.repo-page .ins-k{color:var(--rp-sub);font-size:12px}
.repo-page .ins-k{margin-bottom:12px;font-size:13.5px;color:var(--rp-ink);font-weight:600}
.repo-page .ins-body>:is(.ins-perm-bar,.rt-sub,.ins-sec:nth-child(2),.ins-sec:last-of-type,.ins-source){grid-column:1/-1}
.repo-page .ins-sec{padding:16px;border:1px solid var(--rp-line);background:var(--rp-bg);border-radius:12px}
.repo-page .ins-sec :is(pre,.mono){display:block;font:12px/1.65 var(--fasrun-font-mono);white-space:pre-wrap;margin:4px 0 0}
.repo-page .ins-sec pre{border-radius:8px;background:var(--fasrun-bg-canvas);padding:12px}
.repo-page .ladder-steps{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}
.repo-page .ladder-step{padding:6px 10px;border:1px solid var(--rp-line);border-radius:8px;font-size:13px}
.repo-page .ladder-step.active{background:var(--rp-pale);color:var(--rp-blue);border-color:var(--fasrun-brand-100)}
.repo-page .ins-foot{padding:13px 22px;gap:8px;border-top:1px solid var(--rp-line);background:var(--rp-bg);justify-content:flex-end;max-height:35%;overflow:auto;flex:none}
.repo-page .ins-foot .tenant-page{flex:1;min-width:min(100%,210px);padding:0;margin:0}
.repo-page .ins-foot fieldset{padding:0;margin:0;border:0;min-inline-size:0}
.repo-page .ins-foot .tenant-actions{display:flex;flex-wrap:wrap;gap:8px}
@container details (max-width:530px){
 .repo-page .ins-foot{padding:12px 16px}
 .repo-page .ins-foot .tenant-page{flex:1 0 100%}
 .repo-page .ins-foot .tenant-actions{justify-content:flex-end}
}
@container inspector (max-width:440px){.repo-page .ins-body .ins-sec{grid-column:1/-1}}
.repo-page .fr-provider-heading h2{scrollbar-width:none}
.repo-page .fr-drawer>.fr-overlay-content{padding:0}
.repo-page .repo-form{display:flex;flex-direction:column;height:100%}

.repo-page .repo-form fieldset{border:none;min-inline-size:0;min-height:0;flex:1;overflow:auto;padding:20px 22px 28px;background:var(--rp-canvas);margin:0;container:editor / inline-size}
.repo-page .repo-form .field-group{margin:0;gap:6px}
.repo-page .repo-form-card{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;padding:16px;border:1px solid var(--rp-line);border-radius:12px;background:var(--rp-bg)}
.repo-page .repo-form-card+.repo-form-card{margin-top:16px}
.repo-page .repo-form-card h3{font-size:13.5px;line-height:1.5;font-weight:600}
.repo-page .repo-form-card .repo-limit,.repo-page .repo-choice:first-child{margin-top:0}
.repo-page .repo-form-card .field-group{min-width:0}
.repo-page .repo-form-card .field-label{font-size:12.5px;font-weight:600}
.repo-page .repo-form .field-label b{color:var(--fasrun-color-danger)}
.repo-page .repo-notice{color:var(--rp-blue);background:var(--rp-pale);border:1px solid var(--fasrun-brand-100);padding:12px 14px;border-radius:8px;font-size:12.5px;line-height:1.55;display:flex;gap:10px;align-items:flex-start}
.repo-page .repo-notice svg{flex:none;margin-top:2px}
.repo-page .repo-notice code{font:11.5px var(--fasrun-font-mono,monospace);padding:1px 5px;border-radius:4px;background:var(--fasrun-brand-100)}
.repo-page .repo-platforms,.repo-page .repo-defaults{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.repo-page .repo-defaults{gap:14px 16px}
.repo-page .repo-platforms button{display:flex;align-items:center;gap:11px;min-height:61px;border:1.5px solid var(--rp-line);border-radius:10px;padding:11px 12px;line-height:1.3;font-size:13px;text-align:left;font-weight:600;overflow-wrap:anywhere}
.repo-page .repo-platforms button:disabled{color:var(--rp-sub);cursor:not-allowed;opacity:1}
.repo-page .repo-platforms .platform-icon{display:grid;place-items:center;flex:none;width:36px;height:36px;background:var(--rp-canvas);border:1px solid var(--rp-line);border-radius:10px}
.repo-page .repo-platforms small{display:block;margin-top:2px;font:400 11.5px/1.35 var(--fasrun-font-sans);color:var(--rp-sub)}
.repo-page .repo-label-row,.repo-page .repo-level-head{display:flex;align-items:center;gap:4px 8px;flex-wrap:wrap}
.repo-page .repo-label-row{justify-content:space-between}
.repo-page .repo-label-row button{color:var(--rp-blue);font-size:12px}
.repo-page .repo-label-row button:hover{text-decoration:underline}
.repo-page .repo-label-row small{font-size:11.5px;color:var(--rp-sub)}
.repo-page .repo-path{display:flex;align-items:stretch;overflow:hidden;border:1px solid var(--rp-line);border-radius:var(--fasrun-control-radius);font:400 13px var(--fasrun-font-mono,monospace)}
.repo-page .repo-path:has([aria-invalid=true]){border-color:var(--fasrun-color-danger);box-shadow:0 0 0 3px var(--fasrun-color-danger-bg)}
.repo-page .repo-path span{display:flex;align-items:center;padding:0 11px;border-right:1px solid var(--rp-line);background:var(--rp-gray);color:var(--rp-sub);font-size:12.5px}
.repo-page .repo-path input{flex:1;min-width:0;height:var(--fasrun-control-height);padding:0 12px;border:none;background:transparent;outline:none}
.repo-page .repo-path small{margin:auto 8px auto 0;font-size:10.5px;font-weight:700;color:var(--rp-blue);background:var(--rp-pale);border:1px solid var(--fasrun-brand-100);padding:2px 7px;border-radius:5px}
.repo-page .repo-choice{display:flex;align-items:flex-start;gap:11px;padding:12px 14px;border:1.5px solid var(--rp-line);border-radius:10px;cursor:pointer;margin-top:8px}
.repo-page .repo-platforms [aria-checked=true],.repo-page .repo-choice:has(:checked){background:var(--rp-pale);border-color:var(--fasrun-brand-500);box-shadow:0 0 0 2px color-mix(in srgb,var(--fasrun-brand-500) 12%,transparent)}
.repo-page .repo-choice input{width:16px;height:16px;flex:none;appearance:none;border:2px solid var(--fasrun-border-strong);background:var(--rp-bg);border-radius:50%;margin:2px 0 0}
.repo-page .repo-choice input:checked{border:5px solid var(--fasrun-brand-600)}
@media (forced-colors:active){.repo-page .repo-choice input{appearance:auto}}
.repo-page .repo-level-head{font-size:12px;font-weight:500;color:var(--rp-sub)}
.repo-page .repo-level-head strong{font-size:13.5px;color:var(--rp-ink)}
.repo-page [data-level=L2] .repo-level-head span{color:var(--rp-blue)}
.repo-page [data-level=L3] .repo-level-head span{color:var(--fasrun-color-success)}
.repo-page .repo-level-head em{font-style:normal;font-size:11px;color:var(--fasrun-color-warning);border-radius:5px;padding:2px 7px;font-weight:600}
.repo-page .repo-choice small{display:block;color:var(--rp-sub);font-size:12px;margin-top:2px}
.repo-page .repo-choice:has(:disabled){cursor:not-allowed}
.repo-page .repo-limit{display:flex;align-items:flex-start;gap:9px;margin-top:10px;font-size:12px;line-height:19px;color:var(--rp-sub)}
.repo-page .repo-limit>svg{flex:none;margin-top:2px}
.repo-page .repo-limit[data-restricted=true],.repo-page .repo-level-head em{background:color-mix(in srgb,var(--fasrun-color-warning-bg) 42%,var(--rp-bg));color:color-mix(in srgb,var(--fasrun-color-warning) 85%,var(--rp-ink));border:1px solid color-mix(in srgb,var(--fasrun-color-warning) 35%,var(--fasrun-color-warning-bg))}
.repo-page .repo-limit[data-restricted=true]{padding:10px 13px;border-radius:8px}
.repo-page .repo-policy-link{margin-inline-start:6px;white-space:nowrap;font-weight:600;text-decoration:underline;text-underline-offset:3px}
.repo-page .repo-policy-link:hover{color:var(--rp-ink)}
.repo-page .repo-error{margin-top:10px;color:var(--fasrun-color-danger);font-size:13px}
.repo-page .repo-form footer{justify-content:flex-end;border-top:1px solid var(--rp-line);padding:13px 22px;background:var(--rp-bg);flex:none}
@media(max-width:540px){
 .repo-page .repo-form fieldset,.repo-page .ins-body,.repo-page .repo-form footer{padding-inline:14px}
 .repo-page .repo-form-card,.repo-page .ins-sec{padding:12px}
 .repo-page .ins-tabs{padding-inline:6px}
 .repo-page .ins-tabs button{padding-inline:8px}
}
@container editor (max-width:410px){.repo-page .repo-defaults{grid-template-columns:1fr}.repo-page .repo-platforms button{padding:10px 7px;gap:6px}}
@container editor (max-width:380px){.repo-page .repo-platforms{grid-template-columns:1fr}}
@media(prefers-reduced-motion:no-preference){
 .repo-page .syncing{animation:rp-spin 1s linear infinite}
 @keyframes rp-spin {to{transform:rotate(360deg)}}
}
.repo-page .repo-actions{flex-wrap:wrap}

@container repos (max-width:1100px){.repo-page .repo-search{width:100%}}
@container repos (max-width:560px){
 .repo-page .repo-heading{align-items:flex-start;flex-direction:column}
 .repo-page .repo-sync-note{order:1;flex-basis:100%}
 .repo-page .repo-search{flex-wrap:wrap}.repo-page .repo-search .fr-select{padding-inline:5px;flex:auto}.repo-page .repo-query{flex-basis:100%}
 .repo-page .empty{padding:48px 16px}
}
.repo-page .repo-kpis,.repo-page .rp-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;flex:none;margin-bottom:20px}
.repo-page .repo-kpis article{background:var(--rp-bg);border:1px solid var(--rp-line);border-radius:12px;padding:14px 16px;box-shadow:var(--fasrun-shadow-xs);font-size:12px;color:var(--rp-sub)}
.repo-page .repo-kpis article>header{display:flex;gap:6px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.repo-page .repo-kpis article small{font-size:11px;line-height:18px;font-weight:500;border:1px solid var(--rp-line);background:var(--rp-gray);padding:0 7px;border-radius:99px}
.repo-page .repo-kpis article small.rp-live{color:var(--rp-blue)}
.repo-page .repo-kpis article small:is(.rp-bad,.rp-warn,.rp-live,.rp-ok){background:color-mix(in srgb,currentColor 7%,var(--rp-bg));border-color:color-mix(in srgb,currentColor 24%,var(--rp-bg))}
.repo-page .repo-kpis article>div{font-size:11.5px;margin-top:6px}
.repo-page .repo-kpis strong,.repo-page .rp-metrics strong{color:var(--rp-ink);font-size:21px;letter-spacing:-.02em;margin-right:8px;font-variant-numeric:tabular-nums}
.repo-page .rp-bad{color:var(--fasrun-color-danger)}
.repo-page .rp-warn{color:var(--fasrun-color-warning)}
.repo-page .rp-ok{color:var(--fasrun-color-success)}
.repo-page .repo-ci.healthy:before{background:var(--fasrun-color-success)}
.repo-page .repo-ci:is(.degraded,.disabled,.failed,.error):before{background:var(--fasrun-color-danger)}
.repo-page .rp-wide{grid-column:1/-1;min-width:0;overflow-wrap:anywhere}
.repo-page .rp-callout,.repo-page .rp-field,.repo-page .rp-list a,.repo-page .rp-metrics span{border-radius:8px;background:var(--rp-gray);padding:10px 12px;font-size:12px}
.repo-page .rp-callout{margin-top:8px;border:1px solid color-mix(in srgb,currentColor 20%,transparent)}
.repo-page .rp-field{display:grid;gap:6px;grid-template-columns:minmax(96px,28%) 1fr;margin:6px 0}
.repo-page .rp-field code{display:block;font:12px/1.7 var(--fasrun-font-mono);white-space:pre-wrap}
.repo-page .rp-metrics{gap:6px;margin-block:14px}
.repo-page .rp-metrics strong{display:block;font-size:17px}
.repo-page .rp-pair,.repo-page .rp-list a{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-bottom:8px}
.repo-page .ins-sec p{margin-block:6px 10px;font-size:12px}
.repo-page .ins-sec h3{font-size:14px}
.repo-page .rp-switch{display:flex;background:var(--rp-gray);border-radius:8px;padding:3px;gap:2px}
.repo-page .rp-switch button{font-size:12px;padding:4px 10px;border-radius:6px}
.repo-page .rp-switch [aria-pressed=true]{color:var(--rp-blue);background:var(--rp-bg);box-shadow:var(--fasrun-shadow-xs)}
.repo-page .rp-link,.repo-page .rp-list a,.repo-page .rp-dialog a,.repo-page .rp-callout button{display:inline-flex;color:var(--rp-blue);text-decoration:none;font-weight:500}
.repo-page .rp-list a{display:flex}
.repo-page .rp-link{margin-top:12px}
.repo-page .rp-legacy{background:var(--fasrun-color-warning-bg);border-color:color-mix(in srgb,var(--fasrun-color-warning) 32%,transparent)}
.repo-page .rp-danger{border-color:color-mix(in srgb,var(--fasrun-color-danger) 40%,transparent)}
.repo-page .rp-query{width:100%;background:var(--rp-bg);border-radius:8px;border:1px solid var(--rp-line);padding:7px 10px;margin-block:6px 12px}
.repo-page .rp-modules{border-collapse:collapse;width:100%;text-align:left;font-size:12px}
.repo-page .rp-modules :is(td,th){padding:9px 5px;border-bottom:1px solid var(--rp-line)}
.repo-page .rp-modules th{background:var(--rp-gray);white-space:nowrap}
.repo-page .rp-dialog{display:grid;gap:14px;overflow-wrap:anywhere}
.repo-page .ins-body>.ins-autonomy{grid-column:1/-1}
@container repos (max-width:880px){.repo-page .repo-kpis{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}}
@container inspector (max-width:420px){.repo-page .rp-metrics{grid-template-columns:1fr 1fr}.repo-page .rp-field{grid-template-columns:1fr}}
`;
