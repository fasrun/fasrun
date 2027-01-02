// Dialog typography and spacing are owned here. Nested dialogs establish their
// own scope so neither a drawer nor an enclosing dialog can resize their fields.
export const FASRUN_DIALOG_CSS = `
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
    max-height: calc(100dvh - 40px);
    max-width: calc(100vw - 32px);
    border-radius: var(--fasrun-dialog-radius, var(--fasrun-radius, 3px));
    box-shadow: var(--fasrun-dialog-shadow, var(--fasrun-shadow-lg));
    font: var(--fasrun-type-body);
    overflow-wrap: anywhere;
  }
  @media(prefers-reduced-motion:no-preference) { :scope { animation: fr-in .18s; } }
  :scope[data-size=compact]{width:min(420px,94vw)}
  :scope.fr-confirm > footer{border-top:0;padding:0 20px 20px}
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
    max-width: 100%;
    max-height: 100dvh;
    border-radius: 0;
    box-shadow: none;
  }
  :scope > header, :scope > footer {
    display: flex;
    flex: none;
    align-items: center;
    gap: var(--fasrun-space-2);
    box-sizing: border-box;
  }
  :scope > header {
    padding: 8px calc(var(--fr-dialog-inset) - 5px) 8px var(--fr-dialog-inset);
    border-bottom: 1px solid var(--fasrun-border-default);
  }
  :scope > header > strong, :scope > header > .fr-drawer-heading > strong {
    font: var(--fasrun-type-section-title);
    min-width: 0;
    flex: 1;
  }
  .fr-dialog-close, :scope > footer button {
    box-sizing: border-box;
    height: var(--fr-dialog-control);
    padding: 0 15px;
    font: 400 14px/20px var(--fasrun-font-sans);
    border-radius: var(--fasrun-radius, 3px);
  }
  .fr-dialog-close {
    width: var(--fr-dialog-control);
    flex: none;
    padding: 0;
  }
  .fr-dialog-close > svg {
    width: 18px;
    height: 18px;
    stroke-width: 2.5;
  }
  .fr-dialog-close:enabled:is(:hover, :focus-visible) {
    color: var(--fasrun-color-accent);
    background: transparent;
    border-color: transparent;
  }
  :scope > .fr-overlay-content {
    padding: var(--fr-dialog-inset);
    overscroll-behavior: contain;
    overflow: auto;
    flex: 1 1 auto;
    min-height: 0;
  }
  :scope[data-layout=panel] > .fr-overlay-content { padding: 0; }
  :scope > .fr-overlay-content > .drawer-body {padding:0}
  :scope > footer {
    flex-wrap: wrap;
    padding: var(--fr-dialog-spacing) var(--fr-dialog-inset);
    border-top: 1px solid var(--fasrun-border-default);
    justify-content: flex-end;
  }
  form, .fr-form-stack { gap: 16px; font: var(--fasrun-type-body); }
  .form-group, .field-group, .form-field, label:has(> :is(input:not([type=checkbox],[type=radio]),textarea,select,.fr-select)) {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 6px;
    margin: 0;
    min-width: 0;
  }
  :is(.form-group,.field-group,.form-field) + :is(.form-group,.field-group,.form-field) {
    margin-top: 16px;
  }
  label:not(.fr-form-radio), .field-label, .form-label, legend {
    font: var(--fasrun-type-label);
    color: var(--fasrun-color-text-primary);
  }
  .hint, .field-hint, .form-hint, .hint-muted, :is(.form-group,.field-group,.form-field) > small {
    font: 400 13px/1.5 var(--fasrun-font-sans);
    color: var(--fasrun-color-text-secondary);
  }
  :is(input:not([type=checkbox],[type=radio],[type=hidden],[type=range],[type=color],[type=file],[type=button],[type=submit],[type=reset],[type=image]), textarea:not([data-fr-embedded]), select, button[role=combobox], .field-frame):not(.field-frame *) {
    box-sizing: border-box;
    font: 400 14px/1.4 var(--fasrun-font-sans);
    border-radius: var(--fasrun-radius, 3px);
    padding: 0 12px;
  }
  textarea:not([data-fr-embedded]) { padding: 10px 12px; }
  button[role=combobox],
  :is(input,select,.field-frame):not(.field-frame *,[type=checkbox],[type=radio],[type=range],[type=color],[type=file],[type=image],[type=hidden],[type=submit],[type=button],[type=reset]) {
    height: var(--fasrun-control-height);
  }
  @media(max-width:600px) {
    :scope { --fr-dialog-inset: 16px; max-height: calc(100dvh - 32px); }
    :scope > footer button { max-width:100%; white-space: normal; height:auto; }
  }
}
`;
