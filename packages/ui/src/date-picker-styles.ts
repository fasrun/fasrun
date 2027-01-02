export const DATE_PICKER_CSS = `
.fr-date-picker {
  --fr-date-blue:var(--fasrun-color-primary);
  --fr-date-light:var(--fasrun-bg-selected);
  --fr-date-muted:var(--fasrun-color-text-muted);
  --fr-date-text:var(--fasrun-color-text-primary);
  display:inline-flex; align-items:center; gap:10px;
  width:280px; max-width:100%; height:var(--fasrun-control-height); box-sizing:border-box;
  padding:0 9px; border:1px solid var(--fasrun-border-control); border-radius:var(--fasrun-radius);
  background:var(--fasrun-bg-surface); color:var(--fr-date-text); font-size:14px;
  font-variant-numeric:tabular-nums;
}
.fr-date-picker[data-range=true]{width:280px}

.fr-date-picker:has(>input:disabled){opacity:var(--fasrun-opacity-disabled);cursor:not-allowed}
.fr-date-picker.field-frame>input {
  flex:1; min-width:0; width:0; height:100%; border:0; border-radius:0;
  padding:0; color:inherit; background:transparent; font:inherit;
}
.fr-date-picker.field-frame[data-range=true]>input[data-active=true]{background:linear-gradient(var(--fr-date-blue),var(--fr-date-blue)) left bottom / 100% 1px no-repeat}
.fr-date-picker button{
  display:grid;place-items:center;padding:0; margin:0; border:0; border-radius:0;
  background:transparent; font:inherit; color:inherit; cursor:pointer;
}
.fr-date-picker>button,.fr-date-nav button{color:var(--fasrun-color-text-secondary);width:16px;height:26px}
.fr-date-picker>button:hover,.fr-date-nav button:hover{color:var(--fr-date-blue)}
.fr-date-panel {
  display:flex;flex-direction:column;position:fixed;inset:auto;z-index:var(--fasrun-z-dropdown);box-sizing:border-box;width:max-content;max-width:calc(100vw - 16px);
  margin:0; padding:0; border:1px solid var(--fasrun-border-default);border-radius:var(--fasrun-radius);
  background:var(--fasrun-bg-surface);color:var(--fr-date-text);font:inherit;
  box-shadow:var(--fasrun-shadow-overflow);overflow:visible;
}
.fr-date-panel::before{
  content:"";position:absolute;width:10px;height:10px;background:inherit;
  left:var(--fr-date-pointer);top:-6px;transform:rotate(45deg);box-shadow:var(--fasrun-shadow-xs);
}
.fr-date-panel[data-side=top]::before{top:auto;bottom:-6px;transform:rotate(225deg)}
.fr-date-month{box-sizing:border-box;width:280px;min-width:0;padding:0 12px 8px}
.fr-date-heading{display:flex;align-items:center;justify-content:center;position:relative;color:var(--fr-date-blue);height:48px}
.fr-date-nav{position:absolute;left:2px;display:flex}
.fr-date-nav[data-forward=true]{left:auto;right:2px}
.fr-date-nav button{width:26px}
.fr-date-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));grid-auto-rows:30px;place-items:center}
.fr-date-grid>span{color:var(--fr-date-muted);font-weight:600}
.fr-date-grid>.fr-date-other{font-weight:400}
.fr-date-grid button{position:relative;width:100%;height:24px}
.fr-date-grid button[data-range=true]::before{
  content:"";position:absolute;inset:0;background:var(--fr-date-light);
}
.fr-date-grid button[data-range=true][data-start=true]::before{left:50%}
.fr-date-grid button[data-range=true][data-end=true]::before{right:50%}
.fr-date-grid button span{position:relative;box-sizing:border-box;width:24px;line-height:24px;border-radius:var(--fasrun-radius)}
.fr-date-grid button:hover span,.fr-date-grid button[data-cursor=true] span{background:var(--fr-date-light);color:var(--fr-date-blue)}
.fr-date-grid button[aria-current=date] span,.fr-date-grid button[data-cursor=true] span{color:var(--fr-date-blue);box-shadow:inset 0 0 0 1px var(--fr-date-blue)}
.fr-date-grid button[aria-pressed=true] span{background:var(--fasrun-color-primary);color:var(--fasrun-color-text-inverse)}
.fr-date-picker button:disabled{color:var(--fr-date-muted);opacity:var(--fasrun-opacity-disabled);cursor:not-allowed}
.fr-date-grid button:disabled span{color:inherit;box-shadow:none;background:none}
.fr-date-live{position:absolute;clip-path:inset(50%);height:1px;width:1px;overflow:hidden}
.fr-date-picker.field-frame:not(:has(input:disabled)):hover{border-color:var(--fasrun-border-hover)}


.fr-date-picker.field-frame:has(input:disabled){background:var(--fasrun-bg-subtle);opacity:var(--fasrun-opacity-disabled)}
.fr-date-picker .fr-date-clear{visibility:hidden;color:var(--fr-date-muted)}
.fr-date-picker:is(:hover,:focus-within,[data-open=true]) .fr-date-clear{visibility:visible}
.fr-date-panel::before{display:none}
.fr-date-body{display:flex;max-width:100%}
.fr-date-period{display:grid;grid-template-columns:repeat(3,1fr);height:210px;align-items:center;gap:4px}
.fr-date-period button,.fr-date-picker .fr-date-week{height:25px;border-radius:var(--fasrun-radius)}
.fr-date-period [data-outside=true]{color:var(--fr-date-muted)}
.fr-date-period button:hover,.fr-date-presets button:hover{background:var(--fr-date-light);color:var(--fr-date-blue)}
.fr-date-period button[aria-pressed=true],.fr-date-week[aria-pressed=true]{background:var(--fasrun-color-primary);color:var(--fasrun-color-text-inverse)}
.fr-date-grid[data-week=true]{grid-template-columns:repeat(8,minmax(0,1fr))}
.fr-date-week{background:var(--fasrun-bg-subtle)}
.fr-date-footer{display:flex;justify-content:center;border-top:1px solid var(--fasrun-border-default);gap:10px;padding:10px;color:var(--fr-date-blue);font-size:12px}
.fr-date-footer:has(.fr-date-confirm){justify-content:flex-end}
.fr-date-footer .fr-date-confirm{background:var(--fasrun-color-primary);color:var(--fasrun-color-text-inverse);border-radius:var(--fasrun-radius);padding:4px 10px}
.fr-date-presets{display:flex;flex-direction:column;max-height:266px;overflow:auto}
.fr-date-presets button{display:block;text-align:left;padding:0 12px;min-height:34px}
.fr-date-clock{border-left:1px solid var(--fasrun-border-default);min-width:100px}
.fr-date-clock .fr-date-heading{color:inherit}
.fr-date-clock .fr-time-columns{padding:0}
.fr-date-clock .fr-time-columns>span{min-width:50px}
.fr-date-clock .fr-time-columns button{display:block;width:100%;height:var(--fasrun-control-height-md)}
@media(max-width:710px){.fr-date-body:has(.fr-date-presets){flex-wrap:wrap}.fr-date-presets{flex:0 0 100%;flex-direction:row}.fr-date-presets button{white-space:nowrap}}
@media(max-width:460px){.fr-date-body:has(.fr-date-clock){flex-direction:column}.fr-date-clock .fr-time-columns>span{max-height:110px}.fr-date-clock .fr-date-heading{height:30px}}
`;

export const DATE_GUARDS = `
.fr-date-picker[data-open=true],.fr-date-picker.field-frame:focus-within{
  border-color:var(--fasrun-border-focus);
  box-shadow:var(--fasrun-focus-ring);
}
.fr-date-picker.field-frame:is([data-invalid=true],:has(input[aria-invalid=true])){border-color:var(--fasrun-color-danger)}
.fr-date-picker[data-invalid=true]:focus-within{box-shadow:var(--fasrun-focus-ring-danger)}
`;
