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
.fr-shell .fr-content:has(> .member-directory) {height:100%;grid-template-rows:minmax(0,1fr)}
.fr-list-page.member-directory {display:flex;flex-direction:column;gap:0;min-width:0;min-height:0;height:100%;font-size:13px;color:var(--fasrun-color-text-primary)}
.member-directory .fr-list-tools button,.member-directory .mi-back {cursor:pointer;color:var(--fasrun-color-text-secondary);font:inherit;background:transparent;border:none;padding:0}
.member-directory .fr-list-tools button[aria-pressed=true],.member-directory .mi-back {color:var(--fasrun-color-accent)}
.member-directory .mi-back:hover {text-decoration:underline}
.mi-directory-panel {flex:1 0 220px;overflow:auto;min-width:0}
.mi-directory-panel > .mi-row,.mi-preview-row {padding:14px 20px}
.mi-directory-panel > p,.mi-directory-panel > .mi-tools-panel {padding:16px 20px}
.mi-directory-panel .mi-row-actions {display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.mi-directory-panel .mi-roles span {overflow-wrap:anywhere;min-width:0}
.mi-preview-row {display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;border-bottom:1px solid var(--fasrun-border-default);overflow-wrap:anywhere}
.mi-preview-row[data-active=false] {background:var(--fasrun-color-surface-elevated)}
.mi-group {border-bottom:1px solid var(--fasrun-border-default)}
.mi-group summary {cursor:pointer;padding:16px 20px;font-weight:600}
.mi-group summary span {float:right;font-weight:400}
.mi-group summary:hover,.mi-group[open] summary,.mi-preview-row:hover,.mi-directory-panel > .mi-row:hover {background:var(--fasrun-color-surface-elevated)}
.mi-group-person {display:grid;grid-template-columns:minmax(100px,1fr) 2fr 2fr;gap:10px;padding:12px 20px 12px 36px;overflow-wrap:anywhere}
.mi-group-person + .mi-group-person {border-top:1px solid var(--fasrun-border-default)}
.mi-group-person span,.mi-group summary span,.mi-group-note,.mi-empty {color:var(--fasrun-color-text-secondary)}
.mi-empty {text-align:center;margin:48px 0}
@media(max-width:640px){.mi-directory-panel .mi-roles{flex-basis:100%}.mi-group-person{grid-template-columns:1fr;gap:4px}.mi-directory-panel > .mi-row,.mi-preview-row,.mi-group summary{padding:12px}}
`;
