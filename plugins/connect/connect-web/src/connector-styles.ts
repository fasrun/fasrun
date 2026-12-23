// Scoped to the C9 content slot. Shared overlays and form controls own their focus behavior.
export const connectorStyles = `
.c9 *, .c9 *::before, .c9 *::after {box-sizing:border-box}
.c9 { container: connectors / inline-size; min-width:0; line-height:1.5; font-size:14px; color:var(--fasrun-color-text-primary); overflow-wrap:anywhere; }
.c9 button:where(:not(.fr-button)) { font-family:inherit; cursor:pointer; }
.c9 button:disabled {cursor:not-allowed}
.c9 svg {flex:none}
.c9 .mono {font-family:var(--fasrun-font-mono)}
.c9 .pulse-dot {width:6px;height:6px;background:currentColor;display:inline-block;border-radius:100%}
.c9 .page-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; margin-bottom: 24px; flex-wrap: wrap; }
.c9 .page-title-group { display: flex; align-items: flex-start; gap: 14px; min-width: 0; flex: 1; }
.c9 .page-icon-badge { width: 42px; height: 42px; border-radius: 11px; background: var(--fasrun-bg-surface); border: 1px solid var(--fasrun-border-default); box-shadow: var(--fasrun-shadow-xs); display: flex; align-items: center; justify-content: center; color: var(--fasrun-brand-500); flex-shrink: 0; margin-top: 2px; }
.c9 .page-title-group > div h1.page-title { margin: 0; font-size: 22px !important; font-weight: 700; letter-spacing: -0.02em; color: var(--fasrun-color-text-primary); line-height: 1.25; }
.c9 .page-subtitle { margin: 5px 0 0; font-size: 13.5px; color: var(--fasrun-color-text-secondary); line-height: 1.5; max-width: 780px; }
.c9 .page-actions { display: flex; align-items: center; gap: 10px; flex-shrink: 0; }
.c9 .btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; height: 36px; padding: 0 14px; border-radius: 8px; font-size: 13.5px; font-weight: 500; border: 1px solid transparent; transition: all 150ms cubic-bezier(.2,0,0,1); white-space: nowrap; user-select: none; }
.c9 .btn:disabled { opacity: 0.6; cursor: not-allowed; }
.c9 .btn-primary { background: var(--fasrun-brand-500); color: var(--fasrun-bg-surface); box-shadow: 0 1px 2px color-mix(in srgb, var(--fasrun-brand-500) 24%, transparent); }
.c9 .btn-primary:hover:not(:disabled) { background: var(--fasrun-brand-700); }
.c9 .btn-secondary { background: var(--fasrun-bg-surface); color: var(--fasrun-color-text-primary); border-color: var(--fasrun-border-default); box-shadow: var(--fasrun-shadow-xs); }
.c9 .btn-secondary:hover:not(:disabled) { background: var(--fasrun-bg-hover); border-color: var(--fasrun-border-strong); }
.c9 .btn-ghost { background: transparent; color: var(--fasrun-color-text-secondary); border-color: transparent; }
.c9 .btn-ghost:hover:not(:disabled) { background: var(--fasrun-bg-subtle); color: var(--fasrun-color-text-primary); }
.c9 .btn-danger-outline { background: var(--fasrun-bg-surface); color: var(--fasrun-color-danger); border-color: color-mix(in srgb, var(--fasrun-color-danger) 28%, var(--fasrun-bg-surface)); }
.c9 .btn-danger-outline:hover:not(:disabled) { background: var(--fasrun-color-danger-bg); border-color: var(--fasrun-color-danger); }
.c9 .btn-sm { height: 32px; padding: 0 11px; font-size: 12.5px; }
.c9 .kpi-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; margin-bottom: 22px; }
.c9 .kpi-card { background: var(--fasrun-bg-surface); border: 1px solid var(--fasrun-border-default); border-radius: 14px; padding: 18px 20px; box-shadow: var(--fasrun-shadow-xs); display: flex; flex-direction: column; justify-content: space-between; gap: 12px; transition: border-color 150ms cubic-bezier(.2,0,0,1), box-shadow 150ms cubic-bezier(.2,0,0,1), transform 150ms cubic-bezier(.2,0,0,1); }
.c9 .kpi-card.interactive { cursor: pointer; }
.c9 .kpi-card.interactive:hover { border-color: var(--fasrun-border-strong); box-shadow: var(--fasrun-shadow-sm); }
.c9 .kpi-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.c9 .kpi-label { font-size: 13px; font-weight: 600; color: var(--fasrun-color-text-secondary); display: inline-flex; align-items: center; gap: 6px; }
.c9 .kpi-link-hint { font-size: 12px; color: var(--fasrun-brand-500); font-weight: 500; display: inline-flex; align-items: center; gap: 3px; }
.c9 .kpi-value-row { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
.c9 .kpi-number { font-size: 28px; font-weight: 700; letter-spacing: -0.03em; color: var(--fasrun-color-text-primary); line-height: 1.1; }
.c9 .kpi-number-sub { font-size: 18px; font-weight: 600; color: var(--fasrun-color-text-muted); }
.c9 .kpi-highlight-green { font-size: 17px; font-weight: 700; color: var(--fasrun-color-success); letter-spacing: -0.01em; display: inline-flex; align-items: center; gap: 7px; line-height: 1.3; }
.c9 .kpi-progress { height: 5px; width: 100%; background: var(--fasrun-bg-subtle); border-radius: 999px; overflow: hidden; display: flex; gap: 2px; }
.c9 .kpi-progress-seg { height: 100%; transition: width 220ms ease; }
.c9 .kpi-progress-seg.healthy { background: var(--fasrun-color-success); }
.c9 .kpi-progress-seg.degraded { background: var(--fasrun-color-warning); }
.c9 .kpi-progress-seg.enabled { background: var(--fasrun-brand-500); }
.c9 .kpi-progress-seg.disabled { background: var(--fasrun-border-strong); }
.c9 .kpi-footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12.5px; color: var(--fasrun-color-text-muted); flex-wrap: wrap; }
.c9 .kpi-chips { display: inline-flex; align-items: center; gap: 8px; }
.c9 .kpi-chip { display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 500; border: 1px solid transparent; transition: all 150ms cubic-bezier(.2,0,0,1); }
.c9 .kpi-chip.healthy { background: var(--fasrun-color-success-bg); color: var(--fasrun-color-success); border-color: color-mix(in srgb, var(--fasrun-color-success) 28%, var(--fasrun-bg-surface)); }
.c9 .kpi-chip.degraded { background: var(--fasrun-color-warning-bg); color: var(--fasrun-color-warning); border-color: color-mix(in srgb, var(--fasrun-color-warning) 28%, var(--fasrun-bg-surface)); cursor: pointer; }
.c9 .kpi-chip.degraded:hover { background: var(--fasrun-color-warning-bg); border-color: var(--fasrun-color-warning); }
.c9 .kpi-chip.disabled { background: var(--fasrun-color-danger-bg); color: var(--fasrun-color-danger); border-color: color-mix(in srgb, var(--fasrun-color-danger) 28%, var(--fasrun-bg-surface)); }
.c9 .c9-workspace { background: var(--fasrun-bg-surface); border: 1px solid var(--fasrun-border-default); border-radius: 14px; box-shadow: var(--fasrun-shadow-xs); overflow: hidden; }
.c9 .workspace-header { padding: 14px 20px; border-bottom: 1px solid var(--fasrun-border-subtle); display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; background: var(--fasrun-bg-surface); }
.c9 .segmented-tabs { display: inline-flex; align-items: center; background: var(--fasrun-bg-subtle); padding: 3px; border-radius: 10px; gap: 2px; }
.c9 .tab-btn { display: inline-flex; align-items: center; gap: 7px; padding: 6px 13px; border: none; background: transparent; border-radius: 7px; font-size: 13.5px; font-weight: 500; color: var(--fasrun-color-text-secondary); transition: all 150ms cubic-bezier(.2,0,0,1); }
.c9 .tab-btn:hover { color: var(--fasrun-color-text-primary); }
.c9 .tab-btn.active { background: var(--fasrun-bg-surface); color: var(--fasrun-color-text-primary); font-weight: 600; box-shadow: var(--fasrun-shadow-xs); }
.c9 .tab-count { display: inline-flex; align-items: center; justify-content: center; min-width: 20px; height: 18px; padding: 0 6px; border-radius: 999px; background: var(--fasrun-border-default); color: var(--fasrun-color-text-secondary); font-size: 11.5px; font-weight: 600; font-family: var(--fasrun-font-mono); }
.c9 .tab-btn.active .tab-count { background: var(--fasrun-brand-50); color: var(--fasrun-brand-500); }
.c9 .tab-sub-badge { font-size: 11px; padding: 1px 6px; border-radius: 999px; background: var(--fasrun-color-success-bg); color: var(--fasrun-color-success); font-weight: 500; }
.c9 .workspace-toolbar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.c9 .search-box { position: relative; width: 260px; }
.c9 .search-box svg { position: absolute; left: 10px; top: 50%; transform: translateY(-50%); color: var(--fasrun-color-text-muted); pointer-events: none; }
.c9 .search-input { width: 100%; height: 34px; padding: 0 32px 0 32px; border-radius: 8px; border: 1px solid var(--fasrun-border-default); background: var(--fasrun-bg-canvas); color: var(--fasrun-color-text-primary); font-size: 13px; transition: all 150ms cubic-bezier(.2,0,0,1); }
.c9 .search-clear { position: absolute; right: 6px; top: 50%; transform: translateY(-50%); border: none; background: transparent; color: var(--fasrun-color-text-muted); width: 22px; height: 22px; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
.c9 .search-clear:hover { background: var(--fasrun-bg-subtle); color: var(--fasrun-color-text-primary); }
.c9 .filter-pills { display: inline-flex; flex-wrap:wrap; align-items: center; gap: 4px; }
.c9 .filter-pill { height: 32px; padding: 0 11px; border-radius: 999px; border: 1px solid var(--fasrun-border-default); background: var(--fasrun-bg-surface); color: var(--fasrun-color-text-secondary); font-size: 12.5px; font-weight: 500; transition: all 150ms cubic-bezier(.2,0,0,1); }
.c9 .filter-pill:hover { border-color: var(--fasrun-border-strong); color: var(--fasrun-color-text-primary); }
.c9 .filter-pill.active { background: var(--fasrun-color-text-primary); border-color: var(--fasrun-color-text-primary); color: var(--fasrun-bg-surface); }
.c9 .workspace-body { padding: 18px 20px 22px; }
.c9 .policy-banner { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 14px; border-radius: 10px; background: var(--fasrun-bg-canvas); border: 1px solid var(--fasrun-border-subtle); color: var(--fasrun-color-text-secondary); font-size: 12.5px; margin-bottom: 16px; }
.c9 .policy-banner-left { display: flex; align-items: center; gap: 9px; }
.c9 .policy-banner.security { background: var(--fasrun-brand-50); border-color: var(--fasrun-brand-100); color: var(--fasrun-brand-700); }
.c9 .item-list { display: flex; flex-direction: column; gap: 12px; }
.c9 .connector-card { position: relative; display: flex; align-items: center; justify-content: space-between; gap: 18px; padding: 16px 18px; border-radius: 12px; border: 1px solid var(--fasrun-border-default); background: var(--fasrun-bg-surface); transition: all 150ms cubic-bezier(.2,0,0,1); overflow: hidden; }
.c9 .connector-card:hover { border-color: var(--fasrun-border-strong); box-shadow: var(--fasrun-shadow-sm); }
.c9 .connector-card.degraded { border-color: color-mix(in srgb, var(--fasrun-color-warning) 28%, var(--fasrun-bg-surface)); background: linear-gradient(90deg, var(--fasrun-color-warning-bg) 0%, var(--fasrun-bg-surface) 28%); }
.c9 .connector-card.degraded::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: var(--fasrun-color-warning); }
.c9 .connector-card.disabled-card { background: var(--fasrun-bg-canvas); border-color: var(--fasrun-border-subtle); }
.c9 .connector-card.disabled-card::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: var(--fasrun-color-danger); }
.c9 .connector-main { display: flex; align-items: flex-start; gap: 14px; min-width: 0; flex: 1; }
.c9 .platform-avatar { width: 42px; height: 42px; border-radius: 10px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; border: 1px solid var(--fasrun-border-subtle); background: var(--fasrun-bg-canvas); margin-top: 2px; }
.c9 .platform-avatar.github { background: var(--fasrun-bg-subtle); color: var(--fasrun-color-text-primary); }
.c9 .platform-avatar.jira { background: #EFF6FF; color: #0052CC; border-color: #DBEAFE; }
.c9 .platform-avatar.feishu { background: #ECFEFF; color: #0284C7; border-color: #CFFAFE; }
.c9 .platform-avatar.routeguard { background: #FFFBEB; color: #D97706; border-color: #FDE68A; }
.c9 .platform-avatar.mcp { background: #F5F3FF; color: #6D28D9; border-color: #EDE9FE; }
.c9 .platform-avatar.mcp-disabled { background: #FEF2F2; color: #DC2626; border-color: #FECACA; }
.c9 .connector-info { display: flex; flex-direction: column; gap: 6px; min-width: 0; flex: 1; }
.c9 .connector-row-1 { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.c9 .platform-tag { font-size: 11.5px; font-weight: 600; padding: 2px 8px; border-radius: 6px; background: var(--fasrun-brand-50); color: var(--fasrun-brand-500); letter-spacing: 0.01em; }
.c9 .connector-name { font-size: 14.5px; font-weight: 600; color: var(--fasrun-color-text-primary); letter-spacing: -0.01em; }
.c9 .status-badge { display: inline-flex; align-items: center; gap: 6px; padding: 2px 9px; border-radius: 999px; font-size: 12px; font-weight: 600; }
.c9 .status-badge.healthy { background: var(--fasrun-color-success-bg); color: var(--fasrun-color-success); border: 1px solid color-mix(in srgb, var(--fasrun-color-success) 28%, var(--fasrun-bg-surface)); }
.c9 .status-badge.degraded { background: var(--fasrun-color-warning-bg); color: var(--fasrun-color-warning); border: 1px solid color-mix(in srgb, var(--fasrun-color-warning) 28%, var(--fasrun-bg-surface)); }
.c9 .status-badge.disabled { background: var(--fasrun-color-danger-bg); color: var(--fasrun-color-danger); border: 1px solid color-mix(in srgb, var(--fasrun-color-danger) 28%, var(--fasrun-bg-surface)); }
.c9 .connector-summary { font-size: 13px; color: var(--fasrun-color-text-secondary); line-height: 1.45; }
.c9 .connector-summary.warning-text { color: var(--fasrun-color-warning); font-weight: 500; display: inline-flex; align-items: center; gap: 6px; }
.c9 .connector-meta-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 2px; }
.c9 .fingerprint-pill { display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px; border-radius: 6px; background: var(--fasrun-bg-subtle); border: 1px solid var(--fasrun-border-default); color: var(--fasrun-color-text-primary); font-family: var(--fasrun-font-mono); font-size: 11.5px; cursor: pointer; transition: all 150ms cubic-bezier(.2,0,0,1); }
.c9 .fingerprint-pill:hover { background: var(--fasrun-brand-50); border-color: var(--fasrun-brand-100); color: var(--fasrun-brand-700); }
.c9 .meta-tag { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: var(--fasrun-color-text-muted); }
.c9 .meta-dot { color: var(--fasrun-border-strong); user-select: none; }
.c9 .scope-list { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.c9 .scope-chip { font-family: var(--fasrun-font-mono); font-size: 11.5px; padding: 2px 7px; border-radius: 5px; background: var(--fasrun-bg-subtle); color: var(--fasrun-color-text-secondary); border: 1px solid var(--fasrun-border-subtle); }
.c9 .connector-actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.c9 .empty-state { padding: 56px 24px; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 12px; }
.c9 .empty-icon { width: 52px; height: 52px; border-radius: 14px; background: var(--fasrun-bg-subtle); color: var(--fasrun-color-text-muted); display: flex; align-items: center; justify-content: center; }
.c9 .first-connector .empty-desc { text-wrap: balance; }
.c9 .first-connector .btn-primary { margin-top: 6px; }
[data-theme=light] .c9 .first-connector :is(.empty-icon,.empty-desc) { color: #64748b; }
.c9 .empty-title { margin: 0; font-size: 15px; font-weight: 600; color: var(--fasrun-color-text-primary); }
.c9 .empty-desc { margin: 0; font-size: 13px; color: var(--fasrun-color-text-muted); max-width: 380px; }
.c9 .drawer-footer { padding: 14px 22px; border-top: 1px solid var(--fasrun-border-subtle); background: var(--fasrun-bg-surface); display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.c9 .security-seal { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 500; color: var(--fasrun-color-success); background: var(--fasrun-color-success-bg); padding: 4px 10px; border-radius: 999px; border: 1px solid color-mix(in srgb, var(--fasrun-color-success) 28%, var(--fasrun-bg-surface)); }
.c9 .platform-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.c9 .platform-option { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--fasrun-border-default); background: var(--fasrun-bg-surface); text-align: left; transition: all 150ms cubic-bezier(.2,0,0,1); }
.c9 .platform-pending {display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:10px;border:1px dashed var(--fasrun-border-default);background:var(--fasrun-bg-canvas);}
.c9 .platform-pending .platform-tag {margin-inline-start:auto;white-space:nowrap;}
.c9 .platform-option:hover { border-color: var(--fasrun-border-strong); background: var(--fasrun-bg-canvas); }
.c9 .platform-option.selected { border-color: var(--fasrun-brand-500); background: var(--fasrun-brand-50); box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.12); }
.c9 .platform-option-title { font-size: 13px; font-weight: 600; color: var(--fasrun-color-text-primary); display: block; }
.c9 .platform-option-desc { font-size: 11.5px; color: var(--fasrun-color-text-muted); display: block; }
.c9 .guide-card { padding: 14px 16px; border-radius: 10px; background: var(--fasrun-bg-canvas); border: 1px solid var(--fasrun-border-default); display: flex; flex-direction: column; gap: 10px; }
.c9 .guide-title { font-size: 13px; font-weight: 600; color: var(--fasrun-color-text-primary); display: flex; align-items: center; gap: 7px; }
.c9 .guide-steps { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 8px; }
.c9 .guide-steps li { display: flex; align-items: flex-start; gap: 8px; font-size: 12.5px; color: var(--fasrun-color-text-secondary); line-height: 1.5; }
.c9 .step-num { width: 18px; height: 18px; border-radius: 50%; background: var(--fasrun-brand-100); color: var(--fasrun-brand-700); font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; margin-top: 2px; }
.c9 .form-section { display: flex; flex-direction: column; gap: 14px; }
.c9 .form-group { display: flex; flex-direction: column; gap: 6px; }
.c9 .form-label { font-size: 13px; font-weight: 600; color: var(--fasrun-color-text-primary); display: flex; align-items: center; justify-content: space-between; }
.c9 .form-label-opt { font-weight: 400; color: var(--fasrun-color-text-muted); font-size: 12px; }
.c9 .input-wrap { position: relative; display: flex; align-items: center; }
.c9 .form-hint { font-size: 12px; color: var(--fasrun-color-text-muted); line-height: 1.45; }
.c9 .form-error { font-size: 12px; color: var(--fasrun-color-danger); font-weight: 500; }
.c9 .auth-segmented { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.c9 .auth-choice { padding: 9px 11px; border-radius: 8px; border: 1px solid var(--fasrun-border-default); background: var(--fasrun-bg-surface); text-align: left; display: flex; flex-direction: column; gap: 2px; transition: all 150ms cubic-bezier(.2,0,0,1); }
.c9 .auth-choice.selected { border-color: var(--fasrun-brand-500); background: var(--fasrun-brand-50); }
.c9 .auth-choice-top { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; color: var(--fasrun-color-text-primary); }
.c9 .auth-choice-sub { font-size: 11.5px; color: var(--fasrun-color-text-muted); }
.c9 .optional-card { padding: 14px 16px; border-radius: 10px; border: 1px dashed var(--fasrun-border-strong); background: var(--fasrun-bg-canvas); display: flex; flex-direction: column; gap: 10px; }
.c9 .detail-kv-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.c9 .detail-kv { padding: 12px; border-radius: 10px; background: var(--fasrun-bg-canvas); border: 1px solid var(--fasrun-border-subtle); }
.c9 .detail-kv-label { font-size: 11.5px; color: var(--fasrun-color-text-muted); margin-bottom: 4px; }
.c9 .detail-kv-val { font-size: 13px; font-weight: 600; color: var(--fasrun-color-text-primary); word-break: break-all; }
.c9 .fr-drawer{--fasrun-drawer-md:520px}
.c9 .fr-drawer .fr-overlay-content{padding:0}
.c9 .c9-form {height:100%;display:flex;flex-direction:column}
.c9 .c9-body {border:0;margin:0;min-width:0;padding:20px 22px;display:flex;flex-direction:column;gap:18px;overflow:auto;flex:1}
.c9 .drawer-footer {flex-wrap:wrap}
.c9 .drawer-footer .connector-actions {margin-left:auto}
.c9 .platform-option .platform-avatar {width:28px;height:28px;border-radius:7px}
.c9 .platform-option:has(:checked){border-color:var(--fasrun-brand-500);background:var(--fasrun-brand-50)}
.c9 .platform-option input{accent-color:var(--fasrun-brand-500)}
.c9 .platform-option,.c9 .auth-choice,.c9 .kpi-card{text-align:left;min-width:0;color:inherit}
.c9 .platform-avatar.gitlab {color:#ea580c;background:var(--fasrun-color-warning-bg)}
.c9 .platform-avatar.gitee {color:var(--fasrun-color-danger);background:var(--fasrun-color-danger-bg)}
.c9 .platform-avatar.custom {color:var(--fasrun-brand-500);background:var(--fasrun-brand-50)}
.c9 .c9-body .field-input{width:100%;min-width:0;border:1px solid var(--fasrun-border-strong);border-radius:8px;background:var(--fasrun-bg-surface);color:inherit;font:inherit;padding:8px 12px}
.c9 .tab-btn,.c9 .search-box .field-input{line-height:normal}
.c9 .kpi-card,.c9 .status-badge,.c9 .kpi-chip,.c9 .scope-chip{line-height:1.5}
.c9 .fingerprint-pill{line-height:15px}
.c9 .kpi-footer,.c9 .kpi-top,.c9 .connector-actions,.c9 .page-actions,.c9 .segmented-tabs{flex-wrap:wrap}
.c9 .kpi-value-row+.kpi-footer{margin-top:auto}
.c9 .kpi-footer>span,.c9 .kpi-footer>button{display:inline-flex;align-items:center;gap:5px}
.c9 .kpi-footer button,.c9 .search-clear{border:0;background:transparent;padding:0;color:inherit}
.c9 .search-clear svg{position:static;transform:none}
.c9 .workspace-toolbar,.c9 .workspace-body,.c9 .c9-workspace,.c9 .connector-main,.c9 .connector-info,.c9 .detail-kv{min-width:0}
.c9 .connector-info .meta-tag,.c9 .scope-chip,.c9 .fingerprint-pill,.c9 .connector-name{max-width:100%;min-width:0;white-space:normal;overflow-wrap:anywhere}
.c9 .fingerprint-pill{text-align:left}
.c9 .fingerprint-pill span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.c9 .detail-kv-val .fingerprint-pill span{white-space:normal}
.c9 .policy-banner>span:last-child{flex:none}
.c9 .btn-primary{color:white}
.c9 .btn:disabled{opacity:.55}
.c9 .status-badge.unknown{color:var(--fasrun-color-text-muted);background:var(--fasrun-bg-subtle)}
.c9 .c9-body .tenant-page {padding:0;min-width:0;width:100%;margin:0}
.c9 .c9-body .tenant-actions {flex-wrap:wrap}
.c9 .fr-dialog p {margin:0;line-height:1.7}
.c9 .fr-dialog{--fasrun-dialog-width:min(460px, calc(100vw - 48px))}
.c9 [data-testid=c9-disable] footer [data-fasrun-button-variant=primary]{
  --fasrun-color-accent:var(--fasrun-bg-surface);
  --fasrun-color-accent-contrast:var(--fasrun-color-danger);
  box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--fasrun-color-danger) 35%, transparent);
}
.c9 .search-box .field-input{height:34px;padding-inline:32px}
.c9 .search-box .field-input:not(:focus){background:var(--fasrun-bg-canvas)}
.c9 .search-box>svg {color:var(--fasrun-placeholder,#94a3b8)}
.c9 .btn>.c9-busy {animation:fr-spin .9s linear infinite}

.c9 .kpi-number{font-variant-numeric:tabular-nums}
.c9 .accordion{display:block}
.c9 .connector-head,.c9 .mapping-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.c9 .connector-name{display:inline-flex;gap:6px;align-items:center;border:0;padding:0;background:transparent;text-align:left}
.c9 .connector-name[aria-expanded=true] svg{transform:rotate(90deg)}
.c9 .connector-panel{border-top:1px solid var(--fasrun-border-subtle);margin-top:16px;padding-top:16px;display:grid;gap:14px;grid-template-columns:minmax(0,1fr)}
.c9 .mapping-settings{min-width:0;border:0;padding:0;margin:0;display:grid;gap:16px}
.c9 .mapping-settings legend{font-weight:600;margin-bottom:14px}
.c9 .mapping-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,350px),1fr));gap:12px 24px}
.c9 .map-line{display:grid;align-items:center;grid-template-columns:5em minmax(0,1fr) minmax(80px,auto);gap:8px;font-size:13px}
.c9 .status-line{grid-template-columns:5em minmax(0,1fr)}
.c9 .mapping-settings .field-input{min-width:0;padding:7px;border-radius:7px;border:1px solid var(--fasrun-border-default);background:var(--fasrun-bg-surface);color:inherit}
.c9 .private-key{-webkit-text-security:disc}
@container connectors (max-width: 1100px){.c9 .kpi-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
@container connectors (max-width: 1024px) {

 .c9 .connector-card{flex-direction:column;align-items:stretch}
 .c9 .connector-card .connector-actions{justify-content:flex-end;padding-top:10px;border-top:1px solid var(--fasrun-border-subtle)}
 .c9 .page-header{flex-wrap:wrap}
 .c9 .page-title-group{flex:1 1 380px}
}
@container connectors (max-width:640px){
 .c9 .kpi-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.c9 .kpi-card:last-child{grid-column:1/-1}
 .c9 .workspace-header,.c9 .workspace-body{padding:12px}
 .c9 .page-actions,.c9 .workspace-toolbar,.c9 .segmented-tabs,.c9 .search-box{width:100%;min-width:0}
 .c9 .tab-btn{padding:6px 8px;font-size:12px}
 .c9 .page-title-group{gap:10px}
 .c9 .page-title-group > div h1.page-title{font-size:19px !important}
 .c9 .connector-card{padding:12px}
 .c9 .policy-banner{align-items:flex-start;flex-wrap:wrap}
}
@media(min-width:360px) and (max-width:640px){
 .c9 .platform-grid.credential-platforms{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
 .c9 .credential-platforms .platform-option{padding:8px;gap:8px}
 .c9 .platform-pending{padding:8px;gap:8px}
}
@media(max-width:640px){
 .c9 .platform-grid,.c9 .auth-segmented,.c9 .detail-kv-grid{grid-template-columns:minmax(0,1fr)}
 .c9 .c9-body,.c9 .drawer-footer{padding:14px}
}
`;
