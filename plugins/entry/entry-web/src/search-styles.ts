export const searchStyles = `
.fr-advanced-search {
  --as-border: var(--fasrun-border-default, #e0e4ea);
  --as-accent: var(--fasrun-color-accent, #1462ed);
  --as-muted: var(--fasrun-color-text-muted, #747a84);
  --as-active: color-mix(in srgb, var(--as-accent) 10%, transparent);
  container: advanced-search / inline-size;
  display: grid;
  grid-template-rows: auto minmax(0,1fr);
  min-height: 0;
  overflow: hidden;
  color: var(--fasrun-color-text-primary, #292d32);
  background: var(--fasrun-bg-surface, white);
  border: 1px solid var(--as-border);
  border-radius: var(--fasrun-radius, 3px);
  box-shadow: var(--fasrun-shadow-sm);
  font-size: 14px;
}
.fr-advanced-search button {display:flex;align-items:center;background:transparent;border:none;color:inherit;padding:0;font:inherit;cursor:pointer}
.fr-advanced-search > header {padding:24px 20px;border-bottom:1px solid var(--as-border)}
.fr-advanced-search h1 {display:flex;align-items:center;gap:10px;font-size:18px;line-height:26px;margin:0 0 20px}
.fr-advanced-search .as-back {border-radius:50%;width:26px;height:26px;justify-content:center;box-shadow:0 1px 4px #0f172a26;border:1px solid var(--fasrun-border-subtle,#eee)}
.fr-advanced-search form {display:flex;gap:10px;max-width:804px}
.fr-advanced-search .as-input {display:flex;align-items:center;gap:7px;min-width:0;flex:1;padding:0 10px;color:var(--as-muted);border:1px solid var(--fasrun-border-strong,#b9bfc7);border-radius:3px}
.fr-advanced-search .as-input:focus-within {border-color:var(--as-accent)}
.fr-advanced-search .as-input input {min-width:0;flex:1;height:38px;padding:0;border:none;background:none;font:inherit;outline:none;color:var(--fasrun-color-text-primary,#292d32)}
.fr-advanced-search .as-input input::-webkit-search-cancel-button {display:none}
.fr-advanced-search .as-input button:hover,.fr-advanced-search .as-back:hover {color:var(--as-accent)}
.fr-advanced-search form > button {border-radius:3px;justify-content:center;min-width:74px;height:40px;background:var(--as-accent);color:white;font-weight:600;font-size:15px}
.fr-advanced-search form > button:hover {filter:brightness(.94)}
.fr-advanced-search .as-body {display:grid;grid-template-columns:clamp(190px,20%,240px) minmax(0,1fr);min-height:0}
.fr-advanced-search nav {padding:12px 10px;overflow:auto;border-right:1px solid var(--as-border)}
.fr-advanced-search nav h2 {font-weight:500;color:var(--as-muted);font-size:12px;line-height:20px;margin:12px 0 2px;padding-inline:20px}
.fr-advanced-search nav button {width:100%;justify-content:space-between;padding:0 20px;height:34px;border-radius:6px;white-space:nowrap}
.fr-advanced-search nav button span {font-variant-numeric:tabular-nums;color:var(--as-muted);font-size:13px}
.fr-advanced-search nav button:hover {background:var(--fasrun-bg-subtle,#f6f8fb)}
.fr-advanced-search nav button[aria-pressed=true] {background:var(--as-active);color:var(--as-accent);font-weight:500}
.fr-advanced-search nav button[aria-pressed=true] span {color:inherit}
.fr-advanced-search .as-results {overflow:auto;min-width:0;padding:0 20px}
.fr-advanced-search .as-results-end {margin:0;padding:12px 0 20px;color:var(--as-muted);font-size:13px;line-height:21px}
.fr-advanced-search ul {margin:0;padding:0;list-style:none}
.fr-advanced-search li {border-bottom:1px solid var(--as-border)}
.fr-advanced-search li button {flex-direction:column;align-items:stretch;width:100%;text-align:left;padding:15px 0;gap:5px;line-height:21px;overflow-wrap:anywhere}
.fr-advanced-search li button:hover strong {color:var(--as-accent)}
.fr-advanced-search li strong {font-weight:600}
.fr-advanced-search li span {color:var(--fasrun-color-text-secondary,#555)}
.fr-advanced-search li small {color:var(--as-muted);font-size:13px}
.fr-advanced-search mark {color:var(--fasrun-color-danger,#d92d20);background:none}
.fr-advanced-search .as-empty {display:flex;min-height:100%;box-sizing:border-box;align-items:center;justify-content:center;flex-direction:column;text-align:center;padding:36px 0;gap:10px;color:var(--as-muted)}
.fr-advanced-search .as-empty > svg {opacity:.55;margin-bottom:6px}
.fr-advanced-search .as-empty strong {font-size:16px;color:var(--fasrun-color-text-primary,#292d32)}
.fr-advanced-search .as-empty p {margin:0;font-size:13px}
.fr-advanced-search .as-empty button {color:var(--as-accent);overflow-wrap:anywhere}
.fr-advanced-search .as-empty button:hover {text-decoration:underline}
@container advanced-search (max-width:650px) {
  .fr-advanced-search > header {padding:16px 12px}
  .fr-advanced-search h1 {margin-bottom:14px}
  .fr-advanced-search .as-body {grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr)}
  .fr-advanced-search nav {display:flex;gap:4px;padding:8px;border-right:0;border-bottom:1px solid var(--as-border)}
  .fr-advanced-search nav div {display:flex;gap:4px}
  .fr-advanced-search nav h2 {display:none}
  .fr-advanced-search nav button {width:auto;gap:8px;padding-inline:10px}
  .fr-advanced-search .as-results {padding-inline:12px}
}
`;

export const recentSearchStyles = `
.fr-recent-search {min-width:0;max-width:100%;font:400 13px/20px var(--fasrun-font-sans)}
.fr-recent-tags {display:flex;flex-wrap:wrap;gap:8px;padding:5px 8px 10px}
.fr-advanced-search .fr-recent-tags {justify-content:center}
.fr-advanced-search .fr-recent-search .fr-command-title {font-size:12px;margin-top:6px}
:is(.fr-shell .fr-palette,.fr-advanced-search) .fr-recent-tags button {
  flex:0 1 auto;display:inline-flex;align-items:center;box-sizing:border-box;
  width:auto;min-width:0;max-width:min(240px,100%);height:28px;padding:0 11px;
  border:1px solid var(--fasrun-border-subtle);border-radius:999px;
  background:var(--fasrun-bg-subtle);color:var(--fasrun-color-text-secondary);
  font:inherit;cursor:pointer;
}
.fr-recent-tags button span {white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
:is(.fr-shell .fr-palette,.fr-advanced-search) .fr-recent-tags button:is([aria-selected=true],:hover,:focus-visible) {
  color:var(--fasrun-color-accent);border-color:currentColor;text-decoration:none;
  background:color-mix(in srgb,var(--fasrun-color-accent) 8%,var(--fasrun-bg-surface));
}
`;
