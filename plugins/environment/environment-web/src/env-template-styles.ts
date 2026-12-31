export const pageStyles = `
.env-template-form { display:grid;gap:10px; }
.env-template-submit { width:100%; }
.env-template-page { display:grid;gap:var(--fasrun-space-4); }
.env-template-notice { padding:10px var(--fasrun-space-3);border-radius:var(--fasrun-radius);background-color:var(--fasrun-color-success-bg);color:var(--fasrun-color-success-text);font-size:var(--fasrun-font-size-sm);font-weight:600; }
.env-template-columns { display:grid;grid-template-columns:minmax(240px, 320px) minmax(0, 1fr);gap:var(--fasrun-space-4); }
.env-template-list { list-style:none;margin:0;padding:0;display:grid;gap:6px; }
.env-template-option[aria-pressed=true] { border-color:var(--fasrun-color-primary);background:var(--fasrun-bg-selected); }
.env-template-option { width:100%;padding:10px var(--fasrun-space-3);border-radius:var(--fasrun-radius);border:1px solid var(--fasrun-color-border);background:transparent;color:var(--fasrun-color-text-primary);text-align:left;cursor:pointer;display:grid;gap:3px; }
.env-template-summary { display:flex;justify-content:space-between;align-items:center;gap:6px; }
.env-template-name { font-size:var(--fasrun-font-size-sm);min-width:0;overflow-wrap:anywhere; }
.env-template-code { display:inline-flex;gap:6px;align-items:baseline;white-space:nowrap;flex-shrink:0;font-size:var(--fasrun-font-size-xs);font-family:var(--fasrun-font-mono); }
.env-template-refs { font-size:11px;color:var(--fasrun-color-text-muted); }
.env-template-details { display:grid;gap:var(--fasrun-space-4);font-size:var(--fasrun-font-size-sm); }
.env-template-title { font-size:var(--fasrun-font-size-xs);font-weight:600;color:var(--fasrun-color-text-muted); }
.env-template-chain { display:flex;gap:var(--fasrun-space-2);flex-wrap:wrap;margin-top:6px; }
.env-template-chip { display:inline-flex;align-items:center;gap:6px;padding:var(--fasrun-space-1) 10px;border-radius:var(--fasrun-radius-full);background-color:var(--fasrun-color-surface-elevated);border:1px solid var(--fasrun-color-border);font-size:var(--fasrun-font-size-xs);font-weight:500; }
.env-template-modes { display:flex;gap:10px;flex-wrap:wrap;margin-top:6px; }
.env-template-isolation { margin-top:6px;padding:10px var(--fasrun-space-3);border-radius:var(--fasrun-radius);background-color:var(--fasrun-color-surface-elevated);border:1px solid var(--fasrun-color-border);display:grid;gap:var(--fasrun-space-1); }
.env-template-label { display:inline-flex;align-items:center;gap:6px;font-weight:600; }
.env-template-note { font-size:var(--fasrun-font-size-xs);color:var(--fasrun-color-text-secondary); }
.env-template-page .env-template-option:focus-visible { outline:2px solid var(--fasrun-border-focus); }
`;
