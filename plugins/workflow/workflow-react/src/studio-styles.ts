export const studioStyles = `
.wfs,.wfs-form{display:grid;gap:var(--fasrun-space-3);min-width:0;color:var(--fasrun-color-text-primary);font:var(--fasrun-type-body);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.wfs{container-type:inline-size}
.wfs-form{align-content:start}
.wfs-form>label,.wfs-field{display:grid;gap:var(--fasrun-space-1);min-width:0}
.wfs-row{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fasrun-space-2)}
.wfs-grid{display:grid;grid-template-columns:minmax(158px,1fr) minmax(250px,3fr) minmax(260px,1.55fr);gap:var(--fasrun-space-3);align-items:start}
.wfs-grid>*{min-width:0}
.wfs-panel{border:1px solid var(--fasrun-border-default);padding:var(--fasrun-space-3);border-radius:var(--fasrun-radius-sm);background:var(--fasrun-bg-surface)}
.wfs-list{display:grid;gap:var(--fasrun-space-2);max-height:64vh;overflow:auto}
.wfs-list button.wfs-item{display:grid;justify-content:start;text-align:start;height:auto;white-space:normal;padding:var(--fasrun-space-2);gap:var(--fasrun-space-1)}
.wfs-list button.wfs-item[aria-pressed=true],.wfs .wf-node[data-selected=true]{border-color:var(--fasrun-border-focus);background:var(--fasrun-bg-selected);color:var(--fasrun-color-primary-text)}
.wfs .wf-node{position:relative}
.wfs .wf-node button.wf-pick{position:absolute;inset:0;width:100%;height:100%;padding:0;border:0;background:transparent}
.wfs .wf-node:has(button.wf-pick:hover){border-color:var(--fasrun-border-focus)}
.wfs .wf-layers{min-height:240px}
.wfs small,.wfs-form small{color:var(--fasrun-color-text-secondary)}
.wfs-form fieldset{min-width:0;padding:var(--fasrun-space-2);margin:0;border:1px solid var(--fasrun-border-subtle);border-radius:var(--fasrun-radius)}
.wfs-form code{overflow-wrap:anywhere;white-space:pre-wrap}
.wfs-history{display:grid;grid-template-columns:minmax(210px,1fr) minmax(0,3fr);gap:var(--fasrun-space-3)}
@container(max-width:930px){.wfs-grid{grid-template-columns:minmax(0,1fr) minmax(240px,1fr)}.wfs-grid>aside{grid-column:1/-1}.wfs-grid>aside.wfs-list{max-height:180px}}
@container(max-width:570px){.wfs-grid,.wfs-history{grid-template-columns:minmax(0,1fr)}}
`;
