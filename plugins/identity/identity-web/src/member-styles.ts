export const memberStyles = `
.mi{display:grid;gap:16px;font-size:13px;color:var(--fasrun-color-text-primary);font-variant-numeric:tabular-nums;--line:var(--fasrun-color-border);--fill:var(--fasrun-color-surface-elevated);--accent:var(--fasrun-color-accent);--bg:var(--fasrun-color-surface)}
.mi-health{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:12px}
.mi-health div{padding:12px 16px;border:1px solid var(--line);border-radius:12px;background:var(--bg)}
.mi-health strong{font-size:23px}
.mi-health div:nth-child(2){color:var(--fasrun-color-warning)}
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
