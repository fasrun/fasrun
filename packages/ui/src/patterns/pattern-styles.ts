const tones = ['info', 'primary', 'success', 'warning', 'danger', 'discovery'];
export const PATTERN_CSS =
  `
.fr-pattern-page{padding:var(--fasrun-card-padding);font:var(--fasrun-type-body);color:var(--fasrun-color-text-primary);background:var(--fasrun-bg-surface)}
.fr-datatable,.fr-filterbar{display:grid;min-width:0;grid-template-columns:minmax(0,1fr);gap:var(--fasrun-space-2)}
.fr-datatable-scroll{overflow:auto;max-height:inherit}
.fr-datatable-scroll:has(>table[data-sticky=true]){max-height:65vh}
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
.fr-status-badge{display:inline-flex;align-items:center;gap:var(--fasrun-space-1);padding:0 var(--fasrun-space-2);background:var(--fasrun-bg-subtle);color:var(--fasrun-color-text-primary);border-radius:var(--fasrun-radius-pill);font-size:var(--fasrun-font-size-xs);line-height:var(--fasrun-line-height-xs)}
.fr-status-badge[data-size=sm]{font-size:var(--fasrun-font-size-2xs);line-height:var(--fasrun-line-height-2xs)}
.fr-status-badge i{display:block;width:var(--fasrun-space-1);aspect-ratio:1;background:currentColor;border-radius:var(--fasrun-radius-pill)}
.fr-pulse-line{display:block;height:var(--fasrun-space-3);background:var(--fasrun-bg-active);border-radius:var(--fasrun-radius-control);animation:fr-skeleton-pulse 1.6s ease-in-out infinite}
.fr-pattern-skeleton,.fr-pattern-skeleton>div{display:grid;gap:var(--fasrun-space-3);align-items:center}
.fr-pattern-skeleton[data-layout=table]>div{min-height:var(--fasrun-table-row-h)}
.fr-pattern-skeleton[data-layout=detail]>div{grid-template-columns:1fr 3fr}
.fr-pattern-skeleton[data-layout=form] span:last-child{height:var(--fasrun-control-height)}
.fr-pattern-skeleton[data-layout=cards]{grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr))}
.fr-pattern-skeleton[data-layout=cards]>div{padding:var(--fasrun-card-padding);background:var(--fasrun-bg-subtle)}
.fr-pattern-skeleton span:first-child:not(:only-child){width:60%}
@media(prefers-reduced-motion:reduce){.fr-pulse-line{animation:none}}
` +
  tones
    .map(
      (t) =>
        '.fr-status-badge[data-tone=' +
        t +
        ']{background:var(--fasrun-color-' +
        t +
        '-bg);color:var(--fasrun-color-' +
        t +
        '-text)}',
    )
    .join('\n');
