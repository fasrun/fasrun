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
.wl-scope,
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
  margin-bottom: 14px;
  gap: 12px;
}
.wl-tabs,
.wl-scope {
  gap: 2px;
  padding: 3px;
  background: var(--soft);
  border: 1px solid var(--line);
  border-radius: 10px;
}
.wl-tabs button,
.wl-scope button {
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
.wl-scope button[aria-pressed="true"],
.wl-avatar {
  background: var(--blue);
  color: var(--brand);
}
.wl-scope,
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
.wl-scope {
  gap: 0;
  padding: 2px;
}
.wl-scope button {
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
  padding-inline: 5px;
  text-align: center;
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
  margin-top: 2px;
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
.wl-avatar {
  height: 20px;
  width: 20px;
  margin-right: 5px;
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
.wl .wl-dots {
  color: var(--muted);
  width: 28px;
  height: 28px;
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
  grid-template-columns: 52% 48%;
  height: 100%;
}
.wl-split header {
  margin-bottom: 12px;
}
.wl-split .wl-controls {
  flex-direction: column;
  align-items: stretch;
  gap: 10px;
}
.wl-split .wl-left,
.wl-preview {
  min-width: 0;
  overflow: auto;
  padding: 20px 20px 80px 24px;
  scrollbar-width: thin;
}
.wl-preview {
  background: var(--paper);
  border-left: 1px solid var(--line);
  padding: 16px 24px 80px;
  overflow-wrap: anywhere;
}
.wl .wl-compact {
  display: block;
  text-align: left;
  border-radius: 0;
  width: 100%;
  padding: 12px 16px;
  border-bottom: 1px solid var(--fasrun-border-subtle);
  overflow-wrap: anywhere;
}
.wl .wl-compact[aria-pressed="true"] {
  background: var(--blue);
  box-shadow: inset 3px 0 var(--brand);
}
.wl .wl-compact:focus-visible {
  outline-offset: -2px;
}
.wl-compact b {
  flex: 1;
  min-width: 90px;
}
.wl-preview h2 {
  font-size: 18px;
  margin: 24px 0;
}
.wl-preview dl {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
}
.wl-preview dt,
.wl-preview p,
.wl-steps small {
  font-size: 12px;
  color: var(--muted);
}
.wl-preview dd {
  margin: 0;
  font-weight: 600;
}
.wl-preview .wl-alert {
  padding: 12px;
  border-radius: 8px;
  color: var(--red);
}
.wl-actions .wl-primary {
  background: var(--brand);
  color: var(--fasrun-color-accent-contrast);
}
.wl-steps {
  padding: 18px;
  margin-top: 18px;
}
.wl-steps ol {
  padding: 0;
  list-style: none;
  margin-bottom: 0;
}
.wl-steps li {
  margin-left: 7px;
  border-left: 2px solid var(--line);
  padding: 0 0 14px 22px;
  position: relative;
}
.wl-steps li:last-child {
  border-color: transparent;
  padding-bottom: 0;
}
.wl-steps li:before {
  content: "";
  position: absolute;
  left: -9px;
  top: 2px;
  border-radius: 50%;
  background: var(--paper);
  border: 2px solid var(--line);
  width: 12px;
  height: 12px;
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
.wl i[data-step="running"],
.wl i[data-step="waiting_input"] {
  background: var(--brand);
}
.wl-steps [data-step="running"]:before,
.wl-steps [data-step="waiting_input"]:before {
  border-color: var(--brand);
}
.wl i[data-step="failed"] {
  background: var(--red);
}
.wl-steps [data-step="failed"]:before {
  border-color: var(--red);
}
.wl-batch {
  gap: 4px;
}
@media (prefers-reduced-motion: no-preference) {
  .wl-batch {
    animation: wl-slide-down 160ms cubic-bezier(0.22, 1, 0.36, 1);
  }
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
    padding: 12px;
    display: block;
    height: auto;
    margin: 0;
  }
  .wl-split .wl-left {
    display: none;
  }
  .wl-preview {
    padding: 14px;
    border: 1px solid var(--line);
    border-radius: 12px;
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
