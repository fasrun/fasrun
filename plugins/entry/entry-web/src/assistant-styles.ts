// Shared by the workbench and B7. Keep the shared drawer's focus management and form controls.
export const assistantStyles = /* CSS */ `
.as-personas{display:flex;flex-wrap:wrap;gap:var(--fasrun-space-1);padding:var(--fasrun-space-2);background:var(--fasrun-bg-surface)}
.as-personas button{cursor:pointer;font:var(--fasrun-type-label);border:1px solid var(--fasrun-border-default);border-radius:var(--fasrun-radius-full);padding:var(--fasrun-space-1) var(--fasrun-space-2);color:var(--fasrun-color-text-secondary);background:var(--fasrun-bg-surface)}
.as-personas button:is(:hover,[aria-pressed=true]){border-color:var(--fasrun-color-primary);color:var(--fasrun-color-primary);background:var(--fasrun-color-primary-weak)}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) {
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
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) * {
  box-sizing: border-box;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) :where(p, h2) {
  margin: 0;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main)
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
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) > header {
  padding: 0 14px 0 18px;
  flex: none;
  height: 54px;
  gap: 2px;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) > header strong {
  flex: none;
  font-size: 14.5px;
  font-weight: 700;
  line-height: 1.5;
  letter-spacing: -0.01em;
  margin: 0 7px;
  white-space: nowrap;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) > header .as-logo {
  order: -1;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) > header .as-context-pill {
  margin-right: auto;
  min-width: 0;
  overflow: hidden;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) > .fr-overlay-content {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 0;
  gap: 0;
  min-height: 0;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .as-logo {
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

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .as-title {
  font-size: 14.5px;
  font-weight: 700;
  color: var(--text-primary);
  letter-spacing: -0.01em;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .as-context-pill {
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
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .as-context-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ok-icon);
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .as-context-dot.is-warn {
  background: var(--warn-icon);
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .as-header-actions {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .icon-btn {
  width: 30px;
  height: 30px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--text-muted);
  transition: all 130ms ease;
}
.agent-main > header button:last-child {
  width: 30px !important;
  height: 30px !important;
  border-radius: 7px !important;
  color: var(--text-muted) !important;
}
.agent-main > header button:last-child svg {
  width: 15px;
  height: 15px;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) > header button:focus:not(:focus-visible) {
  box-shadow: none;
  outline: none;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) > header button:focus-visible {
  box-shadow: none;
  outline: 2px solid var(--brand-primary);
  outline-offset: 1px;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) > header button:disabled {
  opacity: 1;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) > header button:not(.as-wide[aria-pressed='true']):hover {
  background: var(--surface-muted) !important;
  color: var(--text-primary) !important;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) button.as-trust-bar {
  display: flex;
  flex: none;
  align-items: center;
  gap: 10px;
  padding: 12px;
  min-height: 48px;
  text-align: left;
  color: var(--text-primary);
  font-size: 14px;
  line-height: 1.5;
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  background: color-mix(in srgb, var(--surface-subtle) 55%, var(--surface-canvas));
  transition: background-color .15s, border-color .15s;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) button.as-trust-bar[aria-expanded='true'] {
  padding-block: 15px;
  color: var(--text-primary);
  background: var(--surface-subtle);
  border-color: var(--brand-tint-border);
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) button.as-trust-bar:focus-visible {
  outline: 2px solid var(--brand-primary);
  outline-offset: 2px;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .as-trust-badge {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  font-size: 12px;
  line-height: 16px;
  font-weight: 500;
  color: var(--text-muted);
  border: 1px solid var(--border-hairline);
  border-radius: 5px;
  background: var(--surface-muted);
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .as-trust-text {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .as-trust-title {
  display: block;
  text-wrap: balance;
  font-weight: 500;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .as-trust-detail {
  display: block;
  margin-top: 3px;
  font-size: 13px;
  font-weight: 400;
  color: var(--text-secondary);
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .as-trust-bar > svg {
  flex: none;
  color: var(--text-muted);
  transition: transform .15s;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .as-trust-bar[aria-expanded='true'] > svg {
  transform: rotate(180deg);
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) > .as-trust-bar,
.fr-drawer[data-testid='context-assistant-drawer'] .fr-overlay-content .as-trust-bar {
  margin: 8px 12px;
  font-size: 12px;
}
@media(max-width: 640px) {
  :is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) button.as-trust-bar {
    display: grid;
    grid-template-columns: auto minmax(0,1fr) auto;
    gap: 7px;
    padding-inline: 9px;
    font-size: 12px;
  }
  :is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .as-trust-text {display: contents;}
  :is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .as-trust-bar > svg {grid-area: 1/3;}
  :is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .as-trust-detail {grid-column: 1/-1; font-size: 12px;}
  :is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .as-trust-badge {font-size: 11px; padding-inline: 5px;}
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .gw-banner {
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

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .gw-banner-left {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-weight: 600;
  min-width: 0;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .gw-banner-btn {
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
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .gw-banner-btn:hover {
  background: var(--warn-bg);
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .as-messages {
  flex: 1;
  overflow-y: auto;
  padding: 18px 20px 22px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  background: var(--surface-canvas);
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .gw-setup-card {
  margin: auto 0;
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-xl);
  background: linear-gradient(180deg, var(--surface-subtle) 0%, var(--surface-canvas) 44%);
  box-shadow: var(--shadow-card);
  overflow: hidden;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .gw-setup-head {
  padding: 18px 20px 14px;
  border-bottom: 1px solid var(--border-subtle);
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .gw-setup-icon {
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

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .gw-setup-title {
  font-size: 15px;
  font-weight: 700;
  color: var(--text-primary);
  line-height: 1.35;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .gw-setup-sub {
  margin-top: 4px;
  font-size: 12.5px;
  color: var(--text-secondary);
  line-height: 1.55;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .gw-steps {
  padding: 14px 20px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .gw-step {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  font-size: 12.5px;
  line-height: 1.48;
  color: var(--text-secondary);
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .gw-step-num {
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

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .gw-step strong {
  color: var(--text-primary);
  font-weight: 600;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .gw-setup-foot {
  padding: 14px 20px 16px;
  background: var(--surface-subtle);
  border-top: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .gw-path-hint {
  font-size: 11.5px;
  color: var(--text-muted);
  text-align: center;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .inline-path {
  display: inline-block;
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--surface-canvas);
  border: 1px solid var(--border-hairline);
  font-size: 11px;
  color: var(--text-primary);
  font-weight: 500;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .msg-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .msg-row.is-user {
  align-items: flex-end;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .msg-meta {
  flex-wrap: wrap;
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .msg-avatar-ai {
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
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .msg-time {
  font-size: 11px;
  font-weight: 400;
  color: var(--text-placeholder);
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .msg-bubble-user {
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

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .msg-card-ai {
  margin-left: 29px;
  padding: 13px 15px;
  border-radius: 4px 12px 12px 12px;
  background: var(--surface-subtle);
  border: 1px solid var(--border-hairline);
  font-size: 13.5px;
  color: var(--text-primary);
  line-height: 1.65;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .msg-card-ai p + p {
  margin-top: 8px;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .source-list {
  margin-top: 10px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .source-pill {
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
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .source-pill:hover {
  background: var(--brand-tint);
  border-color: var(--brand-primary);
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .summary-mini-grid {
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .summary-mini-row {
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
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .summary-tag {
  padding: 1px 6px;
  border-radius: 5px;
  font-size: 10.5px;
  font-weight: 600;
  white-space: nowrap;
  flex-shrink: 0;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .summary-tag.warn {
  background: var(--warn-bg);
  color: var(--warn-text);
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .summary-tag.err {
  background: var(--fasrun-color-danger-bg);
  color: var(--fasrun-color-danger);
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .summary-tag.info {
  background: var(--brand-tint);
  color: var(--brand-primary);
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .confirm-card {
  margin-left: 29px;
  border-radius: 12px;
  border: 1px solid var(--warn-border);
  background: var(--warning-surface);
  overflow: hidden;
  box-shadow: var(--shadow-xs);
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .confirm-card.is-executed {
  border-color: var(--ok-border);
  background: var(--ok-bg);
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .confirm-card.is-cancelled {
  border-color: var(--border-hairline);
  background: var(--surface-subtle);
  opacity: 0.85;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .confirm-head {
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
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .confirm-card.is-executed .confirm-head {
  border-bottom-color: var(--ok-border);
  color: var(--ok-text);
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .confirm-card.is-cancelled .confirm-head {
  border-bottom-color: var(--border-subtle);
  color: var(--text-muted);
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .confirm-body {
  padding: 12px 14px;
  font-size: 12.5px;
  color: var(--text-primary);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .confirm-kv {
  display: grid;
  grid-template-columns: 76px 1fr;
  gap: 8px;
  font-size: 12.5px;
  line-height: 1.48;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .confirm-k {
  color: var(--text-muted);
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .confirm-v {
  color: var(--text-primary);
  font-weight: 500;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .audit-chip {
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

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .confirm-actions {
  padding: 9px 13px 11px;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  border-top: 1px solid var(--warn-border);
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .as-composer-wrap {
  padding: 10px 18px 14px;
  border-top: 1px solid var(--border-hairline);
  background: var(--surface-canvas);
  flex-shrink: 0;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .quick-prompts {
  display: flex;
  align-items: center;
  gap: 6px;
  overflow-x: auto;
  padding-bottom: 10px;
  scrollbar-width: none;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .quick-prompts::-webkit-scrollbar {
  display: none;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .prompt-chip {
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
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .prompt-chip:hover:not(:disabled) {
  background: var(--brand-tint);
  border-color: var(--brand-tint-border);
  color: var(--brand-primary);
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .composer-box {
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
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .composer-box.is-disabled {
  background: var(--surface-subtle);
  border-style: dashed;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .composer-box:not(.is-disabled):focus-within {
  border-color: var(--brand-primary);
  box-shadow: 0 0 0 3px var(--brand-ring);
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .composer-input {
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
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .composer-input::placeholder {
  color: var(--text-placeholder);
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .composer-input:disabled {
  cursor: not-allowed;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .composer-foot-hint {
  margin-top: 7px;
  padding: 0 2px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  color: var(--text-placeholder);
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .gw-setup-card,
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .msg-row {
  flex-shrink: 0;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .composer-input {
  font-family: inherit;
  min-width: 0;
  padding: 2px 6px 2px 0;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .as-messages {
  min-height: 0;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .as-composer-wrap {
  min-width: 0;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .source-pill {
  height: auto;
  min-height: 24px;
  max-width: 100%;
  text-align: left;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .summary-mini-row {
  margin-top: 6px;
  flex-wrap: wrap;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .summary-tag {
  max-width: 100%;
  white-space: normal;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .as-history {
  display: grid;
  gap: 10px;
  font-size: 13px;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .as-history button {
  height: auto;
  min-height: 36px;
  white-space: normal;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .gw-setup-foot button {
  width: 100%;
}
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .as-context-pill {
  max-width: 110px;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .composer-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

/* Model Selector Dropdown */

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .model-selector-anchor {
  position: relative;
  display: inline-flex;
  align-items: center;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .model-trigger {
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

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .model-trigger:hover:not(:disabled) {
  border-color: var(--brand-tint-border);
  background: var(--brand-tint-subtle);
  color: var(--brand-primary);
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .model-trigger.is-open {
  border-color: var(--brand-primary);
  background: var(--brand-tint);
  color: var(--brand-primary);
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .model-trigger-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .model-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ok-icon);
  flex-shrink: 0;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .model-dot.is-off {
  background: var(--warn-icon);
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .model-popover {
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

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .model-popover-head {
  padding: 6px 10px 5px;
  font-size: 11px;
  font-weight: 600;
  color: var(--text-placeholder);
  display: flex;
  align-items: center;
  justify-content: space-between;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .model-option {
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

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .model-option:hover {
  background: var(--surface-muted);
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .model-option.is-selected {
  background: var(--brand-tint-subtle);
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .model-opt-main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .model-opt-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-primary);
  display: flex;
  align-items: center;
  gap: 6px;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .model-option.is-selected .model-opt-title {
  color: var(--brand-primary);
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .model-opt-badge {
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

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .model-option.is-selected .model-opt-badge {
  background: var(--brand-tint);
  color: var(--brand-primary);
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .model-opt-sub {
  font-size: 11.5px;
  color: var(--text-muted);
  line-height: 1.35;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .model-opt-check {
  color: var(--brand-primary);
  margin-top: 2px;
  flex-shrink: 0;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .msg-model-tag {
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--surface-muted);
  color: var(--text-muted);
  font-size: 10.5px;
  font-weight: 500;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .model-selector-anchor {
  min-width: 0;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .model-trigger {
  min-width: 0;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .model-trigger svg {
  flex: none;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .model-popover-head button {
  color: var(--brand-primary);
  font-weight: 600;
  font-size: 11px;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .channel-help {
  font-size: 12px;
  color: var(--text-secondary);
  padding: 6px 10px;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .composer-input.is-scrollable {
  overflow-y: auto;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .composer-toolbar [data-testid='assistant-send-btn'] {
  flex: none;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .drawer-resizer {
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

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .drawer-resizer::after {
  content: '';
  height: 44px;
  width: 2px;
  border-radius: var(--radius-pill);
  transition:
    background-color 140ms ease,
    height 140ms ease;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .drawer-resizer:hover::after,
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .drawer-resizer.is-resizing::after,
:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .drawer-resizer:focus-visible::after {
  background: var(--brand-primary);
  height: 76px;
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .icon-btn.as-wide[aria-pressed='true'] {
  background: var(--brand-tint);
  color: var(--brand-primary);
}

:is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main):has(.drawer-resizer.is-resizing) {
  transition: none;
  user-select: none;
}
@media (prefers-reduced-motion: reduce) {
  :is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main),
  :is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) * {
    animation: none;
    transition: none;
  }
}
@media (max-width: 900px) {
  :is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) {
    width: 100vw;
    border-left: 0;
  }
}
@media (max-height: 520px) {
  :is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) > .fr-overlay-content {
    overflow: auto;
  }
  :is(.fr-drawer[data-testid='context-assistant-drawer'],.agent-main) .as-messages {
    min-height: 180px;
  }
}

.as-host,.as-attachments{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12px}
.as-host{padding:10px 18px;background:var(--surface-subtle);border-bottom:1px solid var(--border-hairline)}
.as-host strong{flex:1}
.as-host button,.as-text-btn,.as-attachments button,.as-picker button{color:var(--fasrun-color-accent);font:inherit;cursor:pointer;border:none;background:transparent}
.as-block{border:1px solid currentColor;background:var(--fasrun-color-danger-bg);color:var(--fasrun-color-danger);padding:10px;border-radius:8px}
.as-tag,.as-attachments button{font-size:12px;background:var(--fasrun-bg-subtle);border:1px solid var(--fasrun-color-border);border-radius:9px;padding:4px 8px;overflow-wrap:anywhere}
.as-attachments{margin-bottom:8px}
.as-trace{color:var(--text-secondary);font-size:12px}
.as-trace summary{cursor:pointer}
.as-composer-wrap{position:relative}
.as-picker{position:absolute;bottom:94%;left:12px;right:12px;max-height:min(300px,38vh);overflow:auto;padding:12px;box-shadow:var(--shadow-card);border-radius:12px;background:var(--surface-canvas);border:1px solid var(--border-hairline);z-index:4}
.as-picker button[aria-pressed]{display:block;width:100%;text-align:left;padding:8px;border-radius:6px}
.as-picker button:is(:hover,[aria-pressed=true]){background:var(--brand-tint)}
.as-options{display:grid;gap:8px;min-width:0;border:1px solid var(--border-hairline);border-radius:10px}
.as-options p{margin:0}
.as-options input{margin-right:6px}
.as-picker textarea,.as-options textarea,.confirm-card select{display:block;background:var(--surface-canvas);color:var(--text-primary);max-width:100%;padding:8px;border:1px solid var(--fasrun-border-control);border-radius:8px}
.as-picker textarea,.as-options textarea{width:100%;min-height:72px}
:is(.fr-drawer,.agent-main) .confirm-card[data-proposal=true]{--warn-text:var(--fasrun-color-accent);border-color:color-mix(in srgb,var(--brand-primary),rebeccapurple);background:color-mix(in srgb,rebeccapurple 8%,var(--surface-canvas))}
:is(.fr-drawer,.agent-main) .composer-toolbar{flex-wrap:wrap}
`;
