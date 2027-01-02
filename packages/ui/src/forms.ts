import { controlHeights, fontSizes, FASRUN_VARIABLES_CSS } from './token-source.js';
// Framework-free so the standalone installation wizard can use the same rules as the portal.
export const FORM_SIZES = {
  lg: { height: controlHeights.lg, fontSize: fontSizes.md, padding: 14, gap: 8 },
  md: { height: controlHeights.md, fontSize: fontSizes.md, padding: 12, gap: 6 },
  sm: { height: controlHeights.sm, fontSize: fontSizes.sm, padding: 10, gap: 5 },
  xs: { height: controlHeights.xs, fontSize: fontSizes.xs, padding: 8, gap: 4 },
} as const;
export type FormSize = keyof typeof FORM_SIZES;

const BUTTON_SIZES = {
  lg: FORM_SIZES.lg,
  md: { fontSize: fontSizes.md, padding: 15, gap: 5 },
  sm: { fontSize: fontSizes.xs, padding: 9, gap: 4 },
  xs: { fontSize: fontSizes.xs, padding: 7, gap: 4 },
};
export type ButtonSize = keyof typeof BUTTON_SIZES;

export function buttonMetrics(size: ButtonSize, iconOnly = false) {
  const height = size === 'md' ? 'var(--fasrun-control-height)' : 'var(--fasrun-control-height-' + size + ')';
  return { height, ...(iconOnly ? { width: height } : {}) };
}

const buttonStyles = Object.entries(BUTTON_SIZES)
  .map(
    ([size, scale]) =>
      '.fr-btn:where([data-button-size=' +
      size +
      ']:not([data-embedded])) {' +
      'font-size:' +
      scale.fontSize +
      'px;padding:0 ' +
      scale.padding +
      'px;gap:' +
      scale.gap +
      'px;}',
  )
  .join('\n');

const sizes = (Object.keys(FORM_SIZES) as FormSize[]).map((size) => {
  const m = FORM_SIZES[size];
  const selector = ['[data-fasrun-form] [data-size="' + size + '"]', '[data-fasrun-control-size="' + size + '"]'].join(
    ', ',
  );
  return `${selector} {
    --fasrun-control-height: var(--fasrun-control-height-${size});
    --fasrun-control-font: ${m.fontSize}px;
    --fasrun-button-padding: 0 ${m.padding}px;
    --fasrun-button-gap: ${m.gap}px;
  }`;
});

const focusTargets = `
[data-fasrun-focus] :focus-visible:not(.field-frame input, .fr-btn),
:is(input[data-fr-input]:not([data-fr-input=embedded]), .field-input, .field-select, button.fr-select[role=combobox]):focus:not(.field-frame input),
button.fr-select[aria-expanded=true],
.field-frame:focus-within`;

