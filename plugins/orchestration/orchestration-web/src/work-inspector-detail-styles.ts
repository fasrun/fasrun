import { workSectionStyles } from './WorkSection.js';
import { markdownTypography } from './WorkComposerMarkdownStyles.js';

export const inspectorDetailStyles = `
.fr-drawer:has(>header .wi-heading[data-page=true]){width:100vw;box-shadow:none;border:0}
.fr-drawer>header:has(.wi-heading[data-full=true]) .fr-drawer-close{right:24px;top:14px;box-shadow:inset 0 0 0 1px var(--fasrun-border-default);--fr-close-fg:var(--fasrun-color-text-primary)}
.fr-drawer>header:has(.wi-heading[data-page=true]) .fr-drawer-close{top:49px;right:max(24px,calc(50% - 696px))}
.wi[data-full=true]{
 --wd-accent:light-dark(#1b56c6,#93c5fd);
 --wd-soft:light-dark(#eff4ff,#1d3454);
 --wd-subtle:var(--fasrun-bg-subtle);
 --wd-danger:light-dark(#b91c1c,#fca5a5);
 --wd-body:var(--fasrun-color-text-secondary);
 font-size:13px;line-height:1.5;
 & a{color:var(--wd-accent);text-decoration:none}
 & :is(button,a):focus-visible{outline:2px solid var(--wd-accent);outline-offset:1px}
 & button:not(.fr-btn,.wl-option){box-shadow:none;font-size:12px;min-height:26px;line-height:1.4;padding-inline:9px}
 & :is(.wi-card,.wi-line,.wi-main,.wi-side,dl>div){min-width:0}
 & button.wi-copy,& .wi-ticket{display:inline-flex;align-items:center;max-width:100%;font:12px/1.5 var(--fasrun-font-mono,monospace);color:var(--wd-body);border:1px solid var(--line);background:var(--wd-subtle);padding:2px 8px;border-radius:6px;gap:5px;min-height:22px}
 & .wi-copy code,& .wi-ticket span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
 & .wi-copy [role=status]{position:absolute;z-index:1;background:var(--paper);padding:3px 6px;border:1px solid var(--line);border-radius:6px}
 & .wi-ticket{border-radius:20px}
 & .wi-ticket svg,& .wi-copy svg{flex:none}
 & .wi-status{border-radius:20px}
 & h3{font-size:13px}
 & .wi-kind{display:inline-block}
}
.wi-heading[data-full=true]:not(.wr-heading){
 padding:14px 24px 0;gap:0;max-width:1440px;margin:auto;
 & .wi-top{padding-right:40px;align-items:start;gap:16px}
 & .wi-top .wi-title{flex-wrap:wrap;gap:8px 10px}
 & .wi-title h2{white-space:normal;font-size:17px;line-height:1.35;letter-spacing:-.01em}
 & .wi-top .wi-title code{font-size:14px;line-height:16px;font-weight:700}
 & .wi-title .wl-badge{border-radius:20px;line-height:21px;padding-inline:8px}
 & .wi-title button.wi-copy{padding-block:1px;gap:7px}
 & .wi-actions>button:not(.fr-btn),& .wd-more>button:not(.fr-btn){height:32px;gap:6px;font-size:12.5px;font-weight:500;padding-inline:12px;border-radius:6px}
 & .wi-actions button.wi-brand:not(:disabled){color:white;background:#1b56c6;border-color:#1b56c6}
 & .wi-actions button.wi-brand:hover:not(:disabled){background:#1749a9}
 & .wi-actions button:focus:not(:focus-visible){box-shadow:none;outline:0}
 & .wi-actions>button.wi-preview:not(.fr-btn){gap:6px;white-space:nowrap}
 & .wi-title .wi-ticket{display:inline-flex;max-width:100%;padding:2px 9px;gap:5px;font-size:12px;line-height:1.5}
 & .wi-title .wi-ticket span{min-width:0}
 & dl{display:flex;flex-wrap:wrap;border-top:1px solid var(--line);margin-top:12px;padding-block:10px;gap:8px 20px}
 & dl>div{max-width:100%}
 & .wd-origin{margin-left:5px;padding:0 5px;font-size:10.5px;font-weight:500;border:1px solid light-dark(#bfdbfe,#345786);color:var(--wd-accent);background:var(--wd-soft);border-radius:4px}
 & dl dt{font-size:11px;line-height:16px;font-weight:500}
 & dl dd{font-size:12.5px;line-height:18.25px;font-family:inherit;font-weight:600;margin:2px 0 0}
 & dl>div:nth-child(2) dd{font-family:var(--fasrun-font-mono,monospace)}
 & .wd-tabs{margin:6px 0 0;scrollbar-width:thin}
 & .wd-tabs button[role=tab]{padding:0 14px;height:40px;font-size:13px;gap:7px;border-radius:0}
 & .wd-tabs span{font-weight:600;padding:1px 6px;background:var(--wd-subtle)}
 & .wd-tabs [aria-selected=true]{color:var(--wd-accent);border-bottom-color:currentColor}
 & .wd-tabs [aria-selected=true] span{background:var(--wd-soft)}
 & .wd-crumb{margin:-14px -24px 14px;padding:0 24px;height:35px;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:8px}
 & .wd-crumb button{padding:0;border:none;color:var(--wd-accent)}
 & .wd-actions{position:fixed;inset:auto;margin:0;min-width:min(210px,94vw);max-width:94vw;border-radius:10px;padding:6px;border:1px solid var(--line);background:var(--paper);color:var(--ink);box-shadow:var(--fasrun-shadow-md)}
 & .wd-actions:popover-open{display:grid;gap:2px}
 & .wd-actions button:not(.fr-btn){justify-content:flex-start;background:transparent;border:0;min-height:30px;font-size:12.5px;padding:7px 10px;border-radius:6px}
 & .wd-actions button:hover{background:var(--wd-subtle)}
 & .wd-banner{display:flex;margin-top:8px;min-height:48px;border-radius:10px;border:1px solid light-dark(#fde68a,#92400e);background:light-dark(#fffbeb,#382612);color:light-dark(#92400e,#fde68a);padding:9px 14px;gap:10px}
 & .wd-banner>svg{flex:none}
 & .wd-banner>span{flex:1;min-width:8em;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
 & .wd-banner[data-danger=true]{background:light-dark(#fef2f2,#341822);color:var(--wd-danger);border-color:light-dark(#fecaca,#7f1d1d)}
 & .wd-banner .wi-line .wi-line button{color:inherit;border-color:currentColor}
}
.wi.wi-content[data-full=true]{
 --wi-scroll-padding:20px max(24px,calc(50% - 720px)) 80px;
 &[data-in-run=true]{flex:none;height:auto}
 &[data-page=true][data-in-run=true]{display:none}
 & .wi-scroll{gap:20px;align-items:start}
 & .wi-main,& .wi-side{gap:16px;grid-template-columns:minmax(0,1fr)}
 & .wi-foot{padding:10px 24px calc(10px + env(safe-area-inset-bottom));gap:8px}
 & .wi-foot small{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 & .wi-card{padding:16px;box-shadow:var(--fasrun-shadow-xs)}
 & .wi-card>h3:first-child,& .wd-card-head,& .wi-conditions>.wi-line:first-child,& .wi-side .wi-flow>.wi-line:first-child,& .wi-review-head{
   display:flex;align-items:center;gap:7px;min-height:48px;margin:-16px -16px 0;padding:12px 16px;border-bottom:1px solid var(--line);flex-wrap:wrap
 }
 & .wi-card>h3:first-child:not(:only-child){margin-bottom:12px}
 & .wi-side .wi-card>h3:first-child{margin-bottom:4px}
 & .wi-progress h3{justify-content:space-between}
 & .wi-progress ol{margin-bottom:0}
 & .wi-progress li small{margin-left:auto}
 & .wi-layer .wi-avatar{width:21px;height:21px;display:inline-grid;place-items:center;font-size:11px}
 & .wi-layer .wi-kind[data-kind=requirements]{color:var(--wd-accent);background:var(--wd-soft)}
 & .wi-layer .wi-kind[data-kind=design]{color:light-dark(#6d28d9,#c4b5fd);background:light-dark(#f5f3ff,#282045)}
 & .wi-kind[data-kind=tasks]{color:light-dark(#047857,#86efac);background:light-dark(#ecfdf5,#052d21)}
 & .wd-card-head small{font-family:inherit;font-size:11px}
 & .wi-goal,& .wi-layer ol{color:var(--wd-body);margin:0;line-height:1.65}
 & .wd-ref{background:var(--fasrun-bg-canvas);border:1px solid var(--line);border-radius:6px;padding:7px 10px}
 & .wd-ref+.wd-ref{margin-top:6px}
 & .wd-context .wd-ref button.wi-copy,& .wi-related button.wi-copy{justify-content:space-between;padding:0;background:transparent;border:none}
 & .wd-context .wd-ref button.wi-copy{width:100%}
 & .wi-related button.wi-copy{max-width:70%}
 & .wi-related{display:flex;align-items:center;justify-content:space-between;font-size:12px;margin-top:10px;gap:8px}
 & .wd-prs,& .wd-links{display:flex;flex-wrap:wrap;gap:7px}
 & .wd-prs{justify-content:flex-end}
 & .wd-links{gap:6px}
 & .wd-links button{border-radius:20px;font-weight:500;color:var(--wd-body);padding:0 10px}
 & .wd-links button:disabled{background:var(--paper);opacity:1;color:var(--muted);border-color:var(--line);cursor:default}
 & .wd-links button:enabled:is(:hover,:focus-visible,[aria-current]){color:var(--wd-accent);border-color:currentColor;background:var(--paper)}
 & .wi-section h3{font-size:14px}
 & .wi-section .wi-kind,& .wd-pill{display:inline-flex;align-items:center;gap:4px;background:var(--wd-subtle);border:1px solid var(--line);color:var(--wd-body);font-size:11.5px;font-weight:500;border-radius:16px;padding:2px 8px;max-width:100%;white-space:normal;overflow-wrap:anywhere}
 & .wd-mono{font-family:var(--fasrun-font-mono,monospace);font-weight:600}
 & .wi-section button:not(.fr-btn),& .wi-section a.wd-button,& .wd-versions summary,& .wd-step summary{display:inline-flex;align-items:center;gap:6px;padding:0 9px;min-height:26px;font-size:12px;border-radius:6px;border:1px solid var(--line);font-weight:500;color:var(--ink);background:var(--paper);cursor:pointer}
 & .wd-sr{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
 & .wd-versions{position:relative}
 & .wd-versions summary{list-style:none;background:var(--fasrun-bg-canvas);border-color:light-dark(#cbd5e1,#475569);font-weight:400;gap:3px;padding:0 5px 0 12px}
 & .wd-versions summary::-webkit-details-marker{display:none}
 & .wd-versions[open] summary svg{transform:rotate(180deg)}
 & .wd-history{gap:9px}
 & .wd-history small{color:var(--muted);font-size:11.5px}
 & .wd-history .wd-template{padding-top:0}
 & .wd-no-checks{display:grid;gap:7px}
 & .wd-no-checks small,& .wd-no-checks span{color:var(--muted)}
 & .wd-versions>div{position:absolute;top:100%;left:0;z-index:2;min-width:100%;max-height:220px;overflow:auto;padding:8px;border:1px solid var(--line);border-radius:8px;background:var(--paper);box-shadow:var(--fasrun-shadow-md);font-size:12px}
 & .wd-versions p{margin:6px 0}
 & .wi-layer{grid-template-columns:minmax(0,1fr);gap:14px}
 & .wd-card-head{gap:8px;min-height:50px}
 ${workSectionStyles}
 & .step-head>.wi-line{flex:1;gap:7px}
 & .step-head b{font-size:13.5px}
 & .wd-card-head b{font-size:13.5px}
 & .wi-layer .step-head small{display:inline-flex;align-items:center;gap:6px;font:500 11.5px/1.5 var(--fasrun-font-sans)}
 & .wi-goal{display:grid;gap:10px;font-size:13px;line-height:1.6}
 & .wi-layer{
    --accent:var(--wd-accent);
    --tint:var(--wd-subtle);
    ${markdownTypography}
    & .md-preview{display:block;white-space:normal;overflow-wrap:anywhere;line-height:1.7}
    & .md-preview p{font:inherit;color:inherit}
    & .md-preview :is(h1,h2,h3,h4,h5,h6){color:var(--ink);line-height:1.45}
    & .md-preview :is(h5,h6){font-size:12.5px;margin:8px 0 4px}
    & .md-preview ul:not(.md-task-list){list-style:disc}
    & .md-preview ul ul:not(.md-task-list){list-style:circle}
    & .md-preview ol{list-style:decimal}
    & .md-preview :is(blockquote,.md-ref-badge){background:var(--wd-soft)}
    & .md-preview .md-task-item,& .md-preview .md-task-item input[type=checkbox]{cursor:default}
    & .md-preview .md-task-item:hover{background:transparent}
 }
 & .wd-scenario{background:var(--fasrun-bg-canvas);border:1px solid var(--line);border-left:3px solid var(--wd-accent);border-radius:6px;padding:10px 12px;display:grid;gap:5px;font-size:12px;color:var(--ink)}
 & .wd-scenario strong{color:var(--wd-body);font-size:11.5px}
 & .wd-scenario code{display:inline-block;font-size:11px;font-weight:700;padding:0 6px;border-radius:4px;color:var(--wd-accent);background:var(--wd-soft)}
 & .wd-scenario code[data-key=THEN]{color:light-dark(#047857,#6ee7b7);background:light-dark(#ecfdf5,#102d27)}
 & .wd-scenario code[data-key=WHEN],& .wd-initial[data-role=Agent],& .wd-pill[data-kind=agent],& .wi-flow-scope{color:light-dark(#6d28d9,#c4b5fd);background:light-dark(#f5f3ff,#282045);border-color:light-dark(#ddd6fe,#54418e)}
 & table.wd-design{width:100%;min-width:0;max-width:100%;table-layout:fixed;white-space:normal;font-size:12px;border-collapse:collapse;text-align:left}
 & .wd-design caption{font-size:13px;font-weight:600;text-align:left;margin-bottom:10px}
 & .wd-design :is(th,td){white-space:normal;overflow-wrap:anywhere;min-width:0;border:1px solid var(--line);padding:8px 10px;color:var(--wd-body)}
 & .wd-design th{background:var(--wd-subtle);font-size:11.5px}
 & .wd-design td{color:var(--muted)}
 & .wd-task-actions{display:inline-flex;gap:8px;margin-inline-start:12px;flex-wrap:wrap}
 & .wd-task-actions button{font-size:12px;color:var(--wd-accent);border:1px solid var(--line);border-radius:6px;padding:3px 8px;background:var(--paper)}
 & .wd-task-actions button:hover{background:var(--soft)}
 & .md-task-list li:has(.wd-task-actions,.wi-pill){display:flex;align-items:center;flex-wrap:wrap;gap:6px}
 & .wd-tasks>div{display:flex;align-items:center;gap:10px}
 & .wd-tasks .wd-task{background:var(--fasrun-bg-canvas);min-height:38px}
 & .wd-tasks progress{display:block;width:100%;border:0;border-radius:6px;overflow:hidden;height:7px;accent-color:#16a34a}
 & .wd-tasks progress::-webkit-progress-bar{background:var(--wd-subtle)}
 & .wd-tasks progress::-webkit-progress-value{background:#16a34a}
 & .wd-task input{appearance:none;width:13px;height:13px;flex:none;border-radius:2px;border:1px solid var(--line);margin:0 3px}
 & .wd-task input:checked{background:#1b56c6;border-color:#1b56c6}
 & .wd-task input:checked:after{content:'';display:block;transform:rotate(42deg);margin:0 3px;width:4px;height:8px;border:solid white;border-width:0 2px 2px 0}
 & .wd-tasks code{color:var(--wd-accent);font-weight:600}
 & .wd-tasks [data-done=true] span{color:var(--muted);text-decoration:line-through}
 & .wd-spec-ref{display:flex;align-items:center;gap:8px;min-width:0}
 & .wd-spec-ref>code{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--wd-body);font:11.5px/1.5 var(--fasrun-font-mono,monospace)}
 & .wd-spec-ref small{display:flex;align-items:center;gap:4px;flex:none;font-size:11px;font-weight:400;color:light-dark(#64748b,#afbed4)}
 & .wd-spec-ref button.wi-copy{position:relative;flex:none;justify-content:center;width:33px;height:26px;padding:0;border-radius:6px;background:var(--paper);color:var(--ink)}
 & .wd-spec-ref button.wi-copy:hover{color:var(--wd-accent);border-color:currentColor}
 & .wd-spec-ref .wi-copy [role=status]{right:0;white-space:nowrap}
 & .wi-flow-info{border:1px solid light-dark(#bfdbfe,#345786);border-radius:10px;color:var(--wd-accent);background:var(--wd-soft);flex-wrap:wrap}
 & .wi-flow-scope{border:1px solid light-dark(#ddd6fe,#54418e);padding:6px 10px;font-size:11.5px;border-radius:6px}
 & .wi-flow-scope strong,& .wi-flow-scope svg{flex:none}
 & .wd-template{padding-block:4px 10px;border-bottom:1px solid var(--line)}

 & .wi-section{flex-wrap:wrap}
 & .wd-spec-pr{display:inline-flex;align-items:center;gap:4px;font-weight:600;padding:2px 8px;border:1px solid var(--line);background:var(--wd-soft);border-radius:16px;font-size:11.5px}
 & .wd-spec-pr[data-status=merged]{color:light-dark(#047857,#6ee7b7);background:light-dark(#ecfdf5,#102d27);border-color:light-dark(#a7f3d0,#06694d)}
 & .wi-section code{max-width:100%;overflow-wrap:anywhere;font-weight:600;border-radius:14px;background:var(--wd-subtle);color:var(--wd-body);font-size:11.5px;padding:2px 8px;border:1px solid var(--line)}
 & .wi-pending{padding:8px 12px}
 & .wd-qa p{white-space:pre-wrap;color:var(--wd-body);margin:4px 0 0}
 & .wd-filter{flex-wrap:wrap;gap:6px;box-shadow:var(--fasrun-shadow-xs)}
 & .wd-filter button[aria-pressed=true]{color:white;background:#1b56c6;border-color:#1b56c6}
 & .wd-filter label{display:flex;align-items:center;padding:0 8px;border:1px solid var(--line);border-radius:6px;background:var(--fasrun-bg-canvas);color:var(--muted)}
 & .wd-filter input{border:0;background:none;color:var(--ink);height:24px;width:152px;font:inherit;font-size:12px}
 & .wd-events{display:grid;gap:14px}
 & .wd-events article{position:relative;margin-left:35px;padding:12px 14px;border-radius:10px;box-shadow:none;display:block;overflow:visible}
 & .wd-events article:not(:last-child):before{content:'';position:absolute;left:-26px;top:25px;bottom:0;width:2px;background:var(--line)}
 & .wd-initial,& .wi-person .wi-avatar,& .wi-layer .wi-avatar{display:inline-grid;place-items:center;width:22px;height:22px;flex:none;font-size:11px;font-weight:600;color:var(--wd-accent);background:var(--wd-soft);border:1px solid light-dark(#bfdbfe,#335c91);border-radius:50%}
 & .wd-initial{position:absolute;left:-36px;top:-1px}
 & .wd-initial[data-role=系统]{background:var(--wd-subtle);border-color:var(--line);color:var(--wd-body)}
 & .wd-events .wi-line{flex-wrap:wrap;gap:6px}
 & .wd-events .wi-kind{font:600 10.5px/16px var(--fasrun-font-sans);color:var(--wd-body);background:var(--wd-subtle);border-radius:4px;padding:0 5px}
 & .wd-events article p{margin:4px 0 0;color:var(--wd-body);line-height:1.55}
 & .wd-events time{font-size:11.5px;color:var(--muted)}
 & .wd-tags{margin-top:8px}
 & .wd-tags button.wi-copy,& .wd-trace button.wi-copy{border-radius:14px;min-height:19px;padding:0 8px;font-size:11.5px;font-weight:600}
 & .wd-trace{font-size:12px;color:var(--muted);margin-top:4px}
 & .wd-trace a{display:inline-flex;align-items:center;gap:4px}
 & button.wd-link{display:inline-flex;gap:4px;align-items:center;min-height:19px;border:1px solid light-dark(#bfdbfe,#335c91);border-radius:16px;font:600 11.5px/1.4 var(--fasrun-font-mono,monospace);padding:0 8px;background:var(--wd-soft);color:var(--wd-accent)}
 & .wd-step{box-shadow:none}

 & .wd-step[data-status=running]{border-color:var(--wd-accent)}
 & .wd-step[data-status=failed]{border-color:var(--wd-danger)}
 & .wd-chain{display:grid;gap:0}
 & .wi-review-head{margin-bottom:16px}
 & .wi-unlock{margin:0;font-size:11px;line-height:26px;padding-inline:20px;color:var(--muted);font-weight:600}
 & .wi-review-head h3{display:flex;align-items:center;gap:7px;margin-right:auto}
 & .wi-review-head a.wi-right{margin-left:0}
 & .wd-chain .wi-line{flex-wrap:wrap}
 & .wd-pr[data-failed=true],& .wd-diagnostics{border-color:light-dark(#fecaca,#7f1d1d)}
 & .wd-diagnostics{margin-top:10px;padding:12px;border:1px solid light-dark(#fecaca,#7f1d1d);border-radius:8px;background:light-dark(#fef2f2,#341822)}
 & .wd-diagnostics summary{color:var(--wd-danger);font-weight:600;cursor:pointer}
 & .wd-diagnostics>div,& .wd-diagnostics>p{padding:8px 10px;margin:8px 0 0;border:1px solid var(--line);border-radius:6px;background:var(--paper);white-space:pre-wrap}
 & .wi-run-table .wi-run-status{border-radius:16px;padding:2px 8px}
 & .wi-run-table .wi-run-status svg{display:none}
 & .wi-run-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}
 & .wi-run-stats dl{display:block}
 @container(max-width:720px){ & .wi-run-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
 & .wi-run-stats>div{padding:14px 16px;min-width:0}
 & .wi-run-stats dd{font-size:18px;line-height:1.5;font-weight:700}
 & .wi-run-stats>div:first-child dd:after{content:" 次"}
 & .wi-run-stats>div:nth-child(n+3) dd{font-size:15px}
 & .wi-run-stats>div:last-child dd{font-family:var(--fasrun-font-mono,monospace)}
 & .wi-run-stats small{display:block;margin-top:4px;font:400 11.5px/1.5 var(--fasrun-font-sans)}
 & .wi-run-table :is(th,td){padding:11px 14px}
 & .wi-run-table .wi-run-machine :is(code,.wi-run-mode){color:var(--ink);font:400 12.5px/1.5 var(--fasrun-font-mono,monospace)}
 & .wi-run-machine span:first-child{font-weight:600}
 & .wi-run-table button.wi-run-link{color:var(--wd-accent);font-family:var(--fasrun-font-mono,monospace);font-size:12.5px;padding:0}
 & .wi-run-table button.wi-open-terminal{border:1px solid var(--line);padding:0 8px;min-height:26px;border-radius:6px;color:var(--ink);font-weight:500;gap:5px}

 & .wi-run-table th{font-weight:600;font-size:11.5px}
}
.wi.wi-content[data-full=true]{
 & .wi-progress h3 span,& .wi-conditions .wi-right{background:var(--wd-subtle);border-radius:16px;padding:1px 7px;font-weight:500;font-size:11.5px}
 & .wi-progress ol{display:grid;gap:14px;margin:16px 0 0}
 & .wi-progress li{min-height:22px;gap:10px;align-items:center}
 & .wi-progress li:after{display:none}
 & .wi-progress li>div{display:flex;align-items:center;flex:1;gap:4px}
 & .wi-progress li>div small{font:inherit;font-size:11.5px;margin:0 0 0 auto;text-align:right}
 & .wi-progress li i{font:600 11px/1 var(--fasrun-font-mono,monospace);width:20px;height:20px;color:var(--muted);background:var(--wd-subtle)}
 & .wi-progress li:is([data-state=completed],[data-state=failed],[data-state=running],[data-state=preparing]) i{animation:none;color:white;border:0;background:var(--wd-accent)}
 & .wi-progress li[data-state=completed] i{background:light-dark(#16a34a,#047857)}
 & .wi-progress li[data-state=failed] i{background:#dc2626}
 & .wi-person strong,& .wi-person span:not(.wi-avatar){display:block}
 & .wi-related .wi-prs{margin:0;min-height:20px;border:1px solid var(--line);padding-inline:6px;border-radius:12px}
 & :is(.wi-prs[data-status=merged],.wi-status[data-state=completed]){color:light-dark(#047857,#6ee7b7);background:light-dark(#ecfdf5,#102d27)}
 & :is(.wi-prs[data-status=open],.wi-status[data-state=open]){color:light-dark(#92400e,#fde68a);background:light-dark(#fffbeb,#381e11)}
 & .wd-lane>h3:first-child{min-height:39px;background:var(--wd-subtle);border-radius:12px 12px 0 0;padding-block:8px;font-size:12px;color:var(--wd-body)}
 & .wd-lane>h3:first-child:not(:only-child){margin-bottom:16px}
 & .wd-step{gap:8px;margin-top:12px;padding:13px 15px;border-radius:10px}
 & .wd-step details{border-top:1px dashed var(--line);padding-top:8px}
 & .wd-step .wi-refs{color:var(--muted);font-size:11.5px}
 & .wd-step .wi-refs .wi-line{margin-left:auto}
 & .wd-step .wi-refs code{color:var(--wd-body)}
 & .wd-step .wi-number{border:1px solid var(--line);border-radius:50%}
 & .wd-step .wi-run-status{border-radius:16px}
 & :is(.wd-step,.wi-run-table) .wi-run-status[data-state=completed]{color:light-dark(#047857,#6ee7b7);background:light-dark(#f0fdf4,#102d27);border:1px solid light-dark(#bbf7d0,#06694d)}
 & .wd-step .wi-number{color:var(--wd-body);background:var(--wd-subtle);font-size:11px;min-width:20px;height:20px}
 & .wd-step h3{font-size:12.5px}
 & .wd-step .wi-status{margin-left:0;max-width:100%}
 & .wd-step .wi-refs code{border:none;padding:0;background:none}
 & .wd-pr{padding:14px 16px;box-shadow:none;border-radius:10px}
 & .wd-pr .wi-status{margin-left:0}
 & .wd-pr strong a{color:inherit;font-size:13px}
 & .wd-pr strong a:hover{text-decoration:underline}
 & .wd-pr p.wi-line{gap:6px 14px;line-height:18px}
 & .wd-pr p.wi-line code{font-size:12px}
 & .wd-pr .wi-kind,& .wi-run-table .wi-kind{color:var(--wd-body);background:var(--wd-subtle);font-weight:600}
 & .wd-chain .wi-review-head h3{font-size:13px}
 & .wd-files>.wi-line,& .wd-finding,& .wd-tasks .wd-task{border:1px solid var(--line);padding:7px 10px;border-radius:6px;margin-top:8px;font-size:12px}
 & .wd-files details{margin-top:8px;font-size:11.5px;color:var(--muted)}
 & .wd-files pre{white-space:pre-wrap}
 & .wd-files meter{width:56px}
 & .wd-risk{gap:16px;font-size:12px}
 & :is(.wd-risk,.wd-files .wi-line,.wd-ai .wi-line){flex-wrap:wrap}
 & .wd-finding{border-radius:8px;padding:10px 12px;margin-top:10px;line-height:1.65}
 & .wd-finding code{color:var(--wd-accent)}
 & .wd-finding .wi-line{margin-bottom:6px}
 & :is(.wd-files,.wd-ai) [data-level=ci]{color:light-dark(#047857,#6ee7b7)}
 & :is(.wd-files,.wd-ai) [data-level=blocking]:not([data-ok=true]){color:var(--wd-danger)}
 & .wd-ai [data-level=warning],& .wi-kind:is([data-kind=tasks],[data-kind=human_gate]){color:light-dark(#a24d07,#fcd34d);background:light-dark(#fffbeb,#382612);border-color:light-dark(#fde68a,#92400e)}
 & .wd-warning{display:inline-flex;align-items:center;gap:4px;font-size:10.5px;font-weight:500;background:light-dark(#fef2f2,#341822);border:1px solid light-dark(#fecaca,#7f1d1d);border-radius:4px;color:var(--wd-danger);padding:1px 5px}
 & .wi-people>div{gap:14px}
 & .wi-person div{font-size:11.5px}
 & .wi-person strong{font-size:12px}
 & .wi-person .wi-avatar{margin:0}
 & .wd-auth{border-top:1px solid var(--line);padding-top:9px}
 & .wd-auth code{max-width:68%;text-overflow:ellipsis;overflow:hidden;white-space:nowrap}
 & .wi-related>:first-child{flex:none}
 & .wi-related a,& .wi-related code{font:12px/1.5 var(--fasrun-font-mono,monospace)}
 & .wd-resource-trace button.wi-copy{color:var(--wd-accent);max-width:118px}
 & .wi-side .wd-snapshot .wi-flow-info{margin-top:16px;border-color:light-dark(#bfdbfe,#345786);background:var(--wd-soft);color:var(--wd-accent)}
 & .wd-config{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:8px 14px;font-size:12px;line-height:1.5;margin:8px 0 0}
 & .wd-config dt,& .wd-group{color:var(--muted)}
 & .wd-config dd{margin:0;text-align:right;overflow-wrap:anywhere}
 & .wd-config dd.wd-mono{font-weight:400}
 & .wd-group{display:grid;grid-template-columns:98px minmax(0,1fr);font-size:12px;line-height:1.5;align-items:baseline;margin-top:10px}
 & .wd-group>div{display:flex;flex-wrap:wrap;gap:6px;min-width:0}
 & .wd-group button.wi-copy{border-radius:20px}
 & .wd-group[data-kind=knowledge] button.wi-copy{color:var(--wd-accent);background:var(--wd-soft);border-color:light-dark(#bfdbfe,#345786)}
 & .wd-group[data-kind=spec] button.wi-copy{color:light-dark(#6d28d9,#c4b5fd);background:light-dark(#f5f3ff,#282045);border-color:light-dark(#ddd6fe,#54418e)}
 & .wd-group code{color:inherit;font-weight:600}
 & .wd-context .wd-ref{margin-top:10px}
 & .wi-related button.wi-prs[data-status=merged],& .wi-conditions [data-met=true],& .wd-pill[data-ok=true],& .wd-pr .wi-status[data-state=completed]{color:light-dark(#047857,#6ee7b7);background:light-dark(#f0fdf4,#102d27);border:1px solid light-dark(#bbf7d0,#06694d)}

 & .wd-pr .wi-line:not(:first-child){font-size:12px}
 & .wd-pr [data-level=blocking],& .wd-checks [data-state=failed] svg{color:var(--wd-danger)}
 & .wd-pr [data-level=ci],& .wd-checks [data-state=completed] svg{color:light-dark(#047857,#6ee7b7)}
 & .wd-pr .wd-diagnostics+.wi-line:not(:empty){margin-top:10px;justify-content:flex-end}
 & .wd-checks .wd-card-head{margin-bottom:16px}
 & .wd-checks label{display:flex;align-items:center;gap:7px}
 & .wd-check{border:1px solid var(--line);border-radius:6px;padding:7px 10px;min-height:39px;margin-top:6px;overflow-wrap:anywhere}
 & .wd-check span{font-weight:500;font-size:11.5px;padding:2px 8px;border-radius:4px;background:var(--wd-subtle);border:1px solid var(--line)}
 & .wd-check[data-state=passed] span{color:light-dark(#047857,#6ee7b7);background:light-dark(#f0fdf4,#102d27);border-color:light-dark(#bbf7d0,#06694d)}
 & .wd-check[data-state=failed] span{color:var(--wd-danger);background:light-dark(#fef2f2,#351c28);border-color:light-dark(#fecaca,#893445)}
 & .wd-check strong{font:600 12.5px/1.45 var(--fasrun-font-mono,monospace)}
 & .wd-check-note{flex-basis:100%}
 & .wd-evidence{padding-top:12px;margin-top:12px;border-top:1px solid var(--line);font-size:12px;overflow-wrap:anywhere}
 & .wd-evidence .wi-right{display:inline-flex;gap:6px;align-items:center;color:var(--ink);border:1px solid var(--line);padding:4px 9px;border-radius:6px}
 & .wd-shots{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:10px;margin-block:8px}
 & .wd-shots a{overflow:hidden;border-radius:6px;background:var(--fasrun-bg-canvas);color:var(--wd-body);border:1px solid var(--line)}
 & .wd-shots a:hover,& .wd-shots a:focus-visible{border-color:var(--wd-accent)}
 & .wd-shots img{display:block;width:100%;aspect-ratio:16/9;object-fit:contain;background:var(--wd-subtle)}
 & .wd-shots span{padding:6px;display:block;font-size:11px}
 & .wd-evidence textarea{flex:1;min-width:0}
 & .wd-filter{padding:12px 14px;background:var(--paper);border:1px solid var(--line);border-radius:12px}
 & .wd-trace{border-top:1px solid var(--line);padding-top:10px;width:100%}
 & .wd-events article{min-width:0}
 & .wd-events{grid-template-columns:minmax(0,1fr)}
}
.wi.wr-body[data-full=true]{
 & .wi-scroll{grid-template-columns:minmax(0,1fr) 320px;grid-template-rows:auto auto;align-content:start;gap:14px 20px}
 & .wr-heading{grid-column:1/-1;display:grid;gap:7px;background:var(--paper);padding:12px 16px;border:1px solid var(--line);border-radius:12px;box-shadow:var(--fasrun-shadow-xs)}
 & .wr-heading h2{font:700 12.5px/1.5 var(--fasrun-font-mono,monospace);color:var(--ink)}
 & .wr-heading .wi-title{flex-wrap:wrap;gap:8px;font-size:12.5px;min-height:26px;padding-right:0}
 & .wr-heading .wi-title .wi-status{margin:0;border-radius:20px;padding:2px 8px}
 & .wr-heading .wi-title .wi-status svg,& .wr-heading .wi-actions button svg{display:none}
 & .wr-heading .wi-title .wi-kind{border:1px solid var(--line);background:var(--wd-subtle);color:var(--wd-body);border-radius:5px;line-height:1.45}
 & .wr-heading .wi-top button.wr-crumb:not(.fr-btn){padding:0;font-weight:400;font-size:12.5px}
 & .wr-heading .wr-branch{font-weight:400;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%;color:var(--muted);font-size:12px}
 & .wr-heading .wi-actions{max-width:100%;flex-wrap:wrap;gap:8px}
 & .wr-heading .wi-actions button:not(.fr-btn){padding:0 9px;height:26px;min-height:26px;background:var(--paper);border:1px solid var(--line);border-radius:6px;font-size:12px;font-weight:500}
 & .wr-heading .wi-actions button[data-action=cancel]{order:1;background:light-dark(#fef2f2,#351c28);color:var(--wd-danger);border-color:light-dark(#fecaca,#893445)}
 & .wr-stats dl{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:8px 10px;font-size:12px;line-height:1.5;margin:16px 0 0}
 & .wr-stats dt,& .wr-counts{color:light-dark(#64748b,#afbed4)}
 & .wr-stats dd{font-weight:400;white-space:normal;margin:0;text-align:right;overflow-wrap:anywhere}
 & .wr-stats dd.wr-usage{font-weight:700;font-size:12.5px}
 & .wr-stats .wd-pill{font-weight:600}
 & .wr-mono{font-family:var(--fasrun-font-mono,monospace)}
 & .wr-stats progress{display:block;width:100%;height:7px;margin:8px 0;border:0;appearance:none;background:var(--wd-subtle);border-radius:6px;overflow:hidden;accent-color:var(--wd-accent)}
 & .wr-stats progress::-webkit-progress-bar{background:var(--wd-subtle)}
 & .wr-stats progress::-webkit-progress-value{background:var(--wd-accent);border-radius:6px}
 & .wr-counts{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;font-size:11.5px;gap:4px}
 & .wr-changes p{color:var(--muted);font-size:12px;margin:16px 0 0}
 & .wr-changes .wr-counts{border-bottom:1px solid var(--line);padding-block:9px;font-size:12px}
 & .wr-changes .wr-counts>span{margin-left:auto}
 & .wr-changes .wr-counts :is(strong,b){font-weight:400}
 & .wr-changes button.wi-copy code{color:inherit;font-size:12px}
 & .wr-changes button.wi-copy{background:none;color:var(--wd-accent);border:none;padding:0}
 & .wr-changes .wr-counts strong{color:light-dark(#047857,#6ee7b7)}
 & .wr-changes .wr-counts b{color:var(--wd-danger)}
 & .wr-changes .wi-line{margin-top:7px;justify-content:space-between}
 & .wr-changes .wi-line code{color:var(--ink);flex:1;min-width:0;overflow-wrap:anywhere;font:12px/1.4 var(--fasrun-font-mono,monospace)}
 & .wr-panel{grid-area:2/1;min-height:400px;height:clamp(400px,60dvh,800px);padding:0}
 & .wi-side{grid-area:2/2;overflow:visible;grid-template-rows:auto}
 & .wr-panel:has(.wr-output:not(.wr-chat)){--wd-body:#c9d1d9;background:#0d1117;--line:#30363d;--paper:#161b22;--ink:#e6edf3;--muted:#aab8cb;--fasrun-color-text-secondary:#c9d1d9;color-scheme:dark}
 & .wr-panel:has(.wr-output:not(.wr-chat)) .wr-toolbar{background:#161b22;color:var(--ink)}
 & .wr-panel .wr-toolbar{background:#161b22;--line:#30363d;--ink:#e6edf3;--muted:#aab8cb;--paper:#0d1117;--wd-body:#c9d1d9;color-scheme:dark}
 & .wr-toolbar .wr-modes{padding:2px;gap:0;background:#090c10;border:1px solid #30363d;border-radius:8px}
 & .wr-toolbar button[aria-pressed]{height:25px;min-height:25px;border-radius:6px;font-size:12px;padding:0 11px}
 & .wr-toolbar button[aria-pressed=true]{background:#1b65d8;color:#fff}
 & .wr-toolbar button[aria-pressed=false]{background:transparent;color:#aab8cb}
 & .wr-toolbar button[aria-pressed=false]:hover{color:#fff}
 & .wr-toolbar .wr-tools button.wr-refresh:not(.fr-btn){gap:4px}
 & .wr-toolbar .wr-tools button:not(.fr-btn){background:#21262d;border-color:#30363d;color:#e6edf3}
}
@media(min-width:1025px){
 /* 共享抽屉隐藏滚动条，正文保留原型右侧的 6px 间距。 */
 .wi.wi-content[data-full=true] .wi-scroll{padding-right:max(30px,calc(50% - 714px))}
}
@media(max-width:1024px){
 .wi.wi-content[data-full=true][data-side=true] .wi-scroll,.wi.wr-body[data-full=true] .wi-scroll{grid-template-columns:minmax(0,1fr)}
 .wi.wr-body[data-full=true] .wi-side{grid-area:3/1}
 .wi.wr-body[data-full=true] .wr-toolbar{display:flex;flex-wrap:wrap}
 .wi-heading[data-full=true]:not(.wr-heading) dl{gap:8px 14px}
}
@media(max-width:760px){
 .wi-heading[data-full=true]:not(.wr-heading){
   padding-inline:14px;
   & .wi-top{gap:10px}
   & .wi-top .wi-title{flex-basis:100%}
   & .wi-title h2{font-size:15px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
   & .wi-actions{flex-wrap:wrap;gap:6px;width:100%;margin-right:-42px;flex-basis:calc(100% + 42px);justify-content:flex-end}
   & .wi-title h2{order:5;width:100%}
   & .wi-top .wi-title{gap:4px 6px}
   & dl{padding-block:6px;margin-top:8px}
   & dl dt{line-height:14px}
   & dl dd{margin:0;line-height:17px}
   & dl dd:has(.wd-origin){white-space:normal;overflow-wrap:anywhere}
   & dl .wd-origin{display:inline-block;margin-left:0;white-space:nowrap}
   & .wd-tabs{position:sticky;bottom:0;background:var(--paper);z-index:1}
   & .wi-top{padding-right:42px}
   & .wi-actions>button:not(.fr-btn),& .wd-more>button:not(.fr-btn){padding-inline:7px}
   & dl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 10px}
   & dl>div:last-child{grid-column:1/-1}
   & .wd-banner{flex-wrap:wrap;gap:6px;padding:8px}
   & .wd-tabs button[role=tab]{padding-inline:8px}
   & .wd-crumb{margin-inline:-14px;padding-inline:14px}
 }
 .wi.wi-content[data-full=true]{
   --wi-scroll-padding:14px;
   & .wd-spec-ref{flex-wrap:wrap}
   & .wd-spec-ref>code{flex-basis:100%}
   & .wd-spec-ref small{margin-left:auto}
   & .wi-line{flex-wrap:wrap}
   & .wr-heading .wi-top{white-space:normal}
   & .wi-foot{flex-wrap:nowrap;padding-inline:12px}
   & .wi-foot small{flex:1;min-width:0}
   & .wd-filter label{margin-left:0}
   & .wd-versions{width:100%}
   & .wd-versions>div{width:100%}
   & .wd-step .wi-flow-scope{flex-wrap:wrap}
   & .wd-events time{margin-left:0}
   & .wi-right{max-width:100%}
   & .wi-people>div{grid-template-columns:minmax(0,1fr)}
 }
}
`;
