export const todoInboxStyles = `
.fr-shell .fr-content:has(> .todo-inbox){height:100%;grid-template-rows:minmax(0,1fr)}
.todo-inbox {
 --paper:var(--fasrun-color-surface); --ink:var(--fasrun-color-text-primary); --muted:var(--fasrun-color-text-secondary);
 --hint:color-mix(in srgb,var(--fasrun-color-text-muted) 64%,var(--fasrun-color-placeholder));
 --blue:var(--fasrun-color-accent);--line:var(--fasrun-border-default);
 --pale:color-mix(in srgb,var(--blue) 7%,var(--paper));--soft:color-mix(in srgb,var(--ink) 3%,var(--paper));
 display:grid;grid-template-columns:clamp(max(280px,20%),var(--ib-width,380px),min(55%,100% - 320px)) 0 minmax(0,1fr);grid-template-rows:minmax(0,1fr);
 min-height:0;height:100%;overflow:hidden;border:1px solid var(--line);border-radius:var(--fasrun-radius,3px);box-shadow:var(--fasrun-shadow-xs);background:var(--paper);font-size:13.5px;color:var(--ink);line-height:1.5;
 *{box-sizing:border-box;min-width:0}
 :where(.ib-tools,.ib-foot,.ib-list,.ib-scroll,.ib-buttons) button:not(.fr-btn){cursor:pointer;font-family:inherit}
 :where(.ib-tools,.ib-foot,.ib-list,.ib-scroll) :where(button:not(.fr-btn)){border:0;background:transparent;color:inherit}
 .ib-row:not(.fr-btn){background:transparent;border:1px solid transparent;color:var(--muted)}
 .ib-row:not(.fr-btn)[aria-pressed=true]{background:var(--paper);border-color:color-mix(in srgb,var(--blue) 35%,var(--line))}
 .ib-choice button.ib-submit{background:var(--blue);color:var(--paper)}

 button:disabled{opacity:.48;cursor:default}
 aside,.ib-main{display:flex;flex-direction:column;min-height:0}
 aside{background:color-mix(in srgb,var(--fasrun-bg-canvas) 70%,var(--paper))}
 .ib-list,.ib-scroll{flex:1;overflow:auto;overscroll-behavior:contain;min-height:0}
 .ib-list{margin:6px 8px 12px;display:flex;flex-direction:column;overflow:visible}
 .ib-pending,.ib-history{overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
 .ib-pending{flex:0 0 var(--ib-height,auto);min-height:8%;max-height:80%;padding-bottom:8px}
 .ib-history{flex:1;min-height:0}
 .ib-splitter{position:relative;z-index:1;display:flex;align-items:center;justify-content:center;touch-action:none;flex:none;user-select:none}
 .ib-splitter[aria-orientation=vertical]{width:10px;margin-inline:-5px;cursor:col-resize}
 .ib-splitter[aria-orientation=horizontal]{height:10px;margin-block:-5px;cursor:row-resize}
 .ib-splitter::before,.ib-splitter::after{position:absolute;content:"";pointer-events:none}
 .ib-splitter::before{background:var(--line)}
 .ib-splitter[aria-orientation=vertical]::before{height:100%;width:1px}
 .ib-splitter[aria-orientation=horizontal]::before{width:100%;height:1px;background:var(--fasrun-border-subtle)}
 .ib-splitter[aria-orientation=vertical]::after{height:min(76px,50%);width:3px}
 .ib-splitter[aria-orientation=horizontal]::after{width:min(76px,50%);height:3px}
 .ib-splitter:is(:hover,:focus-visible,[data-dragging])::before,.ib-splitter:is(:hover,:focus-visible,[data-dragging])::after{background:var(--fasrun-brand-500);border-radius:2px}
 &:has(.ib-splitter[data-dragging]){user-select:none}
 .ib-line,.ib-buttons,.ib-filters,.ib-search,.sla-pill,.quick-phrases,.opt-top{display:flex;align-items:center;gap:7px}
 .ib-line,.opt-top{justify-content:space-between}
 .ib-tools,.ib-foot,.ib-main>header{background:var(--paper);padding:11px 14px;border-bottom:1px solid var(--line);flex:none}
 .ib-tools{padding:12px 14px 10px;border-bottom-color:var(--fasrun-border-subtle)}
 .ib-search{flex:1;background:var(--fasrun-bg-canvas);color:var(--muted);padding:0 5px 0 8px;border:1px solid var(--line);border-radius:7px;height:30px;font-size:12.5px}
 .ib-search>svg{flex:none}
 .ib-search.field-search kbd{padding:0 4px;background:var(--paper);font:400 10px/15px var(--fasrun-font-sans,sans-serif);border-radius:4px;color:var(--hint)}
 .ib-search input[type=search]::-webkit-search-cancel-button{display:none}
 .ib-tools .ib-sort{display:inline-flex;align-items:center;gap:4px;flex:none;height:30px;padding:0 9px;background:var(--paper);border:1px solid var(--line);border-radius:7px;color:var(--fasrun-color-text-muted);font-size:12px;font-weight:500;white-space:nowrap}
 .ib-sort:hover{background:var(--fasrun-bg-canvas);color:var(--ink);border-color:var(--fasrun-border-strong)}
 .note-input:focus{border-color:var(--blue);box-shadow:0 0 0 3px color-mix(in srgb,var(--blue) 14%,transparent)}
 .ib-search input{background:transparent;border:none;width:100%;font:inherit;color:var(--ink)}
 kbd,.ib-tag,.ib-buttons button{border:1px solid var(--line);background:var(--soft);border-radius:5px;padding:3px 7px;font-size:11px;white-space:nowrap;flex:none}
 .ib-buttons button{height:26px;display:grid;place-items:center}
 .ib-filters{margin-top:9px;gap:4px;overflow-x:auto;scrollbar-width:none}
 .ib-filters button:not(.fr-btn){display:inline-flex;align-items:center;flex:none;gap:4px;height:36px;padding:0 8px;outline-offset:-3px}
 .ib-filters button small{color:inherit;opacity:.8;font-size:10.5px;font-weight:500;font-variant-numeric:tabular-nums}
 .qp-chip{font-size:12px;border-radius:6px;padding:4px 7px;color:var(--muted)}
 .ib-line.ib-foot{border-top:1px solid var(--fasrun-border-subtle);border-bottom:0;flex-wrap:wrap;padding:9px 14px;font-size:11.5px}
 .ib-line.ib-foot>button{padding:0;font:inherit;font-weight:500;color:var(--fasrun-brand-600)}
 .ib-foot>button:hover{text-decoration:underline}
 .ib-history-toggle,.ib-history-row{width:100%;display:flex;align-items:center;justify-content:space-between;font-size:12px;gap:8px;color:var(--muted)}
 .ib-list .ib-history-toggle{color:var(--hint);padding:9px 8px 6px;font-weight:600}
 .ib-history-toggle span{display:inline-flex;align-items:center;gap:6px}
 .ib-list .ib-history-toggle:hover{color:var(--ink)}
 .ib-history-toggle[aria-expanded=false] svg{transform:rotate(-90deg)}
 .ib-history-toggle b,.ib-history-toggle small,.ib-history-row time{color:var(--hint);font-weight:400;white-space:nowrap;font-variant-numeric:tabular-nums}
 .ib-history-toggle small,.ib-history-row time{font-size:11px}
 .ib-list .ib-history-row{color:var(--fasrun-color-text-muted);border:1px solid transparent;padding:8px 10px;border-radius:var(--fasrun-radius,3px);text-align:left;line-height:1.5;gap:7px}
 .ib-history-row:hover{background:var(--fasrun-bg-subtle)}
 .ib-history-row[aria-pressed=true]{background:var(--paper);border-color:var(--line);box-shadow:var(--fasrun-shadow-xs)}
 .ib-history-row svg{flex:none;color:var(--fasrun-color-placeholder)}
 .ib-history-row .lucide-check{color:var(--fasrun-color-success)}
 .ib-history-row span{flex:1}
 .ib-history-row time{font-family:var(--fasrun-font-mono,monospace)}
 .ib-list .ib-older{padding:8px 10px;color:var(--blue);font-size:12px}
 .qp-chip:hover{color:var(--blue);background:var(--pale)}
 .ib-foot,.ib-muted,.ib-row .ib-line,.ib-main>header,small,details{font-size:12px;color:var(--muted)}
 .ib-muted{padding:6px 8px}
 .ib-row{display:grid;grid-template-columns:minmax(0,1fr);min-height:110.5px;width:100%;text-align:left;gap:4px;border:1px solid transparent;padding:10px 12px;border-radius:var(--fasrun-radius,3px);font-size:12px;color:var(--muted)}
 .ib-row:hover{background:var(--paper)}
 .ib-row[aria-pressed=true]{background:var(--paper);border-color:color-mix(in srgb,var(--blue) 38%,var(--line));box-shadow:inset 3px 0 var(--blue)}
 .ib-row[aria-pressed=true] b,.ib-foot>button,.rec-badge{color:var(--blue)}
 .ib-clip{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
 .ib-row strong{font-size:13.5px;font-weight:600;line-height:1.35;color:var(--ink)}
 .ib-row i{display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--blue)}
 .ib-row i[data-alert=true]{background:var(--fasrun-color-danger)}
 .ib-row .ib-line>span:last-child{white-space:nowrap}
 .ib-empty-list{text-align:center;margin:0;padding:28px 16px;font-size:12.5px;color:var(--muted)}
 .ib-blank{display:flex;flex:1;min-height:0;overflow:auto;flex-direction:column;align-items:center;justify-content:safe center;text-align:center;gap:12px;padding:40px 24px}
 .ib-main .ib-blank h1{margin:0;font-size:18px;font-weight:700;line-height:1.5}
 .ib-blank-actions{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:6px}
 .ib-blank-actions:empty{display:none}
 .ib-blank-actions button{box-shadow:var(--fasrun-shadow-xs)}
 .ib-blank-actions button:hover{filter:brightness(.96)}
 .ib-main .ib-blank p,.ib-list .ib-empty-list,.ib-line.ib-foot{color:var(--hint)}
 .ib-blank p{margin:0;font-size:13px;max-width:380px;color:var(--muted)}
 .ib-clear-icon{--ok:var(--fasrun-color-success);display:grid;place-items:center;width:58px;height:58px;border-radius:16px;color:var(--ok);background:color-mix(in srgb,var(--ok) 7%,var(--paper));border:1px solid color-mix(in srgb,var(--ok) 32%,var(--paper));flex:none}
 article{display:grid;gap:15px;width:min(780px,calc(100% - 48px));margin:26px auto;overflow-wrap:anywhere}
 .ib-main article h1{font-size:20px;line-height:1.35;margin:0}
 section,.blocker-strip,.ib-time{border:1px solid var(--line);border-radius:var(--fasrun-radius,3px);padding:18px 20px}
 .ib-block,.ib-choice,.opt-group,.note-wrap{display:grid;gap:10px}
 .ib-block,.blocker-strip,.qp-chip{background:var(--soft)}
 .ib-time,.ib-tag{padding:2px 6px;color:var(--fasrun-color-warning-text);border-color:color-mix(in srgb,var(--fasrun-color-warning) 33%,var(--line));background:color-mix(in srgb,var(--fasrun-color-warning) 7%,var(--paper))}
 .ib-time{font-size:12px;padding:9px 14px;border-radius:8px;flex-wrap:wrap}
 .ib-tag[data-kind=needs_human],.overdue{color:var(--fasrun-color-danger)}
 .ib-rec{background:var(--pale);color:var(--blue);border-color:color-mix(in srgb,var(--blue) 30%,var(--line));padding:13px 16px}
 .ib-rec>div{flex:1}
 .ib-rec>div>div{color:var(--muted);font-size:12px}
 .ib-choice{gap:14px}
 .opt-group{gap:8px}
 .opt-card{display:flex;align-items:center;gap:10px;border:1px solid var(--line);border-radius:var(--fasrun-radius,3px);min-height:44px;padding:10px 14px;cursor:pointer}
 .opt-body{flex:1}
 .opt-card.selected{border-color:var(--blue);background:var(--pale);color:var(--blue)}
 input[type=radio]{accent-color:var(--blue);width:16px;height:16px;margin:0}
 .rec-badge{font-size:11px}
 .note-input{font:inherit;border:1px solid var(--line);border-radius:9px;resize:vertical;min-height:78px;background:var(--paper);color:inherit;padding:10px;outline:none}
 .quick-phrases{flex-wrap:wrap}
 .ib-submit{justify-self:start;background:var(--blue);color:var(--paper);font-weight:600;border-radius:8px;padding:8px 16px}
 .ib-row{position:relative}
 .ib-row[aria-pressed=true]{box-shadow:var(--fasrun-shadow-xs)}
 .ib-row[aria-pressed=true]::before{content:"";position:absolute;inset:9px auto 9px 0;width:3px;background:var(--fasrun-brand-500);border-radius:0 4px 4px 0}
 .ib-list .ib-muted{font-size:11px;font-weight:600;color:var(--fasrun-color-text-muted);padding:8px 8px 4px;letter-spacing:.02em;line-height:1.5;margin-bottom:2px}
 .ib-row .ib-line:first-child{color:var(--hint);font-size:11.5px}
 .ib-row .ib-line:first-child .ib-clip,.ib-main>header b{font-family:var(--fasrun-font-mono,monospace)}
 .ib-row .ib-line:first-child b{font-size:12px;color:var(--fasrun-color-text-muted)}
 .ib-row[aria-pressed=true] .ib-line:first-child b{color:var(--fasrun-brand-600)}
 .ib-row i[data-soon=true]{background:var(--fasrun-color-warning)}
 .ib-row .ib-line i[data-alert=true]{background:var(--fasrun-color-danger);box-shadow:0 0 0 3px color-mix(in srgb,var(--fasrun-color-danger) 14%,transparent)}
 .ib-tag{display:inline-flex;align-items:center;gap:4px;line-height:16px;padding:1px 7px;font-weight:600;border-radius:5px}
 .ib-tag[data-kind=needs_human]{border-color:var(--fasrun-color-danger-border);background:var(--fasrun-color-danger-bg);color:var(--fasrun-color-danger-text)}
 .ib-tag[data-kind=waiting_input],.ib-time{color:var(--fasrun-color-needs-human);background:var(--fasrun-color-needs-human-bg);border-color:color-mix(in srgb,var(--fasrun-color-needs-human) 28%,var(--fasrun-bg-surface))}
 .ib-row .sla-pill{font-size:11.5px;color:var(--fasrun-color-text-muted)}
 .ib-row .sla-pill.soon{color:var(--fasrun-color-needs-human)}
 .ib-row .sla-pill.overdue{color:var(--fasrun-color-danger)}
 .ib-main>header{min-height:50px;padding:6px 24px;border-bottom-color:var(--fasrun-border-subtle);gap:12px;flex-wrap:wrap;font-size:12.5px;line-height:1.5;color:var(--fasrun-color-text-secondary)}
 .ib-crumb{display:flex;align-items:center;gap:6px;flex:1 1 350px;flex-wrap:wrap;overflow-wrap:anywhere}
 .ib-crumb code,.ib-crumb b{font-family:var(--fasrun-font-mono,monospace)}
 .ib-crumb b{color:var(--ink);flex:none;max-width:100%}
 .ib-crumb>span:not(.ib-clip){flex:none}
 .ib-buttons{margin-left:auto;flex-wrap:wrap;max-width:100%}
 .ib-buttons :is(a,button){display:inline-flex;align-items:center;justify-content:center;gap:5px;font-size:11.5px;font-weight:500;line-height:1.5;height:26px;border-radius:7px;color:inherit;background:var(--fasrun-bg-canvas);padding:0 9px;border:1px solid var(--line);white-space:nowrap;text-decoration:none;max-width:100%;overflow:hidden}
 .ib-buttons .ib-nav{display:inline-flex;gap:3px;padding-left:8px;margin-left:4px;border-left:1px solid var(--line)}
 .ib-buttons .ib-nav button{padding:0;width:26px;background:var(--paper);border-radius:6px}
 .ib-buttons :is(a,button:enabled):hover{color:var(--fasrun-brand-700);border-color:var(--fasrun-brand-200);background:var(--fasrun-brand-50)}
 .ib-main article{margin-top:18px;grid-template-columns:minmax(0,1fr)}
 .ib-main article h1{font-size:19px;line-height:1.4;letter-spacing:-.02em;font-weight:700}
 .ib-time{margin-top:-8px}
 .ib-time .sla-pill{font-weight:500}
 article .ib-block{padding:16px 18px;background:var(--fasrun-bg-canvas)}
 .ib-block small{font-weight:600;font-size:11px;color:var(--fasrun-color-text-muted)}
 .ib-block>strong{font-size:14px}
 .ib-block-reason{margin:0;font-size:14px;font-weight:400}
 .ib-star{width:24px;height:24px;flex:none;display:grid;place-items:center;background:var(--fasrun-brand-500);color: var(--fasrun-color-text-inverse);border-radius:7px}
 .ib-rec{gap:10px;align-items:flex-start;background:linear-gradient(110deg,var(--fasrun-brand-50),var(--paper));color:var(--fasrun-brand-600);font-size:12.5px}
 .ib-rec>div>div{margin-top:3px}
 .ib-choice{box-shadow:var(--fasrun-shadow-xs)}
 .ib-choice .ib-line small{color:var(--hint);font-size:11.5px}
 .opt-card{font-weight:500;border-width:1.5px;padding:9px 14px}
 .opt-card.selected{background:var(--fasrun-brand-50);border-color:var(--fasrun-brand-500);box-shadow:0 0 0 3px var(--pale);font-weight:600}
 .ib-letter{display:grid;place-items:center;border-radius:4px;background:var(--soft);font:600 11px/18px var(--fasrun-font-mono,monospace);min-width:18px;color:var(--hint)}
 .selected .ib-letter{background:var(--fasrun-brand-100);color:inherit}
 .opt-card .rec-badge{flex:none;font-size:10.5px;font-weight:600;color:var(--fasrun-color-info-text);background:var(--fasrun-color-info-bg);padding:1px 8px;border-radius:12px}
 .ib-decision-actions,.ib-sync{display:flex;align-items:center;gap:10px}
 .ib-decision-actions{flex-wrap:wrap;margin-top:5px}
 .ib-choice .ib-submit,.ib-choice .ib-detail-link{font-weight:600;font-size:12.5px;line-height:18px;height:36px;border:1px solid var(--line);border-radius:8px;padding:0 16px;box-shadow:var(--fasrun-shadow-xs)}
 .ib-choice button.ib-submit{background:var(--fasrun-brand-500);color: var(--fasrun-color-text-inverse);border:0}
 .ib-choice .ib-submit kbd{background:color-mix(in srgb,var(--fasrun-color-text-inverse) 15%,transparent);color: var(--fasrun-color-text-inverse);padding:0 4px;font-size:10px;border:none;margin-left:6px}
 .ib-sync{font-size:12px;color:var(--fasrun-color-info-text);background:var(--fasrun-color-info-bg);border:1px solid var(--fasrun-color-info-border);border-radius:8px;padding:10px 14px}
 .ib-sync svg,.ib-tag,.sla-pill{flex:none}

 --danger:var(--fasrun-color-danger-text);
 --warn:var(--fasrun-color-warning-text);
 --ok:var(--fasrun-color-success-text);
 .ib-tools .ib-urgent,.ib-role,.ib-redline,.ev-pills span{display:inline-flex;align-items:center;gap:5px;background:var(--soft);border:1px solid var(--line);border-radius:20px;color:var(--muted);font-size:11.5px;padding:2px 9px;font-weight:500}
 .ib-tools .ib-urgent{margin-top:9px}
 .ib-tools .ib-urgent::before{content:"";background:var(--fasrun-color-danger);width:6px;height:6px;border-radius:50%}
 .ib-tools .ib-urgent[aria-pressed=true],.ib-redline,.ev-pills .ib-redline,.ib-time[data-alert=true],.ib-notice.ib-danger{color:var(--danger);background:color-mix(in srgb,var(--fasrun-color-danger) 7%,var(--paper));border-color:color-mix(in srgb,var(--fasrun-color-danger) 35%,var(--line))}
 .ib-redline{font-weight:600;padding:1px 6px;border-radius:5px;white-space:nowrap}
 .ib-row .ib-line:last-child{justify-content:flex-start;flex-wrap:wrap;gap:5px}
 .ib-row .sla-pill{margin-left:auto;font-variant-numeric:tabular-nums}
 .ib-row .ib-draft,.ib-tag:is([data-kind=spec_review],[data-kind=code_review],[data-kind=merge_approval]){color:var(--blue);background:var(--pale);border-color:color-mix(in srgb,var(--blue) 24%,var(--line))}
 .ib-tag[data-kind=acceptance],.ev-pills [data-ok=true]{background:color-mix(in srgb,var(--ok) 7%,var(--paper));color:var(--ok);border-color:color-mix(in srgb,var(--ok) 20%,var(--line))}
 .ib-tag:is([data-kind=policy_confirm],[data-kind=plugin_review],[data-kind=work_transfer]){color:var(--fasrun-color-waiting);background:var(--fasrun-color-waiting-bg);border-color:color-mix(in srgb,var(--fasrun-color-waiting) 28%,var(--fasrun-bg-surface))}
 .ib-block summary{cursor:pointer;color:var(--blue)}
 .ib-capacity{flex-basis:100%;display:grid;gap:6px;color:var(--muted);--meter:var(--blue)}
 .ib-capacity[data-level=warning]{color:var(--warn);--meter:var(--fasrun-color-warning)}
 .ib-capacity[data-level=full]{color:var(--danger);--meter:var(--fasrun-color-danger)}
 .ib-capacity [role=progressbar]{height:5px;border-radius:4px;background:var(--line)}
 .ib-capacity [role=progressbar]>div{height:100%;background:var(--meter);border-radius:inherit}
 .ib-main>header{position:sticky;top:0}
 .ib-title{justify-content:flex-start;flex-wrap:wrap}
 .ib-title h1{flex:1 1 220px;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
 .ib-time[data-soon=false][data-alert=false]{background:var(--soft);color:var(--muted);border-color:var(--line)}
 .ib-notice{display:flex;align-items:center;gap:10px;flex-wrap:wrap;background:var(--pale);color:var(--blue);padding:10px 15px;font-size:12.5px}
 .ib-notice button,.ib-evidence :is(a,button),.ib-back{display:inline-flex;align-items:center;gap:4px;cursor:pointer;border:0;color:var(--blue);background:transparent;padding:0;font:inherit;text-decoration:none}
 .ib-notice button{margin-left:auto}
 .ib-notice.ib-conflict{color:var(--warn);border-radius:8px;background:color-mix(in srgb,var(--fasrun-color-warning) 9%,var(--paper))}
 .ib-evidence{display:grid;gap:10px;padding:14px 16px;border-radius:var(--fasrun-radius,3px);font-size:12.5px;background:var(--paper)}
 .ev-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr));gap:8px}
 .ev-pills{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
 :is(.ev-grid,.ev-pills):empty{display:none}
 .ev-stat{display:grid;align-content:start;gap:3px;padding:8px 10px;background:var(--soft);border:1px solid var(--fasrun-border-subtle);border-radius:7px;overflow-wrap:anywhere}
 .ev-stat small{font-size:11px;color:var(--muted)}
 .ev-ok{color:var(--ok)}
 .ib-danger,.ev-stat[data-alert=true],.opt-card[data-alert=true] .opt-label{color:var(--danger)}
 .opt-card:has(:disabled){opacity:.65;cursor:not-allowed}
 .ib-back{display:none}
}
[data-theme=dark] .todo-inbox{color-scheme:dark}
[data-theme=light] .todo-inbox{color-scheme:light}
[data-theme=light] .todo-inbox .ib-clear-icon{background:var(--fasrun-color-success-bg);color:var(--fasrun-color-success);border-color:var(--fasrun-color-success-border)}

@media(max-width:1023px){
 .todo-inbox{grid-template-columns:100%}
 .todo-inbox[data-detail=true]>aside,.todo-inbox[data-detail=false]>.ib-main{display:none}
 .todo-inbox .ib-back{display:inline-flex;padding:8px 12px}
 .todo-inbox .ib-title h1{flex-basis:100%}
 .todo-inbox .ib-choice .ib-line small{display:none}
 .todo-inbox .ib-choice .ib-line{flex-wrap:wrap}
 .todo-inbox>.ib-splitter{display:none}
 .todo-inbox .ib-line.ib-foot{padding:5px 8px}
 .todo-inbox :is(.ib-tools,.ib-main>header){padding:6px 8px}
 .todo-inbox article{width:calc(100% - 24px);margin:14px auto;gap:12px}
 .todo-inbox section{padding:12px}
 .todo-inbox .ib-main article h1{font-size:16px}
}
`;