export const FORM_RULES = `
.fr-btn:where(:not([data-embedded])) {
  box-sizing:border-box; border-radius:var(--fasrun-radius-control); white-space:nowrap;
  font-family:inherit; font-weight:400; line-height:1.2;
}
${buttonStyles}
.fr-btn[data-icon-only]:not([data-embedded]) {padding:0;gap:0}
.fr-native-select{font:var(--fasrun-type-body-sm);min-height:var(--fasrun-control-height);padding-inline:var(--fasrun-space-2);background:var(--fasrun-bg-surface);color:var(--fasrun-color-text-primary);border:1px solid var(--fasrun-border-control);border-radius:var(--fasrun-radius-control)}
.fr-native-select:focus-visible{box-shadow:var(--fasrun-focus-ring)}

:is(button,a).fr-btn[data-fasrun-button-variant=subtle]:not(:disabled,[aria-disabled=true]){
 --surface:var(--fasrun-bg-subtle);border-color:transparent;
}

${sizes.join('\n')}
:where([data-fasrun-form]) {
  --fasrun-control-font: ${FORM_SIZES.md.fontSize}px;
  --fasrun-button-padding: 0 ${FORM_SIZES.md.padding}px;
  --fasrun-button-gap: ${FORM_SIZES.md.gap}px;
}
[data-fasrun-form] {
  --fasrun-control-radius: var(--fasrun-radius, 3px);
  --fasrun-field-gap: 6px;
  --fasrun-form-gap: 16px;
}
[data-fasrun-form] :is(.btn, .field-input, .field-select) {
  box-sizing: border-box;
  height: var(--fasrun-control-height);
  border-radius: var(--fasrun-control-radius);
  font-family: inherit;
  font-size: var(--fasrun-control-font);
}
[data-fasrun-form] .btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--fasrun-button-gap);
  padding: var(--fasrun-button-padding);
  font-weight: 400;
  line-height: 1.2;
  white-space: nowrap;
}
[data-fasrun-form] .btn[data-icon-only] {
  width: var(--fasrun-control-height);
  padding: 0;
}
[data-fasrun-form] .field-group {
  display: flex;
  flex-direction: column;
  gap: var(--fasrun-field-gap);
  min-width: 0;
  margin-bottom: var(--fasrun-form-gap);
}
[data-fasrun-form] .field-group:last-child { margin-bottom: 0; }
[data-fasrun-form] .field-label { font: var(--fasrun-type-label); }
[data-fasrun-form] .hint-muted { font-size: 13px; line-height: 1.5; }
[data-fasrun-form] :is(.field-input,.field-select) {
  width: 100%;
  min-width: 0;
  padding: 0 12px;
  font-weight: 400;
  line-height: 1.5;
}
[data-fasrun-form] .field-select { font-size: 13px; font-weight: 400; }
/* Settings editors use the same compact controls inside and outside a dialog. */
[data-fasrun-form=settings] {
  font: var(--fasrun-type-body);
}
form[data-fasrun-form=settings] h2 { font: var(--fasrun-type-section-title); }
form[data-fasrun-form=settings] h3 { font: var(--fasrun-type-card-title); }
[data-fasrun-form=settings] .fr-form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr));
  gap: var(--fasrun-form-gap);
  margin-block: var(--fasrun-form-gap);
}
[data-fasrun-form=settings] label:has(> input[data-fr-input]) {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--fasrun-field-gap);
  min-width: 0;
  font: var(--fasrun-type-label);
}
/* Anonymous label text occupies the first cell. Keep the mark inside the label. */
[data-fasrun-form=settings] label:has(> input[data-fr-input]:required) {
  display:grid;
  grid-template-columns:fit-content(calc(100% - 1em)) 1fr;
  column-gap:0;
}
[data-fasrun-form=settings] label:has(> input[data-fr-input]:required)::after {
  content:'*';
  grid-area:1 / 2;
  margin-inline-start:3px;
  color:var(--fasrun-color-danger-text);
}
[data-fasrun-form=settings] label > input[data-fr-input]:required {grid-area:2 / 1 / auto / -1}
[data-fasrun-form=settings] input[data-fr-input=default] {
  height: var(--fasrun-control-height);
  padding-inline: 12px;
}
[data-fasrun-form=settings] .fr-form-radio {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-block: 8px;
  font: var(--fasrun-type-body);
}
[data-fasrun-form=settings] .fr-form-radio input {
  width: 16px;
  height: 16px;
  margin: 0;
  accent-color: var(--fasrun-color-accent);
}
[data-fasrun-form] .field-input.has-suffix { padding-right: 48px; }
[data-fasrun-form] textarea.field-input { height: auto; min-height: var(--fasrun-control-height); padding-block: 10px; }

.fr-segmented {
  display: inline-flex;
  align-items: center;
  background: var(--fasrun-bg-subtle);
  border: 1px solid var(--fasrun-border-default);
  border-radius: var(--fasrun-radius, 3px);
  padding: 3px;
  gap: 2px;
  flex-shrink: 0;
}
.fr-segmented > button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  background: transparent;
  color: var(--fasrun-color-text-secondary);
  font-family: inherit;
  padding: 5px 12px;
  border-radius: var(--fasrun-radius, 3px);
  border: 1px solid transparent;
  font-size: 13px;
  line-height: 1.2;
  font-weight: 500;
  white-space: nowrap;
  gap: 6px;
}
.fr-segmented > button:hover:not([aria-pressed='true']) {
  background: var(--fasrun-bg-hover);
  color: var(--fasrun-color-text-primary);
}
.fr-segmented > button[aria-pressed='true'] {
  color: var(--fasrun-color-accent);
  background: var(--fasrun-bg-surface);
  border-color: var(--fasrun-border-default);
  box-shadow: var(--fasrun-shadow-xs);
  font-weight: 500;
}

/* Opt-in drawer forms share typography, card spacing and a pinned action row. */
.fr-form-heading{display:flex;flex-direction:column;align-items:flex-start;gap:6px}
.fr-form-heading>span{padding:1px 7px;border:1px solid color-mix(in srgb,var(--fasrun-color-primary) 16%,var(--fasrun-color-primary-weak-hover));border-radius: var(--fasrun-radius, 3px);font:var(--fasrun-type-caption);background:var(--fasrun-color-primary-weak);color:var(--fasrun-color-primary-text)}
.fr-form-heading>h2{margin:0;font:var(--fasrun-type-section-title);letter-spacing:-.02em;color:var(--fasrun-color-text-primary)}
.fr-drawer>.fr-overlay-content:has(>.fr-drawer-form){padding:0;overflow:hidden}
.fr-drawer-form[data-fasrun-form]{display:flex;flex-direction:column;height:100%;color:var(--fasrun-color-text-primary);font:var(--fasrun-type-body)}
.fr-drawer-form .fr-form-body{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;background:var(--fasrun-bg-canvas);padding:20px 24px}
.fr-drawer-form .fr-form-card{background:var(--fasrun-bg-surface);border:1px solid var(--fasrun-border-default);border-radius: var(--fasrun-radius, 3px);box-shadow:var(--fasrun-shadow-xs);padding:16px 17px 14px}
.fr-drawer-form .fr-form-card+.fr-form-card{margin-top:16px}
.fr-drawer-form .fr-form-card>header{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:13px}
.fr-drawer-form .fr-form-card h3{margin:0;font:var(--fasrun-type-card-title)}
.fr-drawer-form .fr-form-toggle{display:inline-flex;align-items:center;gap:4px;padding:0;background:transparent;border:0;color:var(--fasrun-color-text-secondary);font:500 12px/1.5 var(--fasrun-font-sans);cursor:pointer}
.fr-drawer-form .fr-form-toggle[aria-expanded=true] svg{transform:rotate(180deg)}
.fr-drawer-form .fr-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--fasrun-form-gap)}
.fr-drawer-form .fr-form-grid>.field-group{margin:0}
.fr-drawer-form .fr-form-full{grid-column:1/-1}
.fr-drawer-form[data-fasrun-form] .field-label{font:var(--fasrun-type-label)}
.fr-drawer-form .field-required{margin-inline-start:3px;color:var(--fasrun-color-danger-text)}
.fr-drawer-form[data-fasrun-form] :is(.field-input,button.fr-select[role=combobox]){color:var(--fasrun-color-text-primary);background:var(--fasrun-bg-surface);font:400 var(--fasrun-control-font)/1.5 var(--fasrun-font-sans);padding-inline:10px}
.fr-drawer-form[data-fasrun-form] textarea.field-input{min-height:76px;padding-block:8px;resize:vertical}
.fr-drawer-form>.fr-form-footer{display:flex;flex:none;align-items:center;justify-content:flex-end;gap:8px;padding:12px 24px;border-top:1px solid var(--fasrun-border-default);background:var(--fasrun-bg-surface)}
.fr-drawer-form>.fr-form-footer button{box-shadow:var(--fasrun-shadow-xs)}
@media(max-width:540px){
 .fr-drawer>header:has(.fr-form-heading),.fr-drawer-form .fr-form-body,.fr-drawer-form>.fr-form-footer{padding-inline:14px}
 .fr-drawer-form .fr-form-grid{grid-template-columns:minmax(0,1fr)}
}

/* Keep plain inputs in the layout flow. Only counters and compound searches need a frame. */
:root, [data-theme] {
  --fr-input-hint: var(--fasrun-color-placeholder);
  --fr-input-border: var(--fasrun-border-control);
}
.fr-input.field-frame {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: text;
}
:where(input[data-fr-input=default], input[data-fr-input=decorated], .fr-input.field-frame) {
  width: 100%;
  min-width: 0;
}
/* Native fields share the same edge as Input. Embedded inputs leave it to the frame. */
:where(textarea.field-input, select.field-select, input.field-input:not([data-fr-input])) {
  border: 1px solid var(--fr-input-border);
  border-radius: var(--fasrun-radius);
}
input[data-fr-input=default],
.fr-input.field-frame,
.field-frame:has(> input[data-fr-input=embedded][type=search]),
.field-frame.field-search {
  padding: 0 9px;
}
/* Decorated controls keep their existing icon and shortcut insets. */
:is(input[data-fr-input=default], input[data-fr-input=decorated], .fr-input.field-frame,
    .field-frame:has(> input[data-fr-input=embedded][type=search]), .field-frame.field-search) {
  box-sizing: border-box;
  min-width: 0;
  height: var(--fasrun-control-height);
  border: 1px solid var(--fr-input-border);
  border-radius: var(--fasrun-radius, 3px);
  background: var(--fr-input-surface, var(--fasrun-bg-surface));
  color: var(--fr-input-text, var(--fasrun-color-text-primary));
  font: 400 14px/1.5 var(--fasrun-font-sans, sans-serif);
}
:is(.fr-input.field-frame > input, .field-frame.field-search > input,
    .field-frame > input[data-fr-input=embedded][type=search]) {
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0;
  margin: 0;
  box-sizing: border-box;
  background: transparent;
  border: 0;
  color: inherit;
  font: inherit;
}
.search-wrap.field-search > input[data-fr-input=decorated] { padding-inline: 31px 40px; }
input[data-fr-input].mono, .fr-input.field-frame > input.mono { font-family: var(--fasrun-font-mono, monospace); }
input[data-fr-input]::placeholder,
.fr-input.field-frame > input::placeholder { color: var(--fr-input-hint); opacity: 1; }
.fr-input-count {
  flex: none;
  color: var(--fr-input-hint);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
  user-select: none;
}
input[data-fr-input=default]:disabled,
input[data-fr-input=decorated]:disabled,
.fr-input.field-frame:has(input:disabled) {
  --fr-input-surface: var(--fasrun-bg-subtle);
  --fr-input-text: var(--fr-input-hint);
  cursor: not-allowed;
}
.fr-input > input:disabled { cursor: not-allowed; }
.fr-input.field-frame.fr-number-input {
  padding-right: 0;
  gap: 4px;
}
.fr-number-input > input { appearance: textfield; }
.fr-number-input > input::-webkit-inner-spin-button,
.fr-number-input > input::-webkit-outer-spin-button { appearance: none; margin: 0; }
input[data-fr-input]:not([data-fr-input=embedded]):enabled:read-write:hover,
textarea.field-input:enabled:read-write:hover,
select.field-select:enabled:hover,
.field-frame:hover:has(> input:enabled:read-write) {
  border-color: var(--fasrun-border-hover);
}

.fr-number-steps {
  flex: none;
  display: grid;
  grid-template-rows: repeat(2, minmax(0, 1fr));
  width: 22px;
  height: 100%;
  border-left: 1px solid var(--fr-input-border);
}
.fr-number-steps button {
  display: grid;
  place-items: center;
  margin: 0;
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--fasrun-color-text-secondary);
  cursor: pointer;
}
.fr-number-steps button:first-child svg { transform: rotate(180deg); }
.fr-number-steps button + button { border-top: 1px solid var(--fr-input-border); }
.fr-number-steps button:hover:enabled { color: var(--fasrun-color-primary); }
.fr-number-steps button:disabled { color: var(--fr-input-hint); cursor: not-allowed; }
.fr-number-steps button:disabled svg { opacity:var(--fasrun-opacity-disabled); }
.fr-number-input:has(input:disabled) { --fr-input-border: var(--fasrun-border-default); }

`;

