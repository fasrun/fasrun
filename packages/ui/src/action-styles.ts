export const ACTION_CSS = `
:is(button,a).fr-btn {
  --fr-btn-hover-contrast:var(--fasrun-color-primary-hover-text);--fr-btn-active-contrast:var(--fasrun-color-primary-active-contrast);--fr-btn-ink:var(--fasrun-btn-primary);--fr-btn-hover:var(--fasrun-btn-primary-hover);--fr-btn-pressed:var(--fasrun-btn-primary-active);--fr-btn-pressed-ink:var(--fasrun-color-primary-active-text);
  --fr-btn-ring:var(--fasrun-btn-focus);--fr-btn-surface:var(--fasrun-btn-surface);
  --fr-btn-tint:var(--fasrun-color-primary-weak);--fr-btn-down:var(--fasrun-color-primary-weak-hover);
  display:inline-flex;align-items:center;justify-content:center;vertical-align:middle;
  color:var(--fasrun-color-text-secondary);background:var(--fr-btn-surface);
  border:1px solid var(--fasrun-btn-border);cursor:pointer;
}
:is(button,a).fr-btn[hidden]{display:none}
.fr-btn[data-embedded]{font:inherit;white-space:normal;box-sizing:border-box;padding:0;border:0;gap:var(--fasrun-space-1);border-radius:var(--fasrun-radius-control)}
.fr-btn[data-embedded][data-fasrun-button-variant=rimless]{color:inherit}
.fr-btn-icon {display:inline-flex;align-items:center;pointer-events:none}
.fr-btn :where(.fr-btn-icon svg,svg[width="24"]){width:16px;height:16px;flex:none}
.fr-btn:is([data-button-size=sm],[data-button-size=xs]) :where(.fr-btn-icon svg,svg[width="24"]){width:14px;height:14px}
.fr-btn[data-fasrun-button-variant^=danger]{--fr-btn-hover-contrast:var(--fasrun-color-danger-hover-text);--fr-btn-active-contrast:var(--fasrun-color-text-inverse);--fr-btn-ink:var(--fasrun-color-danger);--fr-btn-hover:var(--fasrun-color-danger-hover);--fr-btn-pressed:var(--fasrun-color-danger-active);--fr-btn-pressed-ink:var(--fasrun-color-danger-text);--fr-btn-ring:var(--fasrun-color-danger);--fr-btn-tint:var(--fasrun-color-danger-bg);--fr-btn-down:var(--fasrun-color-danger-bg)}
:is(button,a).fr-btn[data-fasrun-button-variant=dashed]{border-style:dashed}
.fr-btn[data-fasrun-button-variant]:is(:enabled,a[href]):is(:hover,:focus-visible){color:var(--fr-btn-ink);border-color:currentColor;background:var(--fr-btn-tint)}
.fr-btn[data-fasrun-button-variant]:is(:enabled,a[href]):active{color:var(--fr-btn-pressed-ink);border-color:currentColor;background:var(--fr-btn-down)}
:is(button,a).fr-btn:is([data-fasrun-button-variant=secondary],[data-fasrun-button-variant=danger-outline]){color:var(--fr-btn-ink);border-color:currentColor;background:var(--fr-btn-surface)}
:is(button,a).fr-btn:is([data-fasrun-button-variant=secondary],[data-fasrun-button-variant=danger-outline]):is(:enabled,a[href]):is(:hover,:focus-visible):not(:active){color:var(--fasrun-color-link-hover-text);border-color:var(--fr-btn-hover)}
:is(button,a).fr-btn:is([data-fasrun-button-variant=rimless],[data-fasrun-button-variant=link]){background:transparent;border-color:transparent}
:is(button,a).fr-btn[data-fasrun-button-variant=link]{color:var(--fr-btn-ink)}
:is(button,a).fr-btn:is([data-fasrun-button-variant=rimless],[data-fasrun-button-variant=link]):is(:enabled,a[href]){border-color:transparent}
:is(button,a).fr-btn:is([data-fasrun-button-variant=primary],[data-fasrun-button-variant=danger]){background:var(--fr-btn-ink);color:var(--fasrun-color-text-inverse);border-color:transparent;font-weight:500}
:is(button,a).fr-btn:is([data-fasrun-button-variant=primary],[data-fasrun-button-variant=danger]):is(:enabled,a[href]):is(:hover,:focus-visible){background:var(--fr-btn-hover);color:var(--fr-btn-hover-contrast);border-color:transparent}
:is(button,a).fr-btn:is([data-fasrun-button-variant=primary],[data-fasrun-button-variant=danger]):is(:enabled,a[href]):active{background:var(--fr-btn-pressed);color:var(--fr-btn-active-contrast)}
:is(button,a).fr-btn[data-fasrun-button-variant=danger-outline]:is(:enabled,a[href]):is(:hover,:focus-visible):not(:active){color:var(--fasrun-color-danger-text)}
:is(button,a).fr-btn[data-fasrun-button-variant=shadow]{--fr-panel-elevation:var(--fasrun-shadow-overflow);background:var(--fr-btn-surface);border-color:transparent;box-shadow:var(--fr-panel-elevation)}
:is(button,a).fr-btn[data-fasrun-button-variant=shadow]:is(:enabled,a[href]):is(:hover,:focus-visible,:active){background:var(--fr-btn-surface);border-color:transparent;color:var(--fr-btn-ink)}
:is(button,a).fr-btn[data-fasrun-button-variant=shadow]:is(:enabled,a[href]):active{--fr-panel-elevation:var(--fasrun-shadow-xs)}
:is(button,a).fr-btn[data-fasrun-button-variant=shadow]:is(:disabled,[aria-disabled=true]){background:var(--fasrun-bg-disabled)}
:is(button,a).fr-btn[data-fasrun-button-variant=ghost]{background:transparent}
:is(button,a).fr-btn[data-fasrun-button-variant]:is(:disabled,[aria-disabled=true]){color:var(--fasrun-btn-disabled-text);background:var(--fasrun-btn-disabled-bg);border-color:var(--fasrun-border-default);cursor:not-allowed;opacity:1}
:is(button,a).fr-btn[data-fasrun-button-variant]:focus-visible{outline:2px solid var(--fr-btn-ring);outline-offset:2px;box-shadow:var(--fr-panel-elevation,0 0 transparent)}
@media(forced-colors:active){:is(button,a).fr-btn[data-fasrun-button-variant]:focus-visible{outline:2px solid Highlight;outline-offset:2px}}

`;
export const FORM_LABEL_CSS = `
.fr-form-label{display:flex;align-items:center;gap:6px;min-width:0;text-align:start}
.fr-form-label .fr-form-caption{
  position:relative;display:inline-block;font:var(--fasrun-type-label);
  color:var(--fasrun-color-text-primary);overflow-wrap:anywhere
}
.fr-form-star{margin-inline-start:3px;color:var(--fasrun-color-danger-text)}
.fr-form-optional{font-size:12px;font-weight:400;color:var(--fasrun-color-text-muted);margin-inline-start:4px}
.fr-form-help{display:inline-flex;position:relative;flex:none}
.fr-form-help>button{display:grid;place-items:center;cursor:help;padding:0;background:none;border:0;color:var(--fasrun-color-text-muted)}
.fr-form-help>button:is(:hover,:focus-visible){color:var(--fasrun-color-primary)}
.fr-form-help>[role=tooltip]{position:fixed;inset:auto;margin:0;border:0;padding:6px 10px;border-radius:var(--fasrun-radius);z-index:var(--fasrun-z-dropdown);min-width:80px;width:max-content;max-width:min(240px,55vw);background:var(--fasrun-bg-tooltip);color:var(--fasrun-color-text-inverse);font:400 12px/18px var(--fasrun-font-sans,sans-serif);white-space:normal;overflow-wrap:anywhere}
`;
export const LINK_CSS = `
a.fr-link{display:inline-flex;align-items:center;gap:6px;color:var(--fasrun-color-link);text-decoration:none;font-size:inherit}
a.fr-link:is(:hover,:focus-visible){color:var(--fasrun-color-link-hover-text)}
a.fr-link:is(:hover,:focus-visible) span{text-decoration-color:var(--fasrun-color-link-hover)}
a.fr-link:is(:hover,:focus-visible,[data-inverse=true]) span{text-decoration-line:underline;text-underline-offset:3px}
a.fr-link[data-inverse=true]{color:var(--fasrun-color-text-inverse)}
a.fr-link[data-inverse=true]:hover{color:var(--fasrun-color-text-inverse)}
.fr-popconfirm{position:fixed;inset:auto;margin:0;box-sizing:border-box;width:min(240px,calc(100vw - 16px));padding:12px 10px 10px;background:var(--fasrun-bg-surface);color:var(--fasrun-color-text-primary);overflow:visible;z-index:var(--fasrun-z-popconfirm);border:1px solid var(--fasrun-border-default);border-radius:var(--fasrun-radius);box-shadow:var(--fasrun-shadow-overflow);font:var(--fasrun-type-body)}
.fr-popconfirm>span{display:flex;gap:6px;align-items:center;overflow-wrap:anywhere}
.fr-popconfirm>span:first-child svg{flex:none}
.fr-popconfirm>span:last-child{margin-top:16px;justify-content:end}
.fr-popconfirm::before{content:'';position:absolute;width:8px;height:8px;background:inherit;border:inherit;border-width:1px 0 0 1px;transform:translate(-50%,-50%) rotate(var(--fr-loading-angle,45deg))}
.fr-popconfirm[data-arrow=top]::before{top:0;left:var(--fr-popconfirm-x)}
.fr-popconfirm[data-arrow=bottom]::before{top:100%;left:var(--fr-popconfirm-x);--fr-loading-angle:225deg}
.fr-popconfirm[data-arrow=left]::before{left:0;top:var(--fr-popconfirm-y);--fr-loading-angle:-45deg}
.fr-popconfirm[data-arrow=right]::before{left:100%;top:var(--fr-popconfirm-y);--fr-loading-angle:135deg}
`;
