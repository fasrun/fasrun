// B7 only. Keep the shared drawer's focus management and form controls.
export const assistantStyles = /* CSS */ `
.fr-drawer[data-testid='context-assistant-drawer'] {
  --surface-canvas: var(--fasrun-color-surface);
  --surface-muted: var(--fasrun-bg-subtle);
  --surface-subtle: var(--fasrun-bg-canvas);
  --text-primary: var(--fasrun-color-text-primary);
  --text-secondary: var(--fasrun-color-text-secondary);
  --text-muted: var(--fasrun-color-text-muted);
  --text-placeholder: var(--text-muted);
  --brand-primary: var(--fasrun-color-accent);
  --brand-tint: color-mix(in srgb, var(--brand-primary) 7%, var(--surface-canvas));
  --brand-tint-subtle: var(--brand-tint);
  --brand-tint-border: color-mix(in srgb, var(--brand-primary) 20%, var(--surface-canvas));
  --brand-ring: color-mix(in srgb, var(--brand-primary) 14%, transparent);
  --border-hairline: var(--fasrun-border-default, var(--fasrun-color-border));
  --border-subtle: var(--fasrun-border-subtle);
  --shadow-xs: var(--fasrun-shadow-xs);
  --shadow-card: var(--fasrun-shadow-sm);
  --ok-text: var(--fasrun-color-success);
  --ok-icon: var(--ok-text);
  --ok-bg: var(--fasrun-color-success-bg);
  --ok-border: color-mix(in srgb, var(--ok-text) 35%, var(--surface-canvas));
  --warn-text: var(--fasrun-color-warning);
  --warn-icon: var(--warn-text);
  --warn-bg: color-mix(in srgb, var(--fasrun-color-warning-bg) 50%, var(--surface-canvas));
  --warn-border: color-mix(in srgb, var(--warn-text) 32%, var(--surface-canvas));
  --warning-surface: color-mix(in srgb, var(--warn-bg) 45%, var(--surface-canvas));
  --radius-xl: 14px;
  --radius-lg: 12px;
  --radius-pill: 999px;
  position: relative;
  /* Let the resize target straddle the edge. The body still clips its own content. */
  overflow: visible;
  width: var(--as-width, clamp(480px, 38vw, 680px));
  transition: width 220ms cubic-bezier(0.22, 1, 0.36, 1);
  border: 0;
  border-left: 1px solid var(--border-hairline);
  font-size: 16px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.fr-drawer[data-testid='context-assistant-drawer'] * {
  box-sizing: border-box;
}
.fr-drawer[data-testid='context-assistant-drawer'] :where(p, h2) {
  margin: 0;
}
.fr-drawer[data-testid='context-assistant-drawer']
  button:where(
    .as-trust-bar,
    .icon-btn,
    .gw-banner-btn,
    .source-pill,
    .model-option,
    .model-popover-head button,
    .model-trigger,
    .prompt-chip
  ) {
  border: 0;
  background: none;
  color: inherit;
  cursor: pointer;
  padding: 0;
  font: inherit;
}
.fr-drawer[data-testid='context-assistant-drawer'] button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}
.fr-drawer[data-testid='context-assistant-drawer'] > header {
  padding: 0 14px 0 18px;
  flex: none;
  height: 54px;
  gap: 2px;
}
.fr-drawer[data-testid='context-assistant-drawer'] > header strong {
  flex: none;
  font-size: 14.5px;
  font-weight: 700;
  line-height: 1.5;
  letter-spacing: -0.01em;
  margin: 0 7px;
  white-space: nowrap;
}
.fr-drawer[data-testid='context-assistant-drawer'] > header .as-logo {
  order: -1;
}
.fr-drawer[data-testid='context-assistant-drawer'] > header .as-context-pill {
  margin-right: auto;
  min-width: 0;
  overflow: hidden;
}
.fr-drawer[data-testid='context-assistant-drawer'] > .fr-overlay-content {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 0;
  gap: 0;
  min-height: 0;
}
.fr-drawer[data-testid='context-assistant-drawer'] .as-logo {
  width: 26px;
  height: 26px;
  border-radius: 8px;
  background: var(--brand-tint);
  border: 1px solid var(--brand-tint-border);
  color: var(--brand-primary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.fr-drawer[data-testid='context-assistant-drawer'] .as-title {
  font-size: 14.5px;
  font-weight: 700;
  color: var(--text-primary);
  letter-spacing: -0.01em;
}

.fr-drawer[data-testid='context-assistant-drawer'] .as-context-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  background: var(--surface-muted);
  font-size: 11.5px;
  font-weight: 500;
  color: var(--text-secondary);
  white-space: nowrap;
}
.fr-drawer[data-testid='context-assistant-drawer'] .as-context-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ok-icon);
}
.fr-drawer[data-testid='context-assistant-drawer'] .as-context-dot.is-warn {
  background: var(--warn-icon);
}

.fr-drawer[data-testid='context-assistant-drawer'] .as-header-actions {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.fr-drawer[data-testid='context-assistant-drawer'] .icon-btn {
  width: 30px;
  height: 30px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--text-muted);
  transition: all 130ms ease;
}
.fr-drawer[data-testid='context-assistant-drawer'] > header button:last-child {
  width: 30px !important;
  height: 30px !important;
  border-radius: 7px !important;
  color: var(--text-muted) !important;
}
.fr-drawer[data-testid='context-assistant-drawer'] > header button:last-child svg {
  width: 15px;
  height: 15px;
}
.fr-drawer[data-testid='context-assistant-drawer'] > header button:focus:not(:focus-visible) {
  box-shadow: none;
  outline: none;
}
.fr-drawer[data-testid='context-assistant-drawer'] > header button:focus-visible {
  box-shadow: none;
  outline: 2px solid var(--brand-primary);
  outline-offset: 1px;
}
.fr-drawer[data-testid='context-assistant-drawer'] > header button:disabled {
  opacity: 1;
}
.fr-drawer[data-testid='context-assistant-drawer'] > header button:not(.as-wide[aria-pressed='true']):hover {
  background: var(--surface-muted) !important;
  color: var(--text-primary) !important;
}

.fr-drawer[data-testid='context-assistant-drawer'] .as-trust-bar {
  line-height: 16px;
  padding: 8px 18px;
  background: var(--surface-subtle);
  border-bottom: 1px solid var(--border-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11.5px;
  color: var(--text-secondary);
  flex-shrink: 0;
  flex-wrap: wrap;
}
.fr-drawer[data-testid='context-assistant-drawer'] .as-trust-left {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 500;
}
.fr-drawer[data-testid='context-assistant-drawer'] .as-trust-right {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text-muted);
  font-size: 11px;
}

.fr-drawer[data-testid='context-assistant-drawer'] .as-trust-detail {
  padding: 9px 16px;
  background: var(--brand-tint-subtle);
  border-bottom: 1px solid var(--brand-tint-border);
  font-size: 12px;
  color: var(--text-secondary);
  line-height: 1.5;
}

.fr-drawer[data-testid='context-assistant-drawer'] .gw-banner {
  padding: 9px 18px;
  background: var(--warn-bg);
  border-bottom: 1px solid var(--warn-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 12px;
  color: var(--warn-text);
  flex-shrink: 0;
}

.fr-drawer[data-testid='context-assistant-drawer'] .gw-banner-left {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-weight: 600;
  min-width: 0;
}

.fr-drawer[data-testid='context-assistant-drawer'] .gw-banner-btn {
  padding: 3px 9px;
  border-radius: 6px;
  background: var(--surface-canvas);
  border: 1px solid var(--warn-border);
  color: var(--warn-text);
  font-size: 11.5px;
  font-weight: 600;
  white-space: nowrap;
  flex-shrink: 0;
  transition: all 130ms ease;
}
.fr-drawer[data-testid='context-assistant-drawer'] .gw-banner-btn:hover {
  background: var(--warn-bg);
}

.fr-drawer[data-testid='context-assistant-drawer'] .as-messages {
  flex: 1;
  overflow-y: auto;
  padding: 18px 20px 22px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  background: var(--surface-canvas);
}

.fr-drawer[data-testid='context-assistant-drawer'] .gw-setup-card {
  margin: auto 0;
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-xl);
  background: linear-gradient(180deg, var(--surface-subtle) 0%, var(--surface-canvas) 44%);
  box-shadow: var(--shadow-card);
  overflow: hidden;
}

.fr-drawer[data-testid='context-assistant-drawer'] .gw-setup-head {
  padding: 18px 20px 14px;
  border-bottom: 1px solid var(--border-subtle);
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.fr-drawer[data-testid='context-assistant-drawer'] .gw-setup-icon {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: var(--warn-bg);
  border: 1px solid var(--warn-border);
  color: var(--warn-icon);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.fr-drawer[data-testid='context-assistant-drawer'] .gw-setup-title {
  font-size: 15px;
  font-weight: 700;
  color: var(--text-primary);
  line-height: 1.35;
}

.fr-drawer[data-testid='context-assistant-drawer'] .gw-setup-sub {
  margin-top: 4px;
  font-size: 12.5px;
  color: var(--text-secondary);
  line-height: 1.55;
}

.fr-drawer[data-testid='context-assistant-drawer'] .gw-steps {
  padding: 14px 20px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.fr-drawer[data-testid='context-assistant-drawer'] .gw-step {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  font-size: 12.5px;
  line-height: 1.48;
  color: var(--text-secondary);
}

.fr-drawer[data-testid='context-assistant-drawer'] .gw-step-num {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--brand-tint);
  border: 1px solid var(--brand-tint-border);
  color: var(--brand-primary);
  font-size: 11px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-top: 1px;
}

.fr-drawer[data-testid='context-assistant-drawer'] .gw-step strong {
  color: var(--text-primary);
  font-weight: 600;
}

.fr-drawer[data-testid='context-assistant-drawer'] .gw-setup-foot {
  padding: 14px 20px 16px;
  background: var(--surface-subtle);
  border-top: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.fr-drawer[data-testid='context-assistant-drawer'] .gw-path-hint {
  font-size: 11.5px;
  color: var(--text-muted);
  text-align: center;
}

.fr-drawer[data-testid='context-assistant-drawer'] .inline-path {
  display: inline-block;
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--surface-canvas);
  border: 1px solid var(--border-hairline);
  font-size: 11px;
  color: var(--text-primary);
  font-weight: 500;
}

.fr-drawer[data-testid='context-assistant-drawer'] .msg-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.fr-drawer[data-testid='context-assistant-drawer'] .msg-row.is-user {
  align-items: flex-end;
}

.fr-drawer[data-testid='context-assistant-drawer'] .msg-meta {
  flex-wrap: wrap;
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
}
.fr-drawer[data-testid='context-assistant-drawer'] .msg-avatar-ai {
  width: 22px;
  height: 22px;
  border-radius: 7px;
  background: var(--brand-tint);
  border: 1px solid var(--brand-tint-border);
  color: var(--brand-primary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.fr-drawer[data-testid='context-assistant-drawer'] .msg-time {
  font-size: 11px;
  font-weight: 400;
  color: var(--text-placeholder);
}

.fr-drawer[data-testid='context-assistant-drawer'] .msg-bubble-user {
  max-width: 82%;
  padding: 9px 14px;
  border-radius: 12px 12px 4px 12px;
  background: var(--brand-primary);
  color: var(--fasrun-color-accent-contrast);
  font-size: 13.5px;
  line-height: 1.55;
  box-shadow: 0 2px 6px var(--brand-ring);
  white-space: pre-wrap;
  word-break: break-word;
}

.fr-drawer[data-testid='context-assistant-drawer'] .msg-card-ai {
  margin-left: 29px;
  padding: 13px 15px;
  border-radius: 4px 12px 12px 12px;
  background: var(--surface-subtle);
  border: 1px solid var(--border-hairline);
  font-size: 13.5px;
  color: var(--text-primary);
  line-height: 1.65;
}
.fr-drawer[data-testid='context-assistant-drawer'] .msg-card-ai p + p {
  margin-top: 8px;
}

.fr-drawer[data-testid='context-assistant-drawer'] .source-list {
  margin-top: 10px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.fr-drawer[data-testid='context-assistant-drawer'] .source-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 24px;
  padding: 0 9px;
  border-radius: var(--radius-pill);
  background: var(--surface-canvas);
  border: 1px solid var(--brand-tint-border);
  color: var(--brand-primary);
  font-size: 11.5px;
  font-weight: 500;
  transition: all 130ms ease;
}
.fr-drawer[data-testid='context-assistant-drawer'] .source-pill:hover {
  background: var(--brand-tint);
  border-color: var(--brand-primary);
}

.fr-drawer[data-testid='context-assistant-drawer'] .summary-mini-grid {
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.fr-drawer[data-testid='context-assistant-drawer'] .summary-mini-row {
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--surface-canvas);
  border: 1px solid var(--border-subtle);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  font-size: 12.5px;
  line-height: 1.45;
}
.fr-drawer[data-testid='context-assistant-drawer'] .summary-tag {
  padding: 1px 6px;
  border-radius: 5px;
  font-size: 10.5px;
  font-weight: 600;
  white-space: nowrap;
  flex-shrink: 0;
}
.fr-drawer[data-testid='context-assistant-drawer'] .summary-tag.warn {
  background: var(--warn-bg);
  color: var(--warn-text);
}
.fr-drawer[data-testid='context-assistant-drawer'] .summary-tag.err {
  background: var(--fasrun-color-danger-bg);
  color: var(--fasrun-color-danger);
}
.fr-drawer[data-testid='context-assistant-drawer'] .summary-tag.info {
  background: var(--brand-tint);
  color: var(--brand-primary);
}

.fr-drawer[data-testid='context-assistant-drawer'] .confirm-card {
  margin-left: 29px;
  border-radius: 12px;
  border: 1px solid var(--warn-border);
  background: var(--warning-surface);
  overflow: hidden;
  box-shadow: var(--shadow-xs);
}
.fr-drawer[data-testid='context-assistant-drawer'] .confirm-card.is-executed {
  border-color: var(--ok-border);
  background: var(--ok-bg);
}
.fr-drawer[data-testid='context-assistant-drawer'] .confirm-card.is-cancelled {
  border-color: var(--border-hairline);
  background: var(--surface-subtle);
  opacity: 0.85;
}

.fr-drawer[data-testid='context-assistant-drawer'] .confirm-head {
  padding: 9px 14px;
  border-bottom: 1px solid var(--warn-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--warn-text);
}
.fr-drawer[data-testid='context-assistant-drawer'] .confirm-card.is-executed .confirm-head {
  border-bottom-color: var(--ok-border);
  color: var(--ok-text);
}
.fr-drawer[data-testid='context-assistant-drawer'] .confirm-card.is-cancelled .confirm-head {
  border-bottom-color: var(--border-subtle);
  color: var(--text-muted);
}

.fr-drawer[data-testid='context-assistant-drawer'] .confirm-body {
  padding: 12px 14px;
  font-size: 12.5px;
  color: var(--text-primary);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.fr-drawer[data-testid='context-assistant-drawer'] .confirm-kv {
  display: grid;
  grid-template-columns: 76px 1fr;
  gap: 8px;
  font-size: 12.5px;
  line-height: 1.48;
}
.fr-drawer[data-testid='context-assistant-drawer'] .confirm-k {
  color: var(--text-muted);
}
.fr-drawer[data-testid='context-assistant-drawer'] .confirm-v {
  color: var(--text-primary);
  font-weight: 500;
}

.fr-drawer[data-testid='context-assistant-drawer'] .audit-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 5px;
  background: var(--surface-canvas);
  border: 1px solid var(--border-hairline);
  font-size: 11px;
  color: var(--text-secondary);
  font-weight: 500;
}

.fr-drawer[data-testid='context-assistant-drawer'] .confirm-actions {
  padding: 9px 13px 11px;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  border-top: 1px solid var(--warn-border);
}

.fr-drawer[data-testid='context-assistant-drawer'] .as-composer-wrap {
  padding: 10px 18px 14px;
  border-top: 1px solid var(--border-hairline);
  background: var(--surface-canvas);
  flex-shrink: 0;
}

.fr-drawer[data-testid='context-assistant-drawer'] .quick-prompts {
  display: flex;
  align-items: center;
  gap: 6px;
  overflow-x: auto;
  padding-bottom: 10px;
  scrollbar-width: none;
}
.fr-drawer[data-testid='context-assistant-drawer'] .quick-prompts::-webkit-scrollbar {
  display: none;
}

.fr-drawer[data-testid='context-assistant-drawer'] .prompt-chip {
  height: 28px;
  padding: 0 10px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  border: 1px solid var(--border-hairline);
  color: var(--text-secondary);
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  transition: all 130ms ease;
}
.fr-drawer[data-testid='context-assistant-drawer'] .prompt-chip:hover:not(:disabled) {
  background: var(--brand-tint);
  border-color: var(--brand-tint-border);
  color: var(--brand-primary);
}

.fr-drawer[data-testid='context-assistant-drawer'] .composer-box {
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-lg);
  background: var(--surface-canvas);
  padding: 10px 10px 8px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  transition:
    border-color 140ms ease,
    box-shadow 140ms ease;
}
.fr-drawer[data-testid='context-assistant-drawer'] .composer-box.is-disabled {
  background: var(--surface-subtle);
  border-style: dashed;
}
.fr-drawer[data-testid='context-assistant-drawer'] .composer-box:not(.is-disabled):focus-within {
  border-color: var(--brand-primary);
  box-shadow: 0 0 0 3px var(--brand-ring);
}

.fr-drawer[data-testid='context-assistant-drawer'] .composer-input {
  width: 100%;
  border: none;
  outline: none;
  resize: none;
  min-height: 24px;
  max-height: 168px;
  overflow-y: hidden;
  scrollbar-width: thin;
  font-size: 13.5px;
  line-height: 1.5;
  color: var(--text-primary);
  background: transparent;
}
.fr-drawer[data-testid='context-assistant-drawer'] .composer-input::placeholder {
  color: var(--text-placeholder);
}
.fr-drawer[data-testid='context-assistant-drawer'] .composer-input:disabled {
  cursor: not-allowed;
}

.fr-drawer[data-testid='context-assistant-drawer'] .composer-foot-hint {
  margin-top: 7px;
  padding: 0 2px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  color: var(--text-placeholder);
}

.fr-drawer[data-testid='context-assistant-drawer'] .gw-setup-card,
.fr-drawer[data-testid='context-assistant-drawer'] .msg-row {
  flex-shrink: 0;
}
.fr-drawer[data-testid='context-assistant-drawer'] .as-trust-left {
  min-width: 0;
  flex: 1;
}
.fr-drawer[data-testid='context-assistant-drawer'] .as-trust-left svg {
  flex: none;
  color: var(--brand-primary);
}
.fr-drawer[data-testid='context-assistant-drawer'] .composer-input {
  font-family: inherit;
  min-width: 0;
  padding: 2px 6px 2px 0;
}
.fr-drawer[data-testid='context-assistant-drawer'] .as-messages {
  min-height: 0;
}
.fr-drawer[data-testid='context-assistant-drawer'] .as-composer-wrap {
  min-width: 0;
}
.fr-drawer[data-testid='context-assistant-drawer'] .source-pill {
  height: auto;
  min-height: 24px;
  max-width: 100%;
  text-align: left;
}
.fr-drawer[data-testid='context-assistant-drawer'] .summary-mini-row {
  margin-top: 6px;
  flex-wrap: wrap;
}
.fr-drawer[data-testid='context-assistant-drawer'] .summary-tag {
  max-width: 100%;
  white-space: normal;
}
.fr-drawer[data-testid='context-assistant-drawer'] .as-history {
  display: grid;
  gap: 10px;
  font-size: 13px;
}
.fr-drawer[data-testid='context-assistant-drawer'] .as-history button {
  height: auto;
  min-height: 36px;
  white-space: normal;
}
.fr-drawer[data-testid='context-assistant-drawer'] .gw-setup-foot button {
  width: 100%;
}
.fr-drawer[data-testid='context-assistant-drawer'] .as-trust-left span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fr-drawer[data-testid='context-assistant-drawer'] .as-trust-detail {
  max-height: 20vh;
  overflow: auto;
  flex: none;
}
.fr-drawer[data-testid='context-assistant-drawer'] .as-context-pill {
  max-width: 110px;
}

.fr-drawer[data-testid='context-assistant-drawer'] .composer-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

/* Model Selector Dropdown */

.fr-drawer[data-testid='context-assistant-drawer'] .model-selector-anchor {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.fr-drawer[data-testid='context-assistant-drawer'] .model-trigger {
  height: 28px;
  padding: 0 8px 0 9px;
  border-radius: 7px;
  background: var(--surface-subtle);
  border: 1px solid var(--border-hairline);
  color: var(--text-secondary);
  font-size: 12px;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 260px;
  transition: all 130ms ease;
}

.fr-drawer[data-testid='context-assistant-drawer'] .model-trigger:hover:not(:disabled) {
  border-color: var(--brand-tint-border);
  background: var(--brand-tint-subtle);
  color: var(--brand-primary);
}

.fr-drawer[data-testid='context-assistant-drawer'] .model-trigger.is-open {
  border-color: var(--brand-primary);
  background: var(--brand-tint);
  color: var(--brand-primary);
}

.fr-drawer[data-testid='context-assistant-drawer'] .model-trigger-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fr-drawer[data-testid='context-assistant-drawer'] .model-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ok-icon);
  flex-shrink: 0;
}

.fr-drawer[data-testid='context-assistant-drawer'] .model-dot.is-off {
  background: var(--warn-icon);
}

.fr-drawer[data-testid='context-assistant-drawer'] .model-popover {
  position: absolute;
  bottom: calc(100% + 8px);
  left: 0;
  width: min(320px, calc(100vw - 48px));
  max-height: min(60dvh, 400px);
  overflow: auto;
  background: var(--surface-canvas);
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-lg);
  box-shadow: var(--fasrun-shadow-lg);
  padding: 6px;
  z-index: 60;
}

.fr-drawer[data-testid='context-assistant-drawer'] .model-popover-head {
  padding: 6px 10px 5px;
  font-size: 11px;
  font-weight: 600;
  color: var(--text-placeholder);
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.fr-drawer[data-testid='context-assistant-drawer'] .model-option {
  width: 100%;
  padding: 8px 10px;
  border-radius: 8px;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  text-align: left;
  transition: background-color 120ms ease;
}

.fr-drawer[data-testid='context-assistant-drawer'] .model-option:hover {
  background: var(--surface-muted);
}

.fr-drawer[data-testid='context-assistant-drawer'] .model-option.is-selected {
  background: var(--brand-tint-subtle);
}

.fr-drawer[data-testid='context-assistant-drawer'] .model-opt-main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.fr-drawer[data-testid='context-assistant-drawer'] .model-opt-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-primary);
  display: flex;
  align-items: center;
  gap: 6px;
}

.fr-drawer[data-testid='context-assistant-drawer'] .model-option.is-selected .model-opt-title {
  color: var(--brand-primary);
}

.fr-drawer[data-testid='context-assistant-drawer'] .model-opt-badge {
  padding: 0 5px;
  height: 16px;
  border-radius: 4px;
  background: var(--surface-muted);
  color: var(--text-secondary);
  font-size: 10px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
}

.fr-drawer[data-testid='context-assistant-drawer'] .model-option.is-selected .model-opt-badge {
  background: var(--brand-tint);
  color: var(--brand-primary);
}

.fr-drawer[data-testid='context-assistant-drawer'] .model-opt-sub {
  font-size: 11.5px;
  color: var(--text-muted);
  line-height: 1.35;
}

.fr-drawer[data-testid='context-assistant-drawer'] .model-opt-check {
  color: var(--brand-primary);
  margin-top: 2px;
  flex-shrink: 0;
}

.fr-drawer[data-testid='context-assistant-drawer'] .msg-model-tag {
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--surface-muted);
  color: var(--text-muted);
  font-size: 10.5px;
  font-weight: 500;
}

.fr-drawer[data-testid='context-assistant-drawer'] .model-selector-anchor {
  min-width: 0;
}

.fr-drawer[data-testid='context-assistant-drawer'] .model-trigger {
  min-width: 0;
}

.fr-drawer[data-testid='context-assistant-drawer'] .model-trigger svg {
  flex: none;
}

.fr-drawer[data-testid='context-assistant-drawer'] .model-popover-head button {
  color: var(--brand-primary);
  font-weight: 600;
  font-size: 11px;
}

.fr-drawer[data-testid='context-assistant-drawer'] .channel-help {
  font-size: 12px;
  color: var(--text-secondary);
  padding: 6px 10px;
}

.fr-drawer[data-testid='context-assistant-drawer'] .composer-input.is-scrollable {
  overflow-y: auto;
}

.fr-drawer[data-testid='context-assistant-drawer'] .composer-toolbar [data-testid='assistant-send-btn'] {
  flex: none;
}

.fr-drawer[data-testid='context-assistant-drawer'] .drawer-resizer {
  position: absolute;
  left: -4px;
  top: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 8px;
  cursor: col-resize;
  touch-action: none;
  z-index: 40;
}

.fr-drawer[data-testid='context-assistant-drawer'] .drawer-resizer::after {
  content: '';
  height: 44px;
  width: 2px;
  border-radius: var(--radius-pill);
  transition:
    background-color 140ms ease,
    height 140ms ease;
}

.fr-drawer[data-testid='context-assistant-drawer'] .drawer-resizer:hover::after,
.fr-drawer[data-testid='context-assistant-drawer'] .drawer-resizer.is-resizing::after,
.fr-drawer[data-testid='context-assistant-drawer'] .drawer-resizer:focus-visible::after {
  background: var(--brand-primary);
  height: 76px;
}

.fr-drawer[data-testid='context-assistant-drawer'] .icon-btn.as-wide[aria-pressed='true'] {
  background: var(--brand-tint);
  color: var(--brand-primary);
}

.fr-drawer[data-testid='context-assistant-drawer']:has(.drawer-resizer.is-resizing) {
  transition: none;
  user-select: none;
}
@media (prefers-reduced-motion: reduce) {
  .fr-drawer[data-testid='context-assistant-drawer'],
  .fr-drawer[data-testid='context-assistant-drawer'] * {
    animation: none;
    transition: none;
  }
}
@media (max-width: 900px) {
  .fr-drawer[data-testid='context-assistant-drawer'] {
    width: 100vw;
    border-left: 0;
  }
}
@media (max-height: 520px) {
  .fr-drawer[data-testid='context-assistant-drawer'] > .fr-overlay-content {
    overflow: auto;
  }
  .fr-drawer[data-testid='context-assistant-drawer'] .as-messages {
    min-height: 180px;
  }
}
`;
