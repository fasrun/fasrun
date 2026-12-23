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
  font-size: 13px;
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
.wl :is(button, select, input):focus-visible,
.wl-search:focus-within {
  outline: 2px solid var(--brand);
  outline-offset: 1px;
}
.wl .wl-search input {
  width: 100%;
  min-width: 0;
  outline: none;
  box-shadow: none;
  font-size: 12.5px;
}
.wl-search input::placeholder {
  color: var(--muted);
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
.wl-controls .wl-btn {
  padding-inline: 12px;
}
:is(.wl-scope, .wl-view) {
  gap: 0;
  padding: 2px;
}
:is(.wl-scope, .wl-view) button {
  font-size: 12px;
  height: 26px;
}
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
.wl td:nth-child(8) {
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
.wl .wl-pop[data-row-menu="true"] button:hover {
  color: var(--ink);
  background: color-mix(in srgb, var(--ink) 5%, var(--paper));
}
@media (hover: hover) {
  .wl .wl-preview-btn {
    opacity: 0;
    transition: opacity 140ms;
  }
  .wl tr:is(:hover, :focus-within) .wl-preview-btn {
    opacity: 1;
  }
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
.wl .wl-btn:disabled {
  opacity: 1;
  background: var(--soft);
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
.wl-pop[data-row-menu="true"] {
  padding: 6px;
  border: none;
}
.wl-pop[data-row-menu="true"] button {
  padding: 7px 10px;
  font-size: 12.5px;
  line-height: 17px;
}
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
.app-content-slot:has(> .fr-content > .wl > .wl-split) {
  padding: 0;
}
.fr-content:has(> .wl > .wl-split),
.wl:has(> .wl-split) {
  height: 100%;
  min-height: 0;
}
.wl-split {
  display: grid;
  grid-template-columns: 390px minmax(0, 1fr);
  height: 100%;
}
.wl-split .wl-left,
.wl-preview {
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.wl-split .wl-left {
  border-right: 1px solid var(--line);
}
.wl-split header {
  padding: 14px 16px 0;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}
.wl-split header > div:first-child {
  display: flex;
  align-items: center;
  gap: 8px;
}
.wl-split header .wl-sub {
  font-size: 11.5px;
  margin: 0;
}
.wl-split .wl-left header h1.wl-heading {
  font-size: 15px !important;
}
.wl-split .wl-controls {
  padding: 0 16px 10px;
  align-items: stretch;
  flex-direction: column;
  gap: 10px;
  border-bottom: 1px solid var(--line);
  margin: 0;
}
.wl-split .wl-tabs button {
  font-size: 11.5px;
  padding-inline: 8px;
  height: 26px;
}
.wl-split .wl-search {
  width: 100%;
}
.wl-rail {
  overflow: auto;
  scrollbar-width: thin;
  padding: 10px 12px 72px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.wl .wl-compact {
  flex: none;
  display: grid;
  justify-content: stretch;
  text-align: left;
  min-height: 94px;
  padding: 11px 12px;
  gap: 5px;
  background: var(--paper);
  border-radius: 10px;
  border: 1px solid var(--line);
  overflow-wrap: anywhere;
}
.wl .wl-compact[aria-pressed="true"] {
  background: var(--blue);
  border-color: color-mix(in srgb, var(--brand) 35%, var(--line));
  box-shadow: inset 3px 0 var(--brand);
}
.wl-compact b {
  font-weight: 600;
}
.wl-compact .wl-sub {
  margin: 0;
  font-size: 11.5px;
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
.wl-sticky button:last-child {
  width: 28px;
  height: 28px;
  color: var(--muted);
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
.wl header .wl-end .wl-view {
  background: var(--soft);
}
.wl header .wl-end .wl-view button[aria-pressed="true"] {
  background: var(--paper);
  color: var(--ink);
  box-shadow: var(--fasrun-shadow-xs);
}
.wl .wl-chips {
  margin: 0 0 12px;
}
.wl-split .wl-chips {
  margin: 6px 12px;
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
  width: var(--fasrun-dialog-width);
  min-height: min(288px, 90dvh);
  background: var(--paper);
  color: var(--ink);
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 14px;
  box-shadow: var(--fasrun-shadow-lg);
}
.wl-export::backdrop {
  background: rgba(15, 23, 42, 0.36);
}
.wl-export header {
  padding: 16px 20px;
  border-bottom: 1px solid var(--line);
  font-size: 15px;
}
.wl-export label {
  display: grid;
  gap: 6px;
  margin: 14px 20px;
}
.wl-export select {
  padding: 7px 10px;
  border-radius: 7px;
  border: 1px solid var(--line);
  background: var(--paper);
}
.wl-export footer {
  border-top: 1px solid var(--line);
  padding: 14px 20px;
}
.wl-export footer small {
  font-size: 12px;
}
.wl .wl-empty {
  display: grid;
  justify-items: center;
  gap: 12px;
  padding: 36px 12px;
}
.wl-badge:before {
  width: 6px;
  height: 6px;
}
.wl :is(td, th):nth-child(6) {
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
.wl .wl-split .wl-search {
  width: 100%;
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
.wl .wl-compact .wl-fail {
  font-size: 10.5px;
  padding: 0 5px;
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
@container (min-width:851px) {
  .wl > :not(.wl-split)[data-testid="work-list-split-pane"] {
    margin-inline: 4px;
  }
}
@container (max-width:850px) {
  .wl-split {
    display: block;
    height: 100%;
    margin: 0;
  }
  .wl-split .wl-left {
    display: none;
  }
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
  .wl-sticky code:first-child {
  font-size: 13px;
  font-weight: 700;
  color: var(--ink);
}
.wl-sticky button:last-child {
  width: 28px;
  height: 28px;
  color: var(--muted);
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
`;
