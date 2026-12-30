export const memberStyles = `
.mi{display:grid;gap:16px;font-size:13px;color:var(--fasrun-color-text-primary);font-variant-numeric:tabular-nums;--line:var(--fasrun-color-border);--fill:var(--fasrun-color-surface-elevated);--accent:var(--fasrun-color-accent);--bg:var(--fasrun-color-surface)}
.mi h1,.mi h2{margin:0;font-size:19px}.mi h2{font-size:16px}
.mi nav,.mi-row,.mi-roles{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.mi-row{padding:14px 12px;border-bottom:1px solid var(--line)}.mi-row:last-child{border:0}
.mi-grow{flex:1;min-width:160px;overflow-wrap:anywhere}
.mi small{display:block;color:var(--fasrun-color-text-muted);margin-top:4px;line-height:1.6}
.mi nav{border-bottom:1px solid var(--line)}
.mi button:not([class]),.mi-risk,.mi nav button{cursor:pointer;background:transparent;border:0;color:inherit;font:inherit}
.mi nav button{padding:12px;border-bottom:2px solid transparent;font-weight:600}
.mi nav button[aria-pressed=true]{color:var(--accent);border-color:currentColor}
.mi-roles{max-width:42%}.mi b,.mi-roles span,.mi em{background:var(--fill);padding:3px 9px;border-radius:var(--fasrun-radius,3px);font-size:12px;font-style:normal}
.mi-row > :is(input[data-fr-input=default], .fr-input){flex:1 1 160px}
.mi textarea,.mi select{box-sizing:border-box;font:inherit;padding:9px 10px;color:inherit;border:1px solid var(--line);border-radius:var(--fasrun-radius,3px);background:var(--bg)}
.mi-panel{min-width:0;overflow-wrap:anywhere}
.mi-checks fieldset,.mi-panel fieldset,.mi-panel nav,.member-directory nav{display:flex;align-items:center;gap:var(--fasrun-space-2);flex-wrap:wrap}
.mi-panel fieldset{border:1px solid var(--line);padding:var(--fasrun-space-3);border-radius:var(--fasrun-radius, 3px)}
.mi-panel label{min-width:0}
.mi-panel select,.mi-panel input{max-width:100%}
.mi-breadcrumb{padding:var(--fasrun-space-2) var(--fasrun-space-4);border-bottom:1px solid var(--line);background:var(--bg)}
.mi-matrix{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));overflow:auto;padding:var(--fasrun-space-4);gap:var(--fasrun-space-4)}
.mi-matrix section>div{display:flex;justify-content:space-between;padding-block:var(--fasrun-space-2);border-bottom:1px solid var(--line)}
.mi-matrix span{color:var(--accent)}
.mi .tm-branch small{margin:0;max-width:30%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
@media(hover:hover){.mi .tm-branch:not(:hover,:focus-within)>button[title],.mi .tm-branch:not(:hover,:focus-within)>button[aria-label^=添加]{opacity:0}}
.mi-panel form,.mi label:not(:has([type=checkbox])){display:grid;gap:12px}
.mi-panel header,.mi-panel footer{position:sticky;top:0;background:var(--bg);padding:18px 0}
.mi-panel footer{bottom:0;top:auto;text-align:right;border-top:1px solid var(--line)}
.mi fieldset{border:1px solid var(--line);border-radius:var(--fasrun-radius,3px);display:grid;gap:9px}
.mi .mi-risk,.mi [role=alert]{color:var(--fasrun-color-danger)}
.mi [role=status],.mi [role=alert]{padding:12px;background:var(--fill);border-radius:var(--fasrun-radius,3px);overflow-wrap:anywhere}
.mi.invite{max-width:460px;margin:10vh auto;padding:28px;background:var(--bg);border:1px solid var(--line);border-radius:var(--fasrun-radius,3px)}
.mi.invite form{display:grid;gap:14px}
@media(max-width:700px){.mi-roles{max-width:100%}.mi-row{align-items:start}.mi nav button{padding:9px 5px}}
`;