export const FORM_GUARDS = `
[data-fasrun-form=settings] button[data-fasrun-button-variant]:not([data-icon-only]) {
  min-width: 60px;
  padding: 0 15px;
  font: var(--fasrun-type-body);
}
/* Focus is independent of the optional form sizing scope. Page-specific border
   shorthands (including drawer grids) must not reset the active control. */
/* A compound control owns its focus indicator on the frame. Keep the
   inner text input free of browser and page rings, even in forced colors. */
.field-frame input:focus {
  outline: none;
  box-shadow: none;
}
.field-input::placeholder,
.field-search > input::placeholder,
.field-search > svg {
  color: var(--fasrun-color-placeholder);
  opacity: 1;
}
.field-search > svg { pointer-events: none; }
.field-search > :is(.kbd, kbd) { color: var(--fasrun-color-text-muted); }
.field-search.field-frame:focus-within { background: var(--fasrun-bg-surface); }
:where(${focusTargets}) {
  outline: none;
  border-color: var(--fasrun-border-focus);
  box-shadow: var(--fasrun-focus-ring);
}
/* Preserve validation color without losing the frame's focus halo. */
.field-frame:focus-within:has([aria-invalid=true]), input[data-fr-input][aria-invalid=true]:focus, .field-input[aria-invalid=true]:focus, .fr-select[aria-invalid=true]:focus {
 box-shadow:var(--fasrun-focus-ring-danger);
  border-color: var(--fasrun-color-danger);
}
@media (forced-colors: none) {
  /* Keep a visible edge on borderless keyboard targets without changing layout. */
  [data-fasrun-focus] :focus-visible:not(input, textarea, select, .field-input, .field-select, .fr-select, .fr-btn) {
    outline: 1px solid var(--fasrun-color-primary);
    outline-offset: -1px;
  }
}
@media (forced-colors: active) {
  :where(${focusTargets}) { outline: 2px solid Highlight; }
}

.fr-number-input:has(input:enabled:invalid) { border-color: var(--fasrun-color-danger); }
input[data-fr-input=default][aria-invalid=true],
.field-frame:has(> input[aria-invalid=true]) { border-color: var(--fasrun-color-danger); }
`;

// The installation wizard consumes the standalone forms entry without a theme provider.
export const FASRUN_FORM_CSS = FASRUN_VARIABLES_CSS + '\n' + FORM_RULES + FORM_GUARDS;
