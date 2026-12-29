export const DATE_PICKER_CSS = `
.fr-date-picker {
  --date-blue:#0066ff;
  --date-light:#f0f6ff;
  --date-muted:#87898c;
  --date-text:#2d2d2e;
  display:inline-flex; align-items:center; gap:10px;
  width:144px; max-width:100%; height:30px; box-sizing:border-box;
  padding:0 9px; border:1px solid var(--fasrun-border-strong); border-radius:3px;
  background:var(--fasrun-bg-surface); color:var(--date-text); font-size:14px;
  font-variant-numeric:tabular-nums;
}
[data-theme=dark] .fr-date-picker {
  --date-blue:#629fff; --date-light:var(--fasrun-brand-50);
  --date-muted:var(--fasrun-color-placeholder); --date-text:var(--fasrun-color-text-primary);
}
.fr-date-picker[data-range=true]{width:272px}
.fr-date-picker[data-open=true],.fr-date-picker.field-frame:focus-within{
  border-color:var(--date-blue)!important;
  box-shadow:0 0 0 2px color-mix(in srgb,var(--date-blue) 16%,transparent)!important;
}
.fr-date-picker:has(>input:disabled){opacity:.6;cursor:not-allowed}
.fr-date-picker.field-frame>input {
  flex:1; min-width:0; width:0; height:28px; border:0; border-radius:0;
  padding:0; color:inherit; background:transparent; font:inherit;
}
.fr-date-picker.field-frame>input[data-active=true]{background:linear-gradient(var(--date-blue),var(--date-blue)) left bottom / 100% 1px no-repeat}
.fr-date-picker button{
  display:grid;place-items:center;padding:0; margin:0; border:0; border-radius:0;
  background:transparent; font:inherit; color:inherit; cursor:pointer;
}
.fr-date-picker>button,.fr-date-nav button{color:var(--fasrun-color-text-secondary);width:16px;height:26px}
.fr-date-picker>button:hover,.fr-date-nav button:hover{color:var(--date-blue)}
.fr-date-panel {
  display:flex;position:fixed;inset:auto;z-index:1500;box-sizing:border-box;width:max-content;max-width:calc(100vw - 16px);
  margin:0; padding:0; border:1px solid var(--fasrun-border-default);border-radius:3px;
  background:var(--fasrun-bg-surface);color:var(--date-text);font:inherit;
  box-shadow:0 2px 2px #00000006,0 8px 18px #00000016;overflow:visible;
}
.fr-date-panel::before{
  content:"";position:absolute;width:10px;height:10px;background:inherit;
  left:var(--calendar-pointer);top:-6px;transform:rotate(45deg);box-shadow:-2px -2px 4px #00000005;
}
.fr-date-panel[data-side=top]::before{top:auto;bottom:-6px;transform:rotate(225deg)}
.fr-date-month{box-sizing:border-box;width:275px;min-width:0;padding:0 12px 8px}
.fr-date-heading{display:flex;align-items:center;justify-content:center;position:relative;color:var(--date-blue);height:48px}
.fr-date-nav{position:absolute;left:2px;display:flex}
.fr-date-nav[data-forward=true]{left:auto;right:2px}
.fr-date-nav button{width:26px}
.fr-date-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));grid-auto-rows:30px;place-items:center}
.fr-date-grid>span{color:var(--date-muted);font-weight:600}
.fr-date-grid>.fr-date-other{font-weight:400}
.fr-date-grid button{position:relative;width:100%;height:24px}
.fr-date-grid button[data-range=true]::before{
  content:"";position:absolute;inset:0;background:var(--date-light);
}
.fr-date-grid button[data-range=true][data-start=true]::before{left:50%}
.fr-date-grid button[data-range=true][data-end=true]::before{right:50%}
.fr-date-grid button span{position:relative;box-sizing:border-box;width:24px;line-height:24px;border-radius:3px}
.fr-date-grid button:hover span,.fr-date-grid button[data-cursor=true] span{background:var(--date-light);color:var(--date-blue)}
.fr-date-grid button[aria-current=date] span,.fr-date-grid button[data-cursor=true] span{color:var(--date-blue);box-shadow:inset 0 0 0 1px var(--date-blue)}
.fr-date-grid button[aria-pressed=true] span{background:#0066ff;color:white}
.fr-date-picker button:disabled{color:var(--date-muted);opacity:.55;cursor:not-allowed}
.fr-date-grid button:disabled span{color:inherit;box-shadow:none;background:none}
.fr-date-live{position:absolute;clip-path:inset(50%);height:1px;width:1px;overflow:hidden}
`;
