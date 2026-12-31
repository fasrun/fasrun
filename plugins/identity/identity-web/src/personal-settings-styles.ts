export const pageStyles = `
.personal-settings-page { display:grid;gap:var(--fasrun-space-4); }
.personal-settings-sections { display:grid;gap:14px; }
.personal-settings-caption { font-size:11px;font-weight:600;color:var(--fasrun-color-text-muted); }
.personal-settings-role { margin-top:var(--fasrun-space-1);font-size:var(--fasrun-font-size-md);font-weight:600; }
.personal-settings-permissions { display:flex;flex-wrap:wrap;gap:6px;margin-top:var(--fasrun-space-2); }
.personal-settings-permission { padding:3px var(--fasrun-space-2);border-radius:var(--fasrun-radius-full);background-color:var(--fasrun-color-surface-elevated);border:1px solid var(--fasrun-color-border);font-family:var(--fasrun-font-mono);font-size:var(--fasrun-font-size-xs); }
.personal-settings-preference { display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:var(--fasrun-space-3); }
.personal-settings-heading { font-weight:600;font-size:var(--fasrun-font-size-sm); }
.personal-settings-hint { font-size:var(--fasrun-font-size-xs);color:var(--fasrun-color-text-muted); }
.personal-settings-note { display:grid;gap:var(--fasrun-space-2);padding-top:var(--fasrun-space-2);border-top:1px solid var(--fasrun-color-border); }
.personal-settings-details { font-size:var(--fasrun-font-size-xs);color:var(--fasrun-color-text-muted);display:inline-flex;align-items:center;gap:6px; }
.personal-settings-create[hidden] { display:none; }
.personal-settings-create { display:grid;gap:10px; }
.personal-settings-fields { display:grid;grid-template-columns:minmax(0, 1fr) 160px auto;gap:var(--fasrun-space-2);align-items:end; }
.personal-settings-field { display:grid;gap:var(--fasrun-space-1);font-size:var(--fasrun-font-size-xs); }
.personal-settings-mono { font-family:var(--fasrun-font-mono); }
.personal-settings-error { padding:var(--fasrun-space-2) 10px;border-radius:var(--fasrun-radius);background-color:var(--fasrun-color-danger-bg);color:var(--fasrun-color-danger-text);font-size:var(--fasrun-font-size-xs);font-weight:600; }
.personal-settings-secret { padding:var(--fasrun-space-3);border-radius:var(--fasrun-radius);border:1px solid var(--fasrun-color-accent);background-color:var(--fasrun-color-warning-bg);display:grid;gap:var(--fasrun-space-2); }
.personal-settings-warning { font-size:var(--fasrun-font-size-xs);font-weight:700;color:var(--fasrun-color-warning-text); }
.personal-settings-reveal { display:flex;align-items:center;justify-content:space-between;gap:var(--fasrun-space-2);flex-wrap:wrap; }
.personal-settings-value { font-family:var(--fasrun-font-mono);font-size:var(--fasrun-font-size-xs);word-break:break-all; }
.personal-settings-copy { font-size:var(--fasrun-font-size-xs);display:flex;align-items:center;gap:6px;font-family:var(--fasrun-font-mono); }
.personal-settings-list { display:grid;gap:var(--fasrun-space-2); }
.personal-settings-row { display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:var(--fasrun-space-2);padding:10px var(--fasrun-space-3);border-radius:var(--fasrun-radius);border:1px solid var(--fasrun-color-border); }
.personal-settings-name { font-size:var(--fasrun-font-size-sm); }
.personal-settings-meta { font-size:11px;color:var(--fasrun-color-text-muted); }
`;
