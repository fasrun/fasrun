import { terminalStyles } from './terminal-styles.js';
export const inspectorStyles = `
${terminalStyles}
.wi .wi-flow{display:grid;gap:10px;min-width:0;overflow-wrap:anywhere;font-size:13px;line-height:1.6}
.wi .wi-flow summary{cursor:pointer;font-weight:600}
.wi .wi-flow .wi-line{flex-wrap:wrap}
.wi .wi-number{display:inline-grid;place-items:center;min-width:23px;height:23px;border-radius:50%;color:light-dark(#1d4ed8,#bfdbfe);background:light-dark(#eff6ff,#172554)}
.wi .wi-kind,.wi .wi-refs code{font-size:11.5px;line-height:1.6;padding:2px 7px;background:var(--fasrun-bg-canvas);border:1px solid var(--line);border-radius:6px}
.wi .wi-flow-info,.wi .wi-flow-scope{display:flex;align-items:center;gap:8px;padding:9px 12px;font-size:12px;border-radius:8px}
.wi .wi-flow-info,.wi .wi-kind[data-kind=system]{background:light-dark(#eff6ff,#172554);color:light-dark(#1d4ed8,#bfdbfe)}
.wi .wi-flow-scope,.wi .wi-kind[data-kind=agent]{background:light-dark(#f5f3ff,#2e2050);color:light-dark(#6d28d9,#ddd6fe)}
.wi .wi-kind[data-kind=human_gate]{background:light-dark(#fffbeb,#442309);color:light-dark(#b45309,#fde68a)}
.wi .wi-refs{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:12px}
.wi .wi-refs code{white-space:normal;max-width:100%;overflow-wrap:anywhere}
.wi .wi-flow table{width:100%;table-layout:fixed;text-align:left;border-collapse:collapse}
.wi .wi-flow td,.wi .wi-flow th{padding:8px 4px;border-bottom:1px solid var(--line);vertical-align:top}
.wi .wi-flow [data-level=blocking],.wi .wi-flow [data-level=failed]{color:light-dark(#b91c1c,#fca5a5)}
.wi .wi-flow [data-level=warning]{color:light-dark(#b45309,#fcd34d)}
.wi .wi-flow [data-level=passed]{color:light-dark(#047857,#6ee7b7)}

.wl-slot[data-editing=true] .fr-backdrop:has(.wi-heading){display:none}
.fr-backdrop[data-drawer=true]:has(.wi-heading){overflow:clip;grid-template-columns:minmax(0,1fr)}
.fr-drawer:has(.wi-heading){transition:width .28s cubic-bezier(.16,1,.3,1);max-width:100%;overflow:hidden}
.fr-drawer:has(.wi-heading[data-full=true]){width:min(1160px,95vw)}
.fr-drawer:has(.wi-heading[data-full=false]){width:min(460px,100vw)}
.fr-drawer>header:has(.wi-heading){position:relative;padding:0;display:block;margin:0;height:auto;border-color:var(--fasrun-border-default);max-height:53dvh;overflow:auto}
.fr-drawer>header:has(.wi-heading) .fr-drawer-close{position:absolute;right:18px;top:14px;width:28px;height:28px;padding:0}
.wi{--paper:var(--fasrun-color-surface);--line:var(--fasrun-border-default);--muted:var(--fasrun-color-text-muted);--ink:var(--fasrun-color-text-primary);--brand:var(--fasrun-brand-500);--wl-blue:var(--brand);font-family:inherit;font-size:13.5px;font-weight:400;line-height:1.55;color:var(--ink);overflow-wrap:anywhere}
.wi *{box-sizing:border-box;min-width:0}
.wi-heading{display:grid;gap:12px;padding:15px 20px 14px}
.wi .wi-line,.wi .wl-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.wi .wi-top{padding-right:40px;min-height:28px;flex-wrap:nowrap;align-items:flex-start}
.wi .wi-actions,.wi .wi-right,.wi .wi-status{margin-left:auto;flex-shrink:0}
.wi .wi-top code{font:600 12.5px/1.6 var(--fasrun-font-mono,monospace);color:var(--muted)}
.wi .wi-top .wi-title code{font-size:18px;color:var(--fasrun-color-text-secondary)}
.wi .wi-title h2{font-size:19px;font-weight:700;letter-spacing:-.02em;margin:0;line-height:1.3}
.wi h3{margin:0;font-size:14px}
.wi dl{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:0}
.wi-heading dl{grid-template-columns:repeat(3,minmax(0,1fr)) fit-content(35%)}
.wi-heading[data-full=true] dl{grid-template-columns:repeat(7,minmax(0,1fr)) max-content}
.wi dt,.wi small,.wi .wi-card p{font-size:11.5px;color:var(--muted)}
.wi dd{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600;margin:2px 0 0}
.wi-heading[data-full=true] dd{font-size:12.5px}
.wi dd:nth-child(2){font-variant-numeric:tabular-nums}
.wi button:not(.fr-btn,.wl-option){font:inherit;display:inline-flex;align-items:center;gap:6px;justify-content:center;font-size:12px;font-weight:500;background:var(--paper);color:var(--ink);border:1px solid var(--line);border-radius:7px;padding:0 10px;min-height:30px;box-shadow:var(--fasrun-shadow-xs);cursor:pointer;white-space:nowrap}
.wi button:disabled{opacity:.57;cursor:not-allowed}
.wi button:not(:disabled):hover{color:var(--fasrun-brand-600);border-color:var(--fasrun-brand-300)}
.wi button:is(.wi-brand,.wl-primary):not(.fr-btn){background:var(--brand);color:white;border-color:transparent}
.wi-heading .wi-actions button.wi-expand:not(:disabled):hover{background:var(--fasrun-bg-canvas,#f8fafc);color:var(--ink);border-color:var(--fasrun-border-strong,#cbd5e1)}
.wi button.wi-brand:disabled{opacity:.65}
.wi .wd-tabs{display:flex;gap:4px;overflow-x:auto;margin-bottom:-14px}
.wi .wd-tabs button[role=tab]{background:transparent;border:0;box-shadow:none;border-radius:0;padding:8px 13px 10px;gap:7px;font-size:13px;color:var(--muted);border-bottom:2px solid transparent}
.wi .wd-tabs button[aria-selected=true]{color:var(--fasrun-brand-600);font-weight:600;border-color:currentColor}
.wi .wd-tabs span,.wi .wi-status{font-size:11px;padding:0 6px;border-radius:10px;background:color-mix(in srgb,currentColor 7%,var(--paper))}
.wi .wi-status[data-state=approved]{color:light-dark(#047857,#6ee7b7)}
.wi-content[hidden]{display:none}

.wi-heading[data-full=true]:not(.wr-heading){grid-template-columns:minmax(0,1fr);padding:18px 24px 14px;gap:14px}
.fr-drawer>header:has(.wi-heading[data-full=true]:not(.wr-heading)) .fr-drawer-close{top:17px;right:12px}
.wi-heading[data-full=true]:not(.wr-heading) .wi-top{align-items:center;padding-right:34px}
.wi-heading[data-full=true]:not(.wr-heading) .wi-title{flex-wrap:nowrap;gap:10px;flex:1}
.wi-heading[data-full=true]:not(.wr-heading) .wi-title code{color:var(--muted);flex:none;line-height:1.35}
.wi-heading[data-full=true] .wi-title .wl-badge{flex:none}
.wi-heading[data-full=true]:not(.wr-heading) h2{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.wi-heading[data-full=true] dl>div:nth-child(4) dd{font-family:var(--fasrun-font-mono,monospace)}
.wi-heading[data-full=true] .wd-tabs{margin-top:0}
.wi-heading[data-full=true] .wd-tabs button[role=tab]{padding-block:7px 10px}
.wi-heading[data-full=true] .wi-actions button.wi-brand{background:#2563eb;font-size:12.5px}
.wi-content[data-full=true]{--wi-scroll-padding:20px 24px}
.wi-content[data-full=true] .wi-foot{flex:none;padding:12px 24px calc(12px + env(safe-area-inset-bottom))}
.wi-content[data-full=true] .wi-foot small{font-size:12px}
.wi-content[data-runs=true] .wi-main{grid-template-columns:minmax(0,1fr);gap:16px}
.wi .wi-run-stats{gap:12px}
.wi .wi-run-stats>div,.wi-run-table{background:var(--paper);border:1px solid var(--line);border-radius:12px}
.wi .wi-run-stats>div{padding:13px 15px}
.wi .wi-run-stats dd{font-size:16px;margin-top:4px;font-variant-numeric:tabular-nums}
.wi-run-table{overflow:auto}
.wi .wi-run-table table{width:100%;min-width:0;table-layout:auto;border-collapse:collapse;text-align:left;font-size:12.5px;line-height:1.5;white-space:nowrap}
.wi .wi-run-table :is(th,td){padding:13px 14px;white-space:nowrap;border-bottom:1px solid var(--fasrun-border-subtle)}
.wi .wi-run-table th{background:var(--fasrun-bg-canvas);color:light-dark(#64748b,#afbed4);font-size:12px;font-weight:500;padding-block:10px}
.wi-run-table th:last-child,.wi-run-table td:last-child{text-align:right}
.wi-run-table th:not(:nth-child(3)){width:1%}
.wi-run-table .wi-run-machine{min-width:284px;max-width:0}
.wi-run-machine>div{display:flex;align-items:baseline;gap:5px}
.wi-run-machine span{flex:none}
.wi .wi-run-machine code{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:12px/1.5 var(--fasrun-font-mono,monospace);color:var(--muted)}
.wi-run-table tr:last-child td{border:0}
.wi .wi-run-table button:not(.fr-btn){font-size:11.5px;min-height:25px;padding:0 8px;line-height:1.2}
.wi .wi-run-table button.wi-open-terminal{border:0;box-shadow:none;background:transparent;color:light-dark(#475569,#b5c3d4);font-weight:600}
.wi .wi-run-table button.wi-open-terminal:is(:hover,:focus-visible){color:var(--ink);background:light-dark(#f1f5f9,#263347)}
.wi .wi-run-table button.wi-run-link{padding:0;border:0;box-shadow:none;color:var(--fasrun-brand-600);font-size:12.5px;font-weight:600}
.wi-run-note{display:flex;align-items:flex-start;gap:8px;font-size:12.5px;background:var(--fasrun-brand-50);color:var(--fasrun-brand-600);border:1px solid light-dark(#bfdbfe,#1e40af);border-radius:10px;padding:10px 13px}
.wi-run-note svg{flex:none;margin-top:2px}
@container(max-width:460px){.wi .wi-run-stats>div:nth-child(n+3){grid-column:1/-1}}
@container(max-width:720px){.wi .wi-run-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.wi-content[data-full=true] .wi-foot{padding-inline:12px}}
@media(max-width:760px){.wi-heading[data-full=true]:not(.wr-heading){padding-inline:12px}.wi-heading[data-full=true]:not(.wr-heading) .wi-top{flex-wrap:wrap}.wi-heading[data-full=true]:not(.wr-heading) .wi-title{flex-basis:100%}.wi-heading[data-full=true]:not(.wr-heading) .wi-actions{flex-shrink:1;margin-left:0}}

.wi-heading .wi-actions button.wi-shrink{border-color:transparent;box-shadow:none}
.wi .wi-progress small{font:11.5px/1.6 var(--fasrun-font-mono,monospace)}
.wi .wi-progress small,.wi dt{color:light-dark(#61728b,#afbed4)}
.wi .wi-status{display:inline-flex;align-items:center;gap:5px;padding:1px 7px;border:1px solid color-mix(in srgb,currentColor 30%,transparent);border-radius:6px;font-size:11.5px}
.wi .wi-layer[data-state=in_review]{background:linear-gradient(light-dark(#fffdf6,#2e2312),var(--paper));border-color:light-dark(#fbbf24,#854d0e)}
.wi .wi-section h3{font-size:15px}
.wi .wi-section small,.wi .wi-layer small,.wi .wi-review p,.wi .wi-person div{color:light-dark(#64748b,#afbed4);font-size:12px}
.wi .wi-section button:not(.fr-btn),.wi .wi-question button:not(.fr-btn){font-size:12.5px;font-weight:500;line-height:1.2;min-height:30px;padding:0 10px;border-radius:8px}
.wi .wi-layer{display:grid;gap:12px}
.wi .wi-layer>.wi-line:first-child{gap:7px}
.wi .wi-layer small{font-family:var(--fasrun-font-mono,monospace);font-weight:500}
.wi .wi-layer .wi-status[data-state=approved]{gap:4px;font-weight:500;line-height:1.5;background:light-dark(#ecfdf5,#102d27);border-color:light-dark(#a7f3d0,#06694d)}
.wi .wi-goal{font-size:13px;line-height:1.5;white-space:pre-wrap}
.wi .wi-review{padding-top:10px;border-top:1px solid var(--fasrun-border-subtle)}
.wi .wi-review p{margin:0;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.wi .wi-review a{text-decoration:none;color:var(--brand)}
.wi .wi-review .wi-avatar{width:20px;height:20px;font-size:10px;margin-right:2px}
.wi .wi-people,.wi .wi-conditions{display:grid;gap:12px}
.wi .wi-people h3,.wi .wi-conditions h3{font-size:13.5px}
.wi .wi-people>div{display:grid;gap:10px}
.wi .wi-person{display:flex;align-items:center;gap:9px}
.wi .wi-person strong{font-size:12.5px;color:var(--ink)}
.wi .wi-avatar{flex:none}
.wi .wi-avatar[data-tone=requirements]{background:light-dark(#e0f2fe,#153349);color:light-dark(#0369a1,#7dd3fc);border-color:light-dark(#bae6fd,#075985)}
.wi .wi-avatar[data-tone=design]{background:light-dark(#ede9fe,#342550);color:light-dark(#6d28d9,#c4b5fd);border-color:light-dark(#ddd6fe,#6d28d9)}
.wi .wi-avatar[data-tone=merge],.wi .wi-avatar[data-tone=tasks]{background:light-dark(#d1fae5,#102d27);color:light-dark(#047857,#6ee7b7);border-color:light-dark(#a7f3d0,#06694d)}
.wi .wi-plan{display:grid;gap:12px}
.wi .wi-plan h3{font-size:13.5px}
.wi .wi-card.wi-plan>p{margin:0;color:light-dark(#475569,#c5c5cd);font-size:13.5px;line-height:1.65}
.wi .wi-plan ol{display:grid;gap:8px;margin:4px 0 0;padding:0;list-style:none}
.wi .wi-plan li{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 12px;background:var(--fasrun-bg-canvas);border:1px solid var(--fasrun-border-subtle);border-radius:8px}
.wi .wi-plan .wi-run-status{flex:none;line-height:1.45}
.wi .wi-plan [data-state=completed]{background:light-dark(#ecfdf5,#102d27);border-color:light-dark(#a7f3d0,#06694d)}
.wi .wi-plan [data-state=running]{background:light-dark(#f5f3ff,#2e2050);border-color:light-dark(#ddd6fe,#6d28d9)}
.wi .wi-plan [data-state=pending]{background:var(--fasrun-bg-subtle);border-color:var(--line)}
.wi .wi-plan [data-state=waiting],.wi .wi-plan [data-state=waiting_gate],.wi .wi-plan [data-state=blocked]{--run-color:light-dark(#b45309,#fcd34d)}
.wi .wi-review-head :is(a,button).wi-right{display:inline-flex;gap:6px;align-items:center;justify-content:center;white-space:nowrap;line-height:1;font-weight:500;height:25px;min-height:25px;padding:0 8px;font-size:11.5px;border-radius:6px;border:1px solid var(--line);box-shadow:var(--fasrun-shadow-xs);color:var(--ink);text-decoration:none;background:var(--paper)}
.wi .wi-review-head a.wi-right:hover{background:var(--fasrun-bg-canvas);border-color:var(--fasrun-border-strong)}
.wi .wi-conditions .wi-right{font-size:12px;font-weight:600;color:light-dark(#b45309,#fdba74)}
.wi .wi-conditions [data-met=true]{color:light-dark(#047857,#6ee7b7)}
.wi .wi-conditions [data-state]{font-size:12.5px;line-height:1.45}
.wi .wi-conditions [data-state]+[data-state]{margin-top:-3px}
.wi .wi-conditions [data-state] svg{color:var(--run-color,#94a3b8)}
.wi .wi-conditions [data-state=pending]{color:var(--fasrun-color-text-secondary)}
.wi .wi-card.wi-no-pr{padding:30px;color:light-dark(#64748b,#afbed4)}
.wi .wi-layer[data-state=in_review] .wi-review a{margin-left:auto;border:1px solid var(--line);background:var(--paper);color:var(--ink);padding:4px 9px;border-radius:6px;text-decoration:none}
.wi .wi-related{display:grid;grid-template-columns:36px minmax(0,1fr);gap:6px}
.wi .wi-related button.wi-prs{white-space:normal;text-align:left;border:0;padding:0;box-shadow:none;justify-content:start;color:var(--muted);min-height:0}
.wi .wi-auth{margin-top:10px;color:var(--muted);font-size:12px}
.wi .wi-auth summary{cursor:pointer}
.wi .wi-status[data-state=in_review],.wi .wi-pending{background:light-dark(#fffbeb,#381e11);color:light-dark(#b45309,#fed7aa);border-color:light-dark(#fcd34d,#b45309)}
.wi .wi-pending{display:flex;gap:8px;border:1px solid light-dark(#fde68a,#b45309);padding:11px 14px;border-radius:10px;font-size:12.5px}
.wi .wi-pending svg{flex:none;margin-top:2px}
.wi-content{display:flex;height:100%;min-height:0;flex:1 1 0%;flex-direction:column;container-type:inline-size}
.wi-content .wi-scroll,.wl .fr-drawer .wi-content .wi-scroll.wl-preview{display:grid;align-content:start;grid-template-columns:minmax(0,1fr);flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;gap:16px;padding:var(--wi-scroll-padding,20px);background:var(--fasrun-bg-canvas);border-radius:0;margin:0}
.wi-content[data-full=true][data-side=true] .wi-scroll{grid-template-columns:minmax(0,1fr) 28%}
.wi .wi-main,.wi .wi-side{display:grid;gap:14px;align-content:start}
.wi .wi-main:empty{display:none}
.wi .wi-card,.wi .wl-focus{background:var(--paper);border:1px solid var(--line);border-radius:12px;padding:15px 17px;box-shadow:var(--fasrun-shadow-xs)}
.wi .wi-card>p{margin:10px 0 0;font-size:12px}
.wi .wi-card a{color:var(--fasrun-brand-600);font-size:12px}
.wi .wi-card b{color:var(--ink)}
.wi .wi-empty,.wi .wi-main>small{text-align:center;padding-block:34px;color:var(--muted)}
.wi .wi-foot{padding:12px 20px;border-top:1px solid var(--line)}
.wi .wi-error{background:light-dark(#fef2f2,#36191d);border-color:light-dark(#fecaca,#842b35)}
.wi .wi-error>b{color:light-dark(#b91c1c,#fca5a5)}
.wi .wi-notices:not([hidden]){display:grid;gap:14px}
.wi .wi-question{display:grid;gap:10px;padding:14px 16px;box-shadow:none;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",Inter,system-ui,sans-serif;line-height:1.5;-webkit-font-smoothing:antialiased}
.wi .wi-question:not(.wi-error){background:light-dark(#fff8f1,#321f14);border-color:light-dark(#fdba74,#9a4e1c)}
.wi .wi-question>.wi-line:first-child{color:light-dark(#c2410c,#fdba74);font-size:13px;gap:7px}
.wi .wi-error>.wi-line:first-child{color:light-dark(#b91c1c,#fca5a5);font-weight:700}
.wi .wi-question>.wi-line>span{font-weight:500}
.wi .wi-question>p{margin:0;color:var(--ink);font-size:13.5px;line-height:1.55}
.wi .wi-question button:not(.fr-btn){white-space:normal;text-align:left;max-width:100%;overflow-wrap:anywhere}
.wi .wi-question input{flex:1;border-radius:7px;padding:6px 10px;background:var(--paper);border:1px solid var(--line);font:inherit;color:inherit}
.wi-heading .wl-badge[data-fasrun-status=waiting_input]{display:inline-flex;align-items:center;gap:5px}

.fr-drawer>header:has(.wi-heading[data-full=false] .wi-ticket){--wi-close-top:26px}
.fr-drawer>header:has(.wi-heading[data-full=false]) .fr-drawer-close{top:var(--wi-close-top,14px);right:16px;box-shadow:inset 0 0 0 1px var(--fasrun-border-default);border-radius:6px}
.fr-drawer>header:has(.wi-heading[data-full=false]) .fr-drawer-close svg{width:14px;height:14px}
.wi[data-full=false] {
  --subtle:var(--fasrun-bg-canvas);
  --accent:light-dark(#1b56c6,#93c5fd);
  --soft:light-dark(#eff6ff,#172554);
  --positive:light-dark(#047857,#6ee7b7);
  --danger:light-dark(#b91c1c,#fca5a5);
  & button:not(.fr-btn){min-height:26px;padding:0 8px;font-size:11.5px;gap:5px;border-radius:6px;box-shadow:none}
  & button.wi-copy{font-size:11.5px;line-height:1.5;background:var(--subtle);color:var(--fasrun-color-text-secondary);min-height:21px;max-width:100%}
  & .wi-copy code,.wi-workflow div,.wi-ident .wi-ticket,.wi-latest small,.wi-pr-row strong,.wi-source small,.wi-pill{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
  & .wi-copy svg{flex:none}
  & .wi-ident{display:grid;grid-template-columns:minmax(0,1fr);gap:6px}
  & .wi-ident .wi-line{gap:6px;flex-wrap:nowrap}
  & .wi-ident .wl-badge{flex:none}
  & .wi-latest{min-height:74px}
  & .wi-workflow{height:32px}
  & .wi-workflow[aria-busy=true] div,& .wi-skeleton:before,& .wi-skeleton:after{content:"";display:block;height:10px;border-radius:4px;background:var(--line);width:58%}
  & .wi-skeleton.wi-card{display:grid;align-content:center;gap:9px;grid-template-columns:1fr;padding:14px 15px}
  & .wi-skeleton:after{width:83%}
  & .wi-delivery.wi-skeleton{min-height:144px}
  & .wi-archived{padding:9px 12px;border-radius:10px;border:1px solid var(--line);background:light-dark(#f1f5f9,#283244);color:var(--fasrun-color-text-secondary);line-height:18px}
  & .wi-archived svg{flex:none}
  & .wi-ident .wi-ticket{grid-column:1/-1;width:fit-content;max-width:100%;display:flex;gap:4px;align-items:center}
  & .wi-ticket span{overflow:hidden;text-overflow:ellipsis}
  & .wi-ticket svg{flex:none}
  & .wi-latest>div:first-child .wi-line{gap:7px;flex-wrap:nowrap}
  & .wi-latest strong{font-size:13px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
  & .wi-latest .wr-clock,& .wi-latest .wi-pill{flex:none;white-space:nowrap}
  & .wi-latest .wi-pill{font-weight:600;padding:2px 7px}
  & .wi-delivery h3 span{display:inline-flex;gap:4px;align-items:center}
  & .wi-progress h3 span{padding:2px 8px;font-size:11.5px;background:light-dark(#f1f5f9,#283244)}
  & .wi-progress li[data-state=running] button small{font-weight:600}
  & .wi-progress li[data-state=pending] button i{border-color:light-dark(#cbd5e1,#64748b)}

  & .wi-ident .wi-copy{padding-inline:8px;gap:6px}
  & .wi-ident .wi-copy code{font-size:12.5px}
  & .wi-ident .wl-badge[data-fasrun-status=executing]{background:var(--soft);color:var(--accent);border-color:color-mix(in srgb,var(--accent) 24%,var(--paper))}
  & .wi-progress li[data-state=running] button small{color:var(--fasrun-color-text-secondary)}
  & .wi-top .wi-expand{font-weight:600;padding-inline:9px}
  & .wi-foot button.wi-brand{background:light-dark(#1b56c6,#1d4ed8);font-weight:600}
  & .wi-latest .wi-line button:has(svg){font-size:0;gap:0;padding:0;width:30px;height:30px}

  & .wi-ident .wi-ticket,.wi-pill,.wi-pr-row span,.wi-progress h3 span,.wi-workflow>span{
    background:var(--subtle);border:1px solid var(--line);border-radius:6px;padding:2px 6px;font-size:11px;color:var(--fasrun-color-text-secondary);line-height:1.4;text-decoration:none
  }
  & .wi-ident .wi-ticket{font-family:var(--fasrun-font-mono,monospace);border-radius:20px}
  & .wi-top{align-items:center;padding-right:34px;flex-wrap:nowrap}
  & .wi-ident .wl-badge{border-radius:14px;font-size:11px;line-height:20px;padding-inline:7px}
  & .wi-ident .wl-badge[data-fasrun-status=executing]::before{content:"";width:7px;height:7px;display:inline-block;background:var(--positive);border-radius:50%;margin-right:4px}
  & .wi-copy [role=status]{position:absolute;z-index:1;background:var(--paper);padding:3px 6px;border:1px solid var(--line);border-radius:6px}
  & .wi-ident .wi-copy, & .wi-ident .wl-badge{max-width:100%;overflow:hidden;text-overflow:ellipsis}
  & .wi-ident .wi-ticket{padding:2px 8px;font-size:11.5px;font-weight:600;background:light-dark(#f1f5f9,#283244)}
  & .wi-ident a:hover{color:var(--accent)}
  & .wi-top code{font-size:12px;color:inherit}
  & .wi-title h2{font-size:15px;letter-spacing:normal;line-height:1.38;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  & dl{grid-template-columns:repeat(2,minmax(0,1fr));padding-top:8px;gap:8px 12px;border-top:1px solid var(--line)}
  & dt{font-size:11px}
  & dd{font-size:12px;margin-top:1px}
  & dl>div:nth-child(2) dd,.wi-latest strong,.wi-progress .wi-pill{font-family:var(--fasrun-font-mono,monospace)}
  & .wi-workflow{display:flex;align-items:center;gap:6px;font-size:11.5px;background:var(--subtle);border:1px solid var(--line);border-radius:7px;padding:6px 9px;color:var(--fasrun-color-text-secondary)}
  & .wi-workflow>span,.wi-progress li:is([data-state=running],[data-state=waiting]) .wi-pill{flex:none;background:var(--soft);color:var(--accent);border-color:color-mix(in srgb,var(--accent) 26%,var(--paper))}
  & .wi-workflow>span{font-size:10.5px;padding:0 5px;border-radius:4px;font-weight:600}
  & .wi-side,& .wi-notices:not([hidden]){gap:12px;grid-template-columns:minmax(0,1fr)}
  & .wi-card{padding:14px 15px;border-radius:12px;font-size:12.5px}
  & .wi-card h3{font-size:13px;display:flex;align-items:center;justify-content:space-between;padding:10px 13px;border-bottom:1px solid var(--line)}
  & .wi-question{gap:9px}
  & .wi-question:not(.wi-error){background:light-dark(#fffbeb,#321f14);border-color:light-dark(#fcd34d,#9a4e1c)}
  & .wi-question>p{font-size:12.5px}
  & .wi-question>.wi-line>span{margin-left:auto;border:1px solid currentColor;padding:2px 7px;border-radius:15px;font-size:11px}
  & .wi-question:not(.wi-error) p+.wi-line{display:grid;gap:5px}
  & .wi-question p+.wi-line button{justify-content:start;font-size:12px;min-height:32px;padding:6px 10px}
  & .wi-question button[aria-expanded=true]{background:var(--soft);color:var(--accent);border-color:var(--accent)}
  & .wi-error>b{display:inline-flex;gap:5px;align-items:center}
  & .wi-error:not(.wi-question){min-height:144px}
  & .wi-error>small{float:right}
  & .wi-error:not(.wi-question) p{margin-top:8px;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  & .wi-error>.wi-line:not(:first-child){margin-top:8px}
  & .wi-latest,.wi-source,.wi-risk{display:flex;align-items:center;justify-content:space-between;gap:8px}
  & .wi-latest>.wi-line{flex:none;gap:5px}
  & .wi-latest small{display:block;margin-top:4px}
  & .wi-latest .wr-clock{font-weight:600;color:var(--positive);font-size:11.5px;font-family:var(--fasrun-font-mono,monospace)}
  & .wi-dot{width:8px;height:8px;border-radius:50%;background:var(--muted)}
  & .wi-dot:is([data-status=running],[data-status=completed]){background:var(--positive)}
  & .wi-dot[data-status=failed]{background:var(--danger)}
  & .wi-dot:is([data-status=queued],[data-status=waiting_input]){background:light-dark(#b45309,#fcd34d)}
  & .wi-progress,& .wi-delivery{padding:0}
  & .wi-progress h3 span,.wi-pr-row span[data-state]{border-radius:14px}
  & .wi-progress ol{display:grid;gap:4px;padding:8px;margin:0;grid-template-columns:minmax(0,1fr)}
  & .wi-progress li{min-height:0}
  & .wi-progress li:after{display:none}
  & .wi-progress li button,& .wi-delivery h3 button{border:0;width:100%;text-align:left;justify-content:start;gap:11px;padding:5px 8px;background:transparent;font-size:12.5px}
  & .wi-progress li button{min-height:30px}
  & .wi-progress li button:hover,& .wi-pr-row:hover{background:var(--subtle)}
  & .wi-progress i{width:20px;height:20px;font-style:normal;font-size:11px;font-weight:600;color:var(--muted);background:transparent;animation:none;border:1.5px solid var(--fasrun-border-strong)}
  & .wi-progress li:is([data-state=running],[data-state=preparing]) button i{animation:none}
  & .wi-progress li:not([data-state=pending]) i{background:var(--accent);color:var(--paper);border:none;box-shadow:0 0 0 4px color-mix(in srgb,var(--accent) 16%,transparent)}
  & .wi-progress li[data-state=completed] i{background:#16a34a;color:white;box-shadow:none}
  & .wi-progress li:is([data-state=failed],[data-state=cancelled]) i{background:var(--danger);box-shadow:none}
  & .wi-progress li b{font-weight:600;flex:none}
  & .wi-progress li[data-state=pending] b{font-weight:500}
  & .wi-progress small{font-size:12px;font-weight:400;margin:0 0 0 auto;white-space:nowrap;text-align:right;overflow:hidden;text-overflow:ellipsis}
  & .wi-progress .wi-pill{font-size:10.5px;padding:1px 6px;max-width:35%}
  & .wi-delivery h3{padding:0}
  & .wi-delivery h3 button{font-size:13px;font-weight:600;padding:10px 13px;gap:6px;line-height:20px}
  & .wi-delivery h3 span{margin-left:auto;color:var(--accent);font-size:11.5px}
  & .wi-delivery>div{display:grid;grid-template-columns:minmax(0,1fr);gap:9px;font-size:12px;padding:14px 15px}
  & .wi-delivery button.wi-pr-row,& .wi-risk{padding:7px 9px;border:1px solid var(--line);border-radius:7px;font-size:12px;flex-wrap:wrap}
  & button.wi-pr-row{justify-content:start}
  & .wi-pr-row .wi-pill{font:700 11.5px/17px var(--fasrun-font-mono,monospace);padding:2px 8px;background:light-dark(#f1f5f9,#283244)}
  & .wi-pr-row small{margin-left:auto;font-size:11px;font-weight:400}
  & .wi-pr-row span[data-state]{font-size:10.5px;padding:2px 8px;font-weight:600}
  & .wi-pr-row strong{font-weight:700}
  & .wi-pr-row span:is([data-state=merged],[data-state=approved],[data-state=auto_released]){color:var(--positive);background:light-dark(#f0fdf4,#102d25);border-color:light-dark(#bbf7d0,#14532d)}
  & .wi-pr-row span[data-state=changes_requested],.wi-progress li[data-state=failed] .wi-pill{color:var(--danger)}
  & .wi-risk{background:var(--subtle);line-height:18px;font-variant-numeric:tabular-nums}
  & .wi-source{padding-top:4px;line-height:18px;border-top:1px solid var(--line)}
  & .wi-source button.wi-copy{background:transparent;border:0;padding:0;min-height:18px;font-weight:400}
  & .wi-foot{padding:10px 16px calc(10px + env(safe-area-inset-bottom));gap:6px;flex:none}
  & .wi-foot .wi-line{gap:5px}
  & .wi-shortcuts button{min-width:46px;font-variant-numeric:tabular-nums;font-size:11px;padding:0 6px;min-height:23px}
  & .wi-brand:hover:enabled{background:var(--fasrun-brand-600);color:white}
}
.wi-heading[data-full=false]{padding:14px 16px 12px;gap:10px;grid-template-columns:minmax(0,1fr)}
.wi-content[data-full=false]{--wi-scroll-padding:14px 16px 24px}
.wi-content[data-full=false] .wi-scroll.wl-preview{gap:12px;scrollbar-gutter:stable}
@container(max-width:365px){
  .wi[data-full=false] .wi-foot .wi-shortcuts{flex-basis:100%}
  .wi[data-full=false] .wi-latest>div:first-child .wi-line{gap:4px}
  .wi[data-full=false] .wi-latest .wi-pill{display:none}
  .wi[data-full=false] .wi-latest .wr-clock{font-size:10.5px}
}
.wi .wi-progress li[data-state=waiting] small{color:light-dark(#c2410c,#fdba74)}
.wi .wi-progress li[data-state=waiting] i:has(svg){background:light-dark(#fff7ed,#321f14);color:#f97316;box-shadow:none}
.wi [data-state=running]{--run-color:light-dark(#6d28d9,#c4b5fd)}
.wi [data-state=preparing]{--run-color:light-dark(#1d4ed8,#93c5fd)}
.wi [data-state=waiting_input]{--run-color:light-dark(#c2410c,#fdba74)}
.wi [data-state=completed]{--run-color:light-dark(#047857,#6ee7b7)}
.wi [data-state=failed]{--run-color:light-dark(#b91c1c,#fca5a5)}
.wi [data-state=taken_over]{--run-color:light-dark(#0f766e,#5eead4)}
.wi [data-state=queued],.wi [data-state=cancelled]{--run-color:light-dark(#475569,#cbd5e1)}
.wi .wi-run-status{display:inline-flex;align-items:center;gap:4px;white-space:nowrap;font:500 11.5px/1.55 var(--fasrun-font-sans);color:var(--run-color,light-dark(#475569,#cbd5e1));background:color-mix(in srgb,currentColor 8%,transparent);padding:1px 7px;border-radius:6px;border:1px solid color-mix(in srgb,currentColor 28%,transparent)}
.wi .wi-progress li:not([data-state=completed],[data-state=pending],[data-state=waiting]) small{color:var(--run-color,var(--muted))}
.wi .wi-progress li:is([data-state=cancelled],[data-state=queued]) i{color:var(--run-color);border:none}
.wi .wi-progress li:is([data-state=waiting_input],[data-state=taken_over]) i{color:var(--run-color);border-color:currentColor}
.wi .wi-progress ol{list-style:none;padding:0;margin:14px 0 0}
.wi .wi-progress li{display:flex;gap:12px;position:relative;min-height:53px}
.wi .wi-progress li:last-child{min-height:0}
.wi .wi-progress li:not(:last-child):after{content:"";position:absolute;top:22px;bottom:0;left:10px;width:2px;background:var(--line)}
.wi .wi-progress li[data-state=completed]:after{background:#10b981}
.wi .wi-progress li i{flex:none;border:1.5px solid var(--fasrun-border-strong);border-radius:50%;width:22px;height:22px;display:grid;place-items:center}
.wi .wi-progress li[data-state=completed] i{background:#10b981;border-color:transparent;color:white}
.wi .wi-progress li[data-state=failed] i{border-color:#ef4444;color:#ef4444}
.wi .wi-progress li:is([data-state=running],[data-state=preparing]) i{border:2px solid var(--run-color);border-left-color:color-mix(in srgb,var(--run-color) 20%,transparent)}
@keyframes wi-spin{to{transform:rotate(1turn)}}
@media(prefers-reduced-motion:no-preference){.wi .wi-progress li:is([data-state=running],[data-state=preparing]) i,.wi .wi-run-status:is([data-state=running],[data-state=preparing]) svg{animation:wi-spin .85s linear infinite}}
.wi .wi-progress li[data-state=waiting] i{border-color:#f97316;background:#f97316;box-shadow:inset 0 0 0 4px var(--paper)}
.wi .wi-progress li[data-state=pending] b{color:light-dark(#64748b,#afbed4);font-weight:500}
.wi .wi-progress small{display:block;margin-top:1px}
@container(max-width:720px){.wi-content[data-full=true][data-runs] .wi-scroll{grid-template-columns:1fr;padding:14px}}
@media(max-width:950px){.wi-heading[data-full=true] dl{grid-template-columns:repeat(3,minmax(0,1fr)) fit-content(35%)}}
@media(max-width:600px){.fr-drawer:has(.wi-heading[data-full=true]){width:100vw}.wi-heading{padding-inline:12px}.wi .wi-top{flex-wrap:wrap}.wi .wi-actions{gap:4px}.wi-heading dl,.wi-heading[data-full=true] dl{grid-template-columns:repeat(2,minmax(0,1fr))}.wi .wi-foot{padding:10px}.wi .wi-foot button:not(.fr-btn){padding:0 6px}.wi .wi-foot small{max-width:56%}}
.fr-drawer>header:has(.wr-heading) .fr-drawer-close{right:14px;top:14px}
.wi.wr-heading button.wr-copy{flex:none;cursor:copy}
.wi.wr-heading .wi-title h2 button.wr-copy{display:block;font:inherit;letter-spacing:inherit;color:inherit;min-height:0;padding:0;background:transparent}
.wi.wr-heading{gap:12px;padding:15px 24px 14px;grid-template-columns:minmax(0,1fr)}
.wi.wr-heading .wi-top{flex-wrap:nowrap;white-space:nowrap;gap:7px}
.wi.wr-heading .wi-top :is(span,b){flex:none}
.wi.wr-heading .wi-top button.wr-crumb{color:var(--brand);display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wi.wr-heading a{color:var(--fasrun-brand-600);text-decoration:none}
.wi.wr-heading .wi-top button{font-weight:600;padding:0}
.wi.wr-heading .wi-title{gap:10px}
.wi.wr-heading .wi-actions button.wr-link{color:var(--fasrun-color-text-secondary);padding-inline:11px;border-radius:8px}
.wi.wr-heading .wi-actions button.wr-link:hover{background:var(--fasrun-bg-subtle,#f1f5f9);color:var(--ink)}
.wi.wr-heading .wr-meta svg{flex-shrink:0}
.wi.wr-heading .wr-meta code{white-space:nowrap;text-overflow:ellipsis;overflow:hidden;max-width:min(350px,75vw)}
.wr-heading .wi-top{align-items:center;font-size:12px;color:light-dark(#64748b,#afbed4)}
.wi.wr-heading .wi-top :is(b,button.wr-copy){color:var(--ink);font-weight:600}
.wr-heading button.wr-link:not(.fr-btn){border:none;box-shadow:none;padding-inline:0;white-space:normal;text-align:left}
.wr-heading .wi-title .wi-status{margin:0}
.wr-heading .wi-actions code{font-size:11.5px;background:color-mix(in srgb,var(--muted) 8%,var(--paper));border:1px solid var(--line);color:var(--fasrun-color-text-secondary);border-radius:6px;padding:5px 10px}
.wr-heading .wr-meta,.wr-heading .wr-meta span{display:flex;align-items:center;color:var(--fasrun-color-text-secondary);gap:6px;font-size:12px}
.wr-heading .wr-meta{gap:6px 14px}
.wr-heading .wr-clock{font-variant-numeric:tabular-nums;white-space:nowrap}
.wr-body.wi-content[data-full=true] .wi-scroll{grid-template-columns:236px minmax(0,1fr);grid-template-rows:minmax(0,1fr);gap:16px;padding:20px 24px;align-content:stretch}
.wr-body .wi-side{min-height:0;overflow:auto;grid-template-rows:auto minmax(min-content,1fr)}
.wr-body .wi-side .wi-progress h3{display:none}
.wr-body .wi-progress ol{margin:0}
.wr-body .wi-side .wi-card{padding:15px 17px;font-size:13px}
.wr-body .wi-side h3{font-size:13px}
.wr-body .wi-side .wi-progress li:not([data-state=pending]) b{font-weight:600}
.wr-body .wi-side p{margin-top:8px;line-height:1.35}
.wr-body .wi-side p b{display:block;font-size:13px;line-height:1.4;margin-top:2px;font-weight:600;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.wr-body .wi-side p:nth-of-type(even) b{font-family:var(--fasrun-font-mono,monospace)}
.wr-body .wr-panel{display:flex;flex-direction:column;padding:0;overflow:hidden;min-height:0}
.wr-body .wr-toolbar,.wr-body .wr-compose{padding:10px 14px;flex:none}
.wr-body .wr-toolbar{background:var(--fasrun-bg-canvas);border-bottom:1px solid var(--line)}
.wr-body .wr-toolbar>div:first-child{gap:0;background:var(--paper);border-radius:9px;padding:2px;border:1px solid var(--line);box-shadow:0 1px 2px #0f172a0d}
.wr-body .wr-toolbar button[aria-pressed]{box-shadow:none;border:0;background:transparent;color:var(--fasrun-color-text-secondary);height:28px;min-height:28px;padding:0 11px;font-size:12.5px}
.wr-body .wr-toolbar button[aria-pressed=false]:hover{background:transparent;color:var(--ink)}
.wr-body .wr-toolbar button[aria-pressed=true]{color:var(--fasrun-brand-600);font-weight:600;background:var(--fasrun-brand-50)}
.wr-body .wr-toolbar button[aria-pressed]:focus:not(:focus-visible){outline:0;box-shadow:none}
.wr-body .wr-live{color:var(--muted);font-size:12px}
.wr-body .wr-live:before{content:"";display:inline-block;vertical-align:middle;width:7px;height:7px;border-radius:50%;background:var(--run-color);margin-right:6px}
.wr-body .wr-tools button:not(.fr-btn){height:25px;min-height:25px;padding:0 8px;font-size:11.5px;line-height:1}
.wr-body .wr-toolbar .wr-search,.wr-body .wr-compose input{border:1px solid var(--line);border-radius:7px;color:var(--muted);padding:5px 9px;background:var(--paper);font-size:12px}
.wr-body .wr-toolbar .wr-search{width:170px;height:28px;flex-wrap:nowrap;gap:7px}
.wr-body .wr-toolbar .wr-search input{border:none;background:none;color:var(--ink);font:inherit;flex:1;outline:none;padding:0}
.wr-body .wr-tools button.wr-refresh{font-size:0;gap:0;padding:0 6px}
.wr-body .wr-compose button.wi-brand{background:#2563eb}
.wr-body .wr-toolbar .wr-search:focus-within,.wr-body .wr-compose input:focus{border-color:var(--brand);box-shadow:0 0 0 3px color-mix(in srgb,var(--brand) 12%,transparent);outline:0}
.wr-body .wr-compose{border-top:1px solid var(--line);background:var(--paper);margin:0}
.wr-body .wr-compose input{flex:1;min-height:32px;color:var(--ink);font:inherit;font-size:12.5px}
.wr-body .wr-panel input::placeholder{color:light-dark(#889bb6,#a8b6cc)}
.wr-body .wr-output{flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden;background:#0b0f14;color:#d8dee9;font:12.5px/1.65 var(--fasrun-font-mono,monospace)}
.wr-body .wr-bar{flex:none;padding:8px 14px;color:#a7b6cc;background:#0f141b;font-size:11.5px;gap:6px}
.wr-body .wr-topbar{background:#121820;color-scheme:dark;flex-wrap:nowrap;border-bottom:1px solid #ffffff12}
.wr-body .wr-bar i{width:10px;height:10px;flex:none;border-radius:50%;background:#ff5f56}
.wr-body .wr-bar i:nth-child(2){background:#ffbd2e}
.wr-body .wr-bar i:nth-child(3){background:#27c93f}
.wr-body .wr-event strong:before{content:"";display:inline-block;width:6px;height:6px;border-radius:50%;margin-right:7px;vertical-align:middle;background:#34d399}
.wr-body .wr-bar code{color:inherit;padding-left:4px;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
.wr-body .wr-bottom{border-top:1px solid #ffffff12;padding-block:6px}
.wr-body .wr-lines{flex:1;min-height:0;overflow:auto;padding:14px 16px 18px;overflow-wrap:anywhere;display:flex;flex-direction:column;gap:10px}
.wr-body .wr-lines>*{flex:none}
.wr-body .wr-lines small,.wr-body .wr-event time{color:#a7b6cc;font-size:11px}
.wr-body .wr-intro{background:#151b26;border:1px solid #354054;border-radius:8px;padding:10px 13px;color:#a7b6cc}
.wr-body .wr-intro a.wi-right{text-decoration:none}
.wr-body .wr-intro a.wi-right:is(:hover,:focus-visible){color:#93c5fd;text-decoration:underline}
.wr-body .wr-intro strong{color:#ffb020}
.wr-body .wr-intro span{color:#e2e8f0}
.wr-body .wr-intro .wi-line{margin-bottom:4px}
.wr-body .wr-intro .wi-right,.wr-body .wr-bar.wr-bottom{color:#64748b}
.wr-body .wr-prompt{background:#111c2e;color:#f1f5f9;padding:6px 10px;border-radius:7px;border-left:2px solid #60a5fa}
.wr-body .wr-prompt:before{content:'❯';color:#60a5fa;margin-right:8px}
.wr-body .wr-event{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px}
.wr-body .wr-event strong{color:#f8fafc}
.wr-body .wr-event code,.wr-body .wr-intro code{color:#93c5fd}
.wr-body .wr-event time,.wr-body .wr-event small{margin-left:auto}
.wr-body .wr-ask strong:before{background:#fbbf24}
.wr-body .wr-question{background:#2e1d17;color:#fed7aa;border:1px solid #85431e;border-radius:8px;padding:8px 10px;display:grid;gap:8px}
.wr-body .wr-question>div:not(.wi-line):before{content:"?";color:#fb923c;font-weight:700;margin-right:8px}
.wr-body .wr-question button{background:#1e293b;border-color:#435169;color:white;min-height:25px;padding:3px 8px;white-space:normal;text-align:left;overflow-wrap:anywhere}
.wr-body .wr-question button:not(:disabled):hover,.wr-body .wr-question button[aria-pressed=true]{color:#bfdbfe;border-color:#60a5fa}
.wr-body .wr-chat{background:var(--paper);font:inherit;color:var(--ink)}
.wr-body .wr-chat .wr-lines{padding:16px;gap:12px}
.wr-body .wr-message{padding:11px 14px;border-radius:10px;font-size:13px;line-height:1.6;width:92%;background:var(--fasrun-bg-canvas);border:1px solid var(--line);align-self:flex-start;white-space:pre-wrap}
.wr-body .wr-message header{font-size:11px;color:var(--muted);margin-bottom:4px;font-weight:600}
.wr-body .wr-empty{color:var(--muted);text-align:center;padding:32px}
.wr-body .wr-chat .wr-question{background:none;border:none;padding:0}
.wr-body .wr-chat .wr-question button{background:var(--paper);color:var(--ink);border-color:var(--line)}
.wr-body .wr-chat .wr-question button:is(:hover,[aria-pressed=true]){color:var(--fasrun-brand-600);border-color:var(--brand)}
@container(max-width:820px){.wr-body.wi-content[data-full=true] .wi-scroll{grid-template-columns:minmax(0,1fr);grid-template-rows:max(380px,100%) max-content;padding:12px}.wr-body .wi-side{overflow:visible;grid-template-rows:auto auto}.wr-body .wr-panel{grid-row:1}.wr-body .wr-toolbar .wr-search{flex:1;min-width:120px}.wr-body .wr-compose:has(button+button) input{min-width:100%}}
@container(max-width:520px){.wr-body .wr-toolbar{display:grid;grid-template-columns:minmax(0,1fr) auto}.wr-body .wr-toolbar .wr-tools{grid-column:1/-1;margin-left:0;flex-wrap:nowrap}.wr-body .wr-toolbar .wr-search{min-width:0}.wr-body .wr-live{display:none}.wr-body .wr-message{width:100%}}
@media(max-width:600px){.wi-heading[data-full=true]{padding-inline:12px}.wi.wr-heading{padding-inline:12px}.wi.wr-heading .wi-actions{margin-left:0;flex-shrink:1;flex-wrap:wrap}.wi.wr-heading .wi-top{gap:5px}.wi .wi-foot small{max-width:45%}}
@media(max-width:440px){
  .wi-heading[data-full=false]{padding-inline:14px}
  .fr-drawer>header:has(.wi-heading[data-full=false]) .fr-drawer-close{right:14px}
  .wi-content[data-full=false]{--wi-scroll-padding:16px 14px 24px}
  .wi-content[data-full=false] .wi-foot{padding-inline:14px}
}
@media(prefers-reduced-motion:reduce){.fr-drawer:has(.wi-heading){transition:none}}

.wi-unlock{color:#64748b;margin:-6px 0 8px 28px;font-size:12px}
.wi-risk-score{font-size:30px}
.wi-findings{width:100%;text-align:left;border-collapse:collapse;margin:12px 0;overflow-wrap:anywhere}
.wi-findings :is(th,td){vertical-align:top;padding:9px;border-bottom:1px solid #e2e8f0}
.wi-findings td:first-child{white-space:nowrap}
.wi-card details>summary{cursor:pointer}
`;
