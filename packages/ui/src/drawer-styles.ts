// Keep sizing local to the active drawer, stopping at nested overlays.
const standard = (selector: string) =>
  ':where(.fr-drawer:not([data-layout=panel])) ' +
  selector +
  ':not(:where(.fr-drawer:not([data-layout=panel]) :is(.fr-dialog,.fr-drawer[data-layout=panel]) *))';
const drawer = (selector: string) => ':where(.fr-drawer) ' + selector + ':not(:where(.fr-drawer .fr-dialog *))';

export const FASRUN_DRAWER_CSS = `
/* SlideOverDrawer is the only drawer shell.
   Always set the local variables on each root so nested drawers start fresh. */
.fr-drawer {
  --fr-slide-offset:100%;
  --fr-drawer-width: var(--fasrun-drawer-md);
  --fr-drawer-inset: var(--fasrun-drawer-inset, 24px);
  --fr-drawer-action-size: var(--fasrun-drawer-action-size, var(--fasrun-control-height));
  --fr-drawer-action-radius: var(--fasrun-drawer-action-radius, var(--fasrun-radius-sm, 6px));
  --fr-drawer-icon: 16px;
  --fr-drawer-title: 16px;
  --fr-drawer-header-y: var(--fasrun-drawer-header-y, 14px);
  --fr-drawer-gap: var(--fasrun-drawer-gap, 8px);
  --fr-drawer-footer: 10px var(--fr-drawer-inset) calc(10px + env(safe-area-inset-bottom));
  --fr-drawer-body: 14px var(--fr-drawer-inset) 20px;
  width: var(--fr-drawer-width);
  max-width: 100vw;
  height: 100vh;
  height: 100dvh;
  max-height: 100vh;
  max-height: 100dvh;
  box-sizing: border-box;
  border-radius: 0;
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
  --fr-drawer-action-size: var(--fasrun-drawer-preview-action-size, var(--fasrun-control-height-sm));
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
.fr-drawer > footer,.fr-drawer .drawer-footer,.fr-drawer .fr-form-footer {display:flex;align-items:center;justify-content:flex-end;gap:var(--fasrun-space-2)}
.fr-drawer > header {
  display:flex;
  align-items:center;
  flex:none;
  box-sizing:border-box;
  gap:var(--fr-drawer-gap);
  padding:var(--fr-drawer-header-y) var(--fr-drawer-inset);
  border-bottom:1px solid var(--fasrun-border-default);
  font:var(--fasrun-type-section-title);
}
.fr-drawer > header > strong { flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font:var(--fasrun-type-section-title); }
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
.fr-backdrop[data-drawer=true]::before{background:var(--fasrun-bg-mask);backdrop-filter:blur(2px)}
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
  position:absolute; content:''; bottom:0; inset-inline:10px; height:2px; background:var(--fasrun-color-primary);
}
.fr-drawer:not([data-layout=panel]) > :is(header, .drawer-header, .fr-drawer-header) :is(h2, strong, .drawer-title), .fr-drawer:not([data-layout=panel]) > h2.drawer-header, ${standard('.fr-drawer-heading')} {
    font: var(--fasrun-type-section-title);
    letter-spacing: normal;
    margin: 0;
  }
.fr-drawer:not([data-layout=panel]) > .fr-overlay-content, .fr-drawer:not([data-layout=panel]) > .drawer-body, ${standard('.fr-form-body')} {
    box-sizing: border-box;
    padding: var(--fr-drawer-body);
    gap: 16px;
    min-height: 0;
  }
.fr-drawer:not([data-layout=panel]) > .fr-overlay-content:has(> :is(.fr-drawer-form, .fr-drawer-stack, .fr-drawer-panel)) {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    padding: 0;
    gap: 0;
  }
${standard('.fr-drawer-stack')} {
    display: flex;
    flex-direction: column;
    min-height: 0;
    flex: 1;
  }
.fr-drawer:not([data-layout=panel]) > :is(footer, .drawer-footer), ${standard('.fr-form-footer')} {
    box-sizing: border-box;
    padding: var(--fr-drawer-footer);
    gap: var(--fasrun-space-2);
    justify-content:flex-end;
    flex: none;
    border-top: 1px solid var(--fasrun-border-default);
  }
${standard('form')}, ${standard('[data-fasrun-form]')}, ${standard('.drawer-body')} {
    font: var(--fasrun-type-body);
    gap: 16px;
  }
/* The scroll body owns its padding. Keep the footer border flush with it. */
${standard('.fr-drawer-form:has(> .fr-form-body)')} {
    gap: 0;
  }
${standard('.fr-form-card')}, ${standard('.fr-section-heading')} {
    padding: 14px 16px;
    gap: 16px;
    min-width: 0;
  }
${standard('.fr-form-card + .fr-form-card')} { margin-top: 16px; }
${standard('.fr-form-body-grid')} { display:grid; align-content:start; }
${standard('.fr-form-body-grid > .fr-form-card + .fr-form-card')} { margin-top:0; }
${standard('.fr-form-card.fr-settings-list')} { padding:0; }
${standard('.fr-settings-list > .fr-setting-row + .fr-setting-row')} { border-top:1px solid var(--fasrun-border-subtle); }
${standard('.fr-form-card > header')} { margin-bottom: 12px; }
${standard('.fr-form-card h3')}, ${standard('.fr-section-heading > b')} {
    font: var(--fasrun-type-card-title);
  }
${standard('.fr-section-heading > small')} { font: 400 12px/1.5 var(--fasrun-font-sans); }
${standard('.fr-setting-row')} {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 10px 16px;
  }
${standard('.fr-setting-row b')}, ${standard('.fr-setting-row > .fr-setting-label')} {
    font: 500 13px/1.4 var(--fasrun-font-sans);
  }
${standard('.fr-setting-row small')} { font: 400 12px/1.45 var(--fasrun-font-sans); margin-top: 2px; }
${standard('.fr-form-grid')}, ${standard('.two-col-fields')} {
    display: grid;
    grid-template-columns: repeat(2,minmax(0,1fr));
    gap: 16px;
    align-items: start;
  }
${standard(':is(.field-group, .form-group, .form-field)')}, ${standard(':is(label:has(> :is(input:not([type=checkbox],[type=radio]),textarea,select,.fr-select)))')} {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    min-width: 0;
    gap: 6px;
    margin: 0;
  }
${standard(':is(.fr-form-card,fieldset):not(.fr-form-stack) > .field-group + .field-group')} {
    margin-top: 16px;
  }
${standard(':is(.fr-form-grid,.two-col-fields,.fr-form-stack) > :is(.field-group,.form-group,.form-field)')} {
    margin: 0;
  }
${standard('label:not(.fr-form-caption)')}, ${standard('legend')}, ${standard('.field-label')}, ${standard('.form-label')}, ${standard('.field-group > span:first-child')} {
    font: var(--fasrun-type-label);
    color: var(--fasrun-color-text-secondary);
    margin-block: 0;
  }
${standard(':is(input:not([type=checkbox],[type=radio],[type=hidden],[type=range],[type=color],[type=file],[type=button],[type=submit],[type=reset],[type=image]), select, button[role=combobox], .field-frame):not(.field-frame *, .field-search, [type=search])')} {
    box-sizing: border-box;
    height: var(--fasrun-control-height);
    padding: 0 11px;
    font: 400 13px/1.4 var(--fasrun-font-sans);
  }
${standard('input.has-suffix')} { padding-right: 48px; }
${standard('textarea:not([role=combobox])')} {
    padding: 8px 11px;
    font: 400 13px/1.5 var(--fasrun-font-sans);
  }
${standard('.hint-muted')}, ${standard('.field-hint')}, ${standard('.form-hint')}, ${standard(':is(.field-group,.form-group,.form-field) > small')} {
    font: var(--fasrun-type-caption);
    color: var(--fasrun-color-text-muted);
    margin-top: 2px;
  }
@media(max-width:768px) {
    ${standard('.fr-form-grid')}, ${standard('.two-col-fields')} { grid-template-columns: minmax(0,1fr); }
  }
.fr-drawer {
    font: 400 13px/1.5 var(--fasrun-font-sans);
  }
${drawer('.fr-form-card')}, ${drawer('.d-card')}, ${drawer('.fr-form-body button[aria-pressed]:not([role=switch])')} {
    border-radius:var(--fasrun-radius, 3px);
  }
${drawer(':is(.fr-form-footer, .drawer-footer) button:not([role=switch],[role=combobox],[data-icon-only])')} {
    font:500 13px/1.2 var(--fasrun-font-sans);
    padding:0 12px;
    gap:6px;
    box-sizing:border-box;
    height:var(--fr-drawer-action-size);
    border-radius:var(--fasrun-radius, 3px);
  }
.fr-drawer > .fr-overlay-content > .drawer-body {
    flex:1; min-height:0; overflow:auto; overscroll-behavior:contain;
    padding:var(--fr-drawer-body);
    gap:16px;
  }
.fr-drawer > .fr-overlay-content > .drawer-footer {
    flex:none; padding:var(--fr-drawer-footer);
    border-top:1px solid var(--fasrun-border-default);
    gap:var(--fasrun-space-2);
  }
.fr-drawer > header:not([data-custom-heading]) {
    padding:var(--fr-drawer-header-y) var(--fr-drawer-inset);
    gap:var(--fasrun-space-2);
    height:auto;
    min-height:0;
    border-bottom:1px solid var(--fasrun-border-default);
  }
.fr-drawer > header:not([data-custom-heading]) :is(h2,.drawer-title) {
    font:var(--fasrun-type-section-title);
    margin:0;
    overflow-wrap:anywhere;
  }
.fr-drawer > :is(header,.drawer-header,.fr-drawer-header) > button:not([role=tab]),.fr-drawer > :is(header,.drawer-header,.fr-drawer-header) :is(.fr-drawer-actions > button,.fr-drawer-action,.drawer-back),:where(.fr-drawer) .fr-drawer-close {
    box-sizing:border-box;
    height:var(--fr-drawer-action-size);
    border-radius:var(--fr-drawer-action-radius);
  }
.fr-drawer > header > button:not([data-icon-only],.icon-btn,.fr-drawer-close,[role=tab],:is(:has(> svg:only-child)[aria-label])) {
    padding:0 12px;
    gap:6px;
    font:500 13px/1.2 var(--fasrun-font-sans);
  }
.fr-drawer > header > :is([data-icon-only],button.icon-btn),:where(.fr-drawer) .fr-drawer-close {
    width:var(--fr-drawer-action-size);
    min-width:var(--fr-drawer-action-size);
    padding:0;
    flex:none;
  }
:where(.fr-drawer) .fr-drawer-close {
    display:inline-flex;
    align-items:center;
    justify-content:center;
    border:1px solid var(--fasrun-border-default);
    background:var(--fasrun-bg-surface);
    color:var(--fasrun-color-text-primary);
    box-shadow:none;
    cursor:pointer;
    transition:background-color .15s,border-color .15s;
  }
:where(.fr-drawer) .fr-drawer-close:disabled {opacity:var(--fasrun-opacity-disabled);cursor:not-allowed}
:where(.fr-drawer) .fr-drawer-close svg { width:var(--fr-drawer-icon); height:var(--fr-drawer-icon); }
:where(.fr-drawer) .fr-drawer-close:is(:hover,:focus-visible) {
    background:var(--fasrun-bg-subtle);
    border-color:var(--fasrun-border-strong);
  }
:where(.fr-drawer) .fr-drawer-close:focus-visible { outline:2px solid var(--fasrun-color-primary); outline-offset:2px; }
.fr-drawer[data-fullscreen] {
    width: 100vw;
    height: 100vh;
    height: 100dvh;
    max-width: none;
    border: none;
    animation: none;
  }
.fr-drawer[data-fullscreen] > header {
    height: 58px;
    padding: 0 var(--fr-drawer-inset);
    background: var(--fasrun-bg-surface);
  }
.fr-drawer[data-fullscreen] > .fr-overlay-content {
    padding: 0;
    display: flex;
    background: var(--fasrun-bg-canvas);
  }
`;
