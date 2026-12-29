// Important declarations in this layer precede unlayered plugin styles, even late
// stylesheets and inline sizing. Stop at nested dialogs and keep page forms independent.
export const FASRUN_DRAWER_CSS = `
@layer fasrun-drawer {
  @scope (.fr-drawer:not([data-layout=panel]), dialog.fr-drawer-motion) to (.fr-backdrop, dialog, .fr-dialog) {
    :scope > :is(header, .drawer-header, .fr-drawer-header) {
      box-sizing: border-box !important;
      padding: 16px 24px !important;
      gap: 16px !important;
      height: auto !important;
      min-height: 0 !important;
      flex-shrink: 0 !important;
      border-bottom: 1px solid var(--fasrun-border-default) !important;
    }
    :scope > :is(header, .drawer-header, .fr-drawer-header) :is(h2, strong, .drawer-title),
    :scope > h2.drawer-header, .fr-drawer-heading {
      font: 600 16px/1.35 var(--fasrun-font-sans) !important;
      letter-spacing: normal !important;
      margin: 0 !important;
    }
    :scope > :is(header, .drawer-header, .fr-drawer-header) > button:not([data-icon-only], .fr-drawer-close, [role=tab], :has(> svg:only-child)[aria-label]),
    :scope > :is(header, .drawer-header, .fr-drawer-header) .fr-drawer-actions > button:not([data-icon-only], .fr-drawer-close) {
      box-sizing: border-box !important;
      height: 36px !important;
      min-height: 36px !important;
      padding: 0 14px !important;
      gap: 8px !important;
      font: 600 14px/1.2 var(--fasrun-font-sans) !important;
    }
    :scope > header > [data-icon-only], .fr-drawer-close {
      box-sizing: border-box !important;
      width: 32px !important;
      height: 32px !important;
      padding: 0 !important;
      flex: none !important;
    }
    :scope > .fr-overlay-content, :scope > .drawer-body, .fr-form-body {
      box-sizing: border-box !important;
      padding: 14px 24px 20px !important;
      gap: 12px !important;
      min-height: 0 !important;
    }
    :scope > .fr-overlay-content:has(> :is(.fr-drawer-form, .fr-drawer-stack, .fr-drawer-panel)) {
      display: flex !important;
      flex-direction: column !important;
      overflow: hidden !important;
      padding: 0 !important;
      gap: 0 !important;
    }
    .fr-drawer-stack {
      display: flex !important;
      flex-direction: column !important;
      min-height: 0 !important;
      flex: 1 !important;
    }
    :scope > :is(footer, .drawer-footer), .fr-form-footer {
      box-sizing: border-box !important;
      padding: 16px 24px calc(16px + env(safe-area-inset-bottom)) !important;
      gap: 8px !important;
      flex: none !important;
      border-top: 1px solid var(--fasrun-border-default) !important;
    }
    :scope > footer.fr-drawer-footer-compact {
      padding: 12px 22px calc(12px + env(safe-area-inset-bottom)) !important;
    }
    :scope > footer.fr-drawer-footer-compact button {
      min-height: 30px !important;
      font: 500 12.5px/1.2 var(--fasrun-font-sans) !important;
    }
    :scope > footer.fr-drawer-footer-compact .btn-primary {
      color: white !important;
      background: #2563eb !important;
    }
    :scope > footer.fr-drawer-footer-compact .btn-primary:hover:not(:disabled) {
      background: #1d4ed8 !important;
    }
    form, [data-fasrun-form], .drawer-body {
      font: 400 13px/1.5 var(--fasrun-font-sans) !important;
      gap: 12px !important;
    }
    /* The scroll body owns its padding. Keep the footer border flush with it. */
    .fr-drawer-form:has(> .fr-form-body) {
      gap: 0 !important;
    }
    .fr-form-card, .fr-section-heading {
      padding: 14px 16px !important;
      gap: 12px !important;
      min-width: 0 !important;
    }
    .fr-form-card {
      border-radius: var(--fasrun-radius, 3px) !important;
    }
    .fr-form-card + .fr-form-card { margin-top: 12px !important; }
    .fr-form-card > header { margin-bottom: 12px !important; }
    .fr-form-card h3, .fr-section-heading > b {
      font: 700 14px/1.35 var(--fasrun-font-sans) !important;
    }
    .fr-section-heading > small { font: 400 12px/1.5 var(--fasrun-font-sans) !important; }
    .fr-setting-row {
      display: flex !important;
      align-items: center !important;
      gap: 14px !important;
      padding: 10px 16px !important;
    }
    .fr-setting-row b, .fr-setting-row > .fr-setting-label {
      font: 600 13px/1.4 var(--fasrun-font-sans) !important;
    }
    .fr-setting-row small { font: 400 12px/1.45 var(--fasrun-font-sans) !important; margin-top: 2px !important; }
    .fr-form-grid, .two-col-fields {
      display: grid !important;
      grid-template-columns: repeat(2,minmax(0,1fr)) !important;
      gap: 12px !important;
      align-items: start !important;
    }
    :is(.field-group, .form-group, .form-field), label:has(> :is(input:not([type=checkbox],[type=radio]),textarea,select,.fr-select)) {
      display: flex !important;
      flex-direction: column !important;
      align-items: stretch !important;
      min-width: 0 !important;
      gap: 5px !important;
      margin: 0 !important;
    }
    :is(.fr-form-card,fieldset):not(.fr-form-stack) > .field-group + .field-group {
      margin-top: 12px !important;
    }
    :is(.fr-form-grid,.two-col-fields,.fr-form-stack) > :is(.field-group,.form-group,.form-field) {
      margin: 0 !important;
    }
    label, legend, .field-label, .form-label, .field-group > span:first-child {
      font: 600 12.5px/1.35 var(--fasrun-font-sans) !important;
      color: var(--fasrun-color-text-secondary) !important;
      margin-block: 0 !important;
    }
    :is(input:not([type=checkbox],[type=radio],[type=hidden],[type=range],[type=color],[type=file],[type=button],[type=submit],[type=reset],[type=image]), select, button[role=combobox], .field-frame):not(.field-frame *, .field-search, [type=search]) {
      box-sizing: border-box !important;
      height: 36px !important;
      min-height: 36px !important;
      padding: 0 11px !important;
      font: 400 13px/1.4 var(--fasrun-font-sans) !important;
    }
    input.has-suffix { padding-right: 48px !important; }
    textarea:not([role=combobox]) {
      padding: 8px 11px !important;
      font: 400 13px/1.5 var(--fasrun-font-sans) !important;
    }
    .hint-muted, .field-hint, .form-hint, :is(.field-group,.form-group,.form-field) > small {
      font: 400 11.5px/1.4 var(--fasrun-font-sans) !important;
      color: var(--fasrun-color-text-muted) !important;
      margin-top: 2px !important;
    }
    @media(max-width:768px) {
      .fr-form-grid, .two-col-fields { grid-template-columns: minmax(0,1fr) !important; }
    }
    @media(max-width:540px) {
      :scope > :is(header,.drawer-header,.fr-drawer-header),
      :scope > footer.fr-drawer-footer-compact, .fr-form-body, :scope > .drawer-body, .fr-form-footer, .drawer-footer {
        padding-inline: 14px !important;
      }
      :scope > header { gap: 6px !important; }
    }
  }
  @scope (.fr-drawer, dialog.fr-drawer-motion) to (.fr-backdrop, dialog, .fr-dialog) {
    :scope {
      font: 400 13px/1.5 var(--fasrun-font-sans) !important;
    }
    :scope[data-fullscreen] {
      width: 100vw !important;
      height: 100dvh !important;
      max-width: none !important;
      border: none !important;
      animation: none !important;
    }
    :scope[data-fullscreen] > header {
      height: 58px !important;
      padding: 0 28px !important;
      background: var(--fasrun-bg-surface);
    }
    :scope[data-fullscreen] > .fr-overlay-content {
      padding: 0 !important;
      display: flex !important;
      background: var(--fasrun-bg-canvas);
    }
    @media(max-width:540px) {
      :scope[data-fullscreen] > header { padding-inline: 14px !important; }
    }
  }
}
`;
