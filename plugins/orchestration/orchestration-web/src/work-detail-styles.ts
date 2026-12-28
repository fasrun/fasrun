export const workDetailStyles = `
.fr-drawer[data-size=lg]:has(.wd){width:min(1160px,100vw)}
.wd {
  --wd-border: #e2e8f0;
  --wd-text: var(--fasrun-color-text-primary);
  --wd-meta: var(--fasrun-color-text-muted);
  --wd-brand: #1b56c6;
  --wd-wait: #4f46e5;
  --wd-wait-bg: #eef2ff;
  --wd-wait-border: #c7d2fe;
  --wd-bg: var(--fasrun-color-surface);
  --wd-subtle: var(--fasrun-bg-subtle);
  color: var(--wd-text);
  font-size: 13px;
  line-height: 1.5;
  min-width: 0;
  margin: 0 4px;
  padding-bottom: 60px;
  overflow-wrap: anywhere;
}
[data-theme="dark"] .wd {
  --wd-border: var(--fasrun-border-default);
  --wd-brand: var(--fasrun-color-accent);
  --wd-wait: #b4baff;
  --wd-wait-bg: #202847;
  --wd-wait-border: #535fa4;
}
.wd :where(.wd-back,.wd-ref,.wd-tabs button,.wd-table button) {
  background: none;
  border: none;
  color: inherit;
  font: inherit;
  padding: 0;
  cursor: pointer;
}
.wd .wd-back,.wd .wd-ref,.wd-row code {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 10px;
  min-height: 28px;
  border: 1px solid var(--wd-border);
  border-radius: 8px;
  background: var(--wd-bg);
  box-shadow: var(--fasrun-shadow-xs);
  font-size: 12px;
  font-weight: 500;
}
.wd :is(.wd-back,.wd-ref):hover:enabled, .wd summary:hover {color: var(--wd-brand)}
.wd-title,.wd-row,.wd-item,.wd-focus .wl-focus:has(> .wl-btn) {
  display:flex;
  gap:8px;
  flex-wrap:wrap;
  align-items:center;
}
.wd-title {margin-top:12px;gap:10px}
.wd-title code {font:700 18px/1.5 ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;color:var(--wd-meta)}
.wd .wd-title.wl h1 {min-width:0;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:20px !important;line-height:1.5;font-weight:700;letter-spacing:-.02em;margin:0}
.wd-title .wl-badge {font-size:11.5px;height:22px}
.wd-title .wl-badge[data-fasrun-status="waiting_input"] {
  color:var(--wd-wait);
  background:var(--wd-wait-bg);
  border:1px solid var(--wd-wait-border);
}
.wd-tabs {
  display:flex;
  gap:22px;
  margin:16px 0 18px;
  overflow-x:auto;
  box-shadow: inset 0 -1px var(--wd-border);
}
.wd .wd-tabs button {
  display:inline-flex;
  white-space:nowrap;
  gap:6px;
  padding:10px 2px 11px;
  font-size:13.5px;
  line-height:19px;
  font-weight:500;
  color:var(--wd-meta);
  align-items:center;
  outline-offset:-2px;
}
.wd-tabs button:hover {color:var(--wd-text)}
.wd-tabs button[aria-selected="true"] {
  color:var(--wd-brand);
  font-weight:600;
  box-shadow:inset 0 -2px currentColor;
}
.wd-tabs span,.wd-pill {
  line-height:16px;
  font-size:11px;
  background:var(--wd-subtle);
  border-radius:20px;
  padding:1px 6px;
  white-space:nowrap;
}
.wd-tabs [aria-selected="true"] span {background:color-mix(in srgb,var(--wd-brand) 8%,var(--wd-bg))}
.wd-focus .wl-focus[data-tone="waiting_input"] {
  --tone:var(--wd-wait);
  border-color:var(--wd-wait-border);
  background:linear-gradient(color-mix(in srgb,var(--wd-wait-bg) 60%,var(--wd-bg)),var(--wd-wait-bg));
}
.wd-focus .wl-focus strong {font-size:13px}
.wd-focus .wl-focus p {margin:8px 0 12px}
.wd-focus .wl-option {line-height:17px}
.wd-focus .wl-focus > .wl-btn {font-size:12px;height:28px}
.wd-focus .wl-actions button {height:28px;font-size:12px}
.wd-focus .wl-focus[data-tone="waiting_input"] .wl-primary:enabled {
  background:var(--wd-brand);
  border-color:var(--wd-brand);
}
.wd-card {
  border-radius:12px;
  background:var(--wd-bg);
  border:1px solid var(--wd-border);
  box-shadow:var(--fasrun-shadow-xs);
  margin:0 0 14px;
  padding:16px 18px;
}
.wd-card > strong {font-size:14px}
.wd-card p {margin:8px 0 12px;color:var(--wd-meta);line-height:1.65}
.wd .wd-ref,.wd-row code {
  font: 11.5px/1.5 var(--fasrun-font-mono);
  color:var(--wd-text);
  padding:2px 7px;
  min-height:0;
  background:var(--wd-subtle);
  border-radius:5px;
  box-shadow:none;
  max-width:100%;
}
.wd summary {cursor:pointer;font-weight:600}
.wd summary .wd-row {display:inline-flex;width:calc(100% - 20px)}
.wd-item {font-size:12.5px}
.wd-item + .wd-item {border-top:1px solid var(--wd-border);margin-top:12px;padding-top:12px}
.wd-item small,.wd-item time {color:var(--wd-meta);font-size:12px;display:block}
.wd-item time,.wd-end,.wd-item .wd-pill,.wd-focus .wl-focus > .wl-btn {margin-left:auto}
.wd-card a,.wd .wd-table button {color:var(--wd-brand);font-weight:600}
.wd-pill {font-weight:600;background:var(--fasrun-color-warning-bg);color:var(--fasrun-color-warning)}
.wd-pill:is([data-status="approved"],[data-status="merged"]){background:var(--fasrun-color-success-bg);color:var(--fasrun-color-success)}
.wd-pill[data-status="changes_requested"]{background:var(--fasrun-color-danger-bg);color:var(--fasrun-color-danger)}
.wd-plan {padding:14px 16px}
.wd-plan .wd-end,.wd-plan .wd-row + .wd-row,.wd-plan details {font-size:12px;color:var(--wd-meta)}
.wd-plan .wd-row + .wd-row,.wd-plan details {margin-top:6px}
.wd-tools {justify-content:flex-end;margin-bottom:12px}
.wd-table {padding:0;overflow:auto}
.wd-table table {width:100%;min-width:665px;border-collapse:collapse}
.wd-table :is(th,td) {text-align:left;padding:12px}
.wd-table th {font-size:11.5px;background:var(--wd-subtle);color:var(--wd-meta)}
.wd-table td {border-top:1px solid var(--wd-border)}
.wd-table td:nth-child(3),.wd .wd-table button {font-family:var(--fasrun-font-mono);font-size:12px}
.wd-card pre {white-space:pre-wrap;overflow-wrap:anywhere;padding:9px 11px;border-radius:8px;color:#e2e8f0;background:#0f172a;font:11.5px/1.6 var(--fasrun-font-mono);margin:10px 0 0}
.wd-risk a {flex-shrink:0}
.wd-risk {display:grid;grid-template-columns:minmax(0,1fr);gap:10px;margin-top:12px}
@media(max-width:700px){
  .wd {margin:0}
  .wd-card:not(.wd-table),.wd-focus .wl-focus {padding:12px}
  .wd .wd-title.wl h1 {font-size:17px !important}
  .wd-tabs {gap:14px}
  .wd-item time,.wd-item .wd-pill {margin-left:0}
  .wd .wl-actions {flex-wrap:wrap}
}
`;
