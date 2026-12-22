// Scoped to the standalone loopback setup document.
export const styles = `
:root {
  --brand-primary: #1b56c6;
  --brand-primary-hover: #1647a5;
  --brand-primary-active: #123b8a;
  --brand-tint: #eef4ff;
  --brand-tint-border: #c7d9fa;
  --brand-ring: rgba(27, 86, 198, 0.16);
  --surface-studio: #f7f7f8;
  --surface-canvas: #ffffff;
  --surface-subtle: #f8fafc;
  --surface-muted: #f1f5f9;
  --text-primary: #0f172a;
  --text-secondary: #475569;
  --text-muted: #64748b;
  --text-placeholder: #94a3b8;
  --border-hairline: #e2e8f0;
  --border-subtle: #edf2f7;
  --border-hover: #cbd5e1;
  --shadow-card: 0 1px 2px rgba(15, 23, 42, 0.04), 0 6px 16px -4px rgba(15, 23, 42, 0.06);
  --shadow-floating: 0 4px 12px rgba(15, 23, 42, 0.08), 0 16px 32px -8px rgba(15, 23, 42, 0.14);
  --shadow-btn-primary: 0 1px 2px rgba(27, 86, 198, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.16);
  --warn-bg: #fffbeb;
  --warn-border: #fde68a;
  --warn-text: #92400e;
  --warn-icon: #d97706;
  --ok-bg: #f0fdf4;
  --ok-border: #bbf7d0;
  --ok-text: #166534;
  --ok-icon: #16a34a;
  --err-bg: #fef2f2;
  --err-border: #fecaca;
  --err-text: #991b1b;
  --err-icon: #dc2626;
  --font-sans:
    -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei',
    'Segoe UI', sans-serif;
  --font-mono: 'SF Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  --radius-lg: 12px;
  --radius-md: 10px;
  --radius-sm: 8px;
  --radius-pill: 9999px;
}
*,
*::before,
*::after {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}
html {
  /* Keep the same form width when a longer step needs the scrollbar. */
  overflow-y: scroll;
  scroll-padding-top: 164px;
}
html,
body {
  min-height: 100%;
  font-family: var(--font-sans);
  color: var(--text-primary);
  background: var(--surface-canvas);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  line-height: 1.5;
}
::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
::-webkit-scrollbar-track {
  background: transparent;
}
::-webkit-scrollbar-thumb {
  background: rgba(148, 163, 184, 0.35);
  border-radius: 9999px;
}
button,
input,
select {
  font-family: inherit;
  font-size: inherit;
  color: inherit;
}
button {
  cursor: pointer;
  border: none;
  background: none;
}
button:disabled {
  cursor: not-allowed;
}
a {
  color: var(--brand-primary);
  text-decoration: none;
}
.mono {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
}
.tabular {
  font-variant-numeric: tabular-nums;
}
.split-shell {
  height: 100vh;
  height: 100dvh;
  display: grid;
  grid-template-rows: minmax(0, 1fr);
  grid-template-columns: clamp(420px, 44%, 620px) 1fr;
  background: var(--surface-canvas);
  align-items: start;
}
.studio-panel {
  position: sticky;
  top: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  background-color: var(--surface-studio);
  background-image:
    radial-gradient(ellipse 80% 45% at 50% 0%, rgba(255, 255, 255, 0.95) 0%, rgba(255, 255, 255, 0) 68%),
    radial-gradient(ellipse 75% 45% at 15% 10%, rgba(27, 86, 198, 0.055) 0%, rgba(27, 86, 198, 0) 70%),
    radial-gradient(ellipse 72% 48% at 50% 54%, rgba(255, 255, 255, 0.92) 0%, rgba(255, 255, 255, 0) 74%);
  border-right: 1px solid #e5e7eb;
  overflow: hidden;
  user-select: none;
}
.brand-bar {
  position: relative;
  z-index: 2;
  padding: 28px 32px 0;
  display: flex;
  align-items: center;
  gap: 10px;
}
.brand-en {
  font-size: 16.5px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--text-primary);
}
.brand-team-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  background: var(--brand-tint);
  border: 1px solid var(--brand-tint-border);
  color: var(--brand-primary);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.01em;
}
.hardware-stage {
  position: relative;
  z-index: 2;
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 10px 14px;
  perspective: 1200px;
}
.hardware-rig {
  position: relative;
  width: 94%;
  max-width: 660px;
  transform-style: preserve-3d;
  transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
  will-change: transform;
}
.hardware-svg {
  display: block;
  width: 100%;
  height: auto;
  overflow: visible;
  filter: drop-shadow(0 30px 42px rgba(15, 23, 42, 0.12)) drop-shadow(0 8px 16px rgba(15, 23, 42, 0.06));
}
@keyframes ledBreathe {
  0%,
  100% {
    opacity: 0.45;
  }
  50% {
    opacity: 1;
  }
}
@keyframes ledAlertPulse {
  0%,
  100% {
    opacity: 0.22;
  }
  50% {
    opacity: 1;
  }
}
@keyframes driveBlink {
  0%,
  100% {
    opacity: 0.3;
  }
  45% {
    opacity: 1;
  }
  65% {
    opacity: 0.5;
  }
}
.srv-led-bar,
.srv-led-glow,
.srv-f-accent {
  transition:
    fill 260ms ease,
    opacity 260ms ease;
}
.srv-led-glow {
  animation: ledBreathe 2.6s ease-in-out infinite;
}
.srv-led-glow.is-warn {
  animation: ledBreathe 1.4s ease-in-out infinite;
}
.srv-led-glow.is-err {
  animation: ledAlertPulse 0.72s ease-in-out infinite;
}
.srv-led-glow.is-loading {
  animation: ledAlertPulse 0.6s ease-in-out infinite;
}
.srv-drive-led-1 {
  animation: driveBlink 2.4s ease-in-out infinite 0s;
}
.srv-drive-led-2 {
  animation: driveBlink 3.1s ease-in-out infinite 0.5s;
}
.srv-drive-led-3 {
  animation: driveBlink 1.9s ease-in-out infinite 0.9s;
}
.srv-drive-led-4 {
  animation: driveBlink 2.8s ease-in-out infinite 0.3s;
}
.srv-drive-led-5 {
  animation: driveBlink 2.2s ease-in-out infinite 1.2s;
}
.srv-drive-led-6 {
  animation: driveBlink 3.4s ease-in-out infinite 0.7s;
}
.srv-drive-led-7 {
  animation: driveBlink 2.6s ease-in-out infinite 1.5s;
}
.srv-drive-led-8 {
  animation: driveBlink 2.9s ease-in-out infinite 0.2s;
}
@media (prefers-reduced-motion: reduce) {
  .hardware-rig {
    transition: none;
    transform: none !important;
  }
  .srv-led-glow,
  [class*='srv-drive-led-'] {
    animation: none !important;
  }
}
.setup-guide {
  position: relative;
  z-index: 2;
  margin: 0 32px 26px;
}
.setup-guide summary {
  display: none;
}
.setup-guide ol {
  display: grid;
  gap: 7px;
  list-style: none;
}
.guide-step {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 13px;
  min-height: 41px;
  background: rgba(255, 255, 255, 0.45);
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  color: var(--text-muted);
  font-size: 13px;
}
.guide-step strong {
  font-weight: 400;
}
.guide-marker {
  flex: none;
  display: grid;
  place-items: center;
  width: 19px;
  height: 19px;
  border-radius: 50%;
  border: 1px solid var(--border-hover);
  font-size: 11px;
  font-weight: 500;
}
.guide-step[aria-current] {
  background: var(--surface-canvas);
  border-color: var(--border-hairline);
  box-shadow: var(--shadow-card);
  color: var(--text-primary);
}
.guide-step[aria-current] strong {
  font-weight: 600;
}
.guide-step.is-current .guide-marker {
  border: none;
}
.guide-step.is-current .guide-marker::before {
  content: '';
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--brand-primary);
  box-shadow: 0 0 0 3px rgba(27, 86, 198, 0.28);
}
.guide-step.is-complete .guide-marker {
  background: var(--brand-tint);
  border-color: var(--brand-tint-border);
  color: var(--brand-primary);
}
@media (min-width: 961px) {
  .studio-panel {
    overflow-y: auto;
  }
  .hardware-rig {
    max-width: clamp(240px, 200vh - 700px, 660px);
  }
}
.wizard-panel {
  --panel-inset: 36px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  background: var(--surface-canvas);
  height: 100%;
  min-height: 0;
}
.wizard-header,
.wizard-footer {
  flex: none;
}
.wizard-header {
  z-index: 2;
  padding: 24px var(--panel-inset) 16px;
  background: var(--surface-canvas);
}
.wizard-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.topbar-meta-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 4px 11px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  border: 1px solid var(--border-hairline);
  font-size: 12px;
  color: var(--text-secondary);
}
.topbar-meta-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--brand-primary);
}
.lang-switch {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 3px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  border: 1px solid var(--border-hairline);
  flex-shrink: 0;
}
.lang-btn {
  padding: 4px 12px;
  border-radius: var(--radius-pill);
  font-size: 12.5px;
  font-weight: 500;
  color: var(--text-muted);
  border: 1px solid transparent;
  transition: all 140ms ease;
}
.lang-btn:hover {
  color: var(--text-primary);
}
.lang-btn.is-active {
  background: var(--brand-tint);
  border-color: var(--brand-tint-border);
  color: var(--brand-primary);
  font-weight: 600;
}
.wizard-center {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  display: flex;
  flex-direction: column;
  padding: 16px var(--panel-inset) 32px;
}
.wizard-slot {
  /* Auto margins center short forms and collapse when the form needs to scroll. */
  flex: none;
  width: 100%;
  max-width: 528px;
  margin: auto;
}
.wizard-stepper {
  width: 100%;
  max-width: 528px;
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 10px;
  margin: 48px auto 0;
}
.stepper-item {
  display: flex;
  flex-direction: column;
  gap: 8px;
  text-align: left;
  padding: 0;
  transition: opacity 150ms ease;
}
.stepper-item:disabled {
  cursor: default;
}
.stepper-bar {
  width: 100%;
  height: 3px;
  border-radius: var(--radius-pill);
  background: var(--border-hairline);
  overflow: hidden;
  position: relative;
  transition: background-color 200ms ease;
}
.stepper-item.is-done .stepper-bar {
  background: rgba(27, 86, 198, 0.42);
}
.stepper-item.is-active .stepper-bar {
  background: var(--brand-primary);
}
.stepper-item.is-done-all .stepper-bar {
  background: var(--ok-icon);
}
.stepper-label-row {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--text-placeholder);
  line-height: 1.25;
  white-space: nowrap;
}
.stepper-num {
  min-width: 11px;
  min-height: 14px;
  font-size: 11.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.stepper-item.is-done .stepper-label-row {
  color: var(--text-secondary);
}
.stepper-item.is-done:not(:disabled):hover .stepper-label-row {
  color: var(--brand-primary);
}
.stepper-item.is-active .stepper-label-row {
  color: var(--brand-primary);
  font-weight: 600;
}
.stepper-item.is-done-all .stepper-label-row {
  color: var(--ok-text);
  font-weight: 600;
}
.view-animate {
  animation: viewIn 220ms cubic-bezier(0.16, 1, 0.3, 1);
}
@keyframes viewIn {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
.spin {
  animation: spin 0.75s linear infinite;
}
.wizard-footer {
  padding: 18px 36px 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-size: 12px;
  color: var(--text-muted);
  border-top: 1px solid var(--border-subtle);
}
.footer-countdown-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  border: 1px solid var(--border-hairline);
  color: var(--text-secondary);
  font-size: 11.5px;
  font-weight: 500;
}
.footer-countdown-pill.is-warn {
  background: var(--warn-bg);
  border-color: var(--warn-border);
  color: var(--warn-text);
}
.view-header {
  margin-bottom: 22px;
}
.view-title {
  font-size: 22px;
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--text-primary);
  line-height: 1.32;
}
.view-subtitle {
  margin-top: 8px;
  font-size: 14px;
  color: var(--text-secondary);
  line-height: 1.62;
}
.status-badge-circle {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 14px;
}
.status-badge-circle.ok {
  background: var(--ok-bg);
  border: 1px solid var(--ok-border);
  color: var(--ok-icon);
  border-radius: 50%;
}
.section-block {
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-lg);
  background: var(--surface-subtle);
  padding: 16px 18px;
  margin-bottom: 18px;
}
.section-block-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 6px;
}
.section-block-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
}
.section-block-desc {
  font-size: 13px;
  color: var(--text-secondary);
  line-height: 1.55;
  margin-bottom: 14px;
}
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 42px;
  padding: 0 18px;
  border-radius: var(--radius-md);
  font-size: 14px;
  font-weight: 500;
  transition:
    background-color 140ms ease,
    border-color 140ms ease,
    box-shadow 140ms ease,
    transform 90ms ease,
    color 140ms ease;
  user-select: none;
  white-space: nowrap;
}
.btn:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3px var(--brand-ring);
}
.btn-full {
  width: 100%;
}
.btn-sm {
  height: 34px;
  padding: 0 12px;
  font-size: 12.5px;
  border-radius: var(--radius-sm);
}
.btn-primary {
  background: var(--brand-primary);
  color: #ffffff;
  box-shadow: var(--shadow-btn-primary);
}
.btn-primary:hover:not(:disabled) {
  background: var(--brand-primary-hover);
  box-shadow: 0 4px 12px rgba(27, 86, 198, 0.24);
  transform: translateY(-0.5px);
}
.btn-primary:active:not(:disabled) {
  background: var(--brand-primary-active);
  transform: translateY(0);
}
.btn-primary:disabled {
  opacity: 0.6;
}
.btn-tint {
  background: var(--brand-tint);
  color: var(--brand-primary);
  border: 1px solid var(--brand-tint-border);
}
.btn-tint:hover:not(:disabled) {
  background: #e2ecff;
  border-color: #a8c5f8;
}
.btn-tint:disabled {
  opacity: 0.55;
}
.btn-secondary {
  background: var(--surface-canvas);
  color: var(--text-primary);
  border: 1px solid var(--border-hairline);
}
.btn-secondary:hover:not(:disabled) {
  background: var(--surface-muted);
  border-color: var(--border-hover);
}
.btn-secondary:disabled {
  opacity: 0.55;
}
.btn-link {
  height: auto;
  padding: 2px 4px;
  color: var(--brand-primary);
  font-size: 13px;
  font-weight: 500;
  gap: 5px;
}
.btn-link:hover:not(:disabled) {
  color: var(--brand-primary-hover);
  text-decoration: underline;
}
.step-actions {
  margin-top: 22px;
  padding-top: 18px;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.step-actions.is-single {
  border-top: none;
  padding-top: 0;
  justify-content: flex-start;
}
.field-group {
  margin-bottom: 14px;
}
.field-group:last-child {
  margin-bottom: 0;
}
.field-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
}
.field-label {
  display: block;
  font-size: 13px;
  font-weight: 500;
  color: var(--text-primary);
  margin-bottom: 6px;
}
.field-label-row .field-label {
  margin-bottom: 0;
}
.field-role-tag {
  font-size: 11px;
  font-weight: 500;
  padding: 1px 7px;
  border-radius: var(--radius-pill);
  background: var(--surface-canvas);
  border: 1px solid var(--border-hairline);
  color: var(--text-muted);
}
.input-wrap {
  position: relative;
  display: flex;
  align-items: center;
}
.field-input,
.field-select {
  width: 100%;
  height: 42px;
  padding: 0 13px;
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-md);
  background: var(--surface-canvas);
  color: var(--text-primary);
  font-size: 14px;
  transition:
    border-color 140ms ease,
    box-shadow 140ms ease;
}
.field-input.has-suffix {
  padding-right: 42px;
}
.field-input::placeholder {
  color: var(--text-placeholder);
}
.field-input:hover:not(:disabled),
.field-select:hover:not(:disabled) {
  border-color: var(--border-hover);
}
.field-input:focus,
.field-select:focus {
  outline: none;
  border-color: var(--brand-primary);
  box-shadow: 0 0 0 3px var(--brand-ring);
}
.field-input[aria-invalid="true"] {
  border-color: var(--err-icon);
  background: var(--err-bg);
}
.field-input[name="appId"] {
  font-family: var(--font-mono);
}

#secret[data-masked]:has(+ button:disabled)::placeholder {
  color: var(--text-primary);
  letter-spacing: 2px;
}
.input-suffix-btn:disabled {
  cursor: default;
}
.input-suffix-btn {
  position: absolute;
  right: 6px;
  width: 30px;
  height: 30px;
  border-radius: 7px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-muted);
  transition:
    background-color 120ms ease,
    color 120ms ease;
}
.input-suffix-btn:hover {
  background: var(--surface-muted);
  color: var(--text-primary);
}
.form-grid-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px 14px;
}
.hint-muted {
  margin-top: 7px;
  font-size: 12.5px;
  color: var(--text-muted);
  line-height: 1.55;
}
.inline-helper-row {
  margin-top: 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--text-muted);
}
.micro-chip-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: var(--radius-pill);
  background: var(--brand-tint);
  border: 1px solid var(--brand-tint-border);
  color: var(--brand-primary);
  font-size: 11.5px;
  font-weight: 500;
  transition: all 120ms ease;
}
.micro-chip-btn:hover {
  background: #dfebff;
}
.inline-path-pill {
  display: inline-block;
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--surface-muted);
  border: 1px solid var(--border-hairline);
  color: var(--text-primary);
  font-size: 12px;
  font-weight: 500;
}
.alert {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 11px 13px;
  border-radius: var(--radius-md);
  font-size: 12.5px;
  line-height: 1.55;
  border: 1px solid transparent;
}
.alert-icon {
  flex-shrink: 0;
  margin-top: 1px;
  display: flex;
}
.alert-info {
  background: var(--brand-tint);
  border-color: var(--brand-tint-border);
  color: #1e3a8a;
}
.alert-info .alert-icon {
  color: var(--brand-primary);
}
.alert-warning {
  background: var(--warn-bg);
  border-color: var(--warn-border);
  color: var(--warn-text);
}
.alert-warning .alert-icon {
  color: var(--warn-icon);
}
.alert-error {
  background: var(--err-bg);
  border-color: var(--err-border);
  color: var(--err-text);
}
.alert-error .alert-icon {
  color: var(--err-icon);
}
.alert-ok {
  background: var(--ok-bg);
  border-color: var(--ok-border);
  color: var(--ok-text);
}
.alert-ok .alert-icon {
  color: var(--ok-icon);
}
.disclosure-wrap {
  margin-top: 12px;
}
.disclosure-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 8px 5px 2px;
  border-radius: var(--radius-sm);
  font-size: 13px;
  font-weight: 500;
  color: var(--text-primary);
  transition: color 140ms ease;
}
.disclosure-trigger:hover {
  color: var(--brand-primary);
}
.disclosure-chevron {
  display: inline-flex;
  color: var(--text-muted);
  transition: transform 180ms ease;
}
.disclosure-trigger.is-open .disclosure-chevron {
  transform: rotate(90deg);
  color: var(--brand-primary);
}
.disclosure-panel {
  margin-top: 10px;
  padding: 14px 16px;
  border-radius: var(--radius-md);
  background: var(--surface-subtle);
  border: 1px solid var(--border-hairline);
  animation: viewIn 160ms ease;
}
.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 10px;
  margin-top: 10px;
  border-top: 1px solid var(--border-subtle);
}
.switch-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--text-primary);
}
.switch-sub {
  font-size: 12px;
  color: var(--text-muted);
}
.toggle-pill {
  width: 38px;
  height: 22px;
  border-radius: var(--radius-pill);
  background: #cbd5e1;
  padding: 2px;
  display: inline-flex;
  align-items: center;
  transition: background-color 160ms ease;
  flex-shrink: 0;
}
.toggle-pill.is-on {
  background: var(--brand-primary);
}
.toggle-knob {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.2);
  transition: transform 160ms ease;
}
.toggle-pill.is-on .toggle-knob {
  transform: translateX(16px);
}
.provider-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-bottom: 14px;
}
.provider-card {
  height: 46px;
  padding: 0 14px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-hairline);
  background: var(--surface-canvas);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  font-size: 14px;
  font-weight: 500;
  color: var(--text-secondary);
  transition: all 150ms ease;
}
.provider-card:hover:not(:disabled) {
  border-color: var(--border-hover);
  color: var(--text-primary);
}
.provider-card.is-selected {
  background: var(--brand-tint);
  border-color: var(--brand-primary);
  color: var(--brand-primary);
  font-weight: 600;
  box-shadow: 0 0 0 1px rgba(27, 86, 198, 0.12);
}
.guide-link-line {
  font-size: 13px;
  color: var(--text-secondary);
  line-height: 1.55;
  margin-bottom: 6px;
}
.ext-link {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  color: var(--brand-primary);
  font-weight: 500;
  border-bottom: 1px solid rgba(27, 86, 198, 0.35);
  transition: border-color 140ms ease;
}
.ext-link:hover {
  border-bottom-color: var(--brand-primary);
}
.copy-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 10px 9px 13px;
  border-radius: var(--radius-sm);
  background: var(--surface-canvas);
  border: 1px solid var(--border-hairline);
}
.copy-box-val {
  font-size: 12.5px;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}
.terminal-line {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: start;
  gap: 7px;
  padding: 10px 10px 10px 14px;
  margin-top: 8px;
  border-radius: var(--radius-sm);
  background: #0f172a;
  color: #6ee7b7;
  font: 600 13px/20px var(--font-mono);
}
.terminal-line > span {
  padding-top: 5px;
  user-select: none;
}
.terminal-line .copy-box-val {
  min-width: 0;
  padding: 5px 0;
  color: #e2e8f0;
  font: 400 12px/20px var(--font-mono);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  user-select: all;
}
.terminal-line .copy-btn {
  position: relative;
  justify-content: center;
  width: 30px;
  height: 30px;
  padding: 0;
  color: #cbd5e1;
  border-color: transparent;
  background: transparent;
}
.terminal-line .copy-btn:hover,
.terminal-line .copy-btn:focus-visible {
  color: white;
  background: #334155;
  outline-color: #93c5fd;
}
.terminal-line .is-copied {
  color: #6ee7b7;
}
.terminal-line svg {
  width: 15px;
  height: 15px;
}
.terminal-line .is-copied svg:first-child,
.terminal-line button:not(.is-copied) svg:nth-child(2) {
  display: none;
}
.terminal-line button:not(.copy-failed) .visually-hidden {
  position: absolute;
  clip-path: inset(50%);
  width: 1px;
  height: 1px;
  overflow: hidden;
}
.terminal-line .copy-failed span {
  position: absolute;
  right: 0;
  bottom: 100%;
  background: #334155;
  border-radius: 4px;
  padding: 4px 8px;
  white-space: nowrap;
}
.copy-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border-radius: 6px;
  background: var(--surface-subtle);
  border: 1px solid var(--border-hairline);
  font-size: 12px;
  font-weight: 500;
  color: var(--text-primary);
  flex-shrink: 0;
  transition: all 140ms ease;
}
.copy-btn:hover {
  border-color: var(--brand-tint-border);
  background: var(--brand-tint);
  color: var(--brand-primary);
}
.copy-btn.is-copied {
  border-color: var(--ok-border);
  background: var(--ok-bg);
  color: var(--ok-text);
}
.mapping-card {
  margin-top: 14px;
  border: 1px solid var(--ok-border);
  border-radius: var(--radius-lg);
  background: var(--surface-canvas);
  overflow: hidden;
  animation: viewIn 200ms ease;
}
.mapping-head {
  padding: 10px 14px;
  background: var(--ok-bg);
  border-bottom: 1px solid var(--ok-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ok-text);
}
.mapping-title {
  display: flex;
  align-items: center;
  gap: 6px;
}
.mapping-title svg {
  flex: none;
}
.mapping-count {
  white-space: nowrap;
}
.mapping-arrow {
  display: flex;
  justify-content: center;
  color: var(--text-placeholder);
}
.mapping-body {
  padding: 10px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.mapping-row {
  display: grid;
  grid-template-columns: 1fr 18px 1.25fr;
  align-items: center;
  gap: 8px;
}
.mapping-account {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.mapping-account-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mapping-account-role {
  font-size: 11.5px;
  color: var(--text-muted);
}
.mapping-select {
  height: 34px;
  padding: 0 10px;
  font-size: 12.5px;
  border-radius: var(--radius-sm);
}
.summary-stack {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-bottom: 16px;
}
.summary-card {
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-lg);
  background: var(--surface-subtle);
  padding: 14px 16px;
}
.summary-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}
.summary-card-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
  display: inline-flex;
  align-items: center;
  gap: 7px;
}
.summary-edit-btn {
  font-size: 12px;
  font-weight: 500;
  color: var(--brand-primary);
  padding: 2px 6px;
  border-radius: 6px;
}
.summary-edit-btn:hover {
  background: var(--brand-tint);
}
.summary-kv-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.summary-kv {
  display: grid;
  grid-template-columns: 96px 1fr;
  gap: 10px;
  font-size: 13px;
  align-items: center;
}
.summary-k {
  color: var(--text-muted);
}
.summary-v {
  color: var(--text-primary);
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.account-review-list {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--border-hairline);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.account-review-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  border-radius: var(--radius-sm);
  background: var(--surface-canvas);
  border: 1px solid var(--border-subtle);
  font-size: 12.5px;
}
.account-review-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.role-pill {
  font-size: 11px;
  font-weight: 500;
  padding: 1px 7px;
  border-radius: 5px;
  background: var(--surface-muted);
  color: var(--text-secondary);
  white-space: nowrap;
}
.bind-badge {
  font-size: 11.5px;
  font-weight: 500;
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  white-space: nowrap;
}
.bind-badge.is-bound {
  background: var(--ok-bg);
  color: var(--ok-text);
}
.bind-badge.is-pending {
  background: var(--surface-muted);
  color: var(--text-muted);
}
.provision-box {
  border: 1px solid var(--brand-tint-border);
  border-radius: var(--radius-lg);
  background: var(--brand-tint);
  padding: 16px 18px;
  margin-bottom: 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.provision-row {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
  color: var(--text-secondary);
}
.provision-row.is-active {
  color: var(--brand-primary);
  font-weight: 600;
}
.provision-row.is-done {
  color: var(--ok-text);
}
.vault-card {
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-lg);
  background: var(--surface-subtle);
  padding: 16px 18px;
  margin-bottom: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.vault-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.vault-title {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--text-primary);
  display: inline-flex;
  align-items: center;
  gap: 7px;
}
.vault-once-tag {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  background: var(--warn-bg);
  border: 1px solid var(--warn-border);
  color: var(--warn-text);
}
.vault-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.vault-item {
  background: var(--surface-canvas);
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-sm);
  padding: 10px 12px;
}
.vault-item-label {
  font-size: 11.5px;
  color: var(--text-muted);
  margin-bottom: 4px;
}
.vault-item-val {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--text-primary);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.ready-metrics {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  margin-bottom: 16px;
}
.ready-metric {
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-md);
  background: var(--surface-canvas);
  padding: 11px 12px;
}
.ready-metric-k {
  font-size: 11.5px;
  color: var(--text-muted);
}
.ready-metric-v {
  margin-top: 3px;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
@media (max-width: 960px) {
  .split-shell {
    grid-template-columns: 1fr;
    grid-template-rows: auto minmax(0, 1fr);
  }
  .studio-panel {
    position: relative;
    height: auto;
    max-height: 40dvh;
    overflow-y: auto;
    border-right: none;
    border-bottom: 1px solid var(--border-hairline);
  }
  .brand-bar {
    padding: 24px 24px 0;
  }
  .hardware-stage {
    padding: 12px 16px 6px;
  }
  .hardware-rig {
    width: 96%;
    max-width: min(500px, 30dvh);
  }
  .setup-guide {
    margin: 0 24px 22px;
  }
  .setup-guide summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 14px;
    background: var(--surface-canvas);
    border-radius: var(--radius-md);
    color: var(--brand-primary);
    font-size: 13px;
    font-weight: 600;
  }
  .setup-guide[open] summary {
    margin-bottom: 8px;
  }
  .setup-guide summary svg {
    flex-shrink: 0;
  }
  .setup-guide[open] summary svg {
    transform: rotate(90deg);
  }
  .wizard-panel {
    --panel-inset: 24px;
  }
  .wizard-header {
    padding-block: 20px 12px;
  }
  .wizard-center {
    padding-block: 12px 36px;
  }
  .wizard-footer {
    padding: 16px 24px 76px;
  }
  .wizard-stepper {
    gap: 6px;
    margin-top: 24px;
  }
  .stepper-label-row {
    font-size: 11.5px;
  }
  .form-grid-2,
  .vault-grid,
  .ready-metrics {
    grid-template-columns: 1fr;
  }
  .mapping-row {
    grid-template-columns: 1fr;
    gap: 4px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--border-subtle);
  }
  .mapping-arrow {
    display: none;
  }
}

/* Streaming preparation, form adaptations and the workbench brand */
.boot {
  position: fixed;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 12px;
  background:
    radial-gradient(ellipse 32% 38% at 90% 10%, #c6dbff, transparent),
    radial-gradient(ellipse 42% 45% at 9% 98%, #cceef9, transparent),
    linear-gradient(135deg, #f2f7ff, #e6f1ff 53%, #f0f8ff);
  color: var(--text-muted);
  font-size: 12px;
}
.boot svg {
  height: 56px;
  width: 56px;
  filter: drop-shadow(0 5px 8px #1b56c62b);
}
.boot strong {
  font-size: 19px;
  letter-spacing: -0.5px;
  color: var(--text-primary);
}
.boot progress {
  appearance: none;
  display: block;
  width: 120px;
  height: 3px;
  background: #d5e1f0;
  border: none;
  border-radius: 5px;
  margin-top: 20px;
  overflow: hidden;
  accent-color: var(--brand-primary);
}
progress::-webkit-progress-bar {
  background: #d5e1f0;
}
progress::-webkit-progress-value {
  background: var(--brand-primary);
}
.boot:has(~ .boot) {
  display: none;
}
/* Keep the actual ready frame visible even if all imports finish before the first paint. */
.boot:has(+ .split-shell) {
  z-index: 3;
  visibility: hidden;
  animation: dismiss-ready 180ms ease-out 800ms backwards;
}
@keyframes dismiss-ready {
  from {
    visibility: visible;
    opacity: 1;
  }
  to {
    visibility: hidden;
    opacity: 0;
  }
}
.brand-bar {
  gap: 8px;
  padding-bottom: 2px;
}
.brand-bar > svg {
  filter: drop-shadow(0 1px 2px #1b56c639);
}
#srv-led-bar {
  fill: var(--led);
}
#srv-led-glow {
  fill: var(--led);
  fill-opacity: 0.36;
}
.wizard-panel,
.wizard-center,
.field-group,
.mapping-row > *,
.summary-v,
.form-grid-2 > *,
.summary-card,
.account-review-left,
.stepper-item {
  min-width: 0;
}
.wizard-slot,
.summary-v,
.account-review-item,
.alert,
.vault-item-val {
  overflow-wrap: anywhere;
}
.step-actions,
.wizard-footer,
.account-review-item,
.summary-card-head {
  flex-wrap: wrap;
}
.disclosure-panel:has(.callback-guide) {
  background: var(--surface-canvas);
}
.callback-guide {
  font-size: 12px;
  color: var(--text-muted);
}
.copy-box + .callback-guide {
  margin-top: 12px;
}
.callback-guide + .copy-box,
.alert .copy-box {
  margin-top: 8px;
}
.alert > div {
  min-width: 0;
}
input,
select {
  min-width: 0;
}
.btn svg,
.provider-card svg,
.alert-icon {
  flex-shrink: 0;
}
:focus-visible {
  outline: 2px solid var(--brand-primary);
  outline-offset: 3px;
}
details summary {
  cursor: pointer;
  list-style: none;
}
summary::-webkit-details-marker {
  display: none;
}
details[open] .disclosure-chevron {
  transform: rotate(90deg);
}
.disclosure-wrap,
.alert {
  margin-bottom: 16px;
}
.field-group {
  display: block;
}
.next-only {
  justify-content: flex-end;
}
summary,
.hint-muted,
.field-label {
  overflow-wrap: anywhere;
}
form[aria-busy='true'] {
  pointer-events: none;
}
.eye-icon[aria-pressed='true'] svg:first-child,
.eye-icon[aria-pressed='false'] svg:last-child {
  display: none;
}
[hidden] {
  display: none !important;
}
.error-detail,
.helper {
  margin-top: 8px;
}
.success-action,
.success-action + .alert {
  margin-top: 16px;
}
.stepper-item:disabled .stepper-label-row {
  color: var(--text-muted);
}
.stepper-item.is-active .stepper-label-row {
  color: var(--brand-primary);
}
.stepper-item.is-done-all .stepper-label-row {
  color: var(--ok-text);
}
@media (max-width: 960px) {
  .wizard-footer {
    padding-bottom: 20px;
  }
}
@media (max-width: 520px) {
  .stepper-label-row {
    gap: 3px;
  }
  .step-actions .btn {
    flex: 1 1 155px;
  }
  .summary-kv {
    grid-template-columns: 75px minmax(0, 1fr);
  }
  :lang(en) .stepper-label-row {
    white-space: normal;
    flex-direction: column;
    align-items: start;
    overflow-wrap: anywhere;
  }
}
@media (max-width: 385px) {
  .wizard-panel {
    --panel-inset: 16px;
  }
  .brand-bar {
    padding: 18px 16px 0;
  }
  .setup-guide {
    margin: 0 16px 16px;
  }
  .stepper-label-row {
    flex-wrap: wrap;
    white-space: normal;
    gap: 2px;
  }
  .stepper-num {
    width: 100%;
    text-align: left;
  }
  .stepper-label-row {
    justify-content: flex-start;
  }
  .section-block,
  .disclosure-panel {
    padding: 12px;
  }
}
@media (max-width: 960px) and (max-height: 700px) {
  .hardware-stage {
    display: none;
  }
  .setup-guide {
    margin-block: 10px;
  }
}
@media (max-height: 500px) {
  .split-shell {
    grid-template-rows: minmax(0, 1fr);
    grid-template-columns: 1fr;
  }
  .studio-panel {
    display: none;
  }
}
@media (max-height: 700px) {
  .wizard-header {
    padding-block: 12px;
  }
  .wizard-stepper {
    margin-top: 16px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .boot:has(+ .split-shell) {
    animation: dismiss-ready 1ms step-end 800ms backwards !important;
  }
  *,
  *::before,
  *::after {
    animation: none !important;
    transition: none !important;
  }
}
`;
