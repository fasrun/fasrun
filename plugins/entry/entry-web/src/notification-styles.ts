export const notificationStyles = `
.notice-history {
  --notice-line: var(--fasrun-border-default, #e0e4ea);
  box-sizing:border-box;
  margin:0 auto;
  width:min(100%,1000px);
  height:calc(100dvh - var(--topbar-h,56px) - 20px);
  display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);min-height:0;overflow:hidden;
  border:1px solid var(--notice-line);
  background:var(--fasrun-bg-surface,white);
  color:var(--fasrun-color-text-primary);
  box-shadow:var(--fasrun-shadow-sm);
  font-size:14px;
  overflow-wrap:anywhere;
}
.fr-shell .fr-content:has(> .notice-history) {height:100%;grid-template-rows:minmax(0,1fr)}
.fr-shell .fr-content > .notice-history {height:100%}
.notice-history > header {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:0 20px;border-bottom:1px solid var(--notice-line)}
.notice-history .notice-tools,.notice-history .notice-actions,.notice-history [role=group] {display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.notice-history .notice-tools {padding:6px 0;gap:8px}
.notice-history .notice-tools button:not(.fr-select),.notice-history .notice-actions button {display:inline-flex;align-items:center;background:transparent;border:0;padding:4px;color:var(--fasrun-color-text-secondary);font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}
.notice-history .notice-tools button.fr-select {height:28px;min-width:116px;padding-inline:8px;gap:6px;border-radius:4px;font-size:12px}
.notice-history .notice-tools button:disabled,.notice-history .notice-actions button:disabled {cursor:default;opacity:.55}
.notice-history button:is(:hover:enabled,[aria-pressed=true]) {color:var(--fasrun-color-accent)}
.notice-history .notice-days {min-height:0;overflow-y:auto;scrollbar-width:none;overscroll-behavior:contain;padding:0 20px 30px}
.notice-history .notice-days::-webkit-scrollbar {display:none}
.notice-history .notice-days:focus-visible {outline:2px solid var(--fasrun-color-accent);outline-offset:-2px}
.notice-history .notice-days section {padding-top:38px}
.notice-history .notice-days section:first-child {padding-top:16px}
.notice-history h2 {font-size:18px;font-weight:600;margin:0;line-height:26px}
.notice-history article {display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:16px;align-items:start}
.notice-history article > :is(.notice-heading,.notice-summary) {grid-column:1/-1}
.notice-history article > .notice-actions {grid-column:2;grid-row:3;align-self:baseline;justify-self:end;justify-content:flex-end;margin-right:-4px}
@media (min-width:641px) and (hover:hover) and (pointer:fine) {
  .notice-history article:not(:has(.notice-delivery)) > .notice-summary {grid-column:1}
  .notice-history article:not(:has(.notice-delivery)) > .notice-actions {grid-row:2}
}
@media (hover:hover) and (pointer:fine) {
  .notice-history article:not(:hover):not(:has(:focus-visible)) > .notice-actions {opacity:0;pointer-events:none}
}
.notice-history .notice-delivery {align-self:baseline;font-size:12px;color:var(--fasrun-color-text-muted);line-height:18px;display:flex;flex-wrap:wrap;gap:0 14px}
.notice-history .notice-delivery:not(:empty){margin-top:4px}
.notice-history .notice-delivery [data-failed=true] {color:var(--fasrun-color-danger)}
.notice-history footer {margin-top:24px;color:var(--fasrun-color-text-muted)}
.notice-history .notice-skeleton div {height:54px;margin-block:16px;border-radius:var(--fasrun-radius,3px);background:linear-gradient(100deg,var(--fasrun-bg-subtle),var(--fasrun-border-subtle),var(--fasrun-bg-subtle))}
.notice-history .notice-empty {padding:90px 0;text-align:center}
.notice-history .notice-empty p {margin-top:8px;font-size:13px;color:var(--fasrun-color-text-muted)}
@media(max-width:640px) {
  .notice-history article {grid-template-columns:minmax(0,1fr) fit-content(60%);column-gap:8px}
  .notice-history .notice-types[role=tablist] {width:100%;justify-content:safe space-between;gap:2px}
  .notice-history .notice-types[role=tablist] button[role=tab] {font-size:clamp(12px,3.4vw,14px);padding-inline:3px}
  .notice-history > header,.notice-history .notice-days {padding-inline:12px}
}
`;
