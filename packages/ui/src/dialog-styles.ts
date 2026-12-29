// Dialog typography and spacing are owned here. Nested dialogs establish their
// own scope so neither a drawer nor an enclosing dialog can resize their fields.
export const FASRUN_DIALOG_CSS = `
@layer fasrun-dialog {
  @scope (.fr-dialog, dialog:not(.fr-drawer-motion), [role=dialog][aria-modal=true]:not(.fr-drawer)) to (.fr-backdrop, dialog, .fr-drawer) {
    :scope {
      box-sizing: border-box !important;
      font: 400 14px/1.5 var(--fasrun-font-sans) !important;
    }
    :scope:is(.fr-dialog,dialog) {
      max-height: calc(100dvh - 48px) !important;
      max-width: calc(100vw - 32px) !important;
      border-radius: var(--fasrun-radius, 3px) !important;
    }
    :scope.fr-dialog[data-size=large] { width: 720px !important; max-height: min(86dvh,calc(100dvh - 48px)) !important; }
    :scope > :is(header,.modal-header,.drawer-header), :scope > :is(form,.fr-dialog-panel) > header, :scope > strong:first-child {
      box-sizing: border-box !important;
      padding: 16px 24px !important;
      height: auto !important;
      flex: none !important;
      border-bottom: 1px solid var(--fasrun-border-default) !important;
    }
    :scope > :is(h2,h3,strong:first-child),
    :scope > :is(header,.modal-header,.drawer-header) :is(h2,h3,strong,.drawer-title,.modal-title),
    :scope > :is(form,.fr-dialog-panel) > header :is(h2,h3,strong) {
      font: 700 18px/1.4 var(--fasrun-font-sans) !important;
      color: var(--fasrun-color-text-primary) !important;
      margin: 0 !important;
    }
    .fr-dialog-close, .fr-drawer-close, .modal-close {
      width: 32px !important; height: 32px !important; flex: none !important; padding: 0 !important;
    }
    :scope > :is(.fr-overlay-content,.modal-body,.drawer-body), :scope > :is(form,.fr-dialog-panel) > .modal-body {
      box-sizing: border-box !important;
      min-height: 0 !important;
      padding: 24px !important;
      overflow: auto !important;
      flex: 1 1 auto !important;
    }
    :scope > :is(footer,.drawer-footer,.modal-footer), :scope > :is(form,.fr-dialog-panel) > footer, .fr-dialog-footer {
      display: flex !important;
      flex: none !important;
      padding: 16px 24px !important;
      gap: 8px !important;
      border-top: 1px solid var(--fasrun-border-default) !important;
      justify-content: flex-end !important;
    }
    form, .fr-form-stack { gap: 16px !important; font: 400 14px/1.5 var(--fasrun-font-sans) !important; }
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
    label, .field-label, .form-label, legend {
      font: 600 14px/1.5 var(--fasrun-font-sans) !important;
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
      min-height: 36px !important;
      padding: 0 12px !important;
    }
    textarea { padding: 10px 12px !important; }
    :is(input,select,button[role=combobox],.field-frame):not(.field-frame *,[type=checkbox],[type=radio],[type=range],[type=color],[type=file],[type=image],[type=hidden],[type=submit],[type=button],[type=reset]) {
      height: 36px !important;
    }
    @media(max-width:768px) {
      :scope:is(.fr-dialog,dialog) { max-height: calc(100dvh - 32px) !important; }
      :scope > :is(header,.modal-header,.drawer-header,.fr-overlay-content,.modal-body,.drawer-body,footer,.drawer-footer,.modal-footer), :scope > :is(form,.fr-dialog-panel) > :is(header,.modal-body,footer) {
        padding: 16px !important;
      }
      :scope > :is(footer,.drawer-footer,.modal-footer), :scope > :is(form,.fr-dialog-panel) > footer, .fr-dialog-footer {
        flex-direction: column-reverse !important;
        align-items: stretch !important;
      }
    }
  }
}
`;
