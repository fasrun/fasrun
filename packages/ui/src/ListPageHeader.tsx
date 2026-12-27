import type { ReactNode } from 'react';

interface ListPageHeaderProps {
  caption: ReactNode;
  tabs: ReactNode;
  actions?: ReactNode;
  create?: ReactNode;
  total: ReactNode;
  children?: ReactNode;
  className?: string;
}

/** Keep the heading available to assistive technology when the shell already names the page. */
export function ListPageHeader({
  caption,
  tabs,
  actions,
  create,
  total,
  children,
  className = 'page-header',
}: ListPageHeaderProps) {
  return (
    <header className={'fr-list-head ' + className}>
      <style>{styles}</style>
      <div className="fr-list-caption">{caption}</div>
      <div className="fr-list-top">
        {tabs}
        <div className="fr-list-tools page-header-right">{actions}</div>
      </div>
      <div className="fr-list-bottom">
        <div className="fr-list-create page-header-right" data-fasrun-page-actions="">
          {create}
        </div>
        <span className="fr-list-total">{total}</span>
        {children && <div className="fr-list-options toolbar-right">{children}</div>}
      </div>
    </header>
  );
}

const styles = `
.fr-list-page {
  --fr-list-filter-height: 49px;
  box-sizing: border-box;
  background: var(--fasrun-bg-surface);
  border: 1px solid var(--fasrun-border-default);
  border-radius: var(--fasrun-radius-sm, 4px);
  box-shadow: var(--fasrun-shadow-sm);
  overflow: auto;
}
.fr-list-page > :is([role=note],[role=status],[role=alert]) {
  margin: 0;
  padding: 10px 20px;
  border-bottom: 1px solid var(--fasrun-border-default);
}
.fr-list-page .fr-list-stats {
  display: grid;
  grid-template-columns: repeat(4,minmax(0,1fr));
  flex: none;
  gap: 1px;
  background: var(--fasrun-border-default);
  border-bottom: 1px solid var(--fasrun-border-default);
}
.fr-list-page .fr-list-stats > article {
  min-width: 0;
  padding: 14px 20px;
  background: var(--fasrun-bg-surface);
  overflow-wrap: anywhere;
}
@container (max-width: 900px) {
  .fr-list-page .fr-list-stats { grid-template-columns: repeat(2,minmax(0,1fr)); }
  .fr-list-page .fr-list-stats > article { padding: 10px 12px; }
}
.fr-list-page .fr-list-filter-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  column-gap: 12px;
  padding-inline: 15px 20px;
  border-bottom: 1px solid var(--fasrun-border-default);
}
.fr-list-page .fr-list-filter-tabs {
  display: flex;
  max-width: 100%;
  overflow-x: auto;
  scrollbar-width: none;
}
.fr-list-page .fr-list-filter-tabs button {
  display: inline-flex;
  align-items: center;
  flex: none;
  gap: 6px;
  height: calc(var(--fr-list-filter-height) - 1px);
  position: relative;
  border: 0;
  border-radius: 0;
  background: transparent;
  padding: 0 10px;
  font-size: 14px;
  color: var(--fasrun-color-text-secondary);
  white-space: nowrap;
  outline-offset: -3px;
}
.fr-list-page .fr-list-filter-tabs button:hover,
.fr-list-page .fr-list-filter-tabs button[aria-pressed=true] {
  color: var(--fasrun-color-accent);
}
.fr-list-page .fr-list-filter-tabs button[aria-pressed=true] {
  font-weight: 500;
}
.fr-list-page .fr-list-filter-tabs button[aria-pressed=true]::after {
  content: "";
  position: absolute;
  inset: auto 0 0;
  height: 3px;
  background: currentColor;
}
.fr-list-page .fr-list-filter-tabs span {font-size:11px;font-variant-numeric:tabular-nums}

@container (max-width:680px) {
  .fr-list-page .fr-list-filter-row {padding-inline:6px 10px}
  .fr-list-page .fr-list-filter-tabs button {padding-inline:6px;font-size:13px;gap:4px}
}
header.fr-list-head:is(.page-header,.repo-heading) {
  --fasrun-page-action-radius: 3px;
  display: block;
  flex: none;
  min-width: 0;
  width: 100%;
  box-sizing: border-box;
  padding: 0;
  margin: 0;
  background: var(--fasrun-bg-surface);
  color: var(--fasrun-color-text-secondary);
  border: none;
  border-bottom: 1px solid var(--fasrun-border-default);
  font-size: 13px;
  container: list-head / inline-size;
}
.fr-list-caption {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.fr-list-head :is(.fr-list-top,.fr-list-bottom) {
  display: flex;
  align-items: center;
  box-sizing: border-box;
  flex-wrap: wrap;
  padding-inline: 20px;
  min-height: 49px;
  column-gap: 10px;
}
.fr-list-top { border-bottom: 1px solid var(--fasrun-border-default); }
.fr-list-head .fr-list-top > :first-child {
  display: flex;
  min-width: 0;
  max-width: 100%;
  flex-wrap: nowrap;
  align-items: center;
  gap: 0;
  overflow-x: auto;
  scrollbar-width: none;
  margin: 0;
  padding: 0;
}
.fr-list-head .fr-list-top > :first-child > button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: none;
  padding: 0 10px;
  height: 48px;
  margin: 0;
  border: 0;
  border-radius: 0;
  color: var(--fasrun-color-text-secondary);
  background: transparent;
  font-size: 14px;
  font-weight: 400;
  white-space: nowrap;
  outline-offset: -3px;
}
.fr-list-head .fr-list-top > :first-child > button:hover { color:var(--fasrun-color-accent); }
.fr-list-head .fr-list-top > :first-child > button:is([aria-pressed=true],[aria-selected=true]) {
  color: var(--fasrun-color-accent);
  box-shadow: inset 0 -3px currentColor;
  font-weight: 500;
}
.fr-list-head .fr-list-top > :first-child > button > span {
  font-size: 11px;
  font-weight: inherit;
  font-variant-numeric: tabular-nums;
  color: inherit;
  background: none;
  padding: 0;
  min-width: 0;
  margin: 0;
}
.fr-list-head .fr-list-tools.page-header-right, .fr-list-head .fr-list-options.toolbar-right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
  margin-left: auto;
  min-width: 0;
  max-width: 100%;
}
.fr-list-head .fr-list-tools.page-header-right { padding-block: 7px; }
.fr-list-head .fr-list-tools > button.btn-secondary {
  background: transparent;
  border: none;
  box-shadow: none;
  font-size: 13px;
  padding: 0 2px;
  height: 28px;
}
.fr-list-head .fr-list-tools > button.btn-secondary:hover {color:var(--fasrun-color-accent)}
.fr-list-head .fr-list-bottom { padding-block: 9px; row-gap: 9px; }
.fr-list-head :is(.fr-list-tools,.fr-list-create):empty { display:none; }
.fr-list-head .fr-list-options .fr-list-fields {display:flex; flex-wrap:wrap; align-items:center; gap:10px; max-width:100%; min-width:0}
.fr-list-head .fr-list-options .page-tabs-meta {padding-bottom:0}
.fr-list-head .fr-list-tools .header-status-pill {height:28px; border-radius:3px; padding:0 8px}
.fr-list-sort { display:inline-flex; align-items:center; gap:6px; white-space:nowrap; }
.fr-list-total { font-size:13px; font-variant-numeric:tabular-nums; white-space:nowrap; }
.fr-list-head .fr-list-bottom .fr-list-options button.fr-select {
  height: 28px;
  min-height: 28px;
  padding-inline: 8px;
  font-size: 12px;
  border: 1px solid var(--fasrun-border-strong);
  border-radius: 3px;
  box-shadow: none;
  background: var(--fasrun-bg-surface);
}
.fr-list-head .fr-list-options .field-search {
  display: flex;
  position: relative;
  align-items: center;
  width: clamp(195px,25cqi,300px);
  max-width: 100%;
  min-width: 0;
  height: 28px;
  padding: 0;
  border: 0;
}
.fr-list-head .fr-list-options .field-search input.field-input {
  width:100%;
  min-width:0;
  height:28px;
  min-height:28px;
  padding:0 32px 0 29px;
  font-size:12px;
  text-overflow:ellipsis;
  border:1px solid var(--fasrun-border-strong);
  border-radius:3px;
  background:var(--fasrun-bg-surface);
}
.fr-list-head .fr-list-options .field-search input:focus { border-color:var(--fasrun-color-accent); }
.fr-list-head .fr-list-options .field-search > svg { position:absolute; left:9px; pointer-events:none; }
.fr-list-head .fr-list-options .field-search > kbd {
  position:absolute;
  top:50%;
  transform:translateY(-50%);
  right:6px;
  pointer-events:none;
  font: 500 11px/16px var(--fasrun-font-mono);
  padding:0 5px;
  border:1px solid var(--fasrun-border-default);
  border-radius:4px;
  background:var(--fasrun-bg-surface);
  color:var(--fasrun-color-text-secondary);
  box-shadow:0 1px 0 var(--fasrun-border-default);
}
.fr-list-head .field-search:focus-within > kbd {display:none}
@container list-head (max-width: 680px) {
  .fr-list-head :is(.fr-list-top,.fr-list-bottom) {padding-inline:10px}
  .fr-list-head .fr-list-options.toolbar-right {display:contents}
  .fr-list-head .fr-list-options > .fr-list-sort {margin-left:auto}
  .fr-list-head .fr-list-options .fr-list-fields {flex:1 1 100%; gap:8px}
  .fr-list-head .fr-list-options .field-search {flex:1 1 190px}
}
`;
