// Dialog typography and spacing are owned here. Nested dialogs establish their
// own scope so neither a drawer nor an enclosing dialog can resize their fields.
export const FASRUN_DIALOG_CSS = `
@layer fasrun-dialog {
  .fr-backdrop[data-drawer=false] {
    background: var(--fasrun-dialog-mask, rgba(45,45,46,.5));
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
  }
  @scope (.fr-dialog) to (.fr-backdrop, .fr-drawer) {
    :scope {
      --fr-dialog-inset: var(--fasrun-dialog-inset, 20px);
      --fr-dialog-control: var(--fasrun-dialog-control, 30px);
      --fr-dialog-spacing: var(--fasrun-dialog-spacing, 10px);
      width: var(--fasrun-dialog-width);
      max-height: calc(100dvh - 40px) !important;
      max-width: calc(100vw - 32px) !important;
      border-radius: var(--fasrun-dialog-radius, var(--fasrun-radius, 3px)) !important;
      box-shadow: var(--fasrun-dialog-shadow, 0 20px 32px -8px rgb(45 45 46 / 15%), 0 0 1px rgb(45 45 46 / 30%)) !important;
      font: var(--fasrun-type-body) !important;
      overflow-wrap: anywhere;
    }
    @media(prefers-reduced-motion:no-preference) { :scope { animation: fr-in .18s; } }
    :scope[data-size=compact]{width:min(420px,94vw)}
    :scope.fr-confirm > footer{border-top:0!important;padding:0 20px 20px!important}
    .fr-confirm-summary{display:grid;grid-template-columns:22px 1fr;gap:8px 12px;padding:20px;color:var(--fasrun-color-accent)}
    .fr-confirm-summary[data-tone=warning]{color:#f90}
    .fr-confirm-summary[data-tone=danger]{color:var(--fasrun-color-danger)}
    .fr-confirm-summary strong{font-size:18px;font-weight:500}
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
      gap: var(--fr-dialog-spacing) !important;
      box-sizing: border-box;
    }
    :scope > header {
      padding: 8px calc(var(--fr-dialog-inset) - 5px) 8px var(--fr-dialog-inset) !important;
      border-bottom: 1px solid var(--fasrun-border-default) !important;
    }
    :scope > header > strong, :scope > header > .fr-drawer-heading > strong {
      font: var(--fasrun-type-title) !important;
      min-width: 0;
      flex: 1;
    }
    .fr-dialog-close, :scope > footer button {
      box-sizing: border-box !important;
      height: var(--fr-dialog-control) !important;
      min-height: var(--fr-dialog-control) !important;
      padding: 0 15px !important;
      font: 400 14px/20px var(--fasrun-font-sans) !important;
      border-radius: var(--fasrun-radius, 3px) !important;
    }
    .fr-dialog-close {
      width: var(--fr-dialog-control) !important;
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
      gap: 4px !important;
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
    :is(input:not([type=checkbox],[type=radio],[type=hidden],[type=range],[type=color],[type=file],[type=button],[type=submit],[type=reset],[type=image]), textarea, select, button[role=combobox], .field-frame):not(.field-frame *) {
      box-sizing: border-box !important;
      font: 400 14px/1.4 var(--fasrun-font-sans) !important;
      border-radius: var(--fasrun-radius, 3px) !important;
      min-height: var(--fr-dialog-control) !important;
      padding: 0 12px !important;
    }
    textarea { padding: 10px 12px !important; }
    button[role=combobox],
    :is(input,select,.field-frame):not(.field-frame *,[type=checkbox],[type=radio],[type=range],[type=color],[type=file],[type=image],[type=hidden],[type=submit],[type=button],[type=reset]) {
      height: var(--fr-dialog-control) !important;
    }
    @media(max-width:600px) {
      :scope { --fr-dialog-inset: 16px; max-height: calc(100dvh - 32px) !important; }
      :scope > footer button { max-width:100%; white-space: normal; height:auto !important; }
    }
  }
}
`;
