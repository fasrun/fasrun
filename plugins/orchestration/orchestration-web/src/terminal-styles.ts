export const terminalStyles = `
.wr-body .wr-lines[data-streaming=true]{padding:0 16px 16px;gap:0;font:13px/1.68 "JetBrains Mono","SF Mono",Menlo,monospace;overflow-anchor:none}
.wr-body .wr-lines[data-streaming=true] .wr-intro{display:flex;align-items:baseline;gap:14px;flex-wrap:wrap;background:none;border:0;padding:10px 0 0;font-size:12px}
.wr-body .wr-lines[data-streaming=true] .wr-intro .wi-line{margin:0}
.wr-body .wr-lines[data-streaming=true] .wr-prompt{background:none;border:0;padding:4px 0 10px}
.wr-body .wr-log{display:flex;flex-direction:column;gap:12px;color:#d8dee9}
.wr-body .wr-log code{font:inherit;white-space:pre-wrap;color:#93c5fd;overflow-wrap:anywhere}
.wr-body .wr-log button:not(.fr-btn){display:inline;background:none;box-shadow:none;border:0;padding:0;min-height:20px;font:inherit;color:inherit;border-radius:2px;text-align:left}
.wr-body .wr-log button:not(:disabled):hover{color:#f1f5f9;background:#ffffff0b}
.wr-body .wr-log button:focus-visible{outline:1px solid #56b6c2}
.wr-body .wr-log button:disabled{opacity:1;cursor:text}
.wr-body .wt-controls{position:sticky;top:0;z-index:1;background:#0f141b;border-block:1px solid #ffffff12;color:#98a4b6;margin:0 -16px;padding:6px 14px;font-size:11.5px}
.wr-body :is(.wt-controls,.wt-filters,.wt-options,.wt-actions){display:flex;align-items:center;flex-wrap:wrap;gap:4px 12px}
.wr-body .wt-filters{padding-left:12px;border-left:1px solid #30363d}
.wr-body .wt-options{margin-left:auto}
.wr-body .wr-log button[aria-pressed=true]{color:#67cfde;font-weight:600}
.wr-body .wt-controls>button[aria-pressed=true]{color:#f1f5f9;text-decoration:underline;text-decoration-color:#56b6c2;text-underline-offset:4px}
.wr-body .wt-entry{--dot:#34d399;--detail:#cbd5e1}
.wr-body .wt-entry[data-tone=warn]{--dot:#fbbf24;--detail:#fde68a}
.wr-body .wt-entry[data-tone=failed]{--dot:#f87171;--detail:#fca5a5}
.wr-body .wt-entry[data-tone=live]{--dot:#a78bfa}
.wr-body .wt-head{display:flex;align-items:baseline;gap:8px;color:#8c9ab0}
.wr-body .wt-head:before{content:"";flex:none;width:7px;height:7px;border-radius:50%;background:var(--dot)}
.wr-body .wt-title{flex:1;white-space:normal;overflow-wrap:anywhere}
.wr-body .wt-title[aria-expanded=false]{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.wr-body .wt-title[aria-expanded=false] code{white-space:nowrap}
.wr-body .wt-title strong{color:#f8fafc;margin-right:7px;font-weight:600}
.wr-body .wt-actions{opacity:0;font-size:11px;gap:7px;flex:none}
.wr-body .wt-head:is(:hover,:focus-within) .wt-actions{opacity:1}
.wr-body .wt-time{flex:none;font-size:11.5px;color:#8b98a9}
.wr-body .wt-entry:not([data-tone=neutral]) .wt-time{color:var(--dot)}
.wr-body .wt-tree{margin:3px 0 0 14px;padding-left:12px;border-left:1px solid #28323e;white-space:pre-wrap;color:var(--detail)}
.wr-body .wt-tree>div{min-height:1.5em}
.wr-body .wt-tree>div:first-child:before{content:"└";color:#52637b;margin-right:10px;user-select:none}
.wr-body .wt-tree [data-tone=add]{color:#6ee7b7;background:#34d39914}
.wr-body .wt-tree [data-tone=remove]{color:#fca5a5;background:#f8717114}
.wr-body .wt-tree [data-tone=warn]{color:#fde68a}
.wr-body .wt-tree code{color:#a5d6ff;background:#ffffff0a;padding:1px 3px}
.wr-body .wt-raw{display:flex;gap:12px;align-items:baseline;font-size:12px}
.wr-body .wt-raw b{color:#6ee7b7;flex:none}
.wr-body .wt-raw[data-stream=stderr] b{color:#fbbf24}
.wr-body .wt-raw code{color:#cbd5e1}
.wr-body .wt-entry .wt-raw{border-left:1px solid #374151;margin:6px 0 0 14px;padding-left:12px}
.wr-body .wt-script{color:#93c5fd}
.wr-body .wt-script>div:before{content:"$";color:#64748b;margin-right:10px;user-select:none}
.wr-body .wt-script>div:first-child:before{content:"$"}
.wr-body .wt-stats span{margin-left:auto}
.wr-body .wt-stats{display:flex;flex-wrap:wrap;gap:6px;font-size:11.5px;color:#8996aa}
.wr-body .wt-live{padding:6px 10px;border-radius:7px;border:1px solid #a78bfa40;background:#8b5cf61e;color:#ddd6fe}
.wr-body .wt-live:before{content:"✶";display:inline-block;color:#a78bfa;margin-right:8px}
.wr-body .wt-live svg{display:none}
.wr-body .wr-log mark{color:#fef3c7;background:#854d0e}
@media(hover:none){.wr-body .wt-actions{opacity:1}}
@media(prefers-reduced-motion:no-preference){.wr-body .wt-live:before{animation:wt-spin 2s linear infinite}}
@keyframes wt-spin{to{transform:rotate(360deg)}}
`;
