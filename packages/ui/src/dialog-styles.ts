// Dialog typography and spacing are owned here. Nested dialogs establish their
// own scope so neither a drawer nor an enclosing dialog can resize their fields.
export const FASRUN_DIALOG_CSS = `
@layer fasrun-dialog {
  .fr-backdrop[data-drawer=false] {
    background: var(--fasrun-dialog-mask, var(--fasrun-bg-mask));
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
  }
  @scope (.fr-dialog) to (.fr-backdrop, .fr-drawer) {
    :scope {
      --fr-dialog-inset: var(--fasrun-dialog-inset, 20px);
      --fr-dialog-control: var(--fasrun-dialog-control, var(--fasrun-control-height));
      --fr-dialog-spacing: var(--fasrun-dialog-spacing, 10px);
      width: var(--fasrun-dialog-width);
      max-height: calc(100dvh - 40px) !important;
      max-width: calc(100vw - 32px) !important;
      border-radius: var(--fasrun-dialog-radius, var(--fasrun-radius, 3px)) !important;
      box-shadow: var(--fasrun-dialog-shadow, var(--fasrun-shadow-lg)) !important;
      font: var(--fasrun-type-body) !important;
      overflow-wrap: anywhere;
    }
    @media(prefers-reduced-motion:no-preference) { :scope { animation: fr-in .18s; } }
    :scope[data-size=compact]{width:min(420px,94vw)}
    :scope.fr-confirm > footer{border-top:0!important;padding:0 20px 20px!important}
    .fr-confirm-summary{display:grid;grid-template-columns:22px 1fr;gap:8px 12px;padding:20px;color:var(--fasrun-color-accent)}
    .fr-confirm-summary[data-tone=warning]{color:var(--fasrun-color-warning)}
    .fr-confirm-summary[data-tone=danger]{color:var(--fasrun-color-danger)}
    .fr-confirm-summary strong{font:var(--fasrun-type-section-title)}
    .fr-confirm-summary>div{grid-column:2;color:var(--fasrun-color-text-primary)}
    :scope[data-size=medium] { width: var(--fasrun-dialog-medium-width, 600px); }
    :scope[data-size=wide] { width: var(--fasrun-dialog-wide-width, min(960px, 92vw)); }
    :scope[data-size=large] { width: var(--fasrun-dialog-large-width, 780px); }
    :scope[data-fullscreen] {
      width: 100%;
      height: 100dvh;
      max-width: 100% !important;
      max-height: 100dvh !important;
      border-radius: 0 !important;
      box-shadow: none !important;
    }
    :scope > header, :scope > footer {
      display: flex !important;
      flex: none !important;
      align-items: center !important;
      gap: var(--fasrun-space-2) !important;
      box-sizing: border-box;
    }
    :scope > header {
      padding: 8px calc(var(--fr-dialog-inset) - 5px) 8px var(--fr-dialog-inset) !important;
      border-bottom: 1px solid var(--fasrun-border-default) !important;
    }
    :scope > header > strong, :scope > header > .fr-drawer-heading > strong {
      font: var(--fasrun-type-section-title) !important;
      min-width: 0;
      flex: 1;
    }
    .fr-dialog-close, :scope > footer button {
      box-sizing: border-box;
      height: var(--fr-dialog-control);
      padding: 0 15px !important;
      font: 400 14px/20px var(--fasrun-font-sans) !important;
      border-radius: var(--fasrun-radius, 3px) !important;
    }
    .fr-dialog-close {
      width: var(--fr-dialog-control);
      flex: none !important;
      padding: 0 !important;
    }
    .fr-dialog-close > svg {
      width: 18px;
      height: 18px;
      stroke-width: 2.5;
    }
    .fr-dialog-close:enabled:is(:hover, :focus-visible) {
      color: var(--fasrun-color-accent) !important;
      background: transparent !important;
      border-color: transparent !important;
    }
    :scope > .fr-overlay-content {
      padding: var(--fr-dialog-inset) !important;
      overscroll-behavior: contain;
      overflow: auto;
      flex: 1 1 auto;
      min-height: 0;
    }
    :scope[data-layout=panel] > .fr-overlay-content { padding: 0 !important; }
    :scope > .fr-overlay-content > .drawer-body {padding:0 !important}
    :scope > footer {
      flex-wrap: wrap;
      padding: var(--fr-dialog-spacing) var(--fr-dialog-inset) !important;
      border-top: 1px solid var(--fasrun-border-default) !important;
      justify-content: flex-end !important;
    }
    form, .fr-form-stack { gap: 16px !important; font: var(--fasrun-type-body) !important; }
    .form-group, .field-group, .form-field, label:has(> :is(input:not([type=checkbox],[type=radio]),textarea,select,.fr-select)) {
      display: flex !important;
      flex-direction: column !important;
      align-items: stretch !important;
      gap: 6px !important;
      margin: 0 !important;
      min-width: 0 !important;
    }
    :is(.form-group,.field-group,.form-field) + :is(.form-group,.field-group,.form-field) {
      margin-top: 16px !important;
    }
    label:not(.fr-form-radio), .field-label, .form-label, legend {
      font: var(--fasrun-type-label) !important;
      color: var(--fasrun-color-text-primary) !important;
    }
    .hint, .field-hint, .form-hint, .hint-muted, :is(.form-group,.field-group,.form-field) > small {
      font: 400 13px/1.5 var(--fasrun-font-sans) !important;
      color: var(--fasrun-color-text-secondary) !important;
    }
    :is(input:not([type=checkbox],[type=radio],[type=hidden],[type=range],[type=color],[type=file],[type=button],[type=submit],[type=reset],[type=image]), textarea:not([data-fr-embedded]), select, button[role=combobox], .field-frame):not(.field-frame *) {
      box-sizing: border-box;
      font: 400 14px/1.4 var(--fasrun-font-sans) !important;
      border-radius: var(--fasrun-radius, 3px) !important;
      padding: 0 12px !important;
    }
    textarea:not([data-fr-embedded]) { padding: 10px 12px !important; }
    button[role=combobox],
    :is(input,select,.field-frame):not(.field-frame *,[type=checkbox],[type=radio],[type=range],[type=color],[type=file],[type=image],[type=hidden],[type=submit],[type=button],[type=reset]) {
      height: var(--fasrun-control-height);
    }
    @media(max-width:600px) {
      :scope { --fr-dialog-inset: 16px; max-height: calc(100dvh - 32px) !important; }
      :scope > footer button { max-width:100%; white-space: normal; height:auto; }
    }
  }
}
`;