export const directoryStyles = `
.mi.tm-editor {--line:var(--fasrun-border-default);--brand:var(--fasrun-color-accent);--blue:var(--fasrun-brand-50);--muted:var(--fasrun-color-text-muted);--soft:var(--fasrun-bg-subtle)}
.fr-shell .fr-content:has(> .member-directory){height:100%;grid-template-rows:minmax(0,1fr)}
.fr-list-page.member-directory{
  --paper:var(--fasrun-color-surface);--line:var(--fasrun-border-default);--muted:var(--fasrun-color-text-muted);
  --ink:var(--fasrun-color-text-primary);--brand:var(--fasrun-color-accent);--soft:var(--fasrun-color-surface-elevated);
  --blue:color-mix(in srgb,var(--brand) 8%,var(--paper));
  display:flex;flex-direction:column;gap:0;min-width:0;min-height:0;height:100%;font:inherit;font-size:13.5px;line-height:1.5;
  font-variant-numeric:tabular-nums;color:var(--ink);border:none;background:transparent;box-shadow:none;container-type:inline-size
}
.member-directory *{box-sizing:border-box}
.member-directory .page-tabs-nav{display:flex;gap:6px;background:var(--paper);padding-left:10px;overflow:auto}
.member-directory .page-tabs-nav button{background:transparent;border:0;color:inherit;cursor:pointer;font:inherit;padding:12px;white-space:nowrap}
.member-directory .page-tabs-nav [aria-selected=true]{color:var(--brand);box-shadow:inset 0 -3px currentColor}
.member-directory .page-tabs-nav span{margin-left:6px;font-size:11px}
.fr-shell .works-toolbar .mi-top-tabs {overflow-x:auto;scrollbar-width:none}
.fr-shell .mi-top-tabs button{flex:none}
.fr-shell[data-toolbar=members] .works-toolbar>button{order:1}
.mi-directory-panel{display:flex;gap:10px;flex:1;min-width:0;min-height:0}
.mi-sheet{display:flex;flex-direction:column;min-width:0;overflow:auto;flex:1;background:var(--paper);border:1px solid var(--line);border-radius:var(--fasrun-radius, 3px);box-shadow:var(--fasrun-shadow-sm)}
.mi-sheet h2,.mi-sheet h3{margin:0 auto 0 0;font-size:15px;line-height:22px;font-weight:600;overflow-wrap:anywhere}
.mi-sheet>header,.mi-filters{display:flex;gap:8px;align-items:center;flex-wrap:wrap;min-height:49px;flex:none;padding:9px 20px;border-bottom:1px solid var(--line)}
.mi-filters{justify-content:flex-end;gap:14px}
.mi-sheet button{cursor:pointer}
.mi-sheet [data-fasrun-button-variant=primary]{background-color:var(--fasrun-brand-500)!important;box-shadow:var(--fasrun-shadow-sm)}
.mi-sheet [data-fasrun-button-variant=primary]:hover:enabled{background-color:var(--fasrun-brand-600)!important}
.mi-sheet>header [data-fasrun-button-variant=primary]{height:30px!important;font-size:12.5px!important}
.mi-sheet .mi-row-actions select{font:inherit;font-size:12px;height:28px;padding:0 9px!important;border-radius:var(--fasrun-radius,3px);white-space:nowrap}
.mi-sheet .mi-row-actions button{font-size:12px}
.mi-filters button.fr-select[role=combobox]{height:28px;padding-inline:8px;font-size:13px;border-radius:var(--fasrun-radius,3px);background:var(--paper);border:1px solid var(--fasrun-border-strong);box-shadow:none}
.mi-search{display:flex;gap:7px;align-items:center;padding:0 9px;width:clamp(200px,24cqi,300px);max-width:100%;height:28px;border:1px solid var(--fasrun-border-strong);border-radius:var(--fasrun-radius,3px);color:var(--muted)}
.mi-search:focus-within{border-color:var(--brand)}
.mi-sheet .mi-search input[type=search]{border:0;outline:0;min-width:0;padding:0;background:none;flex:1;font:inherit;font-size:13px;color:var(--ink)}
.mi-tree{flex:none;width:clamp(192px,19cqi,272px);padding:0 0 12px}
.mi-tree h2{padding:14px 18px 8px}
.mi-tree .mi-search{width:auto;flex:none;margin:4px 18px 14px}
.mi-tree p{margin:0 18px 16px;color:var(--muted);font-size:12px}
.mi-tree button,.mi-edit,.mi-link{display:flex;align-items:center;gap:7px;background:none;border:0;font:inherit;color:inherit;cursor:pointer;text-align:left}
.mi-tree button{border-left:3px solid transparent;padding:7px 16px;overflow-wrap:anywhere;flex:none}
.mi-tree button span{margin-left:auto;font-size:12px}
.mi-tree .mi-unit{padding-left:35px}
.mi-tree svg{color:var(--brand);flex:none}
.mi-tree button:hover,.mi-sheet tbody tr:hover,.mi-edit:hover{background:var(--soft)}
.mi-tree button[aria-pressed=true]{background:var(--blue);color:var(--brand);border-color:var(--brand);font-weight:500}
.mi-root,.mi-team-grid header,.mi-name,.mi-row-actions{display:flex;gap:6px;align-items:center}
.mi-root button{padding-inline:6px}
.mi-root button+button{flex:1}
.mi-name{gap:10px;font-weight:500;min-width:96px}
.mi-people .mi-roles{display:flex;max-width:none;gap:4px;flex-wrap:wrap}
.mi-people .mi-roles>span{border-radius:var(--fasrun-radius,3px);background:var(--soft);color:var(--fasrun-color-text-secondary);font:inherit;font-size:12px;padding:2px 6px}
.mi-row-actions{justify-content:flex-end;white-space:nowrap}
.mi-table-wrap{min-height:0;overflow:auto;flex:1}
.mi-table-wrap table{font:inherit;color:inherit;width:100%;border-spacing:0;text-align:left}
.mi-table-wrap th,.mi-table-wrap td{padding:10px 12px;height:49px;font-size:13px;border-bottom:1px solid var(--fasrun-border-subtle);overflow-wrap:anywhere;min-width:118px}
.mi-table-wrap th{position:sticky;top:0;background:color-mix(in srgb,var(--soft) 40%,var(--paper));height:40px;color:var(--muted);font-size:11.5px;font-weight:600;white-space:nowrap;z-index:1}
.mi-table-wrap td:nth-child(2){min-width:168px}
.mi-table-wrap th:nth-child(5){text-align:right}
.mi-sheet .mi-empty{text-align:center;color:var(--muted);margin:52px auto}
.mi-info{display:flex;align-items:center;gap:10px;margin:14px 20px 0;border:1px solid var(--line);border-left:3px solid var(--brand);border-radius:var(--fasrun-radius,3px);padding:10px 14px;color:var(--fasrun-color-text-secondary);font-size:13px}
.mi-info svg,.mi-sheet .mi-link{color:var(--brand)}
.mi-team-grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(min(260px,100%),1fr));padding:18px 20px}
.mi-team-grid article{padding:14px 16px 10px;border:1px solid var(--line);border-radius:var(--fasrun-radius,3px);background:var(--paper)}
.mi-team-grid article:hover{border-color:var(--fasrun-border-strong);box-shadow:var(--fasrun-shadow-sm)}
.mi-team-grid p{font-size:13px;color:var(--muted);margin:4px 0 19px}
.mi-team-grid .mi-link{width:100%;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line);margin-bottom:10px;font-size:13px}
.mi-team-grid article>[data-fasrun-button-variant]{margin-right:6px}
.mi-team-grid .mi-risk{font-size:12px}
.mi-tools-panel{padding:16px}
@container (max-width:760px){
 .mi-directory-panel{flex-direction:column}
 .mi-tree{width:100%;max-height:180px}
 .mi-sheet>header,.mi-filters{padding-inline:10px}
 .mi-sheet .mi-search{flex:1 1 180px}
 .mi-tree .mi-search{flex:none}
 .mi-sheet h2{font-size:14px}
}

.member-directory .tm-layout{
  --brand:var(--fasrun-brand-500);--blue:var(--fasrun-brand-50);--soft:var(--fasrun-bg-canvas);
  display:flex;flex:1;min-height:0;min-width:0;overflow:hidden;
  background:var(--fasrun-bg-surface);border:1px solid var(--line);
  border-radius:var(--fasrun-radius, 3px);box-shadow:var(--fasrun-shadow-sm)
}
.config-content > .member-directory .tm-layout{border:0;border-radius:0;box-shadow:none}
.member-directory :is(.tm-tree,.tm-main){display:flex;flex-direction:column;overflow:hidden;min-width:0;min-height:0}
.member-directory .tm-tree{flex:none;width:252px;border-right:1px solid var(--line)}
.member-directory .tm-tree header{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px 8px 16px;flex:none;min-height:49px;border-bottom:1px solid var(--line)}
.member-directory .tm-tree header>div{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.member-directory .tm-tree h2{font-weight:600;font-size:14px;line-height:1.5;margin:0}
.member-directory .tm-tree p{font-size:12px;line-height:20px;color:var(--muted);margin:0}
.member-directory .tm-nodes{padding:10px;overflow:auto;flex:1}
.member-directory .tm-nodes hr{border:0;border-top:1px solid var(--line);margin:10px 0}
.member-directory .tm-layout button,.member-directory .tm-tools button{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:0;background:none;border-radius:var(--fasrun-radius,3px);color:inherit;font:inherit;cursor:pointer;white-space:nowrap;padding:0 8px;height:28px}
.member-directory .tm-layout button:disabled{cursor:default;opacity:.5}
.member-directory .tm-layout :is(button,input,select):focus-visible{outline:2px solid var(--brand);outline-offset:-2px}
.member-directory .tm-layout button:hover:not(:disabled){background:var(--soft);color:var(--brand)}
.member-directory .tm-nodes :is(.tm-root,.tm-node){display:flex;align-items:center;justify-content:flex-start;gap:6px;width:100%;height:34px;font-size:13px;border-radius:var(--fasrun-radius,3px);color:var(--fasrun-color-text-secondary)}
.member-directory .tm-node span:first-of-type,.member-directory .tm-main h2{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.member-directory .tm-node svg{flex:none;color:var(--muted)}
.member-directory .tm-node span:last-child{margin-left:auto;font-size:12px;color:var(--muted)}
.member-directory .tm-root .tm-node{flex:1;min-width:0;padding:0}
.member-directory .tm-root>button:not(.tm-node){padding:0;width:26px}
.member-directory .tm-branch:not(:has(> button[aria-expanded]:not(.directory-more))){padding-inline-start:26px}
:is(.member-directory,.mi.tm-editor) .tm-badges>span:not(:has(>span)){padding:2px 7px;color:var(--brand);background:var(--blue)}
.member-directory .tm-branches .tm-branches{padding-inline-start:var(--fasrun-space-3)}
.member-directory .tm-scroll td summary{color:var(--brand);cursor:pointer}
.member-directory .tm-nodes:not(.tm-team-tree) .tm-branches svg{color:var(--brand)}
.member-directory .tm-nodes:not(.tm-team-tree) :is([data-active=true],[aria-pressed=true],[aria-pressed=true]:hover){background:var(--blue);color:var(--brand);font-weight:600}
.member-directory .tm-node[aria-pressed=true] :is(svg,span){color:inherit}
/* The team directory uses a single hierarchy with the count next to its label. */
.tm-nodes.tm-team-tree{padding:10px 8px;--tree-text:color-mix(in srgb,var(--ink) 69%,var(--paper))}
.member-directory .tm-team-tree :is(.tm-root,.tm-node){font-size:14px;gap:5px;color:var(--tree-text)}
.member-directory .tm-team-tree .tm-root{padding-inline:10px 4px}
.member-directory .tm-team-tree .tm-root>button:not(.tm-node,.directory-more){width:18px;flex:none}
.member-directory .tm-team-tree .tm-root>button[aria-expanded]:not(.directory-more){color:var(--tree-text)}
.member-directory .tm-team-tree button[aria-expanded]:not(.directory-more) svg{stroke-width:3}
.member-directory .tm-team-tree .tm-node svg{color:color-mix(in srgb,var(--brand) 55%,var(--paper))}
.member-directory .tm-team-tree .tm-node span:last-child{margin:0;font:inherit;color:inherit}
.member-directory .tm-team-tree .tm-branches{padding-inline-start:21px;display:grid;grid-template-columns:minmax(0,1fr);gap:4px;margin-top:4px}
.member-directory .tm-team-tree .tm-branches>.tm-node{padding-inline:10px 4px}
.member-directory .tm-team-tree .tm-branches>.tm-node:before,
.member-directory .tm-team-tree .tm-branch:not(:has(>button[aria-expanded]:not(.directory-more))):before{
  content:'';flex:none;width:18px;height:4px;background:radial-gradient(circle,var(--fasrun-border-strong) 2px,transparent 2px)
}
.member-directory .tm-team-tree .tm-root .tm-node{background:transparent;color:inherit}
.member-directory .tm-team-tree :is(.tm-root:has([aria-pressed=true]),.tm-branches>.tm-node[aria-pressed=true]){
  background:color-mix(in srgb,var(--brand) 12%,var(--paper));color:var(--brand)
}
.member-directory .tm-team-tree .tm-root:not(:has([aria-pressed=true])):hover{background:var(--soft)}
.member-directory .tm-team-tree .tm-empty-branch{margin:4px 0 6px 34px;color:var(--muted)}
.member-directory .tm-main{flex:1}
.member-directory .tm-main>header,.member-directory .tm-main>footer,.member-directory .tm-bar,.member-directory .tm-batch{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;flex:none;gap:12px;padding:12px 20px;border-bottom:1px solid var(--line)}
.member-directory .tm-main>header{min-height:49px;padding-block:8px}
.member-directory .tm-heading{display:flex;align-items:center;min-width:0;gap:8px}
.member-directory .tm-heading button{flex:none;width:28px;padding:0;margin-left:-6px}
.member-directory .tm-main h2{font-size:14px;font-weight:600;line-height:24px;margin:0}
.member-directory .tm-tools,.member-directory .tm-main>footer>div{display:flex;align-items:center;flex-wrap:wrap;gap:4px}
.member-directory .tm-tools button,.member-directory .tm-layout .tm-primary,.member-directory .tm-scroll button{font-size:13px;color:var(--brand)}
.member-directory .tm-layout button.tm-primary{color:var(--paper);background:var(--brand);padding:0 12px}
.member-directory .tm-layout button.tm-primary:hover:not(:disabled){background:var(--brand);color:var(--paper);filter:brightness(.93)}
.member-directory .tm-bar{justify-content:flex-end;gap:8px;padding-block:9px}
.member-directory .tm-bar strong{margin-right:auto}
.member-directory .tm-bar strong span{padding:2px 7px;background:var(--soft);border-radius:var(--fasrun-radius-full);font-size:12px}
.member-directory .tm-bar label{position:relative;width:240px}
.member-directory .tm-bar button.fr-select{width:142px;justify-content:space-between}
.member-directory .tm-bar button.fr-select:first-of-type{width:120px}
.member-directory .tm-bar label svg{position:absolute;left:11px;top:9px;color:var(--muted)}
.member-directory .tm-bar button.fr-select{font:inherit;font-size:13px;line-height:normal;color:inherit;background:var(--paper);border:1px solid var(--line);border-radius:var(--fasrun-radius,3px);padding:0 10px;height:34px;max-width:100%}
.member-directory .tm-bar input[type=search]{width:100%;padding-left:33px}
.member-directory .tm-batch{order:10;position:sticky;bottom:0;z-index:1;background:var(--blue);color:var(--brand);justify-content:flex-start}
.member-directory .tm-scroll{flex:1;overflow:auto;min-height:0}
.member-directory .tm-scroll table{width:100%;border-spacing:0;text-align:left;border-collapse:separate;font:inherit}
.member-directory .tm-scroll :is(th,td){text-align:left;vertical-align:middle;white-space:nowrap;padding:12px 14px;border-bottom:1px solid var(--line)}
.member-directory .tm-scroll th{position:sticky;top:0;z-index:1;background:var(--soft);color:var(--muted);font-size:12.5px;font-weight:500;height:42.5px;padding-block:10px}
.member-directory .tm-scroll th:has(input){width:38px}
.member-directory .tm-scroll :is(td,th):last-child{text-align:right}
.member-directory .tm-scroll td[data-source=invite]{color:var(--fasrun-color-warning)}
.member-directory .tm-scroll td[data-source=idp]{color:var(--brand)}
.member-directory .tm-scroll td button{color:var(--fasrun-color-text-secondary);font-weight:500}
.member-directory .tm-scroll input[type=checkbox]{width:16px;height:16px;vertical-align:middle;accent-color:var(--brand)}
.member-directory .tm-scroll tbody tr{cursor:pointer}
.member-directory .tm-scroll tbody tr:is(:hover,[aria-selected=true]){background:var(--blue)}
.member-directory .tm-person{display:flex;gap:10px;align-items:center;min-width:190px;max-width:300px}
.member-directory .tm-person div{min-width:0}
.member-directory .tm-person :is(strong,small){display:block;overflow:hidden;text-overflow:ellipsis;line-height:1.35}
.member-directory .tm-person-name{display:flex;align-items:center;gap:6px;min-height:22px}
.member-directory .tm-person strong{font-weight:600;line-height:1.35}
.member-directory .tm-person-name button.tm-rename{flex:none;width:22px;height:22px;padding:0;color:var(--muted);border-radius:var(--fasrun-radius,3px)}
@media (hover:hover) and (pointer:fine){
  .member-directory tr:not(:hover) .tm-rename:not(:focus-visible){opacity:0;pointer-events:none}
}
.member-directory .tm-person small{margin-top:0;font-size:12px;color:var(--muted);line-height:18px}
:is(.member-directory,.mi.tm-editor) .tm-badges{display:flex;align-items:center;flex-wrap:wrap;gap:6px;min-width:146px;max-width:320px;font-size:12px}
:is(.member-directory,.mi.tm-editor) .tm-badges>span{display:flex;align-items:center;max-width:100%;border:1px solid var(--line);border-radius:var(--fasrun-radius,3px);overflow:hidden}
:is(.member-directory,.mi.tm-editor) .tm-badges>span>span{padding:2px 7px;color:var(--brand);background:var(--blue);white-space:normal;overflow-wrap:anywhere}
:is(.member-directory,.mi.tm-editor) .tm-badges>span>span:first-child{background:var(--soft);color:var(--muted)}
.member-directory .tm-active{color:var(--fasrun-color-success)}
.member-directory .tm-active:before{content:'';display:inline-block;width:6px;height:6px;border-radius:50%;margin-right:6px;background:currentColor;vertical-align:middle}
.member-directory .tm-main>footer{color:var(--muted);font-size:12.5px;border:0;border-top:1px solid var(--line)}
.member-directory .tm-main>footer button{min-width:28px;border:1px solid var(--line)}
.member-directory .tm-main>footer [aria-current]{background:var(--blue);color:var(--brand);border-color:var(--brand)}
.member-directory .tm-empty{display:grid;justify-items:center;align-content:center;width:100%;padding:32px 12px;color:var(--muted)}
.mi.tm-editor :is(header,footer){display:flex;align-items:center;justify-content:space-between}
.mi.tm-editor{--bg:var(--fasrun-color-surface)}
.mi.tm-editor button.tm-primary{color:var(--fasrun-color-accent-contrast);background:var(--fasrun-color-accent);border:0;border-radius:var(--fasrun-radius, 3px);padding:var(--fasrun-space-2) var(--fasrun-space-3)}
.mi.tm-editor form{display:grid;gap:14px;overflow-wrap:anywhere}
.mi.tm-editor p{margin:0}

.member-directory .tm-main[data-compact=true] .tm-bar{border:0;gap:10px;padding:10px 16px}
.member-directory .tm-main[data-compact=true] .tm-bar label{width:min(280px,100%)}
.member-directory .tm-main[data-compact=true] .tm-bar button.fr-select{height:30px;width:112px;font-size:14px}
.member-directory .tm-member-actions{display:flex;gap:10px;margin-right:auto}
.member-directory .tm-member-actions button{border:1px solid var(--line);border-radius:var(--fasrun-radius);background:var(--paper);height:30px;padding:0 15px;font-size:14px}
.member-directory .tm-member-actions button:disabled{background:var(--soft);color:var(--muted);cursor:not-allowed}
.member-directory .tm-member-actions button:not(:disabled):hover{color:var(--brand);border-color:currentColor}
.member-directory .tm-member-actions .tm-remove:not(:disabled){color:var(--fasrun-color-danger)}
.member-directory .tm-main[data-compact=true] .tm-scroll{margin:0 16px 12px;border:1px solid var(--line);border-radius:var(--fasrun-radius)}
.member-directory .tm-main[data-compact=true] table{min-width:710px;table-layout:fixed;font-size:14px}
.member-directory .tm-main[data-compact=true] :is(th,td){height:35px;padding:0 10px;text-align:left;box-sizing:border-box;overflow:hidden;text-overflow:ellipsis}
.member-directory .tm-main[data-compact=true] th{font-size:14px;color:inherit;font-weight:500}
.member-directory .tm-main[data-compact=true] :is(th,td):has(input[type=checkbox]){width:34px;padding:0 0 0 20px}
.member-directory .tm-main[data-compact=true] th:nth-last-child(4){width:31%}
.member-directory .tm-main[data-compact=true] th:nth-last-child(3){width:25%}
.member-directory .tm-main[data-compact=true] th:nth-last-child(2){width:24%}
.member-directory .tm-main[data-compact=true] input[type=checkbox]{width:14px;height:14px;margin:0}
.member-directory .tm-main[data-compact=true] .tm-person{min-width:0;gap:6px;max-width:none}
.member-directory .tm-main[data-compact=true] .tm-person-name .tm-open-person{height:auto;min-width:0;padding:0;font:inherit;color:inherit;text-overflow:ellipsis;overflow:hidden;white-space:nowrap}
.member-directory .tm-main[data-compact=true] .tm-person-name .tm-open-person:hover{color:var(--brand)}
.member-directory .tm-main[data-compact=true] .tm-person small{flex:none;border:1px solid var(--line);border-radius:var(--fasrun-radius-full);padding:0 7px}
@container (max-width:1140px){
 .member-directory .tm-person{max-width:260px}
 .member-directory .tm-scroll :is(th,td):nth-child(n+3){padding-inline:10px}
}
@container (max-width:960px){
 .member-directory .tm-tree{width:228px}
 .member-directory .tm-bar label{width:180px}
}
@container (max-width:650px){
 .member-directory .tm-layout{flex-direction:column;overflow:auto}
 .member-directory .tm-layout .tm-tree{width:100%;max-height:200px;border-right:0;border-bottom:1px solid var(--line)}
 .member-directory .tm-nodes{flex:auto}
 .member-directory .tm-main{flex:1 0 auto}
 .member-directory .tm-scroll{flex:1 0 95px}
 .member-directory .tm-bar{justify-content:flex-start}
 .member-directory .tm-bar label{width:100%}
}
`;
