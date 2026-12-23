// Framework-free so the standalone installation wizard can use the same rules as the portal.
export const FORM_SIZES = {
  md: { height: 36, fontSize: 14, padding: 14, gap: 8 },
  sm: { height: 32, fontSize: 13, padding: 12, gap: 6 },
  xs: { height: 28, fontSize: 12, padding: 10, gap: 6 },
} as const;
export type FormSize = keyof typeof FORM_SIZES;

export function buttonMetrics(size: FormSize, iconOnly = false) {
  const scale = FORM_SIZES[size];
  return {
    boxSizing: 'border-box' as const,
    height: scale.height,
    ...(iconOnly ? { width: scale.height } : {}),
    padding: iconOnly ? 0 : '0 ' + scale.padding + 'px',
    gap: iconOnly ? 0 : scale.gap,
    borderRadius: 8,
    fontFamily: 'inherit',
    fontSize: scale.fontSize,
    fontWeight: 600,
    lineHeight: 1.2,
    whiteSpace: 'nowrap' as const,
  };
}

const sizes = (Object.keys(FORM_SIZES) as FormSize[]).map((size) => {
  const m = buttonMetrics(size);
  const selector = size === 'md' ? '[data-fasrun-form]' : '[data-fasrun-form] [data-size="' + size + '"]';
  return `${selector} {
    --fasrun-control-height: ${m.height}px;
    --fasrun-control-font: ${m.fontSize}px;
    --fasrun-button-padding: ${m.padding};
    --fasrun-button-gap: ${m.gap}px;
  }`;
});

const focusTargets = `
[data-fasrun-focus] :focus-visible:not(.field-frame input),
:is(.field-input, .field-select, button.fr-select[role=combobox]):focus,
button.fr-select[aria-expanded=true],
.field-frame:focus-within:not(:has([aria-invalid=true]))`;

export const FASRUN_FORM_CSS = `
${sizes.join('\n')}
[data-fasrun-form] {
  --fasrun-control-radius: ${buttonMetrics('md').borderRadius}px;
  --fasrun-field-gap: 4px;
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
  font-weight: 600;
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
[data-fasrun-form] .field-label { font-size: 14px; font-weight: 600; line-height: 1.5; }
[data-fasrun-form] .hint-muted { font-size: 13px; line-height: 1.5; }
[data-fasrun-form] :is(.field-input,.field-select) {
  width: 100%;
  min-width: 0;
  padding: 0 12px;
  font-weight: 400;
  line-height: 1.5;
}
[data-fasrun-form] .field-select { font-size: 13px; font-weight: 500; }
/* Focus is independent of the optional form sizing scope. Page-specific border
   shorthands (including drawer grids) must not reset the active control. */
.field-input::placeholder,
.field-search > input::placeholder,
.field-search > svg {
  color: var(--fasrun-color-placeholder, #94a3b8);
  opacity: 1;
}
.field-search > svg { pointer-events: none; }
.field-search > .kbd { color: var(--text-faint, var(--fasrun-color-text-muted, #475569)); }
${focusTargets} {
  outline: none !important;
  border-color: var(--fasrun-brand-500, #2563eb) !important;
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--fasrun-brand-500, #2563eb) 12%, transparent) !important;
}
@media (forced-colors: none) {
  /* Keep a visible edge on borderless keyboard targets without changing layout. */
  [data-fasrun-focus] :focus-visible:not(input, textarea, select, .field-input, .field-select, .fr-select) {
    outline: 1px solid var(--fasrun-brand-500, #2563eb) !important;
    outline-offset: -1px;
  }
}
@media (forced-colors: active) {
  ${focusTargets} { outline: 2px solid Highlight !important; }
}
[data-fasrun-form] .field-input.has-suffix { padding-right: 48px; }
[data-fasrun-form] textarea.field-input { height: auto; min-height: var(--fasrun-control-height); padding-block: 10px; }
`;
