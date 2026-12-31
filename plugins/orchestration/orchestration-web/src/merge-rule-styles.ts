export const pageStyles = `
.merge-rule-page { display:grid;gap:var(--fasrun-space-4); }
.merge-rule-banner[data-error=false] { background:var(--fasrun-color-info-bg);color:var(--fasrun-color-info-text); }
.merge-rule-banner[data-error=true] { background:var(--fasrun-color-danger-bg);color:var(--fasrun-color-danger-text); }
.merge-rule-banner { padding:10px 14px;border-radius:var(--fasrun-radius);border:1px solid var(--fasrun-color-border);font-size:var(--fasrun-font-size-sm); }
.merge-rule-guard { padding:var(--fasrun-space-1) 10px;border-radius:var(--fasrun-radius-full);background-color:var(--fasrun-color-warning-bg);color:var(--fasrun-color-warning-text);font-weight:600;display:inline-flex;align-items:center;gap:var(--fasrun-space-1); }
.merge-rule-head { display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:var(--fasrun-space-2); }
.merge-rule-scope { display:flex;align-items:center;gap:var(--fasrun-space-2);flex-wrap:wrap; }
.merge-rule-name { font-size:var(--fasrun-font-size-md); }
.merge-rule-note { font-size:var(--fasrun-font-size-xs);color:var(--fasrun-color-text-secondary); }
.merge-rule-modes { display:flex;gap:6px;flex-wrap:wrap; }
.merge-rule-limits { display:flex;gap:var(--fasrun-space-4);flex-wrap:wrap;font-size:var(--fasrun-font-size-xs);color:var(--fasrun-color-text-secondary); }
.merge-rule-paths { display:flex;gap:var(--fasrun-space-2);flex-wrap:wrap;align-items:center; }
.merge-rule-label { font-size:var(--fasrun-font-size-xs);font-weight:600; }
.merge-rule-meta { font-size:var(--fasrun-font-size-xs);color:var(--fasrun-color-text-muted); }
.merge-rule-badge[data-tone=success] { background:var(--fasrun-color-success-bg);color:var(--fasrun-color-success-text); }
.merge-rule-badge[data-tone=info] { background:var(--fasrun-color-info-bg);color:var(--fasrun-color-info-text); }
.merge-rule-badge[data-tone=warning] { background:var(--fasrun-color-warning-bg);color:var(--fasrun-color-warning-text); }
.merge-rule-badge[data-tone=danger] { background:var(--fasrun-color-danger-bg);color:var(--fasrun-color-danger-text); }
.merge-rule-badge { font-size:11px;font-weight:600;padding:2px var(--fasrun-space-2);border-radius:var(--fasrun-radius-full); }
.merge-rule-reasons { font-size:11px;color:var(--fasrun-color-text-muted);margin-top:3px; }
.merge-rule-reason { display:inline-flex;align-items:center;gap:var(--fasrun-space-1); }
.merge-rule-outcome[data-error=true] { color:var(--fasrun-color-danger-text); }
.merge-rule-outcome { display:inline-flex;align-items:center;gap:var(--fasrun-space-1);color:var(--fasrun-color-success-text);font-size:var(--fasrun-font-size-xs);font-weight:600; }
.merge-rule-editor { display:flex;gap:14px;flex-wrap:wrap;align-items:end; }
.merge-rule-field { flex:1 1 240px; }
.merge-rule-error { flex-basis:100%;color:var(--fasrun-color-danger-text); }
.merge-rule-page .merge-disable { color:var(--fasrun-color-danger-text); }
`;
