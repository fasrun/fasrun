export const viewerStyles = `
.wf-replay{font:var(--fasrun-type-body);color:var(--fasrun-color-text-primary);min-width:0;overflow-wrap:anywhere}
.wf-replay ol{padding:0;margin:0;list-style:none}
.wf-replay .wf-layers{display:flex;align-items:stretch;overflow:auto;gap:var(--fasrun-space-5);padding:var(--fasrun-space-4);background:var(--fasrun-bg-canvas);border-radius:var(--fasrun-radius-md)}
.wf-replay .wf-layers:focus-visible{outline:2px solid var(--fasrun-border-focus)}
.wf-replay .wf-layers>li{flex:0 0 228px}
.wf-replay .wf-heading,.wf-replay .wf-line{display:flex;align-items:center;flex-wrap:wrap;gap:var(--fasrun-space-2)}
.wf-replay .wf-heading,.wf-replay small{color:var(--fasrun-color-text-secondary);font-size:var(--fasrun-font-size-xs)}
.wf-replay .wf-heading{justify-content:space-between;margin-bottom:var(--fasrun-space-2)}
.wf-replay .wf-node,.wf-replay .wf-debug{padding:var(--fasrun-space-3);border:1px solid var(--fasrun-border-default);border-radius:var(--fasrun-radius-sm);background:var(--fasrun-bg-surface);box-shadow:var(--fasrun-shadow-xs)}
.wf-replay .wf-node+.wf-node{margin-top:var(--fasrun-space-3)}
.wf-replay .wf-node[data-status=running]{border-color:var(--fasrun-border-focus);box-shadow:var(--fasrun-focus-ring)}
.wf-replay .wf-node[data-status=failed]{border-color:var(--fasrun-color-danger-border)}
.wf-replay .wf-line>svg{color:var(--fasrun-color-primary-text)}
.wf-replay code{font:var(--fasrun-font-size-sm)/var(--fasrun-line-height-sm) var(--fasrun-font-mono)}
.wf-replay .wf-node>code,.wf-replay small{display:block;margin-top:var(--fasrun-space-1)}
.wf-replay .wf-failure{color:var(--fasrun-color-danger-text);background:var(--fasrun-color-danger-bg);padding:var(--fasrun-space-1) var(--fasrun-space-2);border-radius:var(--fasrun-radius)}
.wf-replay .wf-track{margin-inline-start:var(--fasrun-space-2);border-inline-start:1px solid var(--fasrun-border-default)}
.wf-replay .wf-track li{position:relative;padding:var(--fasrun-space-2) var(--fasrun-space-4)}
.wf-replay .wf-track li:before{content:'';position:absolute;inset-inline-start:-5px;top:var(--fasrun-space-4);width:9px;height:9px;border-radius:var(--fasrun-radius-full);background:var(--fasrun-color-primary);box-shadow:0 0 0 3px var(--fasrun-bg-surface)}
.wf-replay .wf-track li[data-status=failed]:before{background:var(--fasrun-color-danger)}
.wf-replay .wf-debug{margin-top:var(--fasrun-space-3);background:var(--fasrun-bg-subtle)}
`;
