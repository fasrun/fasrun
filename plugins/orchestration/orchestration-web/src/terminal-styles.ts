export const terminalStyles = `
.wr-body .wr-lines[data-streaming=true]{padding:0 16px 16px;gap:0;font:13px/1.68 "JetBrains Mono","SF Mono",Menlo,monospace;overflow-anchor:none}
.wr-body .wr-lines[data-streaming=true] .wr-intro{display:flex;align-items:baseline;gap:14px;flex-wrap:wrap;background:none;border:0;padding:10px 0 0;font-size:12px}
.wr-body .wr-lines .wr-intro .wi-line{margin:0;flex-wrap:wrap;gap:8px}.wr-body .wr-lines .wr-intro span{color:#8b949e}
.wr-body .wr-lines[data-streaming=true] .wr-prompt{background:none;border:0;padding:4px 0 10px}
.wr-body .wr-log{display:flex;flex-direction:column;gap:16px;color:#d8dee9}
.wr-body .wr-log code{font:inherit;white-space:pre-wrap;color:#93c5fd;overflow-wrap:anywhere}
.wr-body .wr-log button:not(.fr-btn){display:inline;background:none;box-shadow:none;border:0;padding:0;min-height:20px;font:inherit;color:inherit;border-radius:2px;text-align:left}
.wr-body .wr-log button:not(:disabled):hover{color:#f1f5f9;background:#ffffff0b}
.wr-body .wr-log button:focus-visible{outline:1px solid #56b6c2}
.wr-body .wr-log button:disabled{opacity:1;cursor:text}
.wr-body .wt-controls{position:sticky;top:0;z-index:1;background:#0f141b;border-block:1px solid #ffffff12;color:#6e7681;margin:0 -16px;padding:6px 14px;font-size:12px;line-height:1;user-select:none}
.wr-body :is(.wt-controls,.wt-views,.wt-filters,.wt-options,.wt-actions){display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px}
.wr-body .wt-views,.wr-body .wt-filters{gap:8px}
.wr-body .wt-views button+button:before,.wr-body .wt-filters:before,.wr-body .wt-grep:after{content:"│";color:#30363d}
.wr-body .wt-views button+button:before{display:inline-block;margin-right:8px}
.wr-body .wt-filters:before{margin-right:4px}
.wr-body .wt-options{margin-left:auto;color:#8b949e}
.wr-body .wt-grep{display:flex;align-items:center;gap:4px;flex:1 1 155px;color:#56b6c2;font-weight:600}
.wr-body .wt-grep:after{margin-left:8px}
.wr-body .wt-grep input[type=search]{width:144px;min-width:0;flex:1;font:inherit;font-weight:400;line-height:1.2;color:#e6edf3;background:transparent;outline:0;border:0;border-bottom:1px solid transparent;padding:0 0 1px;border-radius:0;color-scheme:dark}
.wr-body .wr-panel .wt-grep input::placeholder{color:#484f58}
.wr-body .wt-grep input:focus{border-bottom-color:#56b6c299}
.wr-body .wt-controls button:not(.fr-btn){min-height:15px}
.wr-body .wr-log button[aria-pressed=true]{color:#56b6c2;font-weight:600}
.wr-body .wt-views button[aria-pressed=true]{color:#e6edf3;text-decoration:underline;text-decoration-color:#56b6c2;text-underline-offset:4px}
.wr-body .wt-filters button[data-filter=err][aria-pressed=true]{color:#ff7b72}
.wr-body .wt-controls .wt-quiet[aria-pressed]{color:#6e7681;font-weight:400}
.wr-body .wt-controls .wt-quiet[aria-pressed=true]{color:#98c379}
.wr-body .wt-controls button.wt-replay{color:#56b6c2}
@container(max-width:680px){.wr-body .wt-options{width:100%}.wr-body .wt-grep{flex-basis:86px}.wr-body .wt-grep input[type=search]{width:72px}}
@container(max-width:420px){.wr-body .wt-filters:before{display:none}.wr-body .wt-filters{gap:6px}.wr-body .wt-controls{padding-inline:10px}}
.wr-body .wt-entry{--dot:#34d399;--detail:#cbd5e1}
.wr-body .wt-entry[data-tone=warn]{--dot:#fbbf24;--detail:#fde68a}
.wr-body .wt-entry[data-tone=failed]{--dot:#f87171;--detail:#fca5a5}
.wr-body .wt-entry[data-tone=live]{--dot:#a78bfa}
.wr-body .wt-head{display:flex;align-items:baseline;gap:8px;color:#8c9ab0}
.wr-body .wt-head:before{content:"";flex:none;width:7px;height:7px;border-radius:50%;background:var(--dot)}
.wr-body .wr-log .wt-title{flex:1;min-width:0;white-space:normal;overflow-wrap:anywhere}
.wr-body .wt-title[aria-expanded=false]{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.wr-body .wt-title[aria-expanded=false] code{white-space:nowrap}
.wr-body .wt-title strong{color:#f8fafc;margin-right:7px;font-weight:600}
.wr-body .wt-actions{opacity:.48;font-size:11.5px;gap:8px;flex:none;color:#8b949e}
.wr-body .wt-entry:is(:hover,:focus-within) .wt-actions{opacity:1}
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

.wr-body .wt-entry[data-kind=agent] .wt-head:before{content:"◆";background:none;color:#a371f7;width:auto;height:auto}
.wr-body .wt-entry[data-kind=agent] .wt-title strong{color:#c9d1d9}
.wr-body .wt-entry[data-kind=agent] .wt-tree{margin:2px 0 0 3px;padding-left:13px;border-color:#3b4b5e;color:#e6edf3}
.wr-body .wt-entry[data-kind=agent] .wt-tree>div:before{display:none}
.wr-body .wt-entry[data-kind=agent] .wt-tree code{background:#ffffff19;color:#f0f6fc}
.wr-body .wt-entry[data-kind=noise]{--dot:#484f58;--detail:#8b949e}
.wr-body .wt-entry:is([data-kind=exec],[data-kind=err]) .wt-head:before{display:none}
.wr-body .wt-entry[data-kind=exec] .wt-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#6e7681}
.wr-body .wt-entry[data-kind=exec] strong{color:#e6edf3;margin-right:8px}
.wr-body .wt-entry[data-kind=exec] .wt-title[aria-expanded=false] strong{color:#56b6c2}
.wr-body .wt-symbol{display:inline-block;color:#56b6c2;margin-right:7px}
.wr-body .wt-delimiter{color:#30363d;margin-inline:12px}
.wr-body .wt-description{color:#8b949e}
.wr-body .wt-recorded{color:#56b6c2}
.wr-body .wt-entry:is([data-tone=done],[data-tone=failed]) :is(.wt-recorded,.wt-symbol){color:var(--dot)}
.wr-body .wt-code{margin-top:4px}
.wr-body .wt-row{display:grid;grid-template-columns:8px 16px minmax(0,1fr);gap:10px;padding-inline:0}
.wr-body .wt-row:hover{background:#ffffff06}
.wr-body .wt-row>span{color:#28323e;user-select:none}
.wr-body .wt-row>span:nth-child(2){text-align:right;color:#484f58}
.wr-body .wt-row code{color:#d8dee9}
.wr-body .wt-row [data-token=command]{color:#56b6c2}
.wr-body .wt-row [data-token=variable]{color:#61afef}
.wr-body .wt-row [data-token=flag]{color:#e5c07b}
.wr-body .wt-row [data-token=operator]{color:#c678dd}
.wr-body .wt-row [data-token=string]{color:#98c379}
.wr-body .wr-lines .wt-entry small{color:#3fb950;font:inherit;font-size:12px;margin-left:12px;user-select:none}
.wr-body .wt-folded{color:#59636f;font-size:12px}
.wr-body .wt-entry[data-kind=err]{--dot:#ff7b72;background:#f851490d;margin-inline:-16px;padding:8px 16px}
.wr-body .wt-entry[data-kind=err][data-tone=warn]{--dot:#e5c07b;background:#e5c07b0d}
.wr-body .wt-entry[data-kind=err] strong,.wr-body .wr-log .wt-reason b,.wr-body .wt-reason>span,.wr-body .wt-entry[data-kind=err] .wt-row>span:first-child{color:var(--dot)}
.wr-body .wt-entry[data-kind=err] time{font-size:12px;color:#8b949e;margin-right:8px}
.wr-body .wt-module{color:#d2a8ff;display:inline-block;max-width:100%;vertical-align:bottom;overflow-wrap:anywhere}
.wr-body .wt-reason{display:flex;gap:10px;white-space:pre-wrap;overflow-wrap:anywhere;color:#ffa657;margin-top:2px}
.wr-body .wt-row[data-blocked=true]{background:#f8514924;margin-inline:-8px;padding-inline:8px}
.wr-body .wr-lines .wt-row[data-blocked=true] :is(span,small){color:#ff7b72;font-weight:600}
.wr-body .wt-entry .wt-raw{border-left-style:dashed;margin-left:3px;font-size:11.5px;line-height:1.55}
.wr-body .wt-entry .wt-raw code{color:#8b949e}
.wr-body .wt-entry[data-kind=err] .wt-raw code{color:#ff7b72cc}
@container(max-width:600px){.wr-body .wt-recorded{display:none}.wr-body .wt-head{flex-wrap:wrap;gap:2px 6px}.wr-body .wt-actions{margin-left:auto}.wr-body .wt-entry[data-kind=exec] .wt-title{flex-basis:140px}.wr-body .wt-row{gap:6px}}
@media(prefers-reduced-motion:no-preference){.wr-body .wt-entry[data-tone=live] .wt-symbol{animation:wt-spin 1s steps(8) infinite}}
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
