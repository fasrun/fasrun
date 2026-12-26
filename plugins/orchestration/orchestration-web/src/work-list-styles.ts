export const workListStyles = `
.wl {
  --paper: var(--fasrun-color-surface);
  --line: var(--fasrun-border-default);
  --ink: var(--fasrun-color-text-primary);
  --muted: var(--fasrun-color-text-muted);
  --brand: var(--fasrun-color-accent);
  --blue: color-mix(in srgb, var(--brand) 8%, var(--paper));
  --soft: var(--fasrun-color-surface-elevated);
  --red: var(--fasrun-color-danger);
  --green: var(--fasrun-color-success);
  color: var(--ink);
  font: inherit;
  font-size: 13.5px;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
  min-width: 0;
  container-type: inline-size;
}
.wl * {
  box-sizing: border-box;
}
.wl button,
.wl input,
.wl select {
  font: inherit;
  background: none;
  border: 0;
  padding: 0;
  color: inherit;
  margin: 0;
}
.wl button {
  cursor: pointer;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  transition: background 0.15s;
}
.wl button:disabled {
  cursor: not-allowed;
  opacity: 1;
  color: var(--muted);
}
.wl button:hover:enabled {
  color: var(--brand);
  background: var(--blue);
}
.wl .wl-search input {
  width: 100%;
  min-width: 0;
  font-size: 12.5px;
  color:var(--ink);
}
.wl svg {
  flex: none;
}
.wl-flex,
.wl-search,
.wl-tabs,
:is(.wl-scope, .wl-view),
.wl-stage {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.wl .wl-end {
  margin-left: auto;
}
.wl header {
  margin-bottom: 16px;
  align-items: flex-start;
}
.wl .wl-left header h1.wl-heading {
  width: fit-content;
  font-size: 20px !important;
  font-weight: 700;
  letter-spacing: -0.02em;
  margin: 0;
  line-height: 1.5;
}
.wl-sub {
  font-size: 12.5px;
  color: var(--muted);
  margin-top: 4px;
  display: block;
}
.wl-controls {
  justify-content: space-between;
  margin-bottom: 12px;
  gap: 12px;
}
.wl-tabs,
:is(.wl-scope, .wl-view) {
  gap: 2px;
  padding: 3px;
  background: var(--soft);
  border: 1px solid var(--line);
  border-radius: 10px;
}
.wl-tabs button,
:is(.wl-scope, .wl-view) button {
  height: 28px;
  padding: 0 10px;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--muted);
}
.wl-tabs button[aria-pressed="true"] {
  background: var(--paper);
  color: var(--ink);
  font-weight: 600;
  box-shadow: var(--fasrun-shadow-sm);
}
.wl-tabs button span {
  font-size: 11px;
  line-height: 17px;
  border-radius: 10px;
  padding: 0 6px;
  background: color-mix(in srgb, var(--ink) 6%, transparent);
}
.wl-tabs button[aria-pressed="true"] span,
:is(.wl-scope, .wl-view) button[aria-pressed="true"] {
  background: var(--blue);
  color: var(--brand);
}
:is(.wl-scope, .wl-view),
.wl .wl-btn,
.wl-search,
.wl-actions button {
  background: var(--paper);
  border: 1px solid var(--line);
  border-radius: 8px;
  box-shadow: var(--fasrun-shadow-xs);
  height: 32px;
  padding: 0 10px;
  font-weight: 500;
  font-size: 12.5px;
}
.wl .wl-controls .wl-btn {height:30px;padding-inline:10px}
.wl :is(.wl-scope, .wl-view) { gap:0; padding:2px; height:34px; border-radius:9px; flex-wrap:nowrap }
.wl :is(.wl-scope, .wl-view) button {height:28px; padding:0 11px; border-radius:7px;gap:5px;font-size:12.5px;white-space:nowrap;transition:color .15s}
.wl :is(.wl-scope, .wl-view) button[aria-pressed=false]:hover:enabled {background:transparent;color:var(--ink)}
.wl :is(.wl-scope, .wl-view) button[aria-pressed=true]{color:var(--fasrun-brand-600);background:var(--fasrun-brand-50);font-weight:600}
.wl .wl-scope small{font-size:11px;font-weight:600;color:color-mix(in srgb,var(--muted) 60%,var(--fasrun-color-placeholder))}
.wl .wl-scope [aria-pressed=true] small{color:var(--fasrun-brand-500)}
.wl .wl-left>header .wl-end{gap:9px}
.wl :is(.wl-left>header,.wl-empty) button.wl-btn {height:34px;padding:0 13px;font-size:12.5px;border-radius:9px}
.wl button.wl-new{background:var(--fasrun-brand-500);color:var(--fasrun-color-accent-contrast);border-color:transparent;box-shadow:var(--fasrun-shadow-sm)}
.wl button.wl-new:hover:enabled{color:var(--fasrun-color-accent-contrast);background:var(--fasrun-brand-600)}
.wl button.wl-export-trigger:disabled,.wl button.wl-new:disabled {opacity:.48;cursor:not-allowed}
.wl-search {
  width: 210px;
  max-width: 100%;
  flex-wrap: nowrap;
  color: var(--muted);
  font-weight: 400;
}
.wl-box {
  background: var(--paper);
  border: 1px solid var(--line);
  border-radius: 12px;
  box-shadow: var(--fasrun-shadow-xs);
  overflow: hidden;
}
.wl-table {
  overflow-x: auto;
  scrollbar-width: thin;
}
.wl table {
  width: 100%;
  min-width: 1010px;
  border-collapse: collapse;
  table-layout: fixed;
}
.wl th,
.wl td {
  padding: 12px;
  text-align: left;
  border-bottom: 1px solid var(--fasrun-border-subtle);
  font-size: 12.5px;
  overflow-wrap: anywhere;
}
.wl th {
  font-size: 11.5px;
  color: var(--muted);
  background: color-mix(in srgb, var(--soft) 40%, var(--paper));
  padding-block: 10px;
  font-weight: 600;
}
.wl :is(th, td):last-child {
  text-align: right;
}
.wl td:nth-last-child(2) {
  color: var(--muted);
}
.wl tbody tr {
  cursor: pointer;
}
.wl tbody tr:hover {
  background: var(--fasrun-color-bg);
}
.wl tbody tr[data-picked="true"] {
  background: var(--blue);
}
.wl input[type="checkbox"] {
  appearance: auto;
  accent-color: var(--brand);
  width: 16px;
  height: 16px;
  cursor: pointer;
  vertical-align: middle;
}
.wl .wl-title {
  vertical-align: top;
  font-size: 13.5px;
  font-weight: 600;
  text-align: left;
}
.wl-meta {
  color: var(--muted);
  font-size: 11.5px;
  margin-top: 3px;
  line-height: 18px;
}
.wl code {
  font-family: var(--fasrun-font-mono, monospace);
  font-size: 12px;
  color: var(--muted);
}
.wl-meta .wl-fail {
  padding: 0 6px;
  line-height: 17px;
}
.wl-meta code {
  font-size: 11.5px;
}
.wl-meta button {
  vertical-align: top;
}
.wl-meta button:hover code {
  color: var(--brand);
  text-decoration: underline;
}
.wl-badge,
.wl-fail,
.wl-avatar {
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 99px;
  font-size: 11px;
  padding: 2px 8px;
  font-weight: 600;
}
.wl-initiator {
  display: flex;
  align-items: center;
  gap: 7px;
}
.wl-preview .wl-initiator {
  gap: 6px;
}
.wl-avatar {
  flex: none;
  height: 22px;
  width: 22px;
  border-radius: 6px;
  padding: 0;
}
.wl-badge {
  color: var(--muted);
  background: var(--soft);
}
.wl-badge:is([data-tone="info"], [data-tone="waiting"]) {
  color: var(--fasrun-color-waiting);
  background: var(--fasrun-color-waiting-bg);
}
.wl-badge[data-tone="success"] {
  color: var(--green);
  background: var(--fasrun-color-success-bg);
}
.wl-badge[data-tone="warning"] {
  color: var(--fasrun-color-warning);
  background: var(--fasrun-color-warning-bg);
}
.wl-badge:is([data-tone="danger"], [data-tone="needs_human"]),
.wl-fail,
.wl-alert {
  color: var(--red);
  background: var(--fasrun-color-danger-bg);
}
.wl .good {
  color: var(--green);
}
.wl .bad {
  color: var(--red);
}
.wl-row-actions {
  display: flex;
  justify-content: flex-end;
  gap: 2px;
}
.wl .wl-dots {
  border-radius: 8px;
  color: var(--muted);
  width: 28px;
  height: 28px;
}
.wl .wl-dots:hover:enabled,
.wl .wl-pop[data-row-menu="true"] button:enabled:hover {
  color: var(--ink);
  background: color-mix(in srgb, var(--ink) 5%, var(--paper));
}
.wl-stage {
  flex-wrap: nowrap;
}
.wl-stage span {
  display: flex;
  gap: 3px;
  flex: none;
  max-width: 70px;
  flex-wrap: wrap;
}
.wl-stage i {
  width: 6px;
  height: 6px;
  background: var(--fasrun-border-strong);
  border-radius: 50%;
}
.wl-stage small {
  font-size: 12px;
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
  color: var(--muted);
}
.wl footer,
.wl-empty {
  padding: 12px 16px;
  color: var(--muted);
  font-size: 12px;
}
.wl footer button.wl-btn {
  height: 28px;
  font-size: 12px;
}
.wl-batch,
.wl-notice {
  background: #0f172a;
  color: white;
  padding: 6px 10px;
  border-radius: 10px;
  width: fit-content;
  box-shadow: var(--fasrun-shadow-md);
  font-size: 12px;
  margin-bottom: 14px;
}
.wl-batch button {
  padding: 4px 8px;
}
.wl-batch button:disabled,
.wl-batch small {
  color: #cbd5e1;
  opacity: 1;
}
.wl-pop,
.wl-notice {
  position: fixed;
  z-index: 55;
}
.wl-notice {
  bottom: 40px;
  left: 50%;
  transform: translateX(-50%);
}
.wl-pop {
  padding: 8px;
  box-shadow: var(--fasrun-shadow-md);
  max-height: 90dvh;
  overflow: auto;
}
.wl-pop button {
  width: 100%;
  justify-content: flex-start;
  padding: 8px;
}
.wl-pop[data-row-menu="true"] hr {border:0;border-top:1px solid var(--fasrun-border-subtle);margin:5px}
.wl-pop[data-row-menu="true"] {
  padding:4px;overflow-x:hidden;border:1px solid var(--line);border-radius:12px;
}
.wl-pop[data-row-menu="true"] button {
 display:flex;align-items:center;gap:8px;border-radius:8px;white-space:nowrap;
  padding: 7px 10px;
  font-size: 12.5px;
  line-height: 17px;
}
.wl .wl-pop[data-row-menu=true] button:focus{background:var(--fasrun-bg-canvas);outline:none;box-shadow:inset 0 0 0 1px var(--line)}
.wl-pop label {
  display: grid;
  gap: 5px;
  padding: 6px;
  font-size: 12px;
}
.wl-pop select {
  padding: 6px;
  background: var(--paper);
  border: 1px solid var(--line);
  border-radius: 6px;
  width: 100%;
  min-width: 0;
}
.wl-preview {
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.wl-preview {
  background: var(--paper);
  overflow-wrap: anywhere;
}
.wl-sticky {
  min-height: 50px;
  padding: 6px 24px;
  border-bottom: 1px solid var(--line);
}
.wl-sticky code:first-child {
  font-size: 13px;
  font-weight: 700;
  color: var(--ink);
}
.wl-sticky .wl-repo {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1;
  min-width: 0;
}
.wl-sticky .wl-btn {
  height: 28px;
  font-size: 12px;
}
.wl-detail {
  padding: 20px 26px 84px;
  overflow: auto;
  scrollbar-width: thin;
}
.wl-preview h2 {
  font-size: 18px;
  letter-spacing: -0.015em;
  margin: 0;
}
.wl-preview p {
  font-size: 13px;
  color: var(--muted);
  margin: 8px 0 16px;
  line-height: 1.6;
}
.wl-preview dl {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  background: var(--fasrun-color-bg);
  border: 1px solid var(--fasrun-border-subtle);
  min-height: 69.5px;
  padding: 13px 16px;
  border-radius: 10px;
  margin: 0 0 16px;
}
.wl-preview dd { overflow-wrap: anywhere; }
.wl-preview dl > div:nth-child(2) dd { font-family: monospace; }
.wl-preview dt,
.wl-steps small,
.wl-jumps small {
  font-size: 11px;
  color: var(--muted);
  font-weight: 400;
}
.wl-preview dd {
  margin: 3px 0 0;
  font-weight: 600;
  font-size: 12.5px;
}
.wl {
  --wl-danger: #d52525;
  --wl-danger-bg: #fef2f2;
  --wl-danger-border: #fecaca;
  --wl-danger-start: #fff7f7;
  --wl-blue: #1b56c6;
  --wl-success: #16a34a;
}
[data-theme="dark"] .wl {
  --wl-danger: var(--red);
  --wl-danger-bg: color-mix(in srgb, var(--red) 10%, var(--paper));
  --wl-danger-start: var(--paper);
  --wl-danger-border: color-mix(in srgb, var(--red) 35%, var(--paper));
  --wl-blue: var(--brand);
  --wl-success: var(--green);
}
.wl-badge[data-fasrun-status="needs_human"], .wl-preview .wl-alert {
  color: var(--wl-danger);
  background: var(--wl-danger-bg);
  border: 1px solid var(--wl-danger-border);
}
.wl-badge[data-fasrun-status="needs_human"]:before,
.wl-focus[data-tone="needs_human"] strong:before {
  content: "!";
  width: auto;
  height: auto;
  background: none;
  font-weight: 700;
}
.wl-preview .wl-alert span {
  flex: 1;
  overflow-wrap: anywhere;
}
.wl-preview .wl-alert button {
  font-weight: 600;
  height: 24px;
  padding-inline: 8px;
}
.wl-preview .wl-alert {
  min-height: 44px;
  padding: 9px 13px;
  margin-bottom: 14px;
  border-radius: 8px;
  font-size: 12px;
}
.wl-focus {
  --tone: var(--brand);
  padding: 16px 18px;
  border: 1px solid color-mix(in srgb, var(--tone) 23%, var(--paper));
  background: linear-gradient(
    color-mix(in srgb, var(--tone) 4%, var(--paper)),
    color-mix(in srgb, var(--tone) 8%, var(--paper))
  );
  border-radius: 12px;
  margin-bottom: 16px;
}
.wl-focus[data-tone="needs_human"] {
  --tone: var(--wl-danger);
  background: linear-gradient(var(--wl-danger-start), var(--wl-danger-bg));
  border-color: var(--wl-danger-border);
}
.wl-focus[data-tone="review"] {
  --tone: var(--fasrun-color-warning);
  border-color: color-mix(in srgb, #fbbf24 60%, var(--paper));
  background: linear-gradient(color-mix(in srgb, #fbbf24 4%, var(--paper)), color-mix(in srgb, #fbbf24 8%, var(--paper)));
}
.wl-badge[data-fasrun-status="pending_review"] {
  border: 1px solid color-mix(in srgb, #fbbf24 60%, var(--paper));
  background: color-mix(in srgb, #fbbf24 8%, var(--paper));
}
.wl-focus:is([data-tone="review"],[data-tone="needs_human"]) .wl-actions button {
  height: 28px;
  font-size: 12px;
  font-weight: 600;
}
.wl-focus[data-tone="review"] button:disabled {
  background: var(--brand);
  color: var(--fasrun-color-accent-contrast);
  opacity: 0.74;
}
.wl-focus[data-tone="review"] b {
  font-size: 12px;
}
.wl-focus[data-tone="review"] p {
  font-weight: 500;
  margin-top: 8px;
  line-height: 1.6;
}
.wl-focus[data-tone="review"] strong:before,
.wl-badge[data-fasrun-status="pending_review"]:before {
  outline: 1px solid currentColor;
  outline-offset: 1px;
  transform: scale(.8);
}
.wl-focus[data-tone="completed"] {
  --tone: var(--green);
}
.wl-focus strong {
  color: var(--tone);
}
.wl-focus strong:before,
.wl-badge:before {
  content: "";
  display: inline-block;
  width: 7px;
  height: 7px;
  background: currentColor;
  border-radius: 50%;
  margin-right: 5px;
}
.wl-focus p {
  font-weight: 500;
  margin: 10px 0 12px;
  line-height: 1.55;
  color: var(--ink);
}
.wl-focus .wl-option,
.wl-focus textarea {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: flex-start;
  text-align: left;
  background: var(--paper);
  border: 1px solid var(--line);
  padding: 8px 11px;
  margin-bottom: 6px;
  border-radius: 8px;
  gap: 10px;
  font: inherit;
  font-size: 12.5px;
  line-height: 17px;
  color: inherit;
  resize: vertical;
}
.wl .wl-option:hover:enabled {
  color: var(--ink);
  background: var(--paper);
  border-color: var(--wl-blue);
}
.wl-focus .wl-option[aria-pressed="true"] {
  font-weight: 500;
  border-color: var(--wl-blue);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--wl-blue) 18%, transparent);
}
.wl-option small {
  line-height: 15px;
  white-space: nowrap;
  background: var(--blue);
  padding: 1px 7px;
  border-radius: 12px;
}
.wl-option b,
.wl-option small {
  color: var(--wl-blue);
}
.wl-option b {
  flex: 0 0 14px;
  font-family: var(--fasrun-font-mono);
}
.wl-option small {
  font-weight: 600;
}
.wl-actions:not(:empty) {
  margin-top: 12px;
}
.wl-actions .wl-primary:enabled {
  background: var(--tone);
  color: var(--fasrun-color-accent-contrast);
  border-color: var(--tone);
}
.wl-jumps {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 16px;
}
.wl-jumps button {
  box-shadow: var(--fasrun-shadow-xs);
  font-size: 12.5px;
  border: 1px solid var(--line);
  padding: 10px 13px;
  justify-content: space-between;
  font-weight: 600;
  text-align: left;
  border-radius: 10px;
}
.wl-jumps small {
  display: block;
  font-size: 11.5px;
  margin-top: 1px;
}
.wl-steps {
  padding: 16px 18px;
}
.wl-level {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  height: 18px;
  padding: 0 5px;
  border: 1px solid #e2e8f0;
  border-radius: 4px;
  background: var(--fasrun-bg-subtle);
  color: var(--muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 10.5px;
  font-weight: 600;
}
[data-theme="dark"] .wl-level {
  border-color: var(--line);
}
.wl-steps code,
.wl-team,
.wl-source{white-space:nowrap;flex:none;font-size:11px;padding:1px 6px;border:1px solid var(--line);border-radius:5px;background:var(--fasrun-bg-canvas);color:var(--muted)}
.wl-subscription {
  display: inline-block;
  background: var(--soft);
  color: var(--muted);
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 5px;
  font-weight: 500;
}
.wl-left header > div > .wl-flex {
  gap: 10px;
}
.wl-team {
  border-radius: 14px;
  border: 1px solid var(--line);
  background: var(--paper);
  padding: 2px 9px;
  font-size: 11.5px;
}
.wl-steps code {
  border: 1px solid var(--line);
  border-radius: 99px;
  padding: 3px 8px;
  font-size: 11.5px;
  overflow-wrap: anywhere;
}
.wl-steps > .wl-flex small {
  font-weight: 600;
}
.wl-steps li button {
  padding: 2px 6px;
  margin: -2px -6px;
  min-height: 22px;
  width: 100%;
  text-align: left;
  justify-content: space-between;
}
.wl-steps li button:hover:enabled {
  background: var(--fasrun-color-bg);
  color: var(--ink);
}
.wl-steps li button b {
  font-weight: 600;
}
.wl-steps li button small {
  font-size: 12px;
  flex-shrink: 0;
}
.wl-steps button[aria-expanded="true"] svg {
  transform: rotate(90deg);
}
.wl-steps pre {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  padding: 9px 11px;
  background: #0f172a;
  color: #e2e8f0;
  font-size: 11.5px;
  line-height: 1.6;
  margin: 8px 0 0;
  border-radius: 8px;
}
.wl .wl-tabs {
  max-width: 100%;
  flex-wrap: nowrap;
  overflow-x: auto;
  scrollbar-width: none;
}
.wl-tabs button {
  flex: none;
}
.wl .wl-chips {
  margin: 0 0 12px;
}
.wl-chips button {
  background: var(--blue);
  color: var(--brand);
  padding: 4px 8px;
  font-size: 12px;
  overflow-wrap: anywhere;
}
.wl-chips button:last-child {
  background: none;
}
.wl-pop .wl-only {
  display: flex;
  align-items: center;
}
.wl-export {
  width:min(440px,calc(100vw - 40px));
  max-height:calc(100dvh - 40px);
  background:var(--paper); color:var(--ink);
  padding:0; border:1px solid var(--line);border-radius:14px;
  box-shadow:var(--fasrun-shadow-lg);font-size:13px;line-height:1.5;
}
.wl-export::backdrop{background:rgba(15,23,42,.42);backdrop-filter:blur(2px)}
.wl .wl-export header{padding:16px 20px 10px;align-items:center;font-size:15px;margin:0}
.wl-export header button{width:28px;height:28px;color:var(--muted)}
.wl-export-body{display:grid;gap:12px;padding:4px 20px 16px;font-size:12.5px;color:var(--muted)}
.wl-formats{display:grid;gap:8px}
.wl-formats label{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:9px;border:1px solid var(--line);background:var(--fasrun-bg-canvas);cursor:pointer}
.wl-formats label:has(:checked){background:var(--fasrun-brand-50);border-color:var(--fasrun-brand-500)}
.wl-formats input[type=radio]{appearance:auto;accent-color:var(--fasrun-brand-500);margin:0 3px}
.wl-formats strong{font-size:13px;font-weight:600;color:var(--ink)}
.wl-formats small{display:block;font-size:11.5px}
.wl .wl-export footer{border-top:1px solid var(--fasrun-border-subtle);padding:12px 20px;background:var(--fasrun-bg-canvas)}
.wl .wl-export footer button.wl-btn{height:30px;font-size:12.5px}
.wl-export footer small{font-size:12px}
.wl .wl-empty{min-height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:64px 28px;text-align:center}
.wl .wl-emblem{width:56px;height:56px;border-radius:16px;display:grid;place-items:center;margin-bottom:4px;box-shadow:var(--fasrun-shadow-xs);border:1px solid var(--line);background:linear-gradient(var(--fasrun-bg-canvas),var(--fasrun-bg-subtle))}
.wl-emblem[data-tone=brand]{background:linear-gradient(var(--fasrun-brand-50),var(--fasrun-brand-100));color:var(--fasrun-brand-500);border-color:color-mix(in srgb,currentColor 26%,var(--paper))}
.wl-emblem[data-tone=success]{background:linear-gradient(color-mix(in srgb,var(--fasrun-color-success-bg) 50%,var(--paper)),var(--fasrun-color-success-bg));color:var(--green);border-color:color-mix(in srgb,currentColor 26%,var(--paper))}
.wl .wl-empty h2{margin:0;font-size:15.5px;font-weight:700;letter-spacing:-.01em;color:var(--ink);line-height:1.5}
.wl .wl-empty p{margin:0;max-width:min(420px,100%);font-size:13px;line-height:1.6;color:var(--muted);overflow-wrap:anywhere}
.wl-empty-actions,.wl-hints{display:flex;align-items:center;justify-content:center;gap:9px;flex-wrap:wrap;margin-top:8px}
.wl-hints{margin-top:14px;padding-top:14px;gap:14px;border-top:1px dashed var(--line);font-size:12px}
.wl .wl-grid>footer{padding:10px 16px;gap:12px;border-top:1px solid var(--fasrun-border-subtle);background:var(--fasrun-bg-canvas);font-size:12px;line-height:1.5}
.wl-shortcuts,.wl-shortcuts>span{display:inline-flex;align-items:center;gap:10px;flex-wrap:wrap}
.wl-shortcuts>span{gap:4px}
.wl :is(.wl-shortcuts,.wl-hints) kbd{background:var(--paper);border:1px solid var(--line);border-radius:4px;color:var(--fasrun-color-text-secondary);font-family:var(--fasrun-font-mono);font-size:10.5px;padding:0 5px}
.wl-badge:before {
  width: 6px;
  height: 6px;
}
.wl :is(td, th):nth-last-child(4) {
  text-align: right;
}
.wl td {
  padding-block: 13px;
  font-size: 13px;
}
.wl header .wl-sub {
  margin-top: 5px;
}
.wl-help {
  display: inline-flex;
  vertical-align: middle;
  position: relative;
}
.wl-help [role="tooltip"] {
  position: absolute;
  inset: auto auto 100% -140px;
  padding: 8px;
  width: 192px;
  color: white;
  background: #0f172a;
  border-radius: 8px;
  font-size: 11px;
  line-height: 1.6;
  box-shadow: var(--fasrun-shadow-md);
  z-index: 3;
}
.wl-help:not(:hover):not(:focus-within) [role="tooltip"] {
  display: none;
}
.wl header .wl-sub b {
  color: var(--ink);
}
.wl .wl-search {
  width: 220px;
}
.wl th {
  height: 40px;
}
.wl-stage i {
  width: 5px;
  height: 6px;
}
.wl-stage span {
  max-width: 56px;
  gap: 2px;
}
@container (max-width:1100px) {
  .wl-preview dl {
    grid-template-columns: 1fr 1fr;
  }
}
.wl-steps ol {
  padding: 0;
  list-style: none;
  margin: 12px 0 0;
}
.wl-steps li {
  margin-left: 9px;
  border-left: 2px solid var(--line);
  padding: 0 0 14px 21px;
  position: relative;
}
.wl-steps li:last-child {
  border-color: transparent;
  padding-bottom: 0;
}
.wl-steps li:before {
  content: "";
  position: absolute;
  left: -11px;
  top: 0;
  border-radius: 50%;
  background: var(--paper);
  border: 2px solid var(--line);
  width: 16px;
  height: 16px;
  box-sizing: content-box;
}
.wl-steps small {
  display: block;
}
.wl [data-step="completed"],
.wl [data-step="completed"]:before {
  border-color: var(--green);
}
.wl i[data-step="completed"],
.wl-steps [data-step="completed"]:before {
  background: var(--green);
}
.wl-steps [data-step="completed"]:not(:last-child) {
  border-color: var(--wl-success);
}
.wl-steps [data-step="completed"]:before {
  border-color: var(--wl-success);
  background: var(--wl-success);
  content: "✓";
  font-size: 12px;
  line-height: 16px;
  text-align: center;
  color: var(--paper);
}
.wl-steps [data-step="waiting_input"]:before,
.wl-steps [data-step="running"]:before {
  background: radial-gradient(circle, var(--wl-blue) 3px, var(--paper) 3px);
  box-shadow: 0 0 0 4px var(--blue);
}
.wl i[data-step="running"],
.wl i[data-step="waiting_input"] {
  background: var(--brand);
}
.wl-steps [data-step="running"]:before,
.wl-steps [data-step="waiting_input"]:before {
  border-color: var(--wl-blue);
}
.wl-steps :is([data-step="waiting_input"],[data-step="running"]) small {
  color: var(--wl-blue);
  font-weight: 600;
}
.wl i[data-step="failed"] {
  background: var(--red);
}
.wl-steps [data-step="failed"] small {
  color: var(--wl-danger);
  font-weight: 600;
}
.wl-steps [data-step="failed"]:before {
  content: "×";
  text-align: center;
  font-size: 16px;
  line-height: 15px;
  background: var(--wl-danger);
  color: var(--paper);
  border-color: var(--wl-danger);
}
.wl-batch {
  gap: 4px;
}
@media (prefers-reduced-motion: no-preference) {
  .wl-steps :is([data-step="waiting_input"],[data-step="running"]):before {
    animation: wl-node-pulse 2s infinite;
  }
  .wl-batch {
    animation: wl-slide-down 160ms cubic-bezier(0.22, 1, 0.36, 1);
  }
}
@keyframes wl-node-pulse {
  0%, 100% { box-shadow: 0 0 0 3px color-mix(in srgb, var(--wl-blue) 16%, transparent); }
  50% { box-shadow: 0 0 0 6px color-mix(in srgb, var(--wl-blue) 28%, transparent); }
}
@keyframes wl-slide-down {
  from {
    opacity: 0;
    transform: translateY(-6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
@container (max-width:850px) {
  .wl-preview {
    height: 100%;
  }
  .wl-sticky {
    padding: 8px 12px;
  }
  .wl-detail {
    padding: 16px 12px 48px;
  }
  .wl-jumps {
    grid-template-columns: 1fr;
    gap: 6px;
  }
  .wl-jumps small {
    display: inline;
    margin-left: 8px;
  }
  .wl-jumps button {
  box-shadow: var(--fasrun-shadow-xs);
    padding: 8px;
  }
  .wl-focus {
    padding: 12px;
  }
  .wl-steps {
    padding: 12px;
  }
  .wl-sticky .wl-repo {
    display: none;
  }
  .wl .wl-search {
    width: 100%;
  }
  .wl-preview dl {
    grid-template-columns: 1fr 1fr;
  }
  .wl-tabs {
    width: 100%;
    flex-wrap: nowrap;
    overflow: auto;
    scrollbar-width: thin;
  }
  .wl-tabs button {
    flex: none;
  }
  .wl-controls > .wl-flex {
    width: 100%;
  }
  .wl-search {
    order: 3;
    width: 100%;
  }
  .wl footer {
    padding: 10px;
  }
}

.fr-shell .fr-content:has(> :is(.wl-slot,.wl)){height:100%;grid-template-rows:minmax(0,1fr)}
.wl-slot,.wl,.wl .wl-left{height:100%;min-height:0}
.wl .wl-left{display:flex;flex-direction:column;gap:0}
.wl .wl-left>header,.wl-controls,.wl-left>.wl-chips,.wl-batch{flex:none}
.wl .wl-left>header{align-items:center;gap:12px;margin-bottom:13px}
.wl .wl-left .wl-sub{margin-top:2px;text-wrap:pretty}
@container (min-width:741px){.wl .wl-left>header>div{flex:1;min-width:0}}
.wl .wl-left header h1.wl-heading{font-size:19px!important;line-height:1.25;letter-spacing:-.02em}
.wl .wl-icon{background:var(--blue);color:var(--brand);border-radius:10px;width:38px;height:38px;display:grid;place-items:center;border:1px solid color-mix(in srgb,var(--brand) 16%,var(--paper))}
.wl .wl-grid{flex:1;min-height:0;display:flex;flex-direction:column}
.wl .wl-grid>.wl-table{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain}
.wl .wl-grid footer{flex:none;justify-content:space-between}
.wl .wl-controls{margin-bottom:25px}
.wl .wl-tabs{background:var(--paper)}
.wl .wl-tabs button[aria-pressed=true]{color:var(--paper);background:var(--ink);border-radius:7px}
.wl .wl-tabs button[aria-pressed=true] span{color:inherit;background:color-mix(in srgb,currentColor 15%,transparent)}
.wl .wl-search{width:240px;min-width:0;font-size:13.5px}
.wl .wl-search kbd{border-radius:4px;padding:0 4px;border:1px solid var(--line);font-size:11px}
.wl .wl-view button:focus:not(:focus-visible){outline:none;box-shadow:none}
.wl .wl-grid[data-grouped=true]>.wl-table{scroll-padding-top:38px}
.wl .wl-grid .wl-group th{position:sticky;top:0;z-index:2;box-shadow:0 1px var(--fasrun-border-subtle)}
.wl .wl-grid thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.wl .wl-grid .wl-group th{height:38px;padding:0 16px;background:var(--fasrun-bg-canvas)}
.wl .wl-group button{display:inline-flex;align-items:center;gap:8px;color:var(--ink);font-weight:600;height:30px;font-size:12.5px}
.wl .wl-group button[aria-expanded]>svg:first-child{color:light-dark(#94a3b8,#a3b2c5)}
.wl .wl-group small{color:light-dark(#64748b,#a3b2c5);font-size:12px;font-weight:500}
.wl .wl-group .wl-end{color:var(--muted);width:24px;height:24px}
.wl .wl-grid td{height:36px;padding:4px 6px;font-size:12px;white-space:nowrap;color:var(--fasrun-color-text-secondary)}
.wl .wl-grid td.wl-pick{text-align:right}
.wl .wl-grid td.wl-pick input{width:15px;height:15px;vertical-align:middle;margin:0}
.wl .wl-grid td:last-child{padding-right:16px}
.wl .wl-grid td:nth-last-child(4){text-align:right;font-variant-numeric:tabular-nums}
.wl .wl-grid .wl-no-checks,.wl .wl-grid :is(.wl-spec,td:nth-last-child(2),.wl-dots){color:light-dark(#94a3b8,#a3b2c5)}
.wl .wl-grid .wl-work .wl-key code{font-size:12px;font-weight:500}
.wl .wl-grid :is(td:nth-last-child(2),.wl-dots){color:light-dark(#94a3b8,#a3b2c5);font-size:11.5px;text-align:right}
.wl .wl-grid tr:is([data-picked=true],:focus-within,:hover):not(.wl-group){box-shadow:inset 2px 0 var(--fasrun-brand-500);background:color-mix(in srgb,var(--fasrun-brand-500) 5%,var(--paper))}
@media(hover:hover){.wl tbody:not(:has(input:checked)) tr:not(:hover,:focus-within,[data-picked=true]) input{opacity:0}}
.wl .wl-work,.wl .wl-title-box{display:flex;gap:12px;align-items:center;min-width:0}
.wl .wl-title-box{flex:1;gap:8px}
.wl .wl-title-box>:is(a,span:not(.wl-fail)){max-width:40%;overflow:hidden;text-overflow:ellipsis}
.wl .wl-work :is(.wl-title,.wl-key,.wl-repository,.wl-spec){overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.wl .wl-work .wl-key{min-width:58px;max-width:100px;flex-shrink:0;text-align:left}
.wl .wl-work .wl-title{font-size:13.5px;font-weight:500;display:block;text-align:left;color:var(--ink)}
.wl [data-done=true] .wl-work .wl-title,.wl .wl-grid .wl-work .wl-key code,.wl .wl-grid .wl-stage small{color:light-dark(#64748b,#b5c3d4)}
.wl .wl-work .wl-fail{color:var(--wl-danger);background:var(--wl-danger-bg);border:1px solid var(--wl-danger-border);display:inline-flex;gap:3px;padding:0 6px;line-height:17px;font-size:11px;font-weight:600;border-radius:5px}
.wl .wl-repository{margin-left:auto;background:var(--fasrun-bg-canvas);font:11.5px/17px var(--fasrun-font-mono,monospace);color:var(--fasrun-color-text-secondary);border:1px solid var(--fasrun-border-subtle);border-radius:6px;padding:1px 7px;max-width:24%}
.wl .wl-repository i{width:6px;height:6px;border-radius:50%;display:inline-block;margin:0 5px 1px 0}
.wl .wl-spec{flex:none;width:96px;color:var(--fasrun-color-text-muted);font-size:11.5px}
@container (min-width:1101px){
 .wl .wl-work{display:grid;grid-template-columns:15px clamp(58px,4.5cqi,100px) minmax(0,1fr) fit-content(10cqi) 96px}
 .wl .wl-work .wl-repository{justify-self:end;max-width:100%;margin:0;color:light-dark(#475569,#cbd5e1)}
 .wl .wl-work .wl-spec{width:100%}
 .wl .wl-grid .wl-initiator{justify-content:start}
}
@container (1100px < width < 1280px){
 .wl .wl-work{gap:8px}
 .wl .wl-work .wl-fail{font-size:0;gap:0;padding:2px}
}
.wl .wl-work mark{background:#fef3c7;color:#854d0e}
.wl .wl-grid td:nth-last-child(3) .wl-initiator span+span{position:absolute;clip-path:inset(50%);width:1px}
.wl .wl-grid .wl-avatar,.wi-avatar{display:inline-grid;place-items:center;border-radius:50%;width:22px;height:22px;background:light-dark(#dbeafe,#172f54);border:1px solid light-dark(#bfdbfe,#375c92);color:light-dark(#1d4ed8,#bfdbfe);font-size:11px;font-weight:600}
.wl .wl-grid .wl-stage{gap:7px}
.wl .wl-grid .wl-stage>span{max-width:none;flex-wrap:nowrap;gap:2.5px}
.wl .wl-grid .wl-stage i{width:5.5px;height:5.5px;background:var(--fasrun-border-default)}
.wl .wl-grid .wl-stage i[data-step=completed]{background:#10b981}
.wl .wl-grid .wl-stage i[data-step=running]{background:#8b5cf6}
.wl .wl-grid .wl-stage i[data-step=failed]{background:#ef4444}
.wl .wl-grid .wl-stage i[data-step=waiting]{background:#f97316}
.wl .wl-grid .wl-stage small{font-size:11.5px;font-weight:400;font-variant-numeric:tabular-nums}
.wl .wl-grid td.good{color:light-dark(#059669,#6ee7b7)}
.wl .wl-grid td.bad{color:var(--wl-danger)}
.wl .wl-grid td:nth-last-child(5):not(.good,.bad){color:var(--fasrun-color-text-muted)}
.wl .wl-grid .wl-subscription{padding:0;color:inherit;background:none;font:inherit}
.wl-glyph{flex:none;color:var(--muted)}
.wl-glyph[data-state=needs_human]{color:#ea580c}
.wl-glyph:is([data-state=waiting_input],[data-state^=pending],[data-state=spec_review]){color:#d97706}
.wl-glyph:is([data-state=executing],[data-state=checking]){color:#7c3aed}
:is(.wl-grid,.wi) .wl-badge[data-fasrun-status]{--tone:var(--muted);background:color-mix(in srgb,var(--tone) 6%,var(--paper));font-size:11.5px;color:var(--tone);font-weight:500;line-height:17px;display:inline-flex;align-items:center;padding:1px 7px;border-radius:6px;border:1px solid color-mix(in srgb,var(--tone) 28%,var(--paper));white-space:nowrap}
:is(.wl-grid,.wi) .wl-badge[data-fasrun-status]:before{display:none}
:is(.wl-grid,.wi) .wl-badge:is([data-fasrun-status=needs_human],[data-fasrun-status=waiting_input]){--tone:light-dark(#c2410c,#fdba74);background:light-dark(#fff7ed,#321f14);border-color:light-dark(#fed7aa,#9a4e1c)}
:is(.wl-grid,.wi) .wl-badge:is([data-fasrun-status=executing],[data-fasrun-status=checking]){--tone:light-dark(#7c3aed,#c4b5fd)}
:is(.wl-grid,.wi) .wl-badge:is([data-fasrun-status^=pending],[data-fasrun-status=spec_review]){--tone:light-dark(#b45309,#fcd34d)}
:is(.wl-grid,.wi) .wl-badge[data-fasrun-status=completed]{--tone:light-dark(#047857,#6ee7b7);background:light-dark(#ecfdf5,#102e26);border-color:light-dark(#a7f3d0,#16634a)}
@container(max-width:1100px){.wl-open-hint{display:none}.wl .wl-grid .wl-spec{display:none}}
@container(max-width:740px){.wl .wl-grid .wl-work{display:grid;gap:2px}.wl .wl-grid .wl-work>.wl-glyph{display:none}.wl .wl-title-box{width:100%}.wl .wl-grid .wl-fail{font-size:0;gap:0;padding:2px}}
.wl .fr-drawer:has(.wl-preview){width:min(500px,100vw)}
.wl .fr-drawer .wl-preview{height:auto;min-height:0;border:0;box-shadow:none;width:auto}
.wl .fr-drawer .wl-sticky{position:static;flex-wrap:wrap}
.wl .wl-grid table{min-width:0}
@container (max-width:1100px){
 .wl .wl-grid :is(table,tbody){display:block;width:100%}
 .wl .wl-grid colgroup{display:none}
 .wl .wl-grid tr{display:grid;grid-template-columns:36px minmax(0,1fr) 98px 108px 76px 76px;align-items:center;border-bottom:1px solid var(--line)}
 .wl .wl-grid :is(td,th){border:0;height:auto;display:flex;align-items:center;min-height:46px;min-width:0}
 .wl .wl-grid .wl-group{display:block}
 .wl .wl-grid .wl-group th{height:37px;min-height:37px;display:flex;align-items:center}
 .wl .wl-group .wl-flex{width:100%}
 .wl .wl-grid .wl-work{width:100%}
 .wl .wl-grid tr:not(.wl-group)>:is(:nth-last-child(6),:nth-last-child(3),:nth-last-child(2)){display:none}
 .wl-grid :is(col,td,th):is(:nth-last-child(6),:nth-last-child(3),:nth-last-child(2)){display:none}
 .wl-grid .wl-repository{display:none}
}
@container (max-width:740px){
 .wl .wl-grid tr{grid-template-columns:30px minmax(0,1fr) 88px 36px}
 .wl .wl-grid tr:not(.wl-group)>:is(:nth-last-child(5),:nth-last-child(4)){display:none}
 .wl .wl-grid .wl-title{max-width:100%;width:100%;text-align:left}
 .wl .wl-grid .wl-work .wl-fail{font-size:0;gap:0}
 .wl .wl-grid .wl-work .wl-key{max-width:100%}
 .wl-grid :is(col,td,th):is(:nth-last-child(5),:nth-last-child(4)){display:none}
 .wl-grid .wl-work{display:grid;gap:2px;justify-items:start;grid-template-columns:minmax(0,1fr)}
 .wl-grid .wl-work>*{max-width:100%}
 .wl .wl-left .wl-sub{display:none}
 .wl .wl-grid col:nth-last-child(1){width:42px!important}
 .wl .wl-grid td{padding-inline:4px}
 .wl .wl-controls,.wl .wl-left>header{gap:5px;margin-bottom:8px}
 .wl .wl-grid .wl-shortcuts{display:none}
 .wl .wl-empty{padding:28px 14px}
 .wl .wl-grid footer{padding:8px;gap:6px}
 .wl .wl-search{width:100%}
 .wl .wl-grid footer{justify-content:center}
 .wl .wl-left>header>.wl-end{margin:0;gap:5px}
}
`;
