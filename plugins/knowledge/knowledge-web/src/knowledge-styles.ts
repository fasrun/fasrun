export const knowledgeStyles = `
.knowledge-page {

      --brand: #1B56C6;
      --brand-hover: #1646A3;
      --brand-soft: #EFF4FF;
      --brand-border: #BFDBFE;
      --brand-ring: rgba(27, 86, 198, 0.18);
      --bg-canvas: #F7F8FA;
      --bg-surface: #FFFFFF;
      --bg-subtle: #F8FAFC;
      --bg-hover: #F1F5F9;
      --bg-dark: #0F172A;
      --bg-dark-elevated: #1E293B;
      --border: #E5E7EB;
      --border-subtle: #EEF0F4;
      --border-strong: #CBD5E1;
      --text-primary: #0F172A;
      --text-secondary: #475569;
      --text-muted: #5C6D84;
      --text-disabled: #94A3B8;
      --strip-bg:#fffdf6; --strip-border:#f6d58e; --drift-button-bg:#FFFDF7;
      --ok-tx: #15803D;     --ok-bg: #F0FDF4;     --ok-bd: #BBF7D0;     --ok-bar: #16A34A;
      --warn-tx: #B45309;   --warn-bg: #FFFBEB;   --warn-bd: #FDE68A;   --warn-bar: #D97706;
      --danger-tx: #DC2626; --danger-bg: #FEF2F2; --danger-bd: #FECACA;
      --info-tx: #1D4ED8;   --info-bg: #EFF6FF;   --info-bd: #BFDBFE;
       --radius-xs: 6px;
      --radius-sm: 8px;
      --radius-md: 12px;
      --radius-lg: 16px;
      --radius-full: 9999px;

      --shadow-xs: 0 1px 2px rgba(15, 23, 42, 0.04);
      --shadow-sm: 0 2px 6px rgba(15, 23, 42, 0.05), 0 1px 2px rgba(15, 23, 42, 0.03);
      --shadow-md: 0 10px 24px -6px rgba(15, 23, 42, 0.12), 0 4px 10px -2px rgba(15, 23, 42, 0.05);
      --shadow-drawer: -14px 0 42px -8px rgba(15, 23, 42, 0.16), -2px 0 8px rgba(15, 23, 42, 0.05);
      --shadow-modal: 0 24px 48px -12px rgba(15, 23, 42, 0.24);
      --drawer-width: 740px;
      --font-sans: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Inter", system-ui, sans-serif;
      --font-mono: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;
      --ease-out: cubic-bezier(0.16, 1, 0.3, 1);
 --brand-50:var(--brand-soft);--brand-100:var(--brand-border);--brand-200:var(--brand-border);--brand-500:var(--brand);--brand-600:var(--brand);--brand-700:var(--info-tx);
 --border-default:var(--border);--text-faint:var(--text-muted);--bg-muted:var(--bg-hover);
 --green-50:var(--ok-bg);--green-200:var(--ok-bd);--green-500:var(--ok-bar);--green-700:var(--ok-tx);
 --red-50:var(--danger-bg);--red-200:var(--danger-bd);--red-500:var(--danger-tx);--red-600:var(--danger-tx);--red-700:var(--danger-tx);
 --amber-50:var(--warn-bg);--amber-200:var(--warn-bd);--amber-500:var(--warn-bar);--amber-600:var(--warn-tx);--amber-700:var(--warn-tx);
 --orange-50:var(--warn-bg);--orange-200:var(--warn-bd);--orange-700:var(--warn-tx);

 --purple-50:var(--brand-soft);--purple-200:var(--brand-border);--purple-600:var(--info-tx);--purple-700:var(--info-tx);
 width:100%;min-width:0;display:flex;flex-direction:column;color:var(--text-primary);font-size:13.5px;line-height:1.5;overflow-wrap:anywhere;
}
.knowledge-page *, .knowledge-page *::before, .knowledge-page *::after { box-sizing: border-box; }
.knowledge-page button, .knowledge-page input, .knowledge-page select, .knowledge-page textarea { font-family: inherit; font-size: inherit; color: inherit; }
.knowledge-page button { cursor: pointer; }
.knowledge-page button:disabled { cursor: not-allowed; opacity: 0.48; }
.knowledge-page .mono { font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
.knowledge-page .truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.knowledge-page .page-head-block { display: flex; flex-direction: column; gap: 12px; }
.knowledge-page .page-header { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.knowledge-page .page-header-left { display: flex; align-items: center; gap: 13px; }
.knowledge-page .page-icon-badge { width: 40px; height: 40px; border-radius: 11px; background: var(--brand-50); border: 1px solid var(--brand-100); color: var(--brand-600); display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
.fr-shell .fr-content .knowledge-page .page-header h1.page-title, .knowledge-page .page-title { margin: 0; font-size: 20px !important; font-weight: 700; letter-spacing: -0.02em; line-height: 1.25; }
.knowledge-page .page-subtitle { margin: 2px 0 0; font-size: 12.5px; color: var(--text-muted); }
.knowledge-page .page-header-right { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.knowledge-page .page-tabs-bar { display: flex; align-items: center; justify-content: space-between; gap: 16px; border-bottom: 1px solid var(--border-default); flex-wrap: wrap; }
.knowledge-page .page-tabs-nav { display: flex; align-items: center; gap: 4px; margin-bottom: -1px; }
.knowledge-page .page-tab-btn { position: relative; border: none; background: transparent; color: var(--text-muted); padding: 8px 14px 11px; font-size: 13.5px; font-weight: 500; display: inline-flex; align-items: center; gap: 7px; border-bottom: 2px solid transparent; transition: color 0.15s, border-color 0.15s; }
.knowledge-page .page-tab-btn:hover { color: var(--text-primary); }
.knowledge-page .page-tab-btn.active { color: var(--brand-600); font-weight: 600; border-bottom-color: var(--brand-600); }
.knowledge-page .page-tab-count { font-size: 11.5px; font-weight: 600; padding: 0 7px; line-height: 1.65; border-radius: var(--radius-full); background: var(--bg-muted); color: var(--text-muted); }
.knowledge-page .page-tab-btn.active .page-tab-count { background: var(--brand-50); color: var(--brand-600); }
.knowledge-page .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 36px; padding: 0 15px; border-radius: 10px; border: 1px solid transparent; font-size: 13px; font-weight: 500; line-height: 1; white-space: nowrap; user-select: none; transition: background-color 0.15s, border-color 0.15s, color 0.15s; }
.knowledge-page .btn-sm { height: 30px; padding: 0 11px; font-size: 12.5px; border-radius: 8px; }
.knowledge-page .btn-xs { height: 26px; padding: 0 9px; font-size: 12px; border-radius: 7px; }
.knowledge-page .btn-primary { background: var(--brand-600); color: #fff; box-shadow: 0 1px 2px rgba(37, 99, 235, 0.25); }
.knowledge-page .btn-primary:hover:not(:disabled) { background: var(--brand-700); }
.knowledge-page .btn-secondary { background: var(--bg-surface); color: var(--text-primary); border-color: var(--border-default); box-shadow: var(--shadow-xs); }
.knowledge-page .btn-secondary:hover:not(:disabled) { background: var(--bg-subtle); border-color: var(--border-strong); }
.knowledge-page .btn-ghost { background: transparent; color: var(--text-secondary); }
.knowledge-page .btn-ghost:hover:not(:disabled) { background: var(--bg-muted); color: var(--text-primary); }
.knowledge-page .btn-danger-soft { background: var(--bg-surface); color: var(--red-600); border-color: var(--red-200); }
.knowledge-page .btn-danger-soft:hover:not(:disabled) { background: var(--red-50); }
.knowledge-page .pill { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 6px; font-size: 11.5px; font-weight: 500; line-height: 1.45; white-space: nowrap; }
.knowledge-page .pill-neutral { background: var(--bg-muted); color: var(--text-secondary); border: 1px solid var(--border-default); }
.knowledge-page .pill-blue { background: var(--brand-50); color: var(--brand-700); border: 1px solid var(--brand-200); }
.knowledge-page .pill-green { background: var(--green-50); color: var(--green-700); border: 1px solid var(--green-200); }
.knowledge-page .pill-orange { background: var(--orange-50); color: var(--orange-700); border: 1px solid var(--orange-200); }
.knowledge-page .pill-amber { background: var(--amber-50); color: var(--amber-700); border: 1px solid var(--amber-200); }
.knowledge-page .pill-purple { background: var(--purple-50); color: var(--purple-700); border: 1px solid var(--purple-200); }
.knowledge-page .pill-red { background: var(--red-50); color: var(--red-700); border: 1px solid var(--red-200); }
.knowledge-page .input, .knowledge-page .select, .knowledge-page .textarea { width: 100%; height: 34px; padding: 0 11px; border-radius: 9px; border: 1px solid var(--border-default); background: var(--bg-surface); color: var(--text-primary); font-size: 12.5px; outline: none; transition: border-color 0.15s, box-shadow 0.15s; }
.knowledge-page .input:hover, .knowledge-page .select:hover, .knowledge-page .textarea:hover { border-color: var(--border-strong); }
.knowledge-page .textarea { height: auto; min-height: 76px; padding: 9px 11px; resize: vertical; line-height: 1.55; }
.knowledge-page .proposal-strip { overflow: hidden; border-bottom: 1px solid var(--fasrun-border-default); }
.knowledge-page .proposal-strip-head { padding: 10px 20px; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.knowledge-page .proposal-strip-title { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--brand-700); font-weight: 600; flex-wrap: wrap; }
.knowledge-page .proposal-strip-note { font-weight: 400; color: var(--text-muted); font-size: 12px; }
.knowledge-page .proposal-strip-body { border-top: 1px solid var(--fasrun-border-subtle); padding: 0 20px; display: flex; flex-direction: column; }
.knowledge-page .proposal-row + .proposal-row { border-top: 1px solid var(--fasrun-border-subtle); }
.knowledge-page .proposal-row { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 10px 0; flex-wrap: wrap; }
.knowledge-page .proposal-left { display: flex; flex-direction: column; gap: 3px; flex: 1; min-width:min(260px,100%);overflow-wrap:anywhere; }
.knowledge-page .proposal-title { font-size: 13px; font-weight: 600; color: var(--text-primary); }
.knowledge-page .proposal-meta { font-size: 11.5px; color: var(--text-muted); }
.knowledge-page .proposal-actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.knowledge-page .main-card { background: var(--bg-surface); overflow: hidden; display: flex; flex-direction: column; min-height: 540px; }
.knowledge-page .main-card.two-col { display: grid; grid-template-columns: 256px minmax(0, 1fr); grid-template-rows:minmax(0,1fr); }
.knowledge-page .table-toolbar { padding: 14px 18px; border-bottom: 1px solid var(--border-subtle); display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.knowledge-page .filter-pill-bar { display: inline-flex; align-items: center; gap: 2px; padding: 3px; border-radius: 10px; background: var(--bg-subtle); border: 1px solid var(--border-subtle); }
.knowledge-page .filter-pill-btn { border: none; background: transparent; color: var(--text-secondary); height: 28px; padding: 0 11px; border-radius: 7px; font-size: 12.5px; font-weight: 500; display: inline-flex; align-items: center; gap: 6px; transition: background-color 0.15s, color 0.15s, box-shadow 0.15s; }
.knowledge-page .filter-pill-btn:hover { color: var(--text-primary); }
.knowledge-page .filter-pill-btn.active { background: var(--bg-surface); color: var(--text-primary); font-weight: 600; box-shadow: var(--shadow-xs); }
.knowledge-page .pill-cnt { font-size: 11px; padding: 0 6px; border-radius: 99px; background: var(--bg-muted); color: var(--text-muted); line-height: 1.6; }
.knowledge-page .filter-pill-btn.active .pill-cnt { background: var(--brand-50); color: var(--brand-600); font-weight: 600; }
.knowledge-page .toolbar-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.knowledge-page .search-wrap { position: relative; width: 255px; max-width: 100%; }
.knowledge-page .search-wrap svg { position: absolute; left: 10px; top: 50%; transform: translateY(-50%); pointer-events: none; }
.knowledge-page .search-wrap .input { height: 32px; padding-left: 31px; padding-right: 40px; border-radius: 9px; background: var(--bg-surface); }
.knowledge-page .search-wrap .kbd { position: absolute; right: 7px; top: 50%; transform: translateY(-50%); font-size: 10px; background: var(--bg-subtle); border: 1px solid var(--border-default); border-radius: 4px; padding: 0 4px; pointer-events: none; }
.knowledge-page button.fr-select.toolbar-select[role=combobox] { width: auto; min-width: 140px; height: 32px; font-weight:400; border-radius: 9px; padding: 0 10px; font-size: 12.5px; }
.knowledge-page .table-scroll { flex: 1; overflow-x: auto; }
.knowledge-page .data-table { width: 100%; border-collapse: collapse; min-width: 860px; }
.knowledge-page .data-table thead th { text-align: left; padding: 11px 16px; font-size: 12px; font-weight: 500; color: var(--text-muted); background: var(--bg-subtle); border-bottom: 1px solid var(--border-subtle); white-space: nowrap; }
.knowledge-page .data-table tbody tr { border-bottom: 1px solid var(--border-subtle); cursor: pointer; transition: background-color 0.12s; }
.knowledge-page .data-table tbody tr:hover { background: var(--bg-subtle); }
.knowledge-page .data-table tbody tr.selected { background: var(--brand-50); }
.knowledge-page .data-table tbody td { padding: 14px 16px; vertical-align: middle; }
.knowledge-page .wf-cell { display: flex; align-items: flex-start; gap: 11px; }
.knowledge-page .wf-icon { width: 34px; height: 34px; border-radius: 10px; border: 1px solid var(--border-default); background: var(--brand-50); border-color: var(--brand-100); color: var(--brand-600); display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; margin-top: 1px; }
.knowledge-page .wf-icon.lock { background: var(--bg-subtle); border-color: var(--border-default); color: var(--text-muted); }
.knowledge-page .wf-main { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.knowledge-page .wf-name-row { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
.knowledge-page .wf-name { font-size: 13.5px; font-weight: 600; color: var(--text-primary); }
.knowledge-page .wf-sub { font-size: 12px; color: var(--text-muted); }
.knowledge-page .cond-line { display: flex; align-items: center; gap: 7px; font-size: 12.5px; color: var(--text-secondary); flex-wrap: wrap; }
.knowledge-page .mini-flow { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.knowledge-page .mini-step-dot { font-size: 11px; padding: 1px 6px; border-radius: 5px; border: 1px solid var(--border-default); background: var(--bg-subtle); color: var(--text-secondary); white-space: nowrap; }
.knowledge-page .mini-step-dot.human { background: var(--orange-50); border-color: var(--orange-200); color: var(--orange-700); }
.knowledge-page .mini-arrow { color: var(--text-faint); font-size: 11px; }
.knowledge-page .row-actions-cell { display: flex; align-items: center; justify-content: flex-end; gap: 10px; white-space: nowrap; }
.knowledge-page .text-action-btn { border: none; background: transparent; color: var(--text-secondary); font-size: 12.5px; font-weight: 500; padding: 4px 2px; display: inline-flex; align-items: center; gap: 4px; }
.knowledge-page .text-action-btn:hover { color: var(--brand-600); }
.knowledge-page .table-footer { padding: 8px 18px; border-top: 1px solid var(--border-subtle); display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 12px; color: var(--text-muted); flex-wrap: wrap; background: var(--bg-surface); }
.knowledge-page .tree-pane { min-height:0; background: var(--bg-subtle); border-right: 1px solid var(--border-subtle); display: flex; flex-direction: column; }
.knowledge-page .tree-pane-head { padding: 14px 16px 12px; border-bottom: 1px solid var(--border-subtle); display: flex; align-items: center; justify-content: space-between; font-size: 12.5px; font-weight: 600; color: var(--text-secondary); }
.knowledge-page .tree-pane-body { padding: 10px; flex: 1; display: flex; flex-direction: column; gap: 4px; overflow-y: auto; }
.knowledge-page .repo-nav-btn { border: none; background: transparent; width: 100%; padding: 9px 11px; border-radius: 9px; display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 13px; color: var(--text-secondary); text-align: left; transition: background-color 0.12s, color 0.12s; }
.knowledge-page .repo-nav-btn:hover { background: var(--bg-muted); color: var(--text-primary); }
.knowledge-page .repo-nav-btn.active { background: var(--brand-50); color: var(--brand-700); font-weight: 600; }
.knowledge-page .repo-nav-left { display: flex; align-items: center; gap: 8px; min-width: 0; }
.knowledge-page .tree-pane-foot { padding: 11px 14px; border-top: 1px solid var(--border-subtle); font-size: 11.5px; color: var(--text-muted); line-height: 1.45; }
.knowledge-page .fasfile-pane { min-height:0;overflow-y:auto;display: flex; flex-direction: column; min-width: 0; padding: 18px 20px 24px; gap: 14px; }
.knowledge-page .info-banner { display: flex; align-items: center; gap: 9px; padding: 10px 14px; border-radius: 10px; background: var(--brand-50); border: 1px solid var(--brand-200); color: var(--brand-700); font-size: 12.5px; }
.knowledge-page .fasfile-kv-table { width: 100%; border-collapse: collapse; border: 1px solid var(--border-default); border-radius: 12px; overflow: hidden; font-size: 13px; }
.knowledge-page .fasfile-kv-table tr { border-bottom: 1px solid var(--border-subtle); }
.knowledge-page .fasfile-kv-table tr:last-child { border-bottom: none; }
.knowledge-page .fasfile-kv-table th { width: 190px; text-align: left; vertical-align: middle; padding: 12px 15px; font-weight: 500; color: var(--text-muted); background: var(--bg-subtle); border-right: 1px solid var(--border-subtle); }
.knowledge-page .fasfile-kv-table td { padding: 12px 16px; color: var(--text-primary); line-height: 1.6; background: var(--bg-surface); }
.knowledge-page .undeclared-card { border: 1px dashed var(--border-strong); border-radius: 14px; background: var(--bg-subtle); padding: 28px 24px; display: flex; flex-direction: column; align-items: flex-start; gap: 12px; }
.knowledge-page .fr-list-options .process-filter { width: 176px; font-weight: 400; }
.knowledge-page .main-card.template-layout { display: grid; grid-template-rows: minmax(0, 1fr); grid-template-columns: clamp(148px, 17%, 212px) minmax(0, 1fr); }
.knowledge-page .template-nav { background: var(--bg-subtle); border-right: 1px solid var(--border); }
.knowledge-page .template-nav strong { display: block; padding: 16px 20px 12px; font-size: 12px; color: var(--text-muted); }
.knowledge-page .template-item { display: flex; width: 100%; align-items: center; gap: 9px; padding: 11px 20px; background: transparent; border: 0; font: inherit; color: var(--text-secondary); cursor: pointer; }
.knowledge-page .template-item:hover { background: var(--bg-hover); }
.knowledge-page .template-item[aria-pressed=true] { background: var(--brand-soft); color: var(--brand); box-shadow: inset 3px 0 var(--brand); font-weight: 600; }
@media(max-width:680px) {
  .knowledge-page .main-card.template-layout { grid-template-columns: 64px minmax(0, 1fr); }
  .knowledge-page .template-item { padding: 12px 0; justify-content: center; flex-direction: column; gap: 4px; }
  .knowledge-page .template-nav strong { display:none; }
}
.knowledge-page .templates-body > * { flex: none; }
.knowledge-page .templates-body { min-width: 0; overflow: auto; padding: 18px 20px 24px; display: flex; flex-direction: column; gap: 14px; }
.knowledge-page .template-card { border: 1px solid var(--border-default); border-radius: 12px; padding: 16px 18px; background: var(--bg-surface); display: flex; flex-direction: column; gap: 12px; }
.knowledge-page .chapter-list { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.knowledge-page .chapter-chip { display: inline-flex; align-items: center; gap: 6px; padding: 5px 11px; border-radius: 8px; font-size: 12.5px; font-weight: 500; border: 1px solid var(--border-default); background: var(--bg-subtle); color: var(--text-primary); }
.knowledge-page .chapter-chip.custom { background: var(--brand-50); border-color: var(--brand-200); color: var(--brand-700); }
.knowledge-page .drawer-header { padding: 18px 22px 14px; border-bottom: 1px solid var(--border-default); display: flex; flex-direction: column; gap: 12px; flex-shrink: 0; }
.knowledge-page .drawer-header-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.knowledge-page .drawer-title { margin: 5px 0 0; font-size: 16.5px; font-weight: 700; line-height: 1.3; }
.knowledge-page .drawer-sub-row { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
.knowledge-page .drawer-tabs { display: flex; align-items: center; gap: 2px; margin-bottom: -15px; overflow-x: auto; }
.knowledge-page .drawer-tab { position: relative; border: none; background: transparent; padding: 8px 12px 11px; font-size: 13px; font-weight: 500; color: var(--text-muted); display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.knowledge-page .drawer-tab:hover { color: var(--text-primary); }
.knowledge-page .drawer-tab.active { color: var(--brand-600); font-weight: 600; }
.knowledge-page .drawer-tab.active::after { content: ""; position: absolute; left: 10px; right: 10px; bottom: 0; height: 2px; border-radius: 2px 2px 0 0; background: var(--brand-600); }
.knowledge-page .drawer-body { flex: 1; overflow-y: auto; padding: 16px 22px 26px; background: var(--bg-subtle); display: flex; flex-direction: column; gap: 14px; }
.knowledge-page .drawer-footer { padding: 12px 22px; border-top: 1px solid var(--border-default); background: var(--bg-surface); display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-shrink: 0; }
.knowledge-page .d-card { background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 14px 16px; display: flex; flex-direction: column; gap: 11px; }
.knowledge-page .d-card-title { margin: 0; font-size: 13.5px; font-weight: 700; display: flex; align-items: center; gap: 7px; }
.knowledge-page .source-preview-bar { background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: 13px; padding: 10px 14px; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; box-shadow: var(--shadow-xs); }
.knowledge-page .pipeline-flow { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.knowledge-page .step-node { min-width: 92px; padding: 9px 13px; border-radius: 10px; border: 1px solid var(--border-strong); background: var(--bg-subtle); display: flex; flex-direction: column; gap: 2px; }
.knowledge-page .step-node.human { background: var(--orange-50); border-color: var(--orange-200); }
.knowledge-page .param-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.knowledge-page .param-table tr { border-bottom: 1px solid var(--border-subtle); }
.knowledge-page .param-table tr:last-child { border-bottom: none; }
.knowledge-page .param-table th { width: 122px; text-align: left; vertical-align: top; padding: 9px 10px 9px 0; font-weight: 500; color: var(--text-muted); }
.knowledge-page .level-options th {width:auto; vertical-align:middle}
.knowledge-page .level-options th:first-child {width:26%}
.knowledge-page .level-options :is(th,td):last-child {width:18%;text-align:center;padding-inline:0}
.knowledge-page .level-options input {accent-color:var(--brand-600)}
.knowledge-page .param-table td { padding: 9px 0; color: var(--text-primary); line-height: 1.55; }
.knowledge-page .ver-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 7px 10px; border-radius: 8px; background: var(--bg-subtle); font-size: 12.5px; flex-wrap: wrap; }
.knowledge-page .form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.knowledge-page .form-field { display: flex; flex-direction: column; gap: 5px; }
.knowledge-page .modal { width: 100%; max-width: 480px; background: var(--bg-surface); border-radius: var(--radius-lg); box-shadow: var(--shadow-modal); border: 1px solid var(--border-default); overflow: hidden; transform: scale(0.96); transition: transform 0.2s var(--ease-out); }

.knowledge-page [hidden]{display:none!important}
.knowledge-page [role=tabpanel],.knowledge-page .main-card,.knowledge-page .toolbar-right,.knowledge-page .page-header-left,.knowledge-page .form-field,.knowledge-page .fasfile-pane{min-width:0;max-width:100%}
.knowledge-page .page-tabs-nav,.knowledge-page .filter-pill-bar{overflow-x:auto;max-width:100%;white-space:nowrap}
.knowledge-page :is(.page-tab-btn,.filter-pill-btn){flex:none}
.knowledge-page .data-table{min-width:930px}
.knowledge-page .data-table thead th:last-child{text-align:right}
.knowledge-page .page-header-right .btn-secondary svg{color:var(--brand-700)}
.knowledge-page th:last-child{text-align:right}
.knowledge-page .k-code{white-space:pre-wrap;overflow-wrap:anywhere;color:#e2e8f0;background:#0f172a;border-radius:10px;padding:14px;font:12px/1.65 var(--font-mono);margin:0}
.knowledge-page .k-error{color:var(--danger-tx);padding:10px 20px}
.knowledge-page .k-empty{text-align:center;padding:36px;color:var(--text-secondary)}
.knowledge-page .k-row,.knowledge-page .k-between{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.knowledge-page .k-between{justify-content:space-between}
.knowledge-page .k-grow{flex:1;min-width:0}
.knowledge-page dialog{color:inherit;background:var(--bg-surface);padding:0;border:0;overflow-wrap:anywhere}
.knowledge-page dialog[open]{display:flex;flex-direction:column}
.knowledge-page dialog::backdrop{background:rgba(15,23,42,.3);backdrop-filter:blur(2px)}
.knowledge-page .k-drawer{position:fixed;inset:0 0 0 auto;margin:0;width:min(740px,100vw);height:100dvh;max-width:100vw;max-height:100dvh;box-shadow:var(--shadow-drawer)}
.knowledge-page .k-modal{width:min(520px,94vw);border-radius:14px;box-shadow:var(--shadow-modal);margin:auto}
.knowledge-page .drawer-body{min-height:0}
.knowledge-page .drawer-body>*{flex:none}
.knowledge-page .drawer-body fieldset{display:flex;flex-direction:column;gap:14px;padding:0;border:0;margin:0;min-width:0}
.knowledge-page .drawer-header{font-size:16px;margin:0}
.knowledge-page .fr-drawer-close{width:32px;height:32px;padding:0;flex:none}
.knowledge-page .form-field{font-size:12.5px;font-weight:600}
.knowledge-page :is(input,textarea,select){font-weight:400}
.knowledge-page .btn-primary{background:var(--brand);color:#fff}
.knowledge-page .proposal-title{background:none;border:0;padding:0;text-align:left}
.knowledge-page .proposal-strip-body summary{cursor:pointer;color:var(--text-secondary);font-size:12px}
.knowledge-page .proposal-history{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;border:0;background:none;text-align:left;padding:8px 0;font-size:12px}
.knowledge-page .proposal-history:hover{color:var(--brand-700)}
[data-theme=light] .knowledge-page .process-conditions .pill-red{color:#b91c1c}
.knowledge-page .proposal-strip-head{cursor:pointer;gap:8px}
.knowledge-page .proposal-strip-head [aria-expanded=true] svg{transform:rotate(180deg)}
.knowledge-page .proposal-trigger{--fasrun-page-action-shadow:var(--shadow-xs);--fasrun-page-action-radius:10px}
.knowledge-page .proposal-trigger[data-pending=true]{--fasrun-page-action-bg:color-mix(in srgb,var(--brand-50) 45%,var(--bg-surface));--fasrun-page-action-border:var(--brand-200);--fasrun-page-action-fg:var(--text-primary);--fasrun-page-action-radius:10px}
.knowledge-page .process-conditions{display:grid;gap:5px}
.knowledge-page .cond-line .pill{flex:none}
.knowledge-page .cond-line>span:last-child{flex:1;min-width:90px}
.knowledge-page .mini-more{font-size:11px;color:var(--text-muted)}
.knowledge-page .mini-step-dot.agent,.knowledge-page .step-node.agent{background:#f5f3ff;border-color:#ddd6fe;color:#6d28d9}
[data-theme=dark] .knowledge-page .mini-step-dot.agent,[data-theme=dark] .knowledge-page .step-node.agent{background:#312451;border-color:#584399;color:#ddd6fe}

.knowledge-page .process-required{color:var(--fasrun-color-danger);margin-left:2px}
.knowledge-page .process-rule-list{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.knowledge-page .process-rule-list button{background:var(--bg-subtle);border:1px solid var(--border-default);border-radius:6px;color:var(--text-secondary);padding:3px 6px;font-size:12px}
.knowledge-page .process-rule-list button[aria-pressed=true]{background:var(--brand-soft);color:var(--brand);border-color:var(--brand-border)}
.knowledge-page .process-parameters .form-field:last-child{grid-column:1/-1}
.knowledge-page .process-advanced > summary{color:var(--text-muted);cursor:pointer;font-size:12px}
.knowledge-page .process-advanced .d-card{margin-top:12px}
@media(max-width:560px){
}

.knowledge-page .proposal-strip-body{max-height:280px;overflow:auto}
.knowledge-page .proposal-strip-head,.knowledge-page .proposal-row,.knowledge-page .toolbar-right,.knowledge-page .source-preview-bar{flex-wrap:wrap}
.knowledge-page .textarea{width:100%}
.knowledge-page .k-markdown{white-space:pre-wrap}
.knowledge-page summary{cursor:pointer}
.knowledge-page dialog:focus-visible{outline:none}
.knowledge-page :focus-visible{outline:2px solid var(--brand);outline-offset:-2px}
@media(max-width:1080px){.knowledge-page .main-card.two-col{grid-template-columns:minmax(0,1fr)}.knowledge-page .tree-pane{max-height:240px;min-width:0}}
@media(max-width:680px){.knowledge-page .form-grid{grid-template-columns:minmax(0,1fr)}.knowledge-page .search-wrap{width:100%}.knowledge-page .drawer-body{padding:12px}.knowledge-page .drawer-header{padding-inline:14px}}
@media(prefers-reduced-motion:reduce){.knowledge-page *{animation:none!important;transition:none!important}}
[data-theme="dark"] .knowledge-page {
 --brand:var(--fasrun-brand-600);--brand-soft:var(--fasrun-brand-50);--brand-border:var(--fasrun-brand-100);
 --bg-canvas:var(--fasrun-bg-canvas);--bg-surface:var(--fasrun-bg-surface);--bg-subtle:var(--fasrun-bg-subtle);--bg-hover:var(--fasrun-bg-hover);
 --border:var(--fasrun-border-default);--border-strong:var(--fasrun-border-strong);--border-subtle:var(--fasrun-border-subtle);
 --text-primary:var(--fasrun-color-text-primary);--text-secondary:var(--fasrun-color-text-secondary);--text-muted:var(--fasrun-color-text-muted);
 --strip-bg:var(--warn-bg);--strip-border:var(--warn-bd);--drift-button-bg:var(--warn-bg);
 --warn-bg:var(--fasrun-color-warning-bg);--warn-bd:#78470e;--warn-tx:var(--fasrun-color-warning);
 --ok-bg:var(--fasrun-color-success-bg);--ok-bd:#145b46;--ok-tx:var(--fasrun-color-success);
 --info-bg:#162d4a;--info-bd:#265380;--info-tx:#93c5fd;

 --danger-tx:#fca5a5;--danger-bg:#451a23;--danger-bd:#913d44;
}
.knowledge-page{font-family:var(--font-sans);container-type:inline-size}
.knowledge-page :is(button,input,select,textarea){font-family:inherit}
.knowledge-page .mono{font-family:var(--font-mono)}
.knowledge-page .btn-primary{background:#1b56c6}
.knowledge-page .btn-primary:hover:not(:disabled){background:#1646a3}
.knowledge-page .search-wrap .input{width:100%}
.knowledge-page .search-wrap{display:block}

.knowledge-page .table-scroll{min-width:0;max-width:100%;min-height:0;overflow:auto;overscroll-behavior:contain}
.knowledge-page .data-table thead th{position:sticky;top:0;z-index:1}
.knowledge-page :is(.table-footer,.table-toolbar){flex:none}
.fr-shell .fr-content:has(> .knowledge-page.k-list){height:100%;grid-template-rows:minmax(0,1fr)}
.fr-content > .knowledge-page.k-list{height:100%;min-height:0;overflow:auto}
.knowledge-page.k-list > :is(.page-head-block,.proposal-strip){flex:none}
.knowledge-page.k-list .proposal-strip-body{max-height:min(20dvh,200px)}
.knowledge-page.k-list > [role=tabpanel]{display:flex;flex-direction:column;flex:1 0 320px;min-height:0}
.knowledge-page.k-list .main-card{flex:1;min-height:0}

.knowledge-page .drawer-body :is(.input,.select,.textarea){width:100%;max-width:100%}
.knowledge-page :is(button,input,textarea,select){min-width:0}
.knowledge-page .fr-drawer-close{min-width:32px}
.knowledge-page .page-tabs-nav button,.knowledge-page .filter-pill-bar button{min-width:max-content}

.knowledge-page .drawer-header-top > div:first-child{display:grid;gap:5px;min-width:0;overflow-wrap:anywhere}
.knowledge-page .drawer-header-top .drawer-back{margin-left:auto;flex-shrink:0;color:var(--text-secondary)}
.knowledge-page .drawer-header-top .drawer-back:hover{background:var(--bg-hover)}
.knowledge-page .process-preview{gap:8px}
.knowledge-page .process-preview > .mono{display:flex;align-items:center;gap:8px;color:var(--text-secondary);flex:1 1 240px;min-width:0}
.knowledge-page .process-path{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.knowledge-page .process-modes{display:inline-flex;align-items:center;max-width:100%;flex-wrap:wrap;padding:2px;border-radius:9px;background:var(--bg-surface);border:1px solid var(--border-default);box-shadow:var(--shadow-xs)}
.knowledge-page .process-modes button{border:0;background:transparent;color:var(--text-secondary);height:28px;padding:0 11px;border-radius:7px;font-family:inherit;font-size:12.5px;font-weight:500;display:inline-flex;align-items:center;gap:5px;cursor:pointer}
.knowledge-page .process-modes button:hover{color:var(--text-primary)}
.knowledge-page .process-modes button[aria-pressed=true]{background:var(--brand-soft);color:var(--brand);font-weight:600}
.knowledge-page .process-source{flex:none;min-width:0;background:#0f172a;color:#e2e8f0;border-radius:12px;border:1px solid #1e293b;overflow:hidden;font:12px/1.65 var(--font-mono)}
.knowledge-page .process-source-bar{padding:8px 14px;background:#1e293b;color:#94a3b8;font-size:11.5px;display:flex;gap:8px;align-items:center;justify-content:space-between;border-bottom:1px solid rgb(255 255 255 / 6%);overflow-wrap:anywhere}
.knowledge-page .process-source-bar span:not(.process-path){white-space:nowrap}
.knowledge-page .process-source-bar span:last-child{margin-left:auto}
.knowledge-page .process-lines{padding:10px 0;max-height:480px;overflow-y:auto}
.knowledge-page .process-lines:focus-visible{outline:2px solid #93c5fd;outline-offset:-2px}
.knowledge-page .process-line{display:grid;grid-template-columns:38px minmax(0,1fr);padding:1px 14px 1px 0;min-height:1.65em}
.knowledge-page .process-line span{text-align:right;padding-right:12px;color:#8292aa;user-select:none;font-size:11px;line-height:19.8px}
.knowledge-page .process-line code{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;color:inherit}
.knowledge-page .process-preview .btn{height:30px}
.knowledge-page .process-summary{color:var(--text-secondary);margin:0 2px;overflow-wrap:anywhere}
.knowledge-page .d-card-title .wf-sub{margin-left:auto;font-weight:400;white-space:nowrap}
.knowledge-page .step-node{display:grid;gap:3px;max-width:100%;overflow-wrap:anywhere;font-weight:600}
.knowledge-page .step-node small{font-size:12px;color:var(--text-secondary);font-weight:400}
.knowledge-page .step-node.agent{color:var(--text-primary)}
.knowledge-page .step-node.agent small{color:#6d28d9}
.knowledge-page .step-node.human small{color:#c2410c}
[data-theme=dark] .knowledge-page .step-node.agent small{color:#c4b5fd}
[data-theme=dark] .knowledge-page .step-node.human small{color:#fdba74}
.knowledge-page .process-versions{display:grid;gap:7px}
.knowledge-page .process-versions .ver-row{border:0;box-shadow:none;font-family:inherit;text-align:left;justify-content:flex-start;width:100%;cursor:pointer;color:var(--text-secondary)}
.knowledge-page .process-versions .ver-row:hover{background:var(--bg-hover)}
.knowledge-page .process-versions .ver-row:focus-visible{outline:2px solid var(--brand);outline-offset:2px}
.knowledge-page .process-versions b{color:var(--text-primary)}
.knowledge-page .process-versions time{color:var(--text-muted);font-family:var(--font-mono)}
.knowledge-page .process-version-name{flex:1;min-width:96px;overflow-wrap:anywhere;color:var(--text-primary)}
.knowledge-page .process-note{display:flex;gap:8px;align-items:center;border:1px solid var(--brand-border);border-radius:10px;background:var(--brand-soft);color:var(--brand);padding:10px 14px;font-size:12px}
.knowledge-page .process-note svg,.knowledge-page .process-preview svg{flex:none}

.knowledge-page .fasfile-meta{flex:1 1 340px;min-width:0;overflow-wrap:anywhere}
.knowledge-page .fasfile-meta svg,.knowledge-page .info-banner svg,.knowledge-page .repo-nav-left svg{flex:none}
.knowledge-page .fasfile-meta a{color:var(--brand);text-decoration:none}
.knowledge-page .fasfile-meta a:hover{text-decoration:underline}
.knowledge-page .fasfile-pane > *{flex:none}
.knowledge-page .fasfile-pane > :is(.fasfile-scroll,.fasfile-code){flex:1 0 160px;min-height:0}
.knowledge-page .fasfile-scroll{overflow:auto;overscroll-behavior:contain;border-radius:12px}
.knowledge-page .fasfile-kv-table{height:100%;table-layout:fixed;overflow-wrap:anywhere}
.knowledge-page .fasfile-code .process-source{display:flex;flex-direction:column;height:100%}
.knowledge-page .fasfile-code .process-lines{flex:1;min-height:0;max-height:none}
@media(max-width:1080px){
  .knowledge-page.k-list > #panel-fasfile{flex-basis:auto}
  .knowledge-page .main-card.two-col{flex:auto;grid-template-rows:auto minmax(0,1fr)}
  .knowledge-page .fasfile-pane > :is(.fasfile-scroll,.fasfile-code){contain:size;flex-basis:clamp(200px,36dvh,360px)}
}
@media(max-width:600px){
  .knowledge-page .fasfile-pane{padding:14px 12px}
}
@container(max-width:680px){.knowledge-page .fasfile-kv-table th{width:32%;padding:10px 8px}.knowledge-page .fasfile-kv-table td{padding:10px}}
.knowledge-page .policy-table .wf-main .wf-sub{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.knowledge-page .tree-pane .pill{font-size:10.5px;padding:1px 6px}
.knowledge-page .tree-pane .repo-nav-btn{padding:8px 11px}
.knowledge-page .tree-pane .repo-nav-btn .pill{flex:none}
.knowledge-page .policy-table{table-layout:fixed}
.knowledge-page .policy-table th:nth-child(1){width:28%}
.knowledge-page .policy-table th:nth-child(2){width:12%}
.knowledge-page .policy-table th:nth-child(3){width:38%}
.knowledge-page .policy-table th:nth-child(4){width:13%}
.knowledge-page .policy-table th:last-child{width:max(9%,110px)}
.knowledge-page .policy-table td,.knowledge-page .d-card,.knowledge-page .template-card{overflow-wrap:anywhere}
.knowledge-page .policy-summary{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;line-height:1.6;color:var(--text-secondary)}
.knowledge-page .policy-clauses{margin:0;padding-left:18px;line-height:1.65}
.knowledge-page .policy-clauses li+li{margin-top:6px}
.knowledge-page .chapter-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(202px,100%),1fr));gap:10px;margin-top:4px}
.knowledge-page .chapter-cards>div{display:grid;align-content:start;gap:4px;border:1px solid var(--border-subtle);border-radius:9px;background:var(--bg-subtle);padding:11px 12px;font-size:12.5px}
.knowledge-page .chapter-add{background:#2563eb}
.knowledge-page .template-extra{border-color:var(--brand-border);background:linear-gradient(color-mix(in srgb,var(--brand-soft) 40%,var(--bg-surface)),var(--bg-surface))}
.knowledge-page .custom-chapter{display:grid;gap:6px;background:var(--bg-surface);border-radius:10px;border:1px solid var(--brand-border);padding:10px 14px;font-size:12.5px;color:var(--text-secondary);white-space:pre-wrap}
.knowledge-page .custom-chapter .chapter-chip{padding:3px 9px;white-space:normal}
@container(max-width:480px){
  .knowledge-page .page-tabs-nav{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));width:100%;gap:2px;overflow:visible}
  .knowledge-page .page-tab-btn{justify-content:center;padding-inline:4px}
  .knowledge-page .templates-body{padding:14px 12px}
  .knowledge-page .template-card{padding:12px}
}
.knowledge-page .templates-body > .btn{align-self:flex-start}
.knowledge-page .table-toolbar>.k-row{flex-wrap:wrap}
.knowledge-page .tree-pane{min-width:0}

.knowledge-page .k-drawer:has(>.flow-lint){width:min(840px,100vw)}
.knowledge-page .k-modal:has(.route-simulator){width:min(620px,96vw);max-height:92dvh}
.knowledge-page .flow-stack:not([hidden]),.knowledge-page .repo-filter{display:flex;flex-direction:column;gap:12px}
.knowledge-page .flow-stack[hidden]{display:none}
.knowledge-page .flow-lint{display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:10px 20px;border-top:1px solid var(--border-default);background:var(--bg-surface);max-height:20dvh;overflow:auto;flex:none}
.knowledge-page .flow-policy,.knowledge-page .process-rules,.knowledge-page .step-editor,.knowledge-page .stage-grid .two-col-fields{padding:12px;border-radius:10px;border:1px solid var(--border-default);background:var(--bg-subtle)}
.knowledge-page .flow-policy{display:flex;align-items:center;gap:8px;background:var(--brand-soft);color:var(--brand-700);border-color:var(--brand-border)}
.knowledge-page .process-rule-list button{border-radius:20px;cursor:pointer;background:var(--bg-surface);padding:5px 10px}
.knowledge-page .process-rule-list button:hover{border-color:var(--brand)}
.knowledge-page .canvas{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:14px;border:1px dashed var(--border-strong);border-radius:12px;background:var(--bg-subtle)}
.knowledge-page .canvas .step-node{cursor:pointer;text-align:left;max-width:172px;min-height:78px;align-content:center}
.knowledge-page .canvas .system,.knowledge-page .step-library.system .btn{background:var(--brand-soft);border-color:var(--brand-border);color:var(--brand-700)}
.knowledge-page .canvas .step-node[aria-pressed=true]{outline:2px solid var(--brand);outline-offset:2px}
.knowledge-page .insert-step{width:24px;height:24px;border-radius:50%;background:var(--bg-surface);border:1px dashed var(--border-strong);color:var(--brand-700);display:grid;place-items:center;cursor:pointer}
.knowledge-page .step-fields,.knowledge-page .stage-grid{display:grid;gap:10px;grid-template-columns:repeat(2,minmax(0,1fr))}
.knowledge-page .step-fields{grid-template-columns:1.3fr 1fr 1fr;margin-top:10px}
.knowledge-page .step-library{display:grid;grid-template-columns:78px 1fr;align-items:baseline;font-size:12px}
.knowledge-page .step-library.agent .btn{background:#f5f3ff;color:#6d28d9;border-color:#ddd6fe}
[data-theme=dark] .knowledge-page .step-library.agent .btn{background:#312451;color:#ddd6fe;border-color:#584399}
.knowledge-page .step-library.human .btn{background:var(--orange-50);color:var(--orange-700);border-color:var(--orange-200)}
.knowledge-page :is(.step-library .btn,.insert-step,.canvas .step-node):hover{box-shadow:0 0 0 2px var(--brand-border)}
.knowledge-page .stage-grid .two-col-fields,.knowledge-page .stage-grid .field-block{display:flex;flex-direction:column;min-width:0;gap:6px}
.knowledge-page .stage-grid .field-label{font-size:12px;color:var(--text-secondary)}
.knowledge-page .stage-grid .field-block>*,.knowledge-page .step-fields>*{min-width:0;max-width:100%}
.knowledge-page .repo-filter{padding:10px 10px 0;gap:8px}
.knowledge-page .repo-filter .search-wrap{width:100%;min-width:0}
.knowledge-page .repo-filter .filter-pill-btn{padding:4px 7px;font-size:12px}
.knowledge-page .open-repo{align-self:flex-start}
.knowledge-page .proposal-values{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:8px;margin-top:6px}
.knowledge-page .proposal-values div,.knowledge-page .proposal-patch{border-radius:8px;padding:10px;font-size:12px;overflow-wrap:anywhere;white-space:pre-wrap}
.knowledge-page .proposal-values pre{margin:4px 0 0;white-space:pre-wrap;font-size:13px}
.knowledge-page .proposal-patch{background:var(--bg-subtle);color:var(--text-secondary)}
.knowledge-page .proposal-patch span{display:block}
.knowledge-page .diff-before{background:var(--red-50);color:var(--red-700)}
.knowledge-page .diff-after{background:var(--green-50);color:var(--green-700)}
@media(max-width:680px){
.knowledge-page .stage-grid,.knowledge-page .step-fields,.knowledge-page .step-library{grid-template-columns:minmax(0,1fr);gap:8px}
.knowledge-page .flow-lint{padding:6px 10px}
.knowledge-page .tree-pane:has(.repo-filter){max-height:310px}
.knowledge-page .canvas{padding:10px}
}
`;
