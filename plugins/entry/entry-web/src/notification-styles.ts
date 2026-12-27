export const notificationStyles = `
.notice-history {
  --notice-line: var(--fasrun-border-default, #e0e4ea);
  box-sizing:border-box;
  margin:0 auto;
  width:min(100%,1000px);
  min-height:calc(100dvh - var(--topbar-h,56px) - 20px);
  border:1px solid var(--notice-line);
  background:var(--fasrun-bg-surface,white);
  color:var(--fasrun-color-text-primary);
  box-shadow:var(--fasrun-shadow-sm);
  font-size:14px;
  overflow-wrap:anywhere;
}
.notice-history > header {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:0 20px;border-bottom:1px solid var(--notice-line)}
.notice-history .notice-tools,.notice-history .notice-actions,.notice-history [role=group] {display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.notice-history .notice-tools {padding:6px 0;gap:8px}
.notice-history .notice-tools button:not(.fr-select),.notice-history .notice-actions button {display:inline-flex;align-items:center;background:transparent;border:0;padding:4px;color:var(--fasrun-color-text-secondary);font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}
.notice-history .notice-tools button.fr-select {height:28px;min-width:116px;padding-inline:8px;gap:6px;border-radius:4px;font-size:12px}
.notice-history .notice-tools button:disabled,.notice-history .notice-actions button:disabled {cursor:default;opacity:.55}
.notice-history button:is(:hover:enabled,[aria-pressed=true]) {color:var(--fasrun-color-accent)}
.notice-history .notice-days {padding:0 20px 30px}
.notice-history .notice-days section {padding-top:38px}
.notice-history .notice-days section:first-child {padding-top:16px}
.notice-history h2 {font-size:18px;font-weight:600;margin:0;line-height:26px}
.notice-history article[data-unread=true] {background:color-mix(in srgb,var(--fasrun-color-accent) 6%,transparent)}
.notice-history article[data-unread=true] .notice-source {color:var(--fasrun-color-text-primary);font-weight:600}
.notice-history article {cursor:pointer;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 16px;padding:12px 0 16px;border-bottom:1px solid var(--notice-line)}
.notice-history article > :first-child {flex:1 1 320px;min-width:0}
.notice-history .notice-source,.notice-history .notice-delivery {font-size:12px;color:var(--fasrun-color-text-muted);line-height:18px}
.notice-history .notice-source svg,.notice-history .notice-unread {margin-right:6px;vertical-align:middle}
.notice-history .notice-unread {display:inline-block;background:var(--fasrun-color-accent);width:6px;height:6px;border-radius:50%}
.notice-history p {margin:2px 0 0;line-height:21px}
.notice-history .notice-delivery {display:flex;flex-wrap:wrap;gap:0 14px}
.notice-history .notice-delivery:not(:empty){margin-top:4px}
.notice-history .notice-delivery [data-failed=true] {color:var(--fasrun-color-danger)}
.notice-history footer {margin-top:24px;color:var(--fasrun-color-text-muted)}
.notice-history .notice-skeleton div {height:54px;margin-block:16px;border-radius:4px;background:linear-gradient(100deg,var(--fasrun-bg-subtle),var(--fasrun-border-subtle),var(--fasrun-bg-subtle))}
.notice-history .notice-empty {padding:90px 0;text-align:center}
.notice-history .notice-empty p {margin-top:8px;font-size:13px;color:var(--fasrun-color-text-muted)}
@media(max-width:640px) {
  .notice-history .notice-types[role=tablist] {width:100%;justify-content:safe space-between;gap:2px}
  .notice-history .notice-types[role=tablist] button[role=tab] {font-size:clamp(12px,3.4vw,14px);padding-inline:3px}
  .notice-history > header,.notice-history .notice-days {padding-inline:12px}
}
`;
