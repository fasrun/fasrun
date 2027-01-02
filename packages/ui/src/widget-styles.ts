export const WIDGET_CSS = `
.fr-run-status>svg{color:var(--fr-status-icon)}
.fr-run-status{
  display:inline-flex;align-items:center;gap:6px;padding:2px 10px;
  border-radius:var(--fasrun-radius-full);font-size:var(--fasrun-font-size-xs);font-weight:600;
  background-color:var(--fr-status-bg);color:var(--fr-status-ink);
}
.fr-skeleton>i[data-shape=square]{border-radius:var(--fasrun-radius)}
.fr-percent:empty{background:var(--fr-segments-empty-fill)}
.fr-percent>span{background:var(--fr-segments-part-fill)}
.fr-timeline-dot{color:var(--fr-timeline-dot-ink)}
.fr-typography[data-strong]{font-weight:600}
.fr-action-group,.fr-action{display:inline-flex;align-items:center;vertical-align:middle;gap:var(--fasrun-space-1)}
.fr-action-group[data-gap=s]{gap:var(--fasrun-space-2)}
.fr-action-group[data-gap=m]{gap:var(--fasrun-space-3)}
.fr-action-group[data-gap=l]{gap:var(--fasrun-space-5)}
.fr-action-group[data-gap=xl]{gap:var(--fasrun-space-6)}
.fr-action{border:0;padding:0;background:none;cursor:pointer;color:var(--fasrun-color-primary);font:var(--fasrun-type-body);white-space:nowrap}
.fr-action svg{width:16px;height:16px}
.fr-action[data-kind=text]{color:var(--fasrun-color-text-secondary)}
.fr-action:hover:enabled{color:var(--fasrun-color-link-hover-text)}
.fr-action[data-danger]{color:var(--fasrun-color-danger-text)}
.fr-action:hover:enabled[data-danger]{color:var(--fasrun-color-danger-text)}
.fr-action:disabled{opacity:var(--fasrun-opacity-disabled);cursor:not-allowed}
.fr-action:focus-visible{outline:2px solid var(--fasrun-border-focus);outline-offset:2px}
.fr-action-group>.fr-dropdown>button.fr-btn{color:var(--fasrun-color-primary)}

.fr-check,.fr-check-group{display:inline-flex;align-items:center;gap:var(--fasrun-space-2);vertical-align:middle;font:var(--fasrun-type-body);color:var(--fasrun-color-text-primary)}
.fr-check-group{gap:var(--fasrun-space-4);flex-wrap:wrap}
.fr-check-group[data-layout=vertical]{flex-direction:column;align-items:start;gap:var(--fasrun-space-2)}
.fr-check{cursor:pointer}
.fr-check:has(input:disabled){cursor:not-allowed;color:var(--fasrun-color-text-muted)}
.fr-check input[type=checkbox]{appearance:none;box-sizing:border-box;display:grid;place-content:center;flex:none;width:14px;height:14px;margin:0;padding:0;border:1px solid var(--fasrun-border-control);border-radius:2px;background:var(--fasrun-bg-surface);cursor:inherit}
.fr-check input[type=checkbox]:is(:checked,:indeterminate){border-color:var(--fasrun-color-primary);background:var(--fasrun-color-primary)}
.fr-check input:checked:after{content:"";width:4px;height:8px;border:solid var(--fasrun-color-text-inverse);border-width:0 2px 2px 0;transform:translateY(-1px) rotate(45deg)}
.fr-check input:indeterminate:after{content:"";width:8px;height:2px;background:var(--fasrun-color-text-inverse);border:none;transform:none}
.fr-check:hover input:enabled{border-color:var(--fasrun-border-hover)}
.fr-check input:focus-visible{outline:2px solid var(--fasrun-border-focus);outline-offset:2px}
.fr-check input:disabled{opacity:var(--fasrun-opacity-disabled)}
.fr-divider{display:flex;align-items:center;color:var(--fasrun-color-text-primary);font:var(--fasrun-type-body);font-weight:var(--fasrun-font-weight-medium);margin-block:var(--fasrun-space-4);--fr-slider-stroke:1px solid var(--fasrun-border-default)}
.fr-divider[data-dashed]{--fr-slider-stroke:1px dashed var(--fasrun-border-default)}
.fr-divider[aria-orientation=vertical]{display:inline-block;height:1em;vertical-align:middle;border-inline-start:var(--fr-slider-stroke);margin:0 var(--fasrun-space-2)}
.fr-divider[aria-orientation=horizontal]:before,.fr-divider[aria-orientation=horizontal]:after{content:"";flex:1;border-top:var(--fr-slider-stroke)}
.fr-divider[data-orientation=left]:before,.fr-divider[data-orientation=right]:after{flex:0 0 20px}
.fr-divider>span{padding-inline:var(--fasrun-space-3);overflow-wrap:anywhere}
.fr-divider[data-bordered]>span{border:var(--fr-slider-stroke);border-radius:var(--fasrun-radius);padding-block:var(--fasrun-space-1)}
.fr-divider[data-plain]{font-weight:400;color:var(--fasrun-color-text-secondary)}
.fr-collapse{background:var(--fasrun-bg-surface);border:1px solid var(--fasrun-border-default);border-radius:var(--fasrun-radius);font:var(--fasrun-type-body)}
.fr-collapse>div+div{border-top:1px solid var(--fasrun-border-default)}
.fr-collapse-head{display:flex;align-items:center;padding-inline-end:12px}
.fr-collapse-head>button{display:flex;flex:1;align-items:center;gap:8px;padding:10px 12px;color:inherit;font:inherit;text-align:start;cursor:pointer;background:none;border:none}
.fr-collapse-head>button>span{display:flex}
.fr-collapse-head>button[aria-expanded=true]>span:first-child svg{transform:rotate(90deg)}
.fr-collapse-head>button:disabled{cursor:not-allowed;opacity:var(--fasrun-opacity-disabled)}
.fr-collapse-head>button:hover:enabled{color:var(--fasrun-color-primary)}
.fr-collapse[data-position=end] .fr-collapse-head>button{flex-direction:row-reverse;justify-content:space-between;padding-inline-end:0}
.fr-collapse [role=region]{padding:0 12px 12px 36px;color:var(--fasrun-color-text-secondary)}
.fr-highlight mark{background:var(--fasrun-color-warning-bg);color:var(--fasrun-color-warning-text);font-weight:var(--fasrun-font-weight-bold)}


a.fr-btn{text-decoration:none}
:is(button,a).fr-btn[data-ghost][data-fasrun-button-variant]:is(:enabled,a[href]):not(:hover,:active,:focus-visible){background:transparent;color:var(--fr-btn-ink);border-color:currentColor}
:is(button,a).fr-btn[data-danger]{--fr-btn-ink:var(--fasrun-color-danger-text);--fr-btn-tint:var(--fasrun-color-danger-bg);color:var(--fr-btn-ink)}
.fr-card{min-width:0;box-sizing:border-box;border-radius:var(--fasrun-radius);background:var(--fasrun-bg-surface);padding:var(--fasrun-card-padding);transition:box-shadow .16s}
.fr-card[data-bordered=true]{border:1px solid var(--fasrun-border-default)}
.fr-card>header,.fr-section-title{display:flex;align-items:center;justify-content:space-between;gap:var(--fasrun-space-3);margin-bottom:var(--fasrun-space-3)}
.fr-card>header h3{margin:0;font:var(--fasrun-type-card-title)}
.fr-card>header p{margin:2px 0 0;font-size:12px;color:var(--fasrun-color-text-muted)}
.fr-card-cover{margin:calc(-1 * var(--fasrun-card-padding)) calc(-1 * var(--fasrun-card-padding)) var(--fasrun-card-padding);overflow:hidden;border-radius:var(--fasrun-radius) var(--fasrun-radius) 0 0}
.fr-card-cover>img{display:block;width:100%}
.fr-card[data-hover="1"]:hover{box-shadow:var(--fasrun-shadow-xs)}
.fr-card[data-hover="2"]:hover{box-shadow:var(--fasrun-shadow-sm)}
.fr-card[data-hover="3"]:hover{box-shadow:var(--fasrun-shadow-md)}
.fr-card[data-hover="4"]:hover{box-shadow:var(--fasrun-shadow-lg)}
.fr-empty{overflow-wrap:anywhere}
.fr-loading-wrap{position:relative}
.fr-loading-wrap[aria-busy=true]>div{opacity:var(--fasrun-opacity-loading)}
.fr-loading-wrap>.fr-loading{position:absolute;inset:0;justify-content:center}
.fr-loading[data-inverse],.fr-loading[data-inverse] svg{color:var(--fasrun-color-text-inverse)}
.fr-meter[data-position=right]{flex-direction:row-reverse}
.fr-meter[data-position=top]{flex-direction:column}
.fr-meter[data-position=top] .fr-meter-rail{flex:auto;width:100%}
.fr-input-addon,.fr-input-leading,.fr-input-suffix,.fr-input-action{display:inline-flex;align-items:center;gap:4px;color:var(--fasrun-color-text-secondary);white-space:nowrap}
.fr-input-leading[data-divider]{border-inline-end:1px solid var(--fasrun-border-default);padding-inline-end:8px}
.fr-input-suffix[data-divider]{border-inline-start:1px solid var(--fasrun-border-default);padding-inline-start:8px}
.fr-input-addon{height:100%;padding-inline:9px;background:var(--fasrun-bg-subtle)}
.fr-input-addon:first-child{margin-inline-start:-9px;border-inline-end:1px solid var(--fasrun-border-control)}
.fr-input-addon:last-child{margin-inline-end:-9px;border-inline-start:1px solid var(--fasrun-border-control)}
.fr-input-action{border:0;background:none;padding:0;cursor:pointer}
.fr-input-action:enabled:hover{color:var(--fasrun-color-primary)}
.fr-input-action.fr-input-clear{display:grid;place-items:center;border-radius:50%;width:14px;height:14px;background:var(--fasrun-color-text-muted);color:var(--fasrun-color-text-inverse)}
.fr-input-action.fr-input-clear:hover{background:var(--fasrun-color-primary);color:var(--fasrun-color-text-inverse)}
.fr-input:not(:hover,:focus-within)>.fr-input-clear{visibility:hidden}
.fr-input[data-clearable] input::-webkit-search-cancel-button{display:none}
.fr-input-validated{display:grid;gap:4px;min-width:0}
.fr-input-validated [role=alert],.fr-error{color:var(--fasrun-color-danger-text);font-size:var(--fasrun-font-size-xs)}
.fr-input-tag{box-sizing:border-box;border:1px solid var(--fasrun-border-control);border-radius:var(--fasrun-radius);background:var(--fasrun-bg-surface);min-height:var(--fasrun-control-height);white-space:pre-wrap;overflow-wrap:anywhere;padding:3px 9px;font:var(--fasrun-type-body)}
.fr-input-tag:empty::before{content:attr(data-placeholder);color:var(--fasrun-color-placeholder);pointer-events:none}
.fr-input-tag:focus{outline:0;box-shadow:var(--fasrun-focus-ring);border-color:var(--fasrun-border-focus)}
.fr-input-tag [data-tag]{padding:1px 5px;border-radius:var(--fasrun-radius);background:var(--fasrun-bg-selected);color:var(--fasrun-color-primary)}
.fr-input-tag [data-unknown]{background:var(--fasrun-color-danger-bg);color:var(--fasrun-color-danger-text)}
.fr-textarea[data-count]>textarea{padding-bottom:22px}
.fr-textarea[data-count]>small{position:absolute;inset-inline-end:14px;bottom:4px;pointer-events:none}
:is(input[data-fr-input],.fr-textarea textarea,.fr-input.field-frame,.fr-date-picker.field-frame,.fr-time,.fr-select)[data-borderless]:not([aria-invalid=true]){border-color:transparent;background:transparent}


.fr-badge-wrap{display:inline-flex;position:relative;vertical-align:middle}
.fr-badge-wrap>.fr-badge{position:absolute;top:0;left:100%;transform:translate(-50%,-50%);box-shadow:0 0 0 1px var(--fasrun-bg-surface);pointer-events:none}
.fr-badge[data-dot]{width:6px;min-width:6px;height:6px;padding:0}
.fr-ribbon{position:relative}
.fr-ribbon>span:last-child{position:absolute;top:50%;right:-5px;transform:translateY(-50%);border-radius:3px 0 0 3px;padding:1px 5px;color:var(--fasrun-color-text-inverse);font:var(--fasrun-type-label)}
.fr-ribbon>span:last-child:after{content:"";position:absolute;right:0;bottom:100%;border:3px solid transparent;border-bottom-color:var(--fasrun-border-strong);border-left-color:var(--fasrun-border-strong)}
.fr-user-select,.fr-option,.fr-option>span>span,.fr-radio,.fr-radio-group,.fr-compact,.fr-percent,.fr-skeleton{display:inline-flex;align-items:center;vertical-align:middle;min-width:0;gap:8px}
.fr-option{font:var(--fasrun-type-body);max-width:100%}
.fr-option>span:last-child{display:grid;min-width:0}
.fr-option small,.fr-option em,.fr-timeline small,.fr-typography[data-tone=secondary],.fr-result>span{color:var(--fasrun-color-text-secondary);font-size:var(--fasrun-font-size-xs)}
.fr-option em{padding:0 4px;border-radius:var(--fasrun-radius);background:var(--fasrun-bg-subtle);font-style:normal}
.fr-option small,.fr-typography[data-ellipsis=true]{display:block;max-width:100%;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
.fr-transfer{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));border:1px solid var(--fasrun-border-default);border-radius:var(--fasrun-radius);background:var(--fasrun-bg-surface);font:var(--fasrun-type-body);container-type:inline-size}
.fr-transfer>section{padding:16px;min-width:0;display:flex;flex-direction:column;min-height:0}
.fr-transfer>section+section{border-inline-start:1px solid var(--fasrun-border-default)}
.fr-transfer>section>div:last-child{overflow:auto;max-height:300px;margin-block-start:6px}
.fr-transfer .fr-check,.fr-transfer>section>div:last-child>div{display:flex;align-items:center;justify-content:space-between;min-height:34px}
.fr-transfer .fr-check{justify-content:start}
.fr-transfer .fr-section-title>span{display:flex;gap:12px;flex-wrap:wrap}
.fr-transfer .fr-option{min-width:0;flex:1}
.fr-transfer .fr-option>span:last-child>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block}
.fr-transfer .fr-option small{display:inline;margin-inline-start:6px}
.fr-transfer .fr-check:not(:has(:disabled)):hover,.fr-transfer>section>div:last-child>div:hover{background:var(--fasrun-bg-hover)}
.fr-transfer summary{cursor:pointer}
.fr-transfer details>.fr-check{margin-inline-start:16px}
@container(max-width:480px){.fr-transfer>section{padding:8px}.fr-transfer .fr-option small{display:none}.fr-transfer .fr-section-title>span{gap:4px 8px}.fr-transfer .fr-section-title{flex-wrap:wrap}}
.fr-radio-group{gap:16px;flex-wrap:wrap}
.fr-radio{font:var(--fasrun-type-body);cursor:pointer}
.fr-radio input{margin:0;accent-color:var(--fasrun-color-primary)}
.fr-radio:has(:disabled){opacity:var(--fasrun-opacity-disabled);cursor:not-allowed}
.fr-radio-group[data-buttons],.fr-radio-group:has(.fr-radio-button),.fr-compact{gap:0;flex-wrap:nowrap}
.fr-radio-group[data-buttons] .fr-radio,.fr-radio-button{position:relative;justify-content:center;box-sizing:border-box;border:1px solid var(--fasrun-border-control);padding-inline:12px;height:var(--fasrun-control-height);border-radius:var(--fasrun-radius);background:var(--fasrun-bg-surface)}
.fr-radio-group[data-buttons] input,.fr-radio-button input{opacity:0;position:absolute;inset:0;width:100%;height:100%;cursor:inherit}
.fr-radio-group[data-buttons] .fr-radio:has(:checked),.fr-radio-button:has(:checked){color:var(--fasrun-color-primary);border-color:currentColor;z-index:1}
.fr-radio:has(:focus-visible){outline:2px solid var(--fasrun-border-focus);outline-offset:1px}
.fr-compact>:not(:first-child),.fr-radio-button+.fr-radio-button{margin-left:-1px;border-top-left-radius:0;border-bottom-left-radius:0}
.fr-compact>:not(:last-child){border-top-right-radius:0;border-bottom-right-radius:0}
.fr-compact>*:is(:hover,:focus-within){position:relative;z-index:1}
.fr-segmented[data-buttons]{background:var(--fasrun-bg-subtle);padding:3px;border-radius:var(--fasrun-radius-xs)}
.fr-segmented[data-buttons] .fr-radio{background:none;border:0;height:var(--fasrun-control-height-sm);flex:1;white-space:nowrap}
.fr-segmented[data-buttons] .fr-radio:has(:checked){background:var(--fasrun-bg-surface);box-shadow:var(--fasrun-shadow-sm)}
.fr-segmented[data-buttons] .fr-radio:hover:not(:has(:disabled)){color:var(--fasrun-color-primary)}
.fr-block{display:flex}
.fr-skeleton{display:flex;--fr-skeleton-size:24px;gap:12px;min-height:var(--fr-skeleton-size)}
.fr-skeleton[data-size=middle]{--fr-skeleton-size:32px}
.fr-skeleton[data-size=large]{--fr-skeleton-size:40px}
.fr-skeleton>*{background:linear-gradient(100deg,var(--fasrun-bg-disabled),var(--fasrun-bg-subtle),var(--fasrun-bg-disabled));background-size:200% 100%}
@media(prefers-reduced-motion:no-preference){.fr-skeleton>*{animation:fr-avatar-load 1.5s infinite linear}}
.fr-skeleton>i{width:var(--fr-skeleton-size);aspect-ratio:1;border-radius:50%;flex:none}
.fr-skeleton>span{width:70%;height:calc(var(--fr-skeleton-size) * .45);border-radius:var(--fasrun-radius)}
.fr-percent{display:flex;width:100%;gap:1px;border-radius:var(--fasrun-radius);overflow:hidden}
.fr-percent>span{height:100%;transition:opacity .15s,transform .15s}
.fr-percent[data-effect=fade]:hover>span:not(:hover){opacity:.5}
.fr-percent[data-effect=zoom]>span:hover{transform:scaleX(1.05)}
.fr-result{display:grid;justify-items:center;gap:10px;padding:20px;font:var(--fasrun-type-body);text-align:center}
.fr-result strong{font:var(--fasrun-type-title)}
.fr-result>svg{color:var(--fasrun-color-primary)}
.fr-result[data-tone=success]>svg,.fr-typography[data-tone=success]{color:var(--fasrun-color-success-text)}
.fr-result[data-tone=warning]>svg,.fr-typography[data-tone=warning]{color:var(--fasrun-color-warning-text)}
.fr-result[data-tone=error]>svg,.fr-typography[data-tone=danger]{color:var(--fasrun-color-danger-text)}
.fr-list ul,.fr-timeline{padding:0;list-style:none;margin:0;font:var(--fasrun-type-body)}
.fr-list[data-bordered=true]{border:1px solid var(--fasrun-border-default);border-radius:var(--fasrun-radius);padding-inline:12px}
.fr-list li{padding-block:10px}
.fr-list[data-split=true] li+li{border-block-start:1px solid var(--fasrun-border-subtle)}
.fr-list li>div,.fr-timeline li{display:flex;gap:10px;align-items:center;justify-content:space-between}
.fr-timeline li{position:relative;align-items:start;justify-content:start}
.fr-timeline li:not(:last-child){padding-bottom:16px}
.fr-timeline li:not(:last-child):before{content:"";position:absolute;top:18px;bottom:-4px;left:5px;width:1px;background:var(--fasrun-border-default)}
.fr-timeline i{display:block;box-sizing:border-box;border:2px solid;border-radius:50%;width:10px;height:10px;margin-top:6px}
.fr-timeline small{display:block}


.fr-backdrop[data-mask=false],.fr-backdrop[data-mask=false]::before{background:transparent;backdrop-filter:none}
.fr-backdrop[data-drawer=true][data-placement=left]{justify-items:start}
.fr-backdrop[data-placement=left] .fr-drawer{animation:none}
.fr-form fieldset{display:grid;gap:var(--fasrun-space-4);padding:0;margin:0;border:none;min-width:0}
.fr-form-item,.fr-form-item>div{display:grid;gap:6px;min-width:0}
.fr-form-item small:not(.fr-error){color:var(--fasrun-color-text-secondary)}
.fr-form[data-layout=inline] fieldset{display:flex;align-items:end;flex-wrap:wrap}
.fr-form[data-layout=horizontal] .fr-form-item{grid-template-columns:minmax(96px,22%) 1fr;gap:12px}
.fr-form[data-layout=horizontal] .fr-form-label{justify-content:end;align-self:start;min-height:var(--fasrun-control-height)}
.fr-inline{display:inline-flex;gap:8px;align-items:center;max-width:100%}
.fr-inline>button,.fr-breadcrumb button:not(.fr-btn,[role=menuitem]),.fr-notice>button,.fr-tree-row button,.fr-path-picker button:not(.fr-input-action){font:inherit;border:0;margin:0;padding:0;background:none;color:inherit;cursor:pointer}
.fr-inline>button{min-height:var(--fasrun-control-height);padding-inline:8px;border-radius:var(--fasrun-radius);text-align:start;white-space:pre-wrap;overflow-wrap:anywhere}
.fr-inline>button:enabled:hover{background:var(--fasrun-bg-hover)}
.fr-inline[data-bordered=true] button{border:1px solid var(--fasrun-border-control)}
.fr-inline-editor{display:inline-flex;width:100%;min-width:0}
.fr-breadcrumb{display:flex;gap:6px;align-items:center;min-width:0;font:var(--fasrun-type-body);color:var(--fasrun-color-text-secondary)}
.fr-breadcrumb[data-size=medium]{font-size:var(--fasrun-font-size-lg)}
.fr-breadcrumb[data-size=large]{font-size:var(--fasrun-font-size-xl)}
.fr-breadcrumb>span{display:flex;align-items:center;gap:6px;min-width:0}
.fr-breadcrumb>span[aria-current]{flex-shrink:.2;color:var(--fasrun-color-text-primary);font-weight:500}
.fr-breadcrumb>span>[aria-hidden]{display:flex;color:var(--fasrun-color-text-muted)}
.fr-breadcrumb a{color:inherit;text-decoration:none}
.fr-breadcrumb a:hover,.fr-breadcrumb button:hover{color:var(--fasrun-color-primary)}
.fr-breadcrumb[data-ellipsis=true]>span>span:not(.fr-dropdown,[aria-hidden]){overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.fr-popover-anchor,.fr-popover-anchor>span:first-child{display:inline-flex;vertical-align:middle;min-width:0}
.fr-popover{position:fixed;inset:auto;margin:0;box-sizing:border-box;max-width:calc(100vw - 12px);max-height:calc(100dvh - 12px);background:var(--fasrun-bg-surface);color:var(--fasrun-color-text-primary);font:var(--fasrun-type-body);border:1px solid var(--fasrun-border-subtle);padding:0;border-radius:var(--fasrun-radius);box-shadow:var(--fasrun-shadow-overflow);z-index:var(--fasrun-z-dropdown);overflow:visible}
.fr-popover-body{display:block;padding:12px;overflow:auto;box-sizing:border-box;max-height:calc(100dvh - 16px)}
.fr-popover[data-arrow]::before{content:'';position:absolute;width:8px;height:8px;background:inherit;border:solid var(--fasrun-border-subtle);border-width:1px 0 0 1px;pointer-events:none}
.fr-popover[data-side=bottom]::before{left:50%;top:0;transform:translate(-50%,-50%) rotate(45deg)}
.fr-popover[data-side=top]::before{left:50%;bottom:0;transform:translate(-50%,50%) rotate(225deg)}
.fr-popover[data-side=left]::before{top:50%;right:0;transform:translate(50%,-50%) rotate(135deg)}
.fr-popover[data-side=right]::before{top:50%;left:0;transform:translate(-50%,-50%) rotate(-45deg)}
.fr-popover:is([data-arrow=topLeft],[data-arrow=bottomLeft])::before{left:20px}
.fr-popover-body>strong{display:block;margin-bottom:8px}
.fr-popover-footer{display:flex;gap:8px;justify-content:end;margin-top:14px}
.fr-icon-picker,.fr-path-panel{display:grid;gap:8px}
.fr-icon-picker>span:last-child{display:grid;grid-template-columns:repeat(6,1fr);gap:4px;overflow:auto}
.fr-path-picker{position:relative;display:flex;align-items:center;min-width:0;height:var(--fasrun-control-height);font:var(--fasrun-type-body);background:var(--fasrun-bg-surface);border:1px solid var(--fasrun-border-control);box-sizing:border-box;border-radius:var(--fasrun-radius)}
.fr-path-picker:focus-within{box-shadow:var(--fasrun-focus-ring);border-color:var(--fasrun-border-focus)}
.fr-path-picker[data-borderless]{border-color:transparent}
.fr-path-picker[data-status=error]{border-color:var(--fasrun-color-danger)}
.fr-path-picker[data-status=warning]{border-color:var(--fasrun-color-warning)}
.fr-path-picker>.fr-popover-anchor,.fr-path-picker>.fr-popover-anchor>span:first-child{width:100%;height:100%}
.fr-path-picker .fr-popover-anchor>span:first-child>button{display:flex;align-items:center;justify-content:space-between;gap:6px;width:100%;min-width:0;padding-inline:9px}
.fr-path-picker button[data-empty=true]{color:var(--fasrun-color-placeholder)}
.fr-path-picker button>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fr-path-picker>button:last-child{position:absolute;right:8px;background:var(--fasrun-bg-surface);display:flex}
.fr-path-picker:has(>button:last-child) button[aria-haspopup]>svg{visibility:hidden}
.fr-path-panel>span:last-child{display:flex;overflow:auto;max-width:calc(100vw - 48px)}
.fr-path-panel>span:last-child>span{flex:none;min-width:152px;overflow:auto;max-height:260px}
.fr-path-panel>span:last-child>span+span{border-inline-start:1px solid var(--fasrun-border-default)}
.fr-tree-row{display:flex;align-items:center;gap:6px;padding-inline:8px}
.fr-tree-row>button{display:flex;align-items:center;gap:8px;height:var(--fasrun-control-height)}
.fr-tree-row>button:last-child{flex:1;justify-content:space-between}
.fr-tree-row:hover{background:var(--fasrun-bg-hover)}
.fr-tree-row[data-active=true]{background:var(--fasrun-bg-selected);color:var(--fasrun-color-primary)}
.fr-tree-row button:disabled,.fr-path-picker button:disabled{cursor:not-allowed;color:var(--fasrun-color-text-muted)}
.fr-notifications{position:fixed;z-index:var(--fasrun-z-toast);display:grid;gap:12px;width:min(360px,calc(100vw - 40px));max-height:calc(100dvh - 40px);font:var(--fasrun-type-body)}
.fr-notifications:is([data-position=topRight],[data-position=bottomRight]){right:20px}
.fr-notifications:is([data-position=topLeft],[data-position=bottomLeft]){left:20px}
.fr-notifications:is([data-position=top],[data-position=bottom]){left:50%;transform:translateX(-50%)}
.fr-notice{display:flex;gap:10px;align-items:start;background:var(--fasrun-bg-surface);color:var(--fasrun-color-text-primary);border-radius:var(--fasrun-radius);padding:16px;box-shadow:var(--fasrun-shadow-md);border:1px solid var(--fasrun-border-subtle);overflow-wrap:anywhere}
.fr-notice>div{flex:1}
.fr-notice>svg{color:var(--fasrun-color-primary)}
.fr-notice[data-tone=success]>svg{color:var(--fasrun-color-success)}
.fr-notice[data-tone=warning]>svg{color:var(--fasrun-color-warning)}
.fr-notice[data-tone=error]>svg,.fr-upload>[data-status=error]{color:var(--fasrun-color-danger)}
.fr-upload>div{display:flex;align-items:center;gap:8px;padding:6px 0;overflow-wrap:anywhere}
.fr-upload img{object-fit:cover;border-radius:var(--fasrun-radius)}
.fr-upload>div>span:first-of-type{flex:1}
.fr-upload small{white-space:nowrap}
.fr-number-input:has(>.fr-input-addon:last-child) .fr-input-addon{margin-inline-end:0}
.fr-number-input:not(:has(.fr-number-steps,.fr-input-addon:last-child)){padding-inline-end:9px}
.fr-slider[data-dots=false] .fr-slider-stop:before{display:none}
.fr-tag[data-minimal=false]{border:1px solid currentColor}


.ds-page-tools{display:flex;align-items:center;flex-wrap:wrap;gap:var(--fasrun-space-2)}
.ds-jump{width:min(240px,100%)}
.ds-sample-heading{scroll-margin-top:var(--fasrun-space-6)}
.ds-sample-heading:focus-visible{outline:2px solid var(--fasrun-border-focus);outline-offset:3px}
.ds-stack,.ds-fields,.ds-fields>div{display:grid;gap:var(--fasrun-space-4);min-width:0}
.ds-fields{grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));align-items:start}
.ds-fields>div{font:var(--fasrun-type-body);gap:8px}
.ds-fields code,.ds-stack>code{font:var(--fasrun-font-size-xs)/20px var(--fasrun-font-mono);color:var(--fasrun-color-text-secondary)}
.ds-fields>div>.fr-popover-anchor{justify-self:start}

`;
