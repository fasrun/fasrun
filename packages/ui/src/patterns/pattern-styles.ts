export const PATTERN_CSS = `
.fr-detail-title{font:var(--fasrun-type-section-title)}
.fr-detail-subtitle{font:var(--fasrun-type-caption);color:var(--fasrun-color-text-muted)}
.fr-detail-tabs{position:sticky;top:0;background:var(--fasrun-bg-surface);z-index:1;margin-bottom:var(--fasrun-space-4)}
.fr-section-card,.fr-metric-card{display:grid;min-width:0;align-content:start;gap:var(--fasrun-space-4);padding:var(--fasrun-card-padding);border:1px solid var(--fasrun-card-border);border-radius:var(--fasrun-card-radius);background:var(--fasrun-card-bg);color:var(--fasrun-color-text-primary)}
.fr-section-card>.fr-inline>.fr-stack>h2{margin:0;font:var(--fasrun-type-card-title)}
.fr-stat-strip{display:grid;gap:var(--fasrun-space-3);grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr))}
.fr-metric-card{text-align:start;gap:var(--fasrun-metric-gap);font:var(--fasrun-metric-label);overflow-wrap:anywhere}
.fr-metric-label,.fr-metric-figures{display:flex;gap:var(--fasrun-metric-gap);align-items:center}
.fr-metric-figures{align-items:baseline;flex-wrap:wrap}
.fr-metric-value{font:var(--fasrun-metric-value)}
.fr-metric-delta{font:var(--fasrun-type-caption);color:var(--fr-metric-delta)}
.fr-result.fr-state-compact{padding:var(--fasrun-space-3);gap:var(--fasrun-space-1)}
.fr-result.fr-state-compact>svg{width:var(--fasrun-space-6);height:var(--fasrun-space-6)}

.fr-pattern-section,.fr-pattern-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,3fr);align-items:start;gap:var(--fasrun-space-4)}
.fr-pattern-row{grid-template-columns:minmax(0,1fr) minmax(0,2fr);align-items:center}
.fr-setting-fields{display:grid;min-width:0;gap:var(--fasrun-space-4)}
.fr-pattern-section>.fr-setting-fields{padding:var(--fasrun-card-padding);border-radius:var(--fasrun-radius-card);background:var(--fasrun-bg-surface);border:1px solid var(--fasrun-border-default)}
.fr-pattern-section h2,.fr-pattern-row h3{margin:0;font:var(--fasrun-type-card-title)}
.fr-setting-description{font:var(--fasrun-type-caption);color:var(--fasrun-color-text-muted);margin-top:var(--fasrun-space-1)}
.fr-pattern-page{padding:var(--fasrun-space-5) var(--fasrun-space-6);font:var(--fasrun-type-body);color:var(--fasrun-color-text-primary);background:var(--fasrun-bg-surface)}
.fr-datatable,.fr-filterbar{display:grid;min-width:0;grid-template-columns:minmax(0,1fr);gap:var(--fasrun-space-2)}
.fr-datatable-scroll{overflow:auto;max-height:inherit}
.fr-datatable-scroll:has(>table[data-sticky=true]){max-height:65vh}
:where(table[data-fr-table]){width:100%;border-collapse:collapse;color:var(--fasrun-color-text-primary);font:var(--fasrun-type-body-sm)}
:where(table[data-fr-table]>thead>tr>th){font:var(--fasrun-type-label);text-align:start;background:var(--fasrun-table-header-bg);height:var(--fasrun-table-header-h)}
:where(table[data-fr-table]>tbody>tr>td){height:var(--fasrun-table-row-h);border-bottom:1px solid var(--fasrun-border-default)}
:where(table[data-fr-table]>tbody>tr:hover){background:var(--fasrun-table-row-hover)}
.fr-datatable table{width:100%;border-spacing:0;font:var(--fasrun-type-body);color:var(--fasrun-color-text-primary)}
.fr-datatable :is(td,th){height:var(--fasrun-table-row-h);padding:0 var(--fasrun-space-3);border-bottom:1px solid var(--fasrun-border-default);text-align:start}
.fr-datatable th{height:var(--fasrun-table-header-h);background:var(--fasrun-table-header-bg);font:var(--fasrun-type-label)}
.fr-datatable [data-align=right]{text-align:right}
.fr-datatable [data-align=center]{text-align:center}
.fr-datatable [data-sticky=true] th{position:sticky;top:0;z-index:var(--fasrun-z-sticky)}
.fr-datatable tr[tabindex]{cursor:pointer}
.fr-datatable tbody tr:hover{background:var(--fasrun-table-row-hover)}
.fr-datatable tbody tr[aria-selected=true]{background:var(--fasrun-bg-selected)}
.fr-filterbar .fr-input{width:min(100%,20rem)}
.fr-filterbar-actions{display:flex;gap:var(--fasrun-space-2);margin-inline-start:auto}
.fr-filterbar :where(.fr-input,.fr-btn,.fr-select){height:var(--fasrun-control-height)}
.fr-status-badge{display:inline-flex;align-items:center;gap:var(--fasrun-space-1);padding:0 var(--fasrun-space-2);background:var(--fr-status-bg);color:var(--fr-status-text);border-radius:var(--fasrun-radius-pill);font-size:var(--fasrun-font-size-xs);line-height:var(--fasrun-line-height-xs)}
.fr-status-badge[data-size=sm]{font:var(--fasrun-type-caption)}
.fr-status-badge i{display:block;width:var(--fasrun-space-1);aspect-ratio:1;background:var(--fr-status-icon);border-radius:var(--fasrun-radius-pill)}
.fr-pulse-line{display:block;height:var(--fasrun-space-3);background:var(--fasrun-bg-active);border-radius:var(--fasrun-radius-control);animation:fr-skeleton-pulse 1.6s ease-in-out infinite}
.fr-pattern-skeleton,.fr-pattern-skeleton>div{display:grid;gap:var(--fasrun-space-3);align-items:center}
.fr-pattern-skeleton[data-layout=table]>div{min-height:var(--fasrun-table-row-h)}
.fr-pattern-skeleton[data-layout=detail]>div{grid-template-columns:1fr 3fr}
.fr-pattern-skeleton[data-layout=form] span:last-child{height:var(--fasrun-control-height)}
.fr-pattern-skeleton[data-layout=cards]{grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr))}
.fr-pattern-skeleton[data-layout=cards]>div{padding:var(--fasrun-card-padding);background:var(--fasrun-bg-subtle)}
.fr-pattern-skeleton span:first-child:not(:only-child){width:60%}
@media(prefers-reduced-motion:reduce){.fr-pulse-line{animation:none}}
@media(max-width:768px){
 .fr-pattern-page{padding:14px var(--fasrun-space-4)}
 .fr-pattern-section,.fr-pattern-row{grid-template-columns:minmax(0,1fr);gap:var(--fasrun-space-2)}
}
`;
