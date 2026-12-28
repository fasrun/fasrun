export const homeStyles = `
.hb-home {
  --hb-card-radius: var(--fasrun-radius-sm, 4px);
  --hb-surface: var(--fasrun-color-surface);
  --hb-border: var(--fasrun-border-default, var(--fasrun-color-border));
  --hb-muted: var(--fasrun-color-text-muted);
  --hb-blue: var(--fasrun-color-accent);
  --hb-selected: color-mix(in srgb, var(--hb-blue) 7%, var(--hb-surface));
  width: 100%;
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  line-height: 1.5;
  font-size: 13px;
  color: var(--fasrun-color-text-primary);
  overflow-wrap: anywhere;
  container-type: inline-size;
}
.hb-home * {
  box-sizing: border-box;
  min-width: 0;
}
.hb-home small,
.hb-summary {
  font-size: 11.5px;
  color: var(--hb-muted);
}
.hb-row,
.hb-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.hb-end {
  margin-left: auto;
}
.hb-home button {
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font: inherit;
  font-weight: 550;
  font-size: 12px;
  line-height: 1.4;
  min-height: 32px;
  padding: 5px 12px;
  border-radius: 8px;
  border: 1px solid var(--hb-border);
  background: var(--hb-surface);
  color: inherit;
}
.hb-home button:hover,
.hb-home button[aria-pressed='true'] {
  background: var(--hb-selected);
  color: var(--hb-blue);
  border-color: var(--info-border, var(--hb-blue));
}
.hb-home button.hb-primary {
  background: var(--hb-blue);
  color: var(--fasrun-color-accent-contrast);
  border-color: transparent;
}
.hb-home button.hb-primary:hover {
  filter: brightness(1.1);
}
.hb-home button.hb-link {
  min-height: 28px;
  background: transparent;
  border: 0;
  color: var(--hb-blue);
  padding: 0;
}
.hb-home .hb-link:hover {
  text-decoration: underline;
}
.hb-heading {
  align-items: center;
  gap: 10px 20px;
  padding: 10px 20px;
  background: var(--hb-surface);
  border: 1px solid var(--fasrun-border-subtle);
  border-radius: var(--hb-card-radius);
  box-shadow: var(--fasrun-shadow-sm);
}
.hb-heading > :first-child { flex: 1 1 320px; }
.hb-heading .hb-greeting { gap: 10px; }
.hb-heading .hb-link { min-height: 22px; }
.hb-heading .hb-end {
  --fasrun-page-action-radius: 3px;
  --fasrun-page-action-border: var(--fasrun-border-strong);
  gap: 10px;
}
.hb-heading .hb-end > button[data-fasrun-button-variant='primary'] {
  --fasrun-page-action-border: transparent;
  margin-left: 10px;
  position: relative;
}
.hb-heading .hb-end > button[data-fasrun-button-variant='primary']::before {
  content: '';
  position: absolute;
  right: calc(100% + 10px);
  height: 26px;
  border-left: 1px solid var(--hb-border);
}
.hb-heading .hb-refresh{font-variant-numeric:tabular-nums;font-size:12px;}
.hb-heading h1.hb-title {
  margin: 0;
  display:flex;
  align-items:center;
  gap:10px;
  font-size:18px;
  line-height:1.35;
  letter-spacing:-.02em;
  font-weight:600;
}
.hb-heading [data-testid='workbench-count-definition'] {
  font-size: 12.5px;
  color: var(--hb-muted);
}
.hb-kpis,
.hb-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}
.hb-kpis,
.hb-decision,
.hb-card {
  border: 1px solid var(--hb-border);
  border-radius: var(--hb-card-radius);
  background: var(--hb-surface);
  box-shadow: 0 1px 3px rgb(15 23 42 / 4%);
}
.hb-kpi {
  position: relative;
  padding:14px 16px;
  border:0;
  border-radius:0;
  box-shadow:none;
  display: grid;
  gap: 6px;
}
.hb-home .hb-metric,
.hb-home .hb-info {
  border: none;
  background: none;
  min-height: 0;
  padding: 0;
}
.hb-home .hb-metric {
  display: grid;
  justify-content: start;
  text-align: left;
  font-weight: 500;
  line-height: 18px;
  font-size: 12.5px;
  color: var(--fasrun-color-text-secondary);
}
.hb-home .hb-info {
  margin-left: auto;
}
.hb-kpi strong {
  font-family: var(--fasrun-font-mono);
}
.hb-home .hb-metric:hover,
.hb-home .hb-info:hover {
  background: none;
}
.hb-metric:after {
  content: '';
  position: absolute;
  inset: 0;
}
.hb-kpi strong {
  font-size: 26px;
  line-height: 1.15;
  letter-spacing: -0.03em;
  color: var(--fasrun-color-text-primary);
}
.hb-kpi small {
  line-height: 16px;
  font-weight: 400;
}
.hb-home .hb-info {
  position: relative;
  padding: 2px;
  color: var(--hb-muted);
}
.hb-kpi .hb-row {
  gap: 6px;
  line-height: 18px;
  font-size: 12.5px;
}
.hb-home .hb-kpi:hover {
  box-shadow: var(--shadow-card-hover, 0 3px 8px #0001);
  transform: translateY(-1px);
}
.hb-kpi {
  transition:
    box-shadow 0.15s,
    transform 0.15s;
}
.hb-tip {
  position: absolute;
  z-index: 2;
  inset: 36px 4px auto;
  background: var(--bg-dark, #0f172a);
  color: white;
  padding: 10px;
  border-radius: 8px;
  font-size: 12px;
}
.hb-inbox,
.hb-list,
.hb-card,
.hb-decision,
.hb-options {
  display: grid;
  gap: 12px;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
}
.hb-inbox {
  border: 1px solid var(--hb-border);
  border-radius: var(--hb-card-radius);
  gap: 0;
  background: var(--hb-surface);
  box-shadow: var(--shadow-card);
}
.hb-board {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  padding: 14px;
  gap: 12px;
}
.hb-board[data-four='true'] {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
.hb-lane {
  --lane-color: var(--hb-blue);
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 152px;
  padding: 10px;
  border-radius: 12px;
  border: 1px solid var(--fasrun-border-subtle);
  background: var(--fasrun-color-surface-elevated);
}
.hb-lane[data-tone='warning'] {
  --lane-color: var(--fasrun-color-warning);
}
.hb-lane[data-tone='review'] {
  --lane-color: var(--hb-running);
}
.hb-lane[data-tone='danger'] {
  --lane-color: var(--fasrun-color-danger);
}
.hb-lane h3 {
  margin: 0;
  padding: 0 5px;
  font-size: 12.5px;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 24px;
}
.hb-lane h3 svg {
  color: var(--lane-color);
}
.hb-lane h3 small {
  font-size: 11px;
  font-weight: 400;
}
.hb-lane h3 span,
.hb-card-head small {
  border-radius: var(--fasrun-radius-full);
  background: color-mix(in srgb, var(--hb-muted) 10%, transparent);
  padding: 1px 6px;
  font-size: 11px;
  color: var(--hb-muted);
}
.hb-quiet {
  display: grid;
  justify-items: center;
  align-content: center;
  gap: 4px;
  border: 1px dashed var(--hb-border);
  border-radius: var(--hb-card-radius);
  text-align: center;
  color: var(--fasrun-color-text-secondary);
  font-size: 12px;
  padding: 10px;
  min-height: 104px;
  background: color-mix(in srgb, var(--hb-surface) 55%, transparent);
}
.hb-inbox > [role='status'] {
  padding: 8px 16px 0;
  color: var(--hb-muted);
}
.hb-tools {
  padding: 12px 16px;
  border-bottom: 1px solid var(--fasrun-border-subtle);

  gap: 12px;
}
.hb-tools strong {
  font-size: 14px;
}
.hb-tools strong svg {color:var(--fasrun-color-text-secondary)}
.hb-tools strong span:not([data-testid]) {
  color:light-dark(#a54d06,#fbbf24);
  border:1px solid light-dark(#fde68a,#854d0e);
  background:light-dark(#fffbeb,#38270f);
  font:500 11px/1.5 var(--fasrun-font-mono);
  padding:1px 7px;
}
.hb-tools strong span {
  padding: 0 7px;
  background: var(--fasrun-color-warning-bg);
  border-radius: 12px;
  font-size: 12px;
}
.hb-filters {
  gap: 4px;
}
.hb-home .hb-filters button:not([aria-pressed='true']) {
  border-color: transparent;
}
.hb-home .hb-filters button {
  min-height: 26px;
  padding: 3px 8px;
  border-radius: 20px;
  font-weight: 500;
}
.hb-density {
  border:1px solid var(--hb-border);display:inline-flex;gap:2px;
  background: var(--fasrun-color-surface-elevated);
  padding: 2px;
  border-radius: 6px;
}
.hb-home .hb-density button {
  min-height: 26px;font-weight:500;
  border-radius: 5px;
  border: none;
  background: transparent;
  color: var(--hb-muted);
  padding: 3px 10px;
}
.hb-home .hb-density button[aria-pressed='true'] {
  background: var(--hb-surface);
  color: inherit;
  box-shadow: 0 1px 3px #0001;
}
.hb-home .hb-running-toggle {
  min-height: 26px;color:var(--fasrun-color-text-secondary);font-weight:500;font-size:11.5px;border-radius:6px;
  padding: 3px 10px;
}
.hb-running-toggle::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #94a3b8;
}
.hb-running-toggle[aria-pressed=true]::before{background:var(--hb-blue)}
.hb-decision {
  padding: 11px 12px;
  gap: 8px;
  cursor: pointer;
  font-size: 12px;
  transition: border-color 0.15s;
}
.hb-decision:hover {
  border-color: var(--lane-color);
}
.hb-decision-heading {
  display: grid;
  grid-template-columns: minmax(0,1fr);
  gap: 10px;
}
.hb-meta, .hb-decision-heading time {
  font-size: 12px;
  color: var(--hb-muted);
}
.hb-meta b, .hb-context code { font-family: var(--fasrun-font-mono); }
.hb-tag {
  border-radius: 999px;
  padding: 2px 9px;
  font-size: 11.5px;
  font-weight: 600;
  background: color-mix(in srgb, var(--lane-color) 11%, var(--hb-surface));
  color: var(--lane-color);
}
.hb-lane[data-tone=review] .hb-tag {
  background: color-mix(in srgb, var(--hb-running) 10%, var(--hb-surface));
  color: var(--hb-running);
}
.hb-reason {
  max-width: 820px;
  padding: 10px 13px;
  font-size: 13px;
  line-height: 1.55;
  white-space: pre-line;
  background: var(--fasrun-bg-canvas);
  border: 1px solid var(--fasrun-border-subtle);
  border-inline-start: 3px solid var(--fasrun-brand-500);
  border-radius: 8px;
  color: var(--fasrun-color-text-secondary);
}
.hb-context:empty {
  display: none;
}
.hb-context code,
.hb-context small {
  font-size: 11.5px;
  padding: 2px 8px;
  background: var(--hb-surface);
  color: var(--fasrun-color-text-secondary);
  border: 1px solid var(--hb-border);
  border-radius: 4px;
}
.hb-context small {
  border-color: color-mix(in srgb, var(--hb-blue) 22%, var(--hb-surface));
  background: var(--hb-selected);
  color: var(--hb-blue);
}
.hb-home button.hb-card-title {
  color: inherit;
  padding: 0;
  background: none;
  min-height: 0;
  border: none;
  font-size: 14px;
  font-weight: 600;
  justify-content: start;
  text-align: left;
  overflow-wrap: anywhere;
}
.hb-home button.hb-card-title:hover {
  color: var(--hb-blue);
}
/* The drawer receives focus on open. Keep focus rings on the controls inside it. */
.hb-home .fr-backdrop > .fr-drawer[role='dialog']:focus-visible {
  outline: none !important;
  box-shadow: var(--fasrun-shadow-lg) !important;
}
.hb-detail {
  --lane-color: var(--fasrun-color-warning);
  overflow-wrap: anywhere;
}
.hb-detail h2 {
  font-size: 16px;
  line-height: 1.4;
}
.hb-detail .hb-reason {
  margin-top: 7px;
}
.hb-facts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  background: var(--fasrun-color-surface-elevated);
  padding: 12px;
  border-radius: 10px;
  margin: 0;
}
.hb-facts dt {
  font-size: 12px;
  color: var(--hb-muted);
}
.hb-facts dd {
  margin: 4px 0 0;
  font-size: 13px;
  font-weight: 600;
}
.hb-detail .fr-form-body,
.hb-editor .hb-editor-fields {
  background: var(--hb-surface);
}
.hb-editor .hint-muted {
  color: var(--hb-muted);
}
.hb-editor .hb-presets {
  padding-bottom: 6px;
}
.hb-editor p {
  margin: var(--fasrun-form-gap) 0;
}
.hb-editor .hb-edit-item {
  padding-block: var(--fasrun-form-gap);
  border-top: 1px solid var(--fasrun-border-subtle);
  flex-wrap: nowrap;
}
.hb-editor .hb-edit-item .field-group {
  margin: 0;
}
.hb-edit-item .hb-end {
  flex-shrink: 0;
}
.hb-edit-item .hb-row {
  margin-top: var(--fasrun-field-gap);
}
.hb-editor .hb-submit-bar > :first-child {
  margin-right: auto;
}
@media (max-width: 460px) {
  .hb-editor .hb-presets button {
    padding-inline: 6px;
    flex: 1;
  }
  .hb-editor.fr-drawer-form > .hb-submit-bar {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .hb-editor .hb-submit-bar > :first-child {
    margin-right: 0;
  }
}
.hb-home button.hb-switch {
  border-radius: var(--fasrun-radius-full);
  width: 36px;
  flex-shrink: 0;
  min-height: 22px;
  padding: 2px;
  justify-content: start;
  background: var(--hb-muted);
}
.hb-home button.hb-switch[aria-checked='true'] {
  justify-content: end;
  background: var(--hb-blue);
  border-color: transparent;
}
.hb-home button.hb-switch::before {
  content: '';
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--fasrun-color-accent-contrast);
}
.hb-tools strong [data-testid='home-todos-empty'] {
  color: var(--fasrun-color-success);
  background: var(--fasrun-color-success-bg);
}
.hb-card[data-card='machines'] .hb-card-body:has(> small:only-child) {
  justify-content: center;
}

.hb-detail :is(p, h2) {
  margin: 0;
}
.hb-detail textarea.field-input {
  min-height: 96px;
  resize: vertical;
  border: 1px solid var(--hb-border);
  background: var(--hb-surface);
  color: inherit;
}
.hb-home .hb-decision .hb-actions .hb-link {
  color: var(--hb-muted);
}
.hb-home .hb-decision .hb-actions .hb-link:hover {
  color: var(--hb-blue);
}
.hb-home button:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}
.hb-options {
  gap: 3px;
}
.hb-home .hb-options button {
  min-height: 35px;
  padding: 7px 11px;
  justify-content: flex-start;
  text-align: left;
  border-color: transparent;
  gap: 15px;
  font-weight: 450;
  font-size: 12.5px;
  border-radius: 6px;
}
.hb-options .hb-end {
  font-size: 11px;
  color: var(--hb-blue);
  white-space: nowrap;
}
.hb-actions {
  border-top: 1px solid var(--fasrun-border-subtle);
  padding-top: 8px;
}
.hb-home .hb-actions button {
  min-height: 28px;
  padding: 4px 10px;
}
.hb-grid {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  grid-auto-rows: minmax(152px, auto);
}
.hb-card {
  grid-template-rows: auto minmax(0, 1fr);
  max-height: 320px;
  gap: 0;
  container-type: inline-size;
  transition:
    border-color 0.15s,
    box-shadow 0.15s,
    opacity 0.15s;
}
.hb-home {
  --hb-running: #6d28d9;
}
[data-theme='dark'] .hb-home {
  --hb-running: #c4b5fd;
}
.hb-card[data-wide='true'] {
  grid-column: 1/-1;
}
.hb-card-head {
  box-sizing: border-box;
  min-height: 47.5px;
  padding: 0 16px;
  gap: 7px;
  border-bottom: 1px solid var(--fasrun-border-subtle);
}
.hb-card-head strong {
  font-size: 13.5px;
  font-weight: 600;
}
.hb-card-head small {
  font-size: 12px;
  font-weight: 500;
}
.hb-card-body {
  min-height: 0;
  overflow: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--hb-border) transparent;
  align-content: start;
  display: grid;
  gap: 10px;
  padding: 12px 16px;
  grid-template-columns: minmax(0, 1fr);
}
.hb-card-body:has(> small:only-child) {
  text-align: center;
  align-content: center;
  min-height: 58px;
}
.hb-card-body > .hb-line:first-child {
  padding-top: 0;
  border: 0;
}
.hb-card[data-card='running'] .hb-card-head > svg,
.hb-run-stats > span:first-child {
  color: var(--hb-running);
}
.hb-card:is([data-card='running'], [data-card='machines'], [data-card='completed']) .hb-card-body {
  gap: 2px;
  padding: 6px 8px;
}
.hb-home .hb-card-head button,
.hb-home button.hb-run {
  padding: 0;
  min-height: 0;
  border: none;
  background: transparent;
  color: var(--hb-muted);
}
.hb-home .hb-card-head button:hover,
.hb-home button.hb-run:hover {
  background: var(--bg-hover, var(--hb-selected));
  color: var(--fasrun-color-text-primary);
}
.hb-home .hb-card-head .hb-grip {
  cursor: grab;
  padding: 2px;
  border-radius: 4px;
}
.hb-home .hb-card-head .hb-grip:hover {
  color: var(--hb-blue);
  background: var(--hb-selected);
}
.hb-home .hb-card-head .hb-grip:active {
  cursor: grabbing;
}
.hb-controls {
  gap: 4px;
}
.hb-controls button {
  width: 26px;
  height: 26px;
}
.hb-card-head .hb-more {
  width: 28px;
  height: 28px;
}
.hb-home .hb-controls button:last-child {
  color: var(--fasrun-color-danger);
}
.hb-home .hb-controls button:last-child:hover {
  background: var(--fasrun-color-danger-bg);
}
.hb-home button.hb-run {
  justify-content: space-between;
  gap: 12px;
  padding: 9px 10px;
  text-align: left;
  line-height: 1.5;
  font-size: 13px;
  font-weight: 400;
  color: var(--fasrun-color-text-primary);
}
.hb-run-name,
.hb-run-stats {
  display: flex;
  align-items: center;
  gap: 9px;
}
.hb-run-name span {
  font-family: var(--fasrun-font-mono);
  font-size: 12px;
  color: var(--hb-muted);
  min-width: 56px;
}
.hb-run-name b {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
}
.hb-run-stats {
  flex-shrink: 0;
  gap: 10px;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--fasrun-color-text-secondary);
}
.hb-run-stats > span:first-child {
  font-weight: 500;
}
.hb-timer {
  min-width: 66px;
  text-align: right;
}
.hb-usage {
  min-width: 44px;
  text-align: right;
  color: var(--hb-muted);
}
@container (max-width:450px) {
  .hb-home button.hb-run {
    align-items: flex-start;
    flex-direction: column;
    gap: 4px;
  }
  .hb-run-name {
    max-width: 100%;
  }
  .hb-run-stats {
    flex-wrap: wrap;
  }
}
.hb-card[data-card='machines'] .hb-card-body {
  display: flex;
  flex-direction: column;
  scroll-snap-type: y mandatory;
  scroll-padding-block: 6px;
}
.hb-machine {
  flex: 0 0 calc(50% - 1px);
  min-height: min-content;
  scroll-snap-align: start;
}
.hb-machine,
.hb-completed {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 9px 10px;
  border-radius: 8px;
}
.hb-machine:hover,
.hb-completed:hover {
  background: var(--bg-hover, var(--hb-selected));
}
.hb-machine-dot {
  height: 7px;
  width: 7px;
  flex: none;
  border-radius: 50%;
  background: var(--success, var(--fasrun-color-success));
}
.hb-machine-dot[data-status='offline'] {
  background: #9ca3af;
}
.hb-machine-name {
  flex: 1;
}
.hb-machine-name > div,
.hb-version,
.hb-home button.hb-machine-expiry,
.hb-result > span {
  font-family: var(--fasrun-font-mono);
}
.hb-machine-name > div {
  font-size: 13px;
  font-weight: 500;
}
.hb-machine-name > div,
.hb-machine-name small,
.hb-cost-row span {
  display: block;
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
}
.hb-version {
  font-size: 12px;
  color: var(--hb-muted);
  flex: none;
}
.hb-home button.hb-machine-expiry {
  font-size: 11.5px;
  font-weight: 500;
  min-height: 0;
  padding: 2px 8px;
  gap: 4px;
  flex: none;
  border-radius: 6px;
  background: var(--warning-soft, #fffbeb);
  border-color: var(--warning-border, #fde68a);
  color: var(--fasrun-color-warning);
}
.hb-home button.hb-machine-expiry:hover,
[data-theme='dark'] .hb-home button.hb-machine-expiry {
  background: var(--fasrun-color-warning-bg);
}
.hb-completed {
  justify-content: space-between;
  gap: 12px;
}
.hb-result {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
  font-size: 12px;
}
.hb-card[data-card='completed'] .hb-card-head > svg,
.hb-result > span {
  color: var(--fasrun-color-success);
}
.hb-result time {
  min-width: 62px;
  text-align: right;
  color: var(--hb-muted);
}
.hb-card[data-card='cost'] .hb-card-body {
  padding: 14px 16px 16px;
}
.hb-cost {
  display: grid;
  gap: 12px;
  grid-template-columns: minmax(0, 1fr);
}
.hb-cost strong {
  font-size: 26px;
  letter-spacing: -0.03em;
}
.hb-cost small {
  font-size: 12.5px;
  margin-left: 6px;
}
.hb-cost-bar {
  display: flex;
  gap: 2px;
  height: 6px;
  border-radius: 99px;
  overflow: hidden;
  background: var(--fasrun-color-surface-elevated);
}
.hb-cost-bar span {
  background: var(--hb-blue);
}
.hb-cost-bar span:nth-child(2n) {
  background: #0ea5e9;
}
.hb-cost-bar span:nth-child(3n) {
  background: var(--hb-running);
}
.hb-cost-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 0;
  gap: 8px;
  font-size: 12.5px;
}
.hb-cost-row span {
  color: var(--fasrun-color-text-secondary);
}
.hb-cost-row b {
  flex: none;
  font-weight: 600;
}
@container (max-width:450px) {
  .hb-completed {
    flex-direction: column;
    align-items: start;
    gap: 4px;
  }
}
@container (max-width:320px) {
  .hb-machine {
    flex-wrap: wrap;
    padding-block: 2px;
    row-gap: 2px;
  }
  .hb-machine-name {
    flex-basis: calc(100% - 16px);
  }
  .hb-version,
  .hb-home button.hb-machine-expiry {
    margin-left: 16px;
  }
}
.hb-line {
  padding-top: 10px;
  border-top: 1px solid var(--hb-border);
  font-size: 12.5px;
}
.hb-card .hb-link {
  justify-self: start;
}
.hb-tools strong {
  font-size: 14.5px;
}
.hb-decision > strong {
  font-size: 14px;
  font-weight: 600;
  letter-spacing: -0.01em;
}
.hb-card[data-editing='true'] {
  border: 1.5px dashed var(--fasrun-brand-500);
}
.hb-card[data-drag-over='true'] {
  border-style: solid;
  border-color: var(--hb-blue);
  box-shadow: 0 0 0 3px var(--brand-ring, var(--hb-selected));
}
.hb-card[data-dragging='true'] {
  opacity: 0.45;
}
@container (min-width:1200px) {
  .hb-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@container (max-width:980px) {
  .hb-board[data-four='true'] {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@container (max-width:640px) {
  .hb-heading .hb-end { margin-left: 0; }
}
@container (max-width:780px) {
  .hb-kpis {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .hb-grid,
  .hb-board,
  .hb-board[data-four='true'] {
    grid-template-columns: minmax(0, 1fr);
  }
  .hb-heading { padding: 12px; }
  .hb-heading .hb-end { gap: 6px; }
  .hb-heading .hb-end > button[data-fasrun-button-variant='primary'] { margin-left: 0; }
  .hb-heading .hb-end > button[data-fasrun-button-variant='primary']::before { display: none; }
  .hb-tools .hb-end {
    margin: 0;
  }
  .hb-tools,
  .hb-board {
    padding: 10px;
  }
  .hb-home .hb-options button {
    gap: 6px;
    padding: 7px;
  }
}
@container (max-width:420px) {
  .hb-kpi {
    padding: 10px;
  }
  .hb-kpi .hb-row {
    gap: 3px;
  }
  .hb-kpi .hb-end {
    display: none;
  }
}

.hb-home button.hb-online[data-tone=neutral]{color:var(--hb-muted);background:var(--fasrun-bg-canvas)}
.hb-home button.hb-online[data-tone=danger]{color:var(--fasrun-color-danger);background:var(--fasrun-color-danger-bg)}
.hb-home button.hb-online{min-height:23px;display:inline-flex;align-items:center;gap:6px;color:var(--fasrun-color-success);background:var(--fasrun-color-success-bg);font-size:11px;border-radius:999px;padding:2px 9px;border:1px solid color-mix(in srgb,currentColor 25%,transparent)}
.hb-online:before,.hb-dot{content:'';width:6px;height:6px;border-radius:50%;background:currentColor}
.hb-heading .hb-end>button:not([data-testid=home-quick-create]){color:var(--fasrun-color-text-secondary);font-weight:500}
.hb-heading kbd{display:inline-grid;place-items:center;min-width:18px;height:18px;padding:0 4px;border-radius:4px;font:500 10.5px/1 var(--fasrun-font-mono);background:var(--fasrun-bg-canvas);border:1px solid var(--fasrun-border-subtle);color:var(--hb-muted)}
.hb-heading .hb-end>button:not([aria-label]){min-height:30px;padding:0 10px;border-radius:6px}
.hb-kpis{gap:0}
.hb-kpi{gap:10px;background:transparent}
.hb-kpi+.hb-kpi{border-left:1px solid var(--hb-border)}
.hb-kpi strong{line-height:24px;font-size:24px}
.hb-home .hb-kpi:hover{transform:none;background:var(--fasrun-bg-hover);box-shadow:none}
.hb-home .hb-filters button{font-size:12px;border-radius:5px;min-height:24px;padding:0 8px;border:0;gap:5px}
.hb-filters button span{font:500 11px var(--fasrun-font-mono)}
.hb-home .hb-filters button[aria-pressed=false]{color:var(--fasrun-color-text-secondary)}
.hb-tools .hb-link{font-weight:500}
.hb-home .hb-tools .hb-link{min-height:28px;padding:0 7px;border-radius:6px}
.hb-home .hb-tools .hb-link:hover{background:var(--hb-selected);text-decoration:none}
.hb-option-letter{display:inline-grid;place-items:center;min-width:18px;height:18px;padding:0 4px;border:1px solid #ffffff40;background:#ffffff24;border-radius:4px;font:500 10.5px/1 var(--fasrun-font-mono)}
.hb-tools{padding:11px 16px}
.hb-tools strong{font-size:13.5px}

.hb-board[data-list=false]{padding:0;gap:1px;background:var(--fasrun-border-subtle);overflow:hidden;border-radius:0 0 var(--hb-card-radius) var(--hb-card-radius)}
.hb-board[data-list=false] .hb-lane{min-width:0;padding:12px;border:0;border-radius:0;background:var(--fasrun-bg-canvas)}
.hb-board[data-list=false] h3{font-size:11.5px;color:var(--fasrun-color-text-secondary);padding:0;min-height:20px;gap:7px}
.hb-board[data-list=false] h3 svg{width:6px;height:6px;border-radius:50%;background:currentColor}
.hb-board[data-list=false] h3 span{padding:0;background:none;font:500 11.5px var(--fasrun-font-mono)}
.hb-board[data-list=false] .hb-quiet{flex:1;font-size:11.5px;background:transparent;color:var(--hb-muted)}
.hb-board[data-list=false] .hb-decision{box-shadow:none;padding:14px;gap:10px;border:1px solid var(--hb-border)}
.hb-tools .hb-density button:focus:not(:focus-visible){outline:none;box-shadow:var(--fasrun-shadow-xs)}
.hb-board[data-list=false] :is(button.hb-card-title,.hb-decision>strong){display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;min-width:0;overflow:hidden;overflow-wrap:anywhere;white-space:normal;height:auto}
.hb-board[data-list=true]{display:block;padding:0}
.hb-board[data-list=true] .hb-lane{padding:0;gap:0;min-height:0;border:0;border-radius:0;background:transparent}
.hb-board[data-list=true] h3{min-height:32px;gap:7px;padding:0 16px;font-size:11.5px;color:var(--hb-muted);background:var(--fasrun-bg-canvas);border-block-end:1px solid var(--fasrun-border-subtle)}
.hb-board[data-list=true] .hb-lane:last-child h3:only-child{border-radius:0 0 var(--hb-card-radius) var(--hb-card-radius)}
.hb-board[data-list=true] h3 svg{width:6px;height:6px;border-radius:50%;background:currentColor}
.hb-board[data-list=true] h3 span{background:none;padding:0;font:600 11.5px var(--fasrun-font-mono)}
.hb-board[data-list=true] h3 i{font-style:normal;margin-inline:-4px}
.hb-board[data-list=true] .hb-lane:has(h3:only-child) svg{color:#94a3b8}
.hb-board[data-list=true] .hb-decision{border:0;border-radius:0;padding:16px 20px;gap:10px 16px;box-shadow:none;border-bottom:1px solid var(--hb-border)}
.hb-board[data-list=true] .hb-decision[data-compact=true]{padding:10px 14px;row-gap:6px}
.hb-board[data-list=true] .hb-decision[data-focused=true]{background:color-mix(in srgb,var(--hb-blue) 3%,var(--hb-surface));box-shadow:inset 3px 0 var(--fasrun-brand-500)}
.hb-board .hb-decision[data-compact=true] .hb-reason{display:none}
.hb-board .hb-decision[data-compact=true] .hb-decision-heading{gap:9px}
.hb-key-hint{display:none;font-size:11px;color:var(--hb-muted)}
.hb-home button.hb-recommendation {
  min-height:21px;
  padding:2px 7px;
  border:0;
  border-radius:5px;
  gap:4px;
  font-size:11.5px;
  font-weight:400;
  background:var(--hb-selected);
  color:var(--hb-blue);
  text-align:start;
}
.hb-home button.hb-recommendation:is(:hover,[aria-expanded=true]){
  background:color-mix(in srgb,var(--hb-blue) 13%,var(--hb-surface));
}
.hb-recommendation span{color:var(--hb-muted);white-space:nowrap}
.hb-actions{flex-wrap:nowrap}
.hb-split{display:flex;flex:1;border-radius:7px;box-shadow:var(--fasrun-shadow-xs)}
.hb-home .hb-split button {
  flex:1;
  background:var(--fasrun-brand-500);
  color:var(--fasrun-color-accent-contrast);
  border:none;
  min-height:28px;
  font-size:12.5px;
  white-space:nowrap;
  border-radius:7px;
  padding:0 11px;
}
.hb-home .hb-split button:not(:last-child){border-start-end-radius:0;border-end-end-radius:0}
.hb-home .hb-split button+button{flex:0 0 25px;border-radius:0 7px 7px 0;border-inline-start:1px solid #ffffffa6;padding:0}
.hb-home .hb-split button:is(:hover,[aria-expanded=true]){background:var(--fasrun-brand-700,#1e40af);color:var(--fasrun-color-accent-contrast)}
.hb-toggle[aria-expanded=true] svg{transform:rotate(180deg)}
.hb-home .hb-actions .hb-link{font-size:12.5px;padding-inline:8px;white-space:nowrap}
.hb-option-panel{
  position:fixed;
  inset:auto;
  margin:0;
  width:min(312px,100vw - 16px);
  overflow:auto;
  overscroll-behavior:contain;
  border:1px solid var(--hb-border);
  border-radius:10px;
  box-shadow:0 10px 25px #0f172a26;
  padding:0;
  background:var(--hb-surface);
  color:var(--fasrun-color-text-primary);
  cursor:default;
  z-index:20;
}
.hb-option-panel .hb-panel-heading,.hb-home .hb-option-panel .hb-panel-footer{
  background:var(--fasrun-bg-canvas);
  padding:8px 12px;
  font-size:11.5px;
  color:var(--fasrun-color-text-secondary);
}
.hb-panel-heading{border-bottom:1px solid var(--fasrun-border-subtle)}
.hb-panel-heading span{color:var(--hb-muted)}
.hb-option-panel .hb-options{padding:6px}
.hb-home .hb-option-panel .hb-options button{align-items:start;padding:10px;gap:10px;border:0;border-radius:7px}
.hb-option-panel kbd{display:grid;place-items:center;flex:none;width:22px;height:22px;border-radius:6px;font:600 12px var(--fasrun-font-mono);border:1px solid var(--hb-border);color:var(--fasrun-color-text-secondary)}
.hb-option-copy{flex:1;font-size:13px}
.hb-option-copy small{display:block;margin-top:2px;font-weight:400}
.hb-home .hb-option-panel button[data-recommended=true]{color:var(--hb-blue);background:color-mix(in srgb,var(--hb-blue) 4%,var(--hb-surface))}
.hb-option-panel [data-recommended=true] kbd{background:var(--fasrun-brand-500);color:var(--fasrun-color-accent-contrast);border:0}
.hb-home .hb-option-panel .hb-panel-footer{width:100%;justify-content:start;padding:9px 16px;border:0;border-top:1px solid var(--fasrun-border-subtle);border-radius:0}
.hb-home .hb-option-panel button:hover{background:var(--hb-selected);color:var(--hb-blue)}
@container (min-width:780px){
 .hb-board[data-list=true] .hb-decision{grid-template-columns:minmax(0,1fr) auto;align-items:start}
 .hb-board[data-list=true] .hb-decision-heading{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
 .hb-board[data-list=true] .hb-meta{display:contents}
 .hb-board[data-list=true] .hb-decision-heading time{margin-left:6px}
 .hb-board[data-list=true] .hb-actions{grid-area:1/2/4/3;border:none;padding:0}
 .hb-board[data-list=true] .hb-decision[data-compact=true] .hb-actions{align-self:center;grid-row:1/3}
 .hb-board[data-list=true] .hb-decision[data-focused=true] .hb-key-hint{display:inline}
 .hb-board[data-list=true] .hb-decision>:is(.hb-reason,.hb-context,[role=status]){grid-column:1}
}
.hb-dashboard{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);align-items:start;gap:16px}
.hb-main,.hb-side{display:grid;gap:14px;grid-template-columns:minmax(0,1fr)}
.hb-main:has([data-card=reviews]){grid-template-columns:repeat(2,minmax(0,1fr))}
.hb-flat{display:contents}
.hb-dashboard .hb-card{min-width:0}
.hb-card-head>svg{color:var(--fasrun-color-text-secondary)}
.hb-card-head small{border:1px solid var(--hb-border);font:500 11px/1.5 var(--fasrun-font-mono);background:var(--fasrun-color-surface-elevated);padding:1px 7px}
.hb-card[data-card=running] .hb-card-head>svg{color:var(--fasrun-brand-500)}
.hb-card[data-card=metrics] .hb-card-body{padding:0;gap:0}
.hb-card[data-card=metrics] .hb-card-body>div{padding:10px 16px;display:flex;align-items:center;justify-content:space-between;color:var(--fasrun-color-text-secondary);font-size:12.5px}
.hb-card[data-card=metrics] .hb-card-body>div+div{border-top:1px solid var(--fasrun-border-subtle)}
.hb-card[data-card=metrics] b{font:600 13px var(--fasrun-font-mono);color:var(--fasrun-color-text-primary)}
.hb-card-body [data-online=true]:before,.hb-card-body [data-health=healthy]:before{content:"";display:inline-block;width:6px;height:6px;background:var(--fasrun-color-success);border-radius:50%;margin-right:6px;vertical-align:middle}
.hb-card-body [data-health=healthy]{color:var(--fasrun-color-success)}
.hb-card[data-card=connected_repos] .hb-line strong{grid-column:1/3;font-weight:500}
.hb-empty-cost{display:grid;gap:4px}
.hb-empty-cost small:last-child{font-family:var(--fasrun-font-mono)}
.hb-card-body .hb-line .hb-link{min-height:0;padding:0}
.hb-dashboard .hb-machine{flex:0 0 auto;min-height:60px;border-radius:0;padding:10px 16px}
.hb-dashboard .hb-machine+.hb-machine{border-top:1px solid var(--fasrun-border-subtle)}
.hb-dashboard .hb-card[data-card="machines"] .hb-card-body{padding:0;gap:0;scroll-padding:0}
.hb-card[data-card="pending_limit"] .hb-card-head>svg{color:var(--hb-blue)}
.hb-card[data-card="pending_limit"] .hb-card-body{padding-block:16px}
.hb-card[data-card="pending_limit"] .hb-card-body small.hb-end{color:var(--hb-blue);font-family:var(--fasrun-font-mono)}
.hb-card[data-card="pending_limit"] .hb-card-body strong{font:600 18px var(--fasrun-font-mono)}
.hb-card-body progress{appearance:none;border:none;width:100%;height:6px;background:var(--hb-border);border-radius:3px;overflow:hidden}
.hb-card-body progress::-webkit-progress-bar{background:var(--hb-border)}
.hb-card-body progress::-webkit-progress-value{background:var(--bar-color,var(--hb-blue));border-radius:3px}
.hb-card-body progress::-moz-progress-bar{background:var(--bar-color,var(--hb-blue));border-radius:3px}
.hb-card-body .hb-line small{display:block;margin-top:3px}
.hb-card-body .hb-line b{font-family:var(--fasrun-font-mono);font-size:12px;margin-right:8px}
.hb-card-body .hb-line:has(.hb-end){display:grid;grid-template-columns:fit-content(50%) minmax(0,1fr) auto;align-items:center;gap:0 6px}
.hb-card-body .hb-line:has(.hb-end) small{grid-column:1/3}
.hb-card-body .hb-line .hb-end{grid-area:1/3/3/4}
@container (max-width:1100px){
 .hb-dashboard{grid-template-columns:minmax(0,1fr)}
 .hb-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}
 .hb-kpi:nth-child(n+3){border-top:1px solid var(--hb-border)}
 .hb-kpi:nth-child(3){border-left:0}
}
@container (max-width:720px){.hb-main:has([data-card=reviews]){grid-template-columns:minmax(0,1fr)}}
.hb-home{font-variant-numeric:tabular-nums}
.hb-heading [data-testid=workbench-count-definition],.hb-presets,.hb-runtime,.hb-launch>div{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.hb-editor .hb-presets button[aria-pressed=true]{background:var(--hb-selected);border-color:var(--hb-blue);color:var(--hb-blue)}
.hb-launch{padding:12px 16px;border:1px solid var(--hb-border);border-radius:var(--hb-card-radius);background:var(--hb-surface)}
.hb-launch summary{cursor:pointer;font-weight:600}
.hb-launch>div{margin-top:12px}
.hb-launch button{flex:1 1 160px}
.hb-launch svg{color:var(--fasrun-color-success)}
.hb-machine-name .hb-machine-expiry{color:var(--fasrun-color-warning)}
.hb-home .hb-repo .hb-drift {
  flex: none;
  white-space: nowrap;
  min-height: 22px;
  padding: 2px 7px;
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  color: var(--fasrun-color-danger);
  background: var(--fasrun-color-danger-bg);
  border: 1px solid transparent;
  border-radius: var(--fasrun-radius-sm, 4px);
}
.hb-home .hb-repo .hb-drift:hover { border-color: currentColor; }
.hb-line[data-failed=true] :is(b,small),.hb-machine:has([data-status=incompatible]) .hb-slots small{color:var(--fasrun-color-danger)}
.hb-repo{display:flex;align-items:center;gap:6px}
.hb-home .hb-card-body button:is(.hb-line,.hb-completed,.hb-machine){
  min-width:0;width:100%;justify-content:space-between;border:0;text-align:left;background:transparent;
  font-size:13px;font-weight:400;line-height:1.55;overflow-wrap:anywhere;color:var(--fasrun-color-text-primary)
}
.hb-home .hb-card-body button:is(.hb-line,.hb-completed,.hb-machine):hover{background:var(--fasrun-bg-hover)}
.hb-home .hb-card-body button.hb-line{padding:7px 6px}
.hb-home .hb-card-body button.hb-work-line{height:auto;min-height:max-content}
.hb-work-line>b{white-space:nowrap}
.hb-work-line>:is(span:not(.hb-end),small){min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.hb-home .hb-card[data-card=metrics] button.hb-line{padding:10px 16px}
.hb-home .hb-run-name{display:grid;min-width:0;gap:3px}
.hb-home .hb-runtime{gap:4px}
.hb-runtime span{min-width:0;padding:1px 6px;border-radius:5px;background:var(--fasrun-bg-canvas);overflow-wrap:anywhere}
.hb-machine-name{min-width:0}
.hb-machine-name strong{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}
.hb-machine-dot[data-status=incompatible]{background:var(--fasrun-color-danger)}
.hb-machine-dot:is([data-status=draining],[data-status=paused],[data-status=busy]){background:var(--fasrun-color-warning)}
.hb-slots{display:grid;gap:3px;text-align:right}
.hb-slots progress{width:54px;margin-right:6px;vertical-align:middle}
.hb-card-body progress[data-tone=warning]{--bar-color:var(--fasrun-color-warning)}
.hb-card-body progress[data-tone=danger]{--bar-color:var(--fasrun-color-danger)}
.hb-personal{border-top:1px solid var(--hb-border);padding-top:9px}
.hb-result{flex-wrap:wrap;justify-content:end;max-width:50%}
`;
