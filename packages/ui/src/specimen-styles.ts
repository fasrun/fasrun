export const SPECIMEN_CSS = `
.ds-type{font:var(--fr-sample-type)}
.ds-ramp i,.ds-chips i{background:var(--fr-sample-swatch)}
.ds-tones strong{color:var(--fr-sample-ink)}
.ds-scale span{border-radius:var(--fr-sample-radius,var(--fasrun-radius));box-shadow:var(--fr-sample-shadow,none)}
.ds-date-invalid{color:var(--fasrun-color-danger-text)}
.ds-inverse{background:var(--fasrun-color-primary)}
.ds-sample-heading{display:flex;align-items:baseline;flex-wrap:wrap;gap:var(--fasrun-space-2)}
.ds-sample-heading code,.ds-variant code{font:400 var(--fasrun-font-size-sm)/var(--fasrun-line-height-sm) var(--fasrun-font-mono);color:var(--fasrun-color-text-secondary);overflow-wrap:anywhere}
.ds-variant{display:grid;min-width:120px}
.ds-row,.ds-scale,.ds-ramp,.ds-tones{display:grid;gap:12px;align-items:center;margin-top:16px}
.ds-row{grid-template-columns:110px minmax(0,1fr) minmax(0,1fr) minmax(0,1.2fr) auto}
.ds-row :is(.fr-select,.fr-date-picker){width:100%}
.ds-scale{grid-template-columns:repeat(auto-fit,minmax(min(130px,100%),1fr))}
.ds-ramp{grid-template-columns:repeat(auto-fit,minmax(82px,1fr));gap:6px}
.ds-ramp i,.ds-chips i{display:block;box-shadow:inset 0 0 0 1px var(--fasrun-border-subtle);height:32px;border-radius:var(--fasrun-radius)}
.ds-tones{overflow-x:auto;font-size:var(--fasrun-font-size-sm);border-top:1px solid var(--fasrun-border-default);padding-top:14px}
.ds-chips{display:grid;grid-template-columns:repeat(7,minmax(74px,1fr));gap:6px;margin-block:6px}
.ds-scale span,.ds-tones small,.ds-ramp small,.ds-row>strong{font:var(--fasrun-font-size-xs)/var(--fasrun-line-height-xs) var(--fasrun-font-mono);color:var(--fasrun-color-text-secondary)}
.ds-ramp small,.ds-tones small{display:block}
.ds-scale span{padding:10px;text-align:center;background:var(--fasrun-bg-surface);border:1px solid var(--fasrun-border-default)}
.ds-scale+.ds-scale{margin-top:20px}
.ds-scale:last-child{margin-bottom:12px}
@media(max-width:740px){.ds-row{grid-template-columns:repeat(2,minmax(0,1fr))}.ds-row>strong{grid-column:1/-1}}
`;
