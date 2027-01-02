const thumb = (pseudo: string) => `
.fr-slider input[type=range]::${pseudo}{
  appearance:none;box-sizing:border-box;width:16px;height:16px;border:2px solid var(--fr-slider-color);background:var(--fasrun-color-surface);border-radius:50%
}
.fr-slider input[type=range]:focus-visible::${pseudo}{outline:2px solid var(--fr-slider-color);outline-offset:2px}
.fr-slider input[type=range]:enabled::${pseudo}:hover{transform:scale(1.125);border-color:var(--fasrun-color-primary)}
`;
export const SLIDER_CSS = `
.fr-slider{--fr-slider-color:var(--fasrun-color-primary);--fr-slider-track:var(--fasrun-border-default);display:inline-flex;align-items:center;gap:16px;width:100%;min-width:0;color:var(--fasrun-color-text-secondary);vertical-align:middle}
.fr-slider-control{position:relative;display:block;flex:1;min-width:24px;height:var(--fasrun-control-height)}
.fr-slider-control[data-labels=true]{margin-bottom:16px}
.fr-slider:not([data-disabled]) .fr-slider-control:hover{--fr-slider-color:var(--fasrun-color-primary-hover);--fr-slider-track:var(--fasrun-border-strong)}
.fr-slider[data-disabled]{--fr-slider-color:var(--fasrun-border-control)}
.fr-slider-track{position:absolute;top:calc(50% - 3px);left:8px;right:8px;height:6px;background:var(--fr-slider-track);border-radius:99px;pointer-events:none}
.fr-slider-fill{position:absolute;height:100%;background:var(--fr-slider-color);border-radius:99px}
.fr-slider-stop,.fr-slider-mark{position:absolute;transform:translateX(-50%);top:calc(50% - 2px);font-size:12px;line-height:16px;white-space:nowrap}
.fr-slider-stop[data-tick=true]::before,.fr-slider-mark::before{content:'';position:absolute;top:-8px;width:2px;height:5px;left:50%;transform:translateX(-50%);background:var(--fr-slider-track)}
.fr-slider-mark::before{box-sizing:border-box;top:-15px;width:10px;height:10px;border:2px solid var(--fr-slider-track);background:var(--fasrun-color-surface);border-radius:50%}
.fr-slider-mark[data-active=true]::before{border-color:var(--fr-slider-color)}
.fr-slider .fr-slider-control>input[type=range]{appearance:none;position:absolute;inset:0;display:block;box-sizing:border-box;height:var(--fasrun-control-height);width:100%;min-width:0;padding:0;margin:0;background:transparent;box-shadow:none;border:0;outline:none;cursor:pointer}
.fr-slider[data-disabled] .fr-slider-control input{cursor:not-allowed}
${thumb('-webkit-slider-thumb')}
${thumb('-moz-range-thumb')}
.fr-slider input[type=range]::-moz-range-track{background:transparent}
.fr-slider-inputs{display:flex;align-items:center;gap:6px;min-width:0}
.fr-slider-inputs input[type=number]{width:80px;max-width:100%;min-width:0;appearance:textfield}
.fr-slider-inputs input::-webkit-inner-spin-button{appearance:none}
.fr-slider-inputs:has(input+input)::before{content:'–';order:1}
.fr-slider-inputs input+input{order:2}
@media(forced-colors:active){.fr-slider{--fr-slider-color:Highlight;--fr-slider-track:GrayText;forced-color-adjust:none}}
`;
