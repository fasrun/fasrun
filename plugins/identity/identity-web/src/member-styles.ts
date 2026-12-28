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
.mi-roles{max-width:42%}.mi b,.mi-roles span,.mi em{background:var(--fill);padding:3px 9px;border-radius:16px;font-size:12px;font-style:normal}
.mi .mi-avatar{display:grid;place-items:center;inline-size:34px;block-size:34px;background:color-mix(in srgb,var(--accent) 12%,var(--bg));color:var(--accent);border-radius:50%;padding:0}
.mi input:not([type=checkbox]),.mi textarea,.mi select{box-sizing:border-box;font:inherit;padding:9px 10px;color:inherit;border:1px solid var(--line);border-radius:7px;background:var(--bg)}
.mi-panel{margin:0 0 0 auto;border:0;padding:0 22px;background:var(--bg);color:inherit;width:min(510px,96vw);height:100dvh;max-height:100dvh;box-sizing:border-box}
.mi-panel::backdrop{background:rgb(15 23 42 / 36%)}
.mi-panel form,.mi label:not(:has([type=checkbox])){display:grid;gap:12px}
.mi-panel header,.mi-panel footer{position:sticky;top:0;background:var(--bg);padding:18px 0}
.mi-panel footer{bottom:0;top:auto;text-align:right;border-top:1px solid var(--line)}
.mi fieldset{border:1px solid var(--line);border-radius:8px;display:grid;gap:9px}
.mi .mi-risk,.mi [role=alert]{color:var(--fasrun-color-danger)}
.mi [role=status],.mi [role=alert]{padding:12px;background:var(--fill);border-radius:8px;overflow-wrap:anywhere}
.mi.invite{max-width:460px;margin:10vh auto;padding:28px;background:var(--bg);border:1px solid var(--line);border-radius:16px}
.mi.invite form{display:grid;gap:14px}
@media(max-width:700px){.mi-roles{max-width:100%}.mi-row{align-items:start}.mi nav button{padding:9px 5px}}
`;

export const directoryStyles = `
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
.mi-sheet{display:flex;flex-direction:column;min-width:0;overflow:auto;flex:1;background:var(--paper);border:1px solid var(--line);border-radius:var(--fasrun-radius-sm,4px);box-shadow:var(--fasrun-shadow-sm)}
.mi-sheet h2,.mi-sheet h3{margin:0 auto 0 0;font-size:15px;line-height:22px;font-weight:600;overflow-wrap:anywhere}
.mi-sheet>header,.mi-filters{display:flex;gap:8px;align-items:center;flex-wrap:wrap;min-height:49px;flex:none;padding:9px 20px;border-bottom:1px solid var(--line)}
.mi-filters{justify-content:flex-end;gap:14px}
.mi-sheet button{cursor:pointer}
.mi-sheet [data-fasrun-button-variant]{border-radius:3px!important}
.mi-sheet [data-fasrun-button-variant=primary]{background-color:var(--fasrun-brand-500)!important;box-shadow:var(--fasrun-shadow-sm)}
.mi-sheet [data-fasrun-button-variant=primary]:hover:enabled{background-color:var(--fasrun-brand-600)!important}
.mi-sheet>header [data-fasrun-button-variant=primary]{height:30px!important;font-size:12.5px!important}
.mi-sheet .mi-row-actions select{font:inherit;font-size:12px;height:28px;padding:0 9px!important;border-radius:4px;white-space:nowrap}
.mi-sheet .mi-row-actions button{font-size:12px}
.mi-filters button.fr-select[role=combobox]{height:28px;padding-inline:8px;font-size:13px;border-radius:3px;background:var(--paper);border:1px solid var(--fasrun-border-strong);box-shadow:none}
.mi-search{display:flex;gap:7px;align-items:center;padding:0 9px;width:clamp(200px,24cqi,300px);max-width:100%;height:28px;border:1px solid var(--fasrun-border-strong);border-radius:3px;color:var(--muted)}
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
.mi-name{font-weight:500;min-width:96px}
.mi-name>span{display:grid;place-items:center;flex:none;border-radius:50%;width:23px;height:23px;background:var(--blue);color:var(--brand);font-size:12px}
.mi-people .mi-roles{display:flex;max-width:none;gap:4px;flex-wrap:wrap}
.mi-people .mi-roles>span{border-radius:4px;background:var(--soft);color:var(--fasrun-color-text-secondary);font:inherit;font-size:12px;padding:2px 6px}
.mi-row-actions{justify-content:flex-end;white-space:nowrap}
.mi-table-wrap{min-height:0;overflow:auto;flex:1}
.mi-table-wrap table{font:inherit;color:inherit;width:100%;border-spacing:0;text-align:left}
.mi-table-wrap th,.mi-table-wrap td{padding:10px 12px;height:49px;font-size:13px;border-bottom:1px solid var(--fasrun-border-subtle);overflow-wrap:anywhere;min-width:118px}
.mi-table-wrap th{position:sticky;top:0;background:color-mix(in srgb,var(--soft) 40%,var(--paper));height:40px;color:var(--muted);font-size:11.5px;font-weight:600;white-space:nowrap;z-index:1}
.mi-table-wrap td:nth-child(2){min-width:168px}
.mi-table-wrap th:nth-child(5){text-align:right}
.mi-sheet .mi-empty{text-align:center;color:var(--muted);margin:52px auto}
.mi-info{display:flex;align-items:center;gap:10px;margin:14px 20px 0;border:1px solid var(--line);border-left:3px solid var(--brand);border-radius:4px;padding:10px 14px;color:var(--fasrun-color-text-secondary);font-size:13px}
.mi-info svg,.mi-sheet .mi-link{color:var(--brand)}
.mi-team-grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(min(260px,100%),1fr));padding:18px 20px}
.mi-team-grid article{padding:14px 16px 10px;border:1px solid var(--line);border-radius:6px;background:var(--paper)}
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
`;
