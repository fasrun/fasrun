export const homeStyles = `
.hb-home {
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
  align-items: flex-end;
  gap: 16px;
}
.hb-heading h1.hb-title {
  margin: 0 0 4px;
  font-size: 26px;
  line-height: 1.25;
  letter-spacing: -0.025em;
  font-weight: 700;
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
.hb-kpi,
.hb-decision,
.hb-card {
  border: 1px solid var(--hb-border);
  border-radius: 10px;
  background: var(--hb-surface);
  box-shadow: 0 1px 3px rgb(15 23 42 / 4%);
}
.hb-kpi {
  position: relative;
  border-top-width: 2px;
  padding: 14px 16px 15px;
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
  border-radius: 12px;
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
  border-radius: 10px;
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
.hb-tools strong svg,
.hb-tools strong span {
  color: var(--fasrun-color-warning);
}
.hb-tools strong span {
  padding: 0 7px;
  background: var(--fasrun-color-warning-bg);
  border-radius: 12px;
  font-size: 12px;
}
.hb-filters {
  gap: 3px;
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
  background: var(--fasrun-color-surface-elevated);
  padding: 3px;
  border-radius: 7px;
}
.hb-home .hb-density button {
  min-height: 24px;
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
  min-height: 28px;
  padding: 3px 10px;
}
.hb-running-toggle::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}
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
.hb-meta {
  font-size: 11px;
  color: var(--hb-muted);
}
.hb-meta b,
.hb-context code {
  font-family: var(--fasrun-font-mono);
}
.hb-tag,
.hb-reason {
  border-radius: 6px;
  border: 1px solid color-mix(in srgb, var(--lane-color) 22%, var(--hb-surface));
  background: color-mix(in srgb, var(--lane-color) 5%, var(--hb-surface));
  color: color-mix(in srgb, var(--lane-color) 60%, var(--fasrun-color-text-primary));
}
.hb-tag {
  padding: 0 5px;
  font-size: 11px;
}
.hb-reason {
  padding: 7px 9px;
  line-height: 18px;
}
.hb-context:empty {
  display: none;
}
.hb-context code,
.hb-context small {
  font-size: 11px;
  padding: 1px 6px;
  border: 1px solid var(--hb-border);
  border-radius: 5px;
}
.hb-context small {
  background: var(--hb-selected);
  color: var(--hb-blue);
}
.hb-home button.hb-card-title {
  color: inherit;
  padding: 0;
  background: none;
  min-height: 0;
  border: none;
  font-size: 13px;
  font-weight: 600;
  justify-content: start;
  text-align: left;
  overflow-wrap: anywhere;
}
.hb-home button.hb-card-title:hover {
  color: var(--hb-blue);
}
.hb-home .fr-drawer .fr-overlay-content {
  padding: 0;
}
.hb-detail {
  padding: 18px 20px 0;
  overflow-wrap: anywhere;
  gap: 16px;
  min-height: 100%;
  grid-template-rows: auto;
}
.hb-detail {
  --lane-color: var(--fasrun-color-warning);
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
.hb-submit-bar {
  position: sticky;
  bottom: 0;
  background: var(--hb-surface);
  border-top: 1px solid var(--hb-border);
  padding: 14px 0;
}
.hb-editor {
  display: flex;
  flex-direction: column;
  height: 100%;
}
.hb-editor-fields {
  overflow-y: auto;
  overscroll-behavior: contain;
  flex: 1;
  padding: 0 20px;
}
.hb-editor .hint-muted {
  color: var(--hb-muted);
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
.hb-editor .btn {
  min-height: var(--fasrun-control-height);
}
.hb-editor .hb-submit-bar {
  position: static;
  flex-shrink: 0;
  justify-content: flex-end;
  padding: var(--fasrun-form-gap) 20px;
}
.hb-editor .hb-submit-bar > :first-child {
  margin-right: auto;
}
@media (max-width: 365px) {
  .hb-editor .hb-submit-bar > :first-child {
    width: 100%;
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
.hb-detail .hb-row {
  justify-content: flex-end;
}
.hb-home .hb-decision .hb-actions .hb-submit {
  color: color-mix(in srgb, var(--lane-color) 65%, var(--fasrun-color-text-primary));
  background: color-mix(in srgb, var(--lane-color) 7%, var(--hb-surface));
  border-color: color-mix(in srgb, var(--lane-color) 28%, var(--hb-surface));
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
.hb-decision[data-compact='true'] {
  padding: 8px 10px;
  gap: 5px;
}
.hb-decision[data-compact='true'] .hb-reason {
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
  padding: 0;
  background: transparent;
  border: 0;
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
  border-radius: 12px;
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
  min-height: 51px;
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
  min-height: 98px;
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
.hb-decision strong {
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
@container (max-width:780px) {
  .hb-kpis {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .hb-grid,
  .hb-board,
  .hb-board[data-four='true'] {
    grid-template-columns: minmax(0, 1fr);
  }
  .hb-heading .hb-end,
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
`;
