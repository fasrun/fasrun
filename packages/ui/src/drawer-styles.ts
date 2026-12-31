// Important declarations in this layer precede unlayered plugin styles, even late
// stylesheets and inline sizing. Stop at nested dialogs and keep page forms independent.
export const FASRUN_DRAWER_CSS = `
/* SlideOverDrawer is the only drawer shell.
   Always set the local variables on each root so nested drawers start fresh. */
.fr-drawer {
  --fr-slide-offset:100%;
  --fr-drawer-width: var(--fasrun-drawer-md);
  --fr-drawer-inset: var(--fasrun-drawer-inset, 24px);
  --fr-drawer-action-size: var(--fasrun-drawer-action-size, 32px);
  --fr-drawer-action-radius: var(--fasrun-drawer-action-radius, var(--fasrun-radius-sm, 6px));
  --fr-drawer-icon: 16px;
  --fr-drawer-title: 16px;
  --fr-drawer-header-y: var(--fasrun-drawer-header-y, 14px);
  --fr-drawer-gap: var(--fasrun-drawer-gap, 8px);
  --fr-drawer-footer: 10px var(--fr-drawer-inset) calc(10px + env(safe-area-inset-bottom));
  --fr-drawer-body: 14px var(--fr-drawer-inset) 20px;
  width: var(--fr-drawer-width);
  max-width: 100vw;
  height: 100dvh;
  max-height: 100dvh;
  box-sizing: border-box;
  border-radius: 0 !important;
  overscroll-behavior: contain;
}
.fr-drawer[data-size=navigation] {
  --fr-drawer-width:var(--fasrun-drawer-navigation-width,min(260px,85vw));
  --fr-drawer-header-y:10px;
  --fr-slide-offset:-100%;
  justify-self:start;
}
.fr-drawer[data-size=navigation] > .fr-overlay-content {overflow:auto}
.fr-drawer[data-size=sm] { --fr-drawer-width: var(--fasrun-drawer-sm); }
.fr-drawer[data-size=lg] { --fr-drawer-width: var(--fasrun-drawer-lg); }
.fr-drawer:where([data-size=preview], [data-size=notifications]) {
  --fr-drawer-width: var(--fasrun-drawer-preview-width, 460px);
  --fr-drawer-inset: var(--fasrun-drawer-preview-inset, 16px);
  --fr-drawer-action-size: var(--fasrun-drawer-preview-action-size, 26px);
  --fr-drawer-title: 15px;
  --fr-drawer-icon: 14px;
  --fr-drawer-body: 14px var(--fr-drawer-inset) 24px;
}
.fr-drawer[data-size=detail] {
  --fr-drawer-width: var(--fasrun-drawer-detail-width, min(1240px, 94vw));
  --fr-drawer-title: 17px;
}
@media (max-width:760px) {
  .fr-drawer[data-size=detail] { --fr-drawer-width: 100vw; --fr-drawer-title: 15px; }
}
@media (max-width:600px) {
  .fr-drawer {
    --fr-drawer-inset: var(--fasrun-drawer-mobile-inset, 14px);
  }
}
@media (prefers-reduced-motion:no-preference) {
  .fr-drawer:is([data-size=preview],[data-size=detail]) { transition: width var(--fr-slide-timing); }
}
.fr-backdrop[data-drawer=true] { grid-template-columns: minmax(0,1fr); overflow: clip; }
.fr-drawer[data-layout=panel] > .fr-overlay-content { display:flex; flex-direction:column; padding:0; overflow:hidden; gap:0; }
.fr-drawer > header {
  display:flex;
  align-items:center;
  flex:none;
  box-sizing:border-box;
  gap:var(--fr-drawer-gap);
  padding:var(--fr-drawer-header-y) var(--fr-drawer-inset);
  border-bottom:1px solid var(--fasrun-border-default);
  font-size:var(--fr-drawer-title);
}
.fr-drawer > header > strong { flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-weight:500; }
.fr-drawer-heading { flex:1; min-width:0; overflow-wrap:anywhere; }
.fr-drawer-heading p { font:400 12px/18px var(--fasrun-font-sans); color:var(--fasrun-color-text-muted); margin:2px 0 0; }
.fr-drawer > header[data-custom-heading] {
  display:block;
  position:relative;
  padding:0;
  max-height:53dvh;
  overflow:auto;
  overscroll-behavior:contain;
}
.fr-drawer > header[data-custom-heading] > .fr-drawer-close {
  position:absolute;
  right:var(--fr-drawer-inset);
  top:var(--fr-drawer-close-top, var(--fr-drawer-header-y));
}
.fr-drawer > header[data-custom-heading] .fr-drawer-actions { anchor-name:--fr-drawer-actions; }
.fr-drawer[data-size=preview] > header[data-custom-heading] > .fr-drawer-close {
  top:anchor(--fr-drawer-actions top, var(--fr-drawer-close-top, var(--fr-drawer-header-y)));
}
.fr-backdrop[data-drawer=true]{background:transparent}
.fr-backdrop[data-drawer=true]::before{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none}
.fr-backdrop[data-drawer=true]::before{background:rgba(15,23,42,.30);backdrop-filter:blur(2px)}
@media(prefers-reduced-motion:no-preference){
 .fr-backdrop[data-drawer=true]{--fr-slide-timing:280ms cubic-bezier(.16,1,.3,1);--fr-fade-timing:220ms ease}
 .fr-drawer{animation:fr-slide var(--fr-slide-timing)}
 .fr-backdrop[data-drawer=true]::before{animation:fr-drawer-fade var(--fr-fade-timing)}
 .fr-backdrop[data-drawer=true][data-exiting]::before{animation:fr-drawer-fade-out var(--fr-fade-timing) both}
 .fr-backdrop[data-exiting]>.fr-drawer{animation:fr-slide-out var(--fr-slide-timing) both}
}
.fr-backdrop[data-exiting]{pointer-events:none;overflow:hidden}
@keyframes fr-slide-out{from{transform:var(--fr-exit-from,translateX(0))}to{transform:translateX(var(--fr-slide-offset,100%))}}
@keyframes fr-drawer-fade-out{from{opacity:var(--fr-exit-opacity,1)}to{opacity:0}}
@keyframes fr-slide{from{transform:translateX(var(--fr-slide-offset,100%))}to{transform:translateX(0)}}
@keyframes fr-drawer-fade{from{opacity:0}to{opacity:1}}
.fr-drawer .drawer-tabs {
  display:flex; flex:none; height:40px; gap:2px; overflow-x:auto; scrollbar-width:none;
  padding-inline:var(--fr-drawer-inset); border-bottom:1px solid var(--fasrun-border-default);
}
.fr-drawer .drawer-tabs > .drawer-tab {
  display:inline-flex; flex:none; align-items:center; gap:6px; position:relative;
  padding:0 12px; white-space:nowrap; outline-offset:-3px; border:0; background:transparent;
  font:500 13px/1.5 var(--fasrun-font-sans); color:var(--fasrun-color-text-muted); cursor:pointer;
}
.fr-drawer .drawer-tabs > .drawer-tab:hover { color:var(--fasrun-color-text-primary); }
.fr-drawer .drawer-tabs > .drawer-tab:is(.active,[aria-selected=true]) {
  color:var(--fasrun-color-accent); font-weight:500;
}
.fr-drawer .drawer-tabs > .drawer-tab:is(.active,[aria-selected=true])::after {
  position:absolute; content:''; bottom:0; inset-inline:10px; height:2px; background:var(--fasrun-brand-500);
}
@layer fasrun-drawer {
  @scope (.fr-drawer:not([data-layout=panel])) to (.fr-backdrop, .fr-dialog) {
    :scope > :is(header, .drawer-header, .fr-drawer-header) :is(h2, strong, .drawer-title),
    :scope > h2.drawer-header, .fr-drawer-heading {
      font: 500 var(--fr-drawer-title)/1.35 var(--fasrun-font-sans) !important;
      letter-spacing: normal !important;
      margin: 0 !important;
    }
    :scope > .fr-overlay-content, :scope > .drawer-body, .fr-form-body {
      box-sizing: border-box !important;
      padding: var(--fr-drawer-body) !important;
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
      padding: var(--fr-drawer-footer) !important;
      gap: var(--fr-drawer-gap) !important;
      flex: none !important;
      border-top: 1px solid var(--fasrun-border-default) !important;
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
    .fr-form-card + .fr-form-card { margin-top: 12px !important; }
    .fr-form-body-grid { display:grid; align-content:start; }
    .fr-form-body-grid > .fr-form-card + .fr-form-card { margin-top:0 !important; }
    .fr-form-card.fr-settings-list { padding:0 !important; }
    .fr-settings-list > .fr-setting-row + .fr-setting-row { border-top:1px solid var(--fasrun-border-subtle); }
    .fr-form-card > header { margin-bottom: 12px !important; }
    .fr-form-card h3, .fr-section-heading > b {
      font: 500 14px/1.35 var(--fasrun-font-sans) !important;
    }
    .fr-section-heading > small { font: 400 12px/1.5 var(--fasrun-font-sans) !important; }
    .fr-setting-row {
      display: flex !important;
      align-items: center !important;
      gap: 14px !important;
      padding: 10px 16px !important;
    }
    .fr-setting-row b, .fr-setting-row > .fr-setting-label {
      font: 500 13px/1.4 var(--fasrun-font-sans) !important;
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
    label:not(.fr-form-caption), legend, .field-label, .form-label, .field-group > span:first-child {
      font: 500 12.5px/1.35 var(--fasrun-font-sans) !important;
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
  }
  @scope (.fr-drawer) to (.fr-backdrop, .fr-dialog) {
    :scope {
      font: 400 13px/1.5 var(--fasrun-font-sans) !important;
    }
    .fr-form-card, .d-card, .fr-form-body button[aria-pressed]:not([role=switch]) {
      border-radius:var(--fasrun-radius, 3px) !important;
    }
    :is(.fr-form-footer, .drawer-footer) button:not([role=switch],[role=combobox],[data-icon-only]) {
      font:500 13px/1.2 var(--fasrun-font-sans) !important;
      padding:0 12px !important;
      gap:6px !important;
      box-sizing:border-box !important;
      height:var(--fr-drawer-action-size) !important;
      min-height:var(--fr-drawer-action-size) !important;
      border-radius:var(--fasrun-radius, 3px) !important;
    }
    :scope > .fr-overlay-content > .drawer-body {
      flex:1; min-height:0; overflow:auto; overscroll-behavior:contain;
      padding:var(--fr-drawer-body) !important;
      gap:12px !important;
    }
    :scope > .fr-overlay-content > .drawer-footer {
      flex:none; padding:var(--fr-drawer-footer) !important;
      border-top:1px solid var(--fasrun-border-default) !important;
      gap:var(--fr-drawer-gap) !important;
    }
    :scope > header:not([data-custom-heading]) {
      padding:var(--fr-drawer-header-y) var(--fr-drawer-inset) !important;
      gap:var(--fr-drawer-gap) !important;
      height:auto !important;
      min-height:0 !important;
      border-bottom:1px solid var(--fasrun-border-default) !important;
    }
    :scope > header:not([data-custom-heading]) :is(h2,.drawer-title) {
      font:500 var(--fr-drawer-title)/1.35 var(--fasrun-font-sans) !important;
      margin:0 !important;
      overflow-wrap:anywhere;
    }
    :scope > :is(header,.drawer-header,.fr-drawer-header) > button:not([role=tab]),
    :scope > :is(header,.drawer-header,.fr-drawer-header) :is(.fr-drawer-actions > button,.fr-drawer-action,.drawer-back),
    .fr-drawer-close {
      box-sizing:border-box !important;
      height:var(--fr-drawer-action-size) !important;
      min-height:var(--fr-drawer-action-size) !important;
      border-radius:var(--fr-drawer-action-radius) !important;
    }
    :scope > header > button:not([data-icon-only],.icon-btn,.fr-drawer-close,[role=tab],:has(> svg:only-child)[aria-label]) {
      padding:0 12px !important;
      gap:6px !important;
      font:500 13px/1.2 var(--fasrun-font-sans) !important;
    }
    :scope > header > :is([data-icon-only],button.icon-btn), .fr-drawer-close {
      width:var(--fr-drawer-action-size) !important;
      min-width:var(--fr-drawer-action-size) !important;
      padding:0 !important;
      flex:none !important;
    }
    .fr-drawer-close {
      display:inline-flex !important;
      align-items:center !important;
      justify-content:center !important;
      border:1px solid var(--fasrun-border-default) !important;
      background:var(--fasrun-bg-surface) !important;
      color:var(--fasrun-color-text-primary) !important;
      box-shadow:none !important;
      cursor:pointer;
      transition:background-color .15s,border-color .15s;
    }
    .fr-drawer-close:disabled {opacity:.55;cursor:not-allowed}
    .fr-drawer-close svg { width:var(--fr-drawer-icon) !important; height:var(--fr-drawer-icon) !important; }
    .fr-drawer-close:is(:hover,:focus-visible) {
      background:var(--fasrun-bg-subtle) !important;
      border-color:var(--fasrun-border-strong) !important;
    }
    .fr-drawer-close:focus-visible { outline:2px solid var(--fasrun-brand-500) !important; outline-offset:2px !important; }
    :scope[data-fullscreen] {
      width: 100vw !important;
      height: 100dvh !important;
      max-width: none !important;
      border: none !important;
      animation: none !important;
    }
    :scope[data-fullscreen] > header {
      height: 58px !important;
      padding: 0 var(--fr-drawer-inset) !important;
      background: var(--fasrun-bg-surface);
    }
    :scope[data-fullscreen] > .fr-overlay-content {
      padding: 0 !important;
      display: flex !important;
      background: var(--fasrun-bg-canvas);
    }
  }
}
`;
