export const ACTION_CSS = `
button.fr-btn {
  --ink:#06f;--hover:#478fff;--pressed:#0052cc;--ring:color-mix(in srgb,var(--ink) 20%,transparent);
  --surface:var(--fasrun-color-surface,#fff);--tint:color-mix(in srgb,var(--ink) 10%,var(--surface));
  --down:color-mix(in srgb,var(--ink) 18%,var(--surface));
  display:inline-flex;align-items:center;justify-content:center;vertical-align:middle;
  color:var(--fasrun-color-text-secondary,#58595b);background:var(--surface);
  border:1px solid var(--fr-input-border,#bfc0c2);cursor:pointer;
}
button.fr-btn[hidden]{display:none}
.fr-btn-icon {display:inline-flex;align-items:center;pointer-events:none}
.fr-btn :where(.fr-btn-icon svg,svg[width="24"]){width:16px;height:16px;flex:none}
.fr-btn:is([data-button-size=sm],[data-button-size=xs]) :where(.fr-btn-icon svg,svg[width="24"]){width:14px;height:14px}
.fr-btn[data-fasrun-button-variant^=danger]{--ink:#f23620;--hover:#ff604e;--pressed:#be2b19}
[data-theme=dark] .fr-btn:not([data-fasrun-button-variant=primary],[data-fasrun-button-variant=danger]){--ink:var(--fasrun-brand-500);--hover:#91bbff;--pressed:#aecfff}
[data-theme=dark] .fr-btn[data-fasrun-button-variant=danger-outline]{--ink:#ff8678;--hover:#ffa99e;--pressed:#ffc1ba}
button.fr-btn[data-fasrun-button-variant=dashed]{border-style:dashed}
.fr-btn[data-fasrun-button-variant]:enabled:is(:hover,:focus-visible){color:var(--ink);border-color:currentColor;background:var(--tint)}
.fr-btn[data-fasrun-button-variant]:enabled:active{color:var(--pressed);border-color:currentColor;background:var(--down)}
button.fr-btn:disabled{color:var(--fr-input-hint,#a6a7a9);background:var(--fasrun-bg-subtle,#eeeff0);border-color:var(--fasrun-border-default,#dfe1e4);cursor:not-allowed;opacity:1}
button.fr-btn:is([data-fasrun-button-variant=secondary],[data-fasrun-button-variant=danger-outline]){color:var(--ink);border-color:currentColor;background:var(--surface)}
button.fr-btn:is([data-fasrun-button-variant=secondary],[data-fasrun-button-variant=danger-outline]):enabled:is(:hover,:focus-visible):not(:active){color:var(--hover)}
button.fr-btn:is([data-fasrun-button-variant=rimless],[data-fasrun-button-variant=link]){background:transparent;border-color:transparent}
button.fr-btn[data-fasrun-button-variant=link]{color:var(--ink)}
button.fr-btn:is([data-fasrun-button-variant=rimless],[data-fasrun-button-variant=link]):enabled{border-color:transparent}
button.fr-btn:is([data-fasrun-button-variant=primary],[data-fasrun-button-variant=danger]){background:var(--ink);color:white;border-color:transparent;font-weight:500!important}
button.fr-btn:is([data-fasrun-button-variant=primary],[data-fasrun-button-variant=danger]):enabled:is(:hover,:focus-visible){background:var(--hover);color:white;border-color:transparent}
button.fr-btn:is([data-fasrun-button-variant=primary],[data-fasrun-button-variant=danger]):enabled:active{background:var(--pressed)}
button.fr-btn[data-fasrun-button-variant=shadow]{--elevation:0 8px 16px #0002;background:var(--surface);border-color:transparent;box-shadow:var(--elevation)}
button.fr-btn[data-fasrun-button-variant=shadow]:enabled:is(:hover,:focus-visible,:active){background:var(--surface);border-color:transparent;color:var(--ink)}
button.fr-btn[data-fasrun-button-variant=shadow]:enabled:active{--elevation:0 1px 2px #0003}
button.fr-btn[data-fasrun-button-variant=shadow]:disabled{background:var(--fasrun-bg-subtle)}
button.fr-btn[data-fasrun-button-variant=ghost]{background:transparent;color:inherit;border-color:color-mix(in srgb,currentColor 40%,transparent);--ring:color-mix(in srgb,currentColor 25%,transparent)}
button.fr-btn[data-fasrun-button-variant=ghost]:enabled:is(:hover,:focus-visible){color:inherit;border-color:currentColor;background:color-mix(in srgb,currentColor 12%,transparent)}
button.fr-btn[data-fasrun-button-variant=ghost]:enabled:active{background:color-mix(in srgb,currentColor 20%,transparent)}
button.fr-btn[data-fasrun-button-variant]:disabled:not([data-fasrun-button-variant=default],[data-fasrun-button-variant=dashed],[data-fasrun-button-variant=rimless],[data-fasrun-button-variant=shadow]){opacity:.5}
button.fr-btn[data-fasrun-button-variant]:focus-visible{outline:none;box-shadow:0 0 0 2px var(--ring),var(--elevation,0 0 transparent)}
@media(forced-colors:active){button.fr-btn[data-fasrun-button-variant]:focus-visible{outline:2px solid Highlight;outline-offset:2px}}
`;
export const FORM_LABEL_CSS = `
.fr-form-label{display:flex;align-items:center;gap:6px;min-width:0;text-align:start}
.fr-form-label .fr-form-caption{
  position:relative;display:inline-block;font:500 14px/20px var(--fasrun-font-sans,sans-serif);
  color:var(--fasrun-color-text-primary);overflow-wrap:anywhere
}
.fr-form-star{position:absolute;inset-inline-end:calc(100% + 2px);color:#f23620}
.fr-form-optional{font-size:12px;font-weight:400;color:var(--fasrun-color-text-muted);margin-inline-start:4px}
.fr-form-help{display:inline-flex;position:relative;flex:none}
.fr-form-help>button{display:grid;place-items:center;cursor:help;padding:0;background:none;border:0;color:var(--fasrun-color-text-muted)}
.fr-form-help>button:is(:hover,:focus-visible){color:var(--fasrun-brand-500)}
.fr-form-help>[role=tooltip]{position:absolute;inset-block-end:calc(100% + 6px);left:50%;transform:translateX(-50%);padding:6px 10px;border-radius:3px;z-index:10;min-width:80px;width:max-content;max-width:min(240px,55vw);background:#2c2d2e;color:white;font:400 12px/18px var(--fasrun-font-sans,sans-serif);white-space:normal;overflow-wrap:anywhere}
`;
export const LINK_CSS = `
a.fr-link{display:inline-flex;align-items:center;gap:6px;color:#06f;text-decoration:none;font-size:inherit}
a.fr-link:is(:hover,:focus-visible){color:#0052cc}
a.fr-link:is(:hover,:focus-visible,[data-inverse=true]) span{text-decoration:underline;text-underline-offset:3px}
a.fr-link[data-inverse=true]{color:white}
a.fr-link[data-inverse=true]:hover{color:#cce0ff}
.fr-popconfirm{position:fixed;inset:auto;margin:0;box-sizing:border-box;width:min(240px,calc(100vw - 16px));padding:12px 10px 10px;background:var(--fasrun-bg-surface);color:var(--fasrun-color-text-primary);overflow:visible;z-index:1550;border:1px solid var(--fasrun-border-default);border-radius:3px;box-shadow:0 10px 20px #0002;font:var(--fasrun-type-body)}
.fr-popconfirm>span{display:flex;gap:6px;align-items:center;overflow-wrap:anywhere}
.fr-popconfirm>span:first-child svg{color:#f90;flex:none}
.fr-popconfirm>span:last-child{margin-top:16px;justify-content:end}
.fr-popconfirm::before{content:'';position:absolute;width:8px;height:8px;background:inherit;border:inherit;border-width:1px 0 0 1px;transform:translate(-50%,-50%) rotate(var(--angle,45deg))}
.fr-popconfirm[data-arrow=top]::before{top:0;left:var(--pointer-x)}
.fr-popconfirm[data-arrow=bottom]::before{top:100%;left:var(--pointer-x);--angle:225deg}
.fr-popconfirm[data-arrow=left]::before{left:0;top:var(--pointer-y);--angle:-45deg}
.fr-popconfirm[data-arrow=right]::before{left:100%;top:var(--pointer-y);--angle:135deg}
`;
