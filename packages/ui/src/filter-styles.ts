export const FILTER_CSS = `
.fr-filter{display:grid;gap:10px;grid-template-columns:minmax(0,1fr);container:fr-filter / inline-size;font:var(--fasrun-type-body);min-width:0}
.fr-filter-row{display:grid;align-items:start;gap:10px;grid-template-columns:22px 26px minmax(0,21%) minmax(0,18%) minmax(0,1fr)}
.fr-filter-row>span{line-height:var(--fasrun-control-height);text-align:center}
.fr-filter-row>button:not(.fr-select),.fr-filter-add{display:inline-flex;gap:10px;justify-self:start;align-items:center;height:var(--fasrun-control-height);background:none;color:var(--fasrun-color-text-secondary);border:0;cursor:pointer;padding:0;font:inherit}
.fr-filter-add,.fr-filter-row>button:not(.fr-select):hover{color:var(--fasrun-color-accent)}
.fr-filter-values{display:grid;gap:10px;max-width:490px}
.fr-filter-item,.fr-filter-checks,.fr-filter-duration,.fr-filter-tags,.fr-filter-results,.fr-filter label{display:flex;gap:8px;align-items:center;min-width:0}
.fr-filter label{white-space:nowrap}
.fr-filter-row>*,.fr-filter-item>*,.fr-filter-tags>*{min-width:0;max-width:100%}
.fr-filter-item>*{flex:1}
.fr-filter-item>label,.fr-filter-item>.fr-date-picker{flex:1.5}
.fr-filter-item input,.fr-filter-duration input{min-width:0;width:100%}
.fr-filter-duration input[type=number]{width:64px}
.fr-filter-checks,.fr-filter-duration,.fr-filter-tags,.fr-filter-results{flex-wrap:wrap;gap:6px}
.fr-filter-checks{background:var(--fasrun-bg-subtle);padding:4px 10px;gap:12px}
.fr-filter-checks label{white-space:normal;overflow-wrap:anywhere}
.fr-filter-tags{min-height:var(--fasrun-control-height);box-sizing:border-box;border:1px solid var(--fasrun-border-control);border-radius:var(--fasrun-radius);padding:2px}
.fr-filter-tags:hover:has(button.fr-select:enabled){border-color:var(--fasrun-border-hover)}
.fr-filter-tags:focus-within{border-color:var(--fasrun-border-focus)}
.fr-filter-tags>.fr-tag,.fr-filter-results>.fr-tag{min-width:0;max-width:100%}
.fr-filter-tags>input,.fr-filter-tags>div{flex:1 1 90px}
.fr-filter button.fr-select{height:var(--fasrun-control-height);min-height:var(--fasrun-control-height);width:100%;justify-content:space-between;}
.fr-filter-tags button.fr-select{height:calc(var(--fasrun-control-height) - 6px);min-height:calc(var(--fasrun-control-height) - 6px);border:0;flex:1 1 90px}
.fr-filter-divider{display:flex;align-items:center;gap:10px}
.fr-filter-divider::after,.fr-filter-divider::before{content:'';height:1px;flex:1;background:var(--fasrun-border-default)}
.fr-filter-results{padding:10px 0;border-block:1px solid var(--fasrun-border-default)}
@container fr-filter (min-width:900px){.fr-filter>button.fr-btn[data-fasrun-button-variant=dashed]{border-inline:0;border-block-style:solid;height:44px}}
@container fr-filter (max-width:760px){.fr-filter-row{grid-template-columns:22px 26px minmax(0,17%) minmax(0,17%) minmax(0,1fr)}}
@container fr-filter (max-width:560px){.fr-filter-row{grid-template-columns:22px 26px minmax(0,1fr) minmax(0,1fr);margin-bottom:8px}.fr-filter-value{grid-column:3/-1}}
@container fr-filter (max-width:350px){.fr-filter-value{grid-column:1/-1}.fr-filter-item{flex-wrap:wrap}.fr-filter-item>*{flex-basis:120px}}
`;
