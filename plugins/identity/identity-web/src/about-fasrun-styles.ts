export const pageStyles = `
.about-fasrun-page { display:grid;gap:var(--fasrun-space-4);max-width:960px; }
.about-fasrun-columns { display:grid;grid-template-columns:repeat(auto-fit, minmax(260px, 1fr));gap:var(--fasrun-space-4); }
.about-fasrun-empty { margin:0;font-size:var(--fasrun-font-size-sm);color:var(--fasrun-color-text-muted); }
.about-fasrun-nodes { list-style:none;margin:0;padding:0;display:grid;gap:10px; }
.about-fasrun-node { padding:10px;border-radius:var(--fasrun-radius);border:1px solid var(--fasrun-color-border);background-color:var(--fasrun-color-surface-elevated);display:grid;gap:var(--fasrun-space-1); }
.about-fasrun-summary { display:flex;justify-content:space-between;align-items:center;gap:var(--fasrun-space-2); }
.about-fasrun-machine { display:inline-flex;align-items:center;gap:6px;font-weight:600;font-size:var(--fasrun-font-size-sm); }
.about-fasrun-status[data-compatible=true] { background:var(--fasrun-color-success-bg);color:var(--fasrun-color-success-text); }
.about-fasrun-status[data-compatible=false] { background:var(--fasrun-color-warning-bg);color:var(--fasrun-color-warning-text); }
.about-fasrun-status { display:inline-flex;align-items:center;gap:var(--fasrun-space-1);font-size:var(--fasrun-font-size-xs);padding:2px var(--fasrun-space-2);border-radius:var(--fasrun-radius-full); }
.about-fasrun-version { font-size:var(--fasrun-font-size-xs);color:var(--fasrun-color-text-secondary); }
.about-fasrun-warning { font-size:var(--fasrun-font-size-xs);color:var(--fasrun-color-warning-text); }
.about-fasrun-licenses { display:grid;gap:var(--fasrun-space-3); }
.about-fasrun-search { display:flex;align-items:center;gap:var(--fasrun-space-2);font-size:var(--fasrun-font-size-sm); }
.about-fasrun-accessible { position:absolute;width:1px;height:1px;overflow:hidden; }
.about-fasrun-filter { flex:1; }
.about-fasrun-scroll { overflow-x:auto; }
.about-fasrun-table { width:100%;border-collapse:collapse;font-size:var(--fasrun-font-size-sm); }
.about-fasrun-header { border-bottom:1px solid var(--fasrun-color-border);text-align:left; }
.about-fasrun-cell { padding:var(--fasrun-space-2); }
.about-fasrun-row { border-bottom:1px solid var(--fasrun-color-border); }
.about-fasrun-library { padding:var(--fasrun-space-2);font-weight:500; }
.about-fasrun-license { padding:var(--fasrun-space-2);color:var(--fasrun-color-text-secondary); }
`;
