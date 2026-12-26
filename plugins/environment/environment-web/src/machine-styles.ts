import { joinStyles } from './join-styles.js';
export const machineStyles = `
.machines-page {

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

 --purple-50:#f5f3ff;--purple-200:#ddd6fe;--purple-600:#7c3aed;--purple-700:#6d28d9;
 width:100%;min-width:0;display:flex;flex-direction:column;gap:14px;color:var(--text-primary);font-size:13.5px;line-height:1.5;overflow-wrap:anywhere;
}
.machines-page *, .machines-page *::before, .machines-page *::after { box-sizing: border-box; }
.machines-page button, .machines-page input, .machines-page select, .machines-page textarea { font-family: inherit; font-size: inherit; color: inherit; }
.machines-page button { cursor: pointer; }
.machines-page button:disabled { cursor: not-allowed; opacity: 0.48; }
.machines-page .mono { font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
.machines-page .page-head-block { display: flex; flex-direction: column; gap: 12px; }
.machines-page .page-header { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.machines-page .page-header-left { display: flex; align-items: center; gap: 13px; }
.machines-page .page-icon-badge { width: 40px; height: 40px; border-radius: 11px; background: var(--brand-50); border: 1px solid var(--brand-100); color: var(--brand-600); display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
.fr-shell .fr-content .machines-page .page-header h1.page-title, .machines-page .page-title { margin: 0; font-size: 20px !important; font-weight: 700; letter-spacing: -0.02em; line-height: 1.25; }
.machines-page .page-subtitle { margin: 2px 0 0; font-size: 12.5px; color: var(--text-muted); }
.machines-page .page-header-right { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.machines-page .page-tabs-bar { display: flex; align-items: center; justify-content: space-between; gap: 16px; border-bottom: 1px solid var(--border-default); flex-wrap: wrap; }
.machines-page .page-tabs-nav { display: flex; align-items: center; gap: 4px; margin-bottom: -1px; }
.machines-page .page-tab-btn { position: relative; border: none; background: transparent; color: var(--text-muted); padding: 8px 14px 11px; font-size: 13.5px; font-weight: 500; display: inline-flex; align-items: center; gap: 7px; border-bottom: 2px solid transparent; transition: color 0.15s, border-color 0.15s; }
.machines-page .page-tab-btn:hover { color: var(--text-primary); }
.machines-page .page-tab-btn.active { color: var(--brand-600); font-weight: 600; border-bottom-color: var(--brand-600); }
.machines-page .page-tab-count { font-size: 11.5px; font-weight: 600; padding: 0 7px; line-height: 1.65; border-radius: var(--radius-full); background: var(--bg-muted); color: var(--text-muted); }
.machines-page .page-tab-btn.active .page-tab-count { background: var(--brand-50); color: var(--brand-600); }
.machines-page .page-tabs-meta { font-size: 12px; color: var(--text-muted); padding-bottom: 8px; display: inline-flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.machines-page .meta-divider { width: 1px; height: 12px; background: var(--border-strong); opacity: 0.7; }
.machines-page .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 36px; padding: 0 15px; border-radius: 10px; border: 1px solid transparent; font-size: 13px; font-weight: 500; line-height: 1; white-space: nowrap; user-select: none; transition: background-color 0.15s, border-color 0.15s, color 0.15s; }
.machines-page .btn-sm { height: 30px; padding: 0 11px; font-size: 12.5px; border-radius: 8px; }
.machines-page .btn-xs { height: 26px; padding: 0 9px; font-size: 12px; border-radius: 7px; }
.machines-page .btn-primary { background: var(--brand-600); color: #fff; box-shadow: 0 1px 2px rgba(37, 99, 235, 0.25); }
.machines-page .btn-primary:hover:not(:disabled) { background: var(--brand-700); }
.machines-page .btn-secondary { background: var(--bg-surface); color: var(--text-primary); border-color: var(--border-default); box-shadow: var(--shadow-xs); }
.machines-page .btn-secondary:hover:not(:disabled) { background: var(--bg-subtle); border-color: var(--border-strong); }
.machines-page .btn-ghost { background: transparent; color: var(--text-secondary); }
.machines-page .btn-ghost:hover:not(:disabled) { background: var(--bg-muted); color: var(--text-primary); }
.machines-page .btn-danger-soft { background: var(--bg-surface); color: var(--red-600); border-color: var(--red-200); }
.machines-page .btn-danger-soft:hover:not(:disabled) { background: var(--red-50); }
.machines-page .btn-danger { background: var(--red-600); color: #fff; }
.machines-page .btn-danger:hover:not(:disabled) { background: var(--red-700); }
.machines-page .pill { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 6px; font-size: 11.5px; font-weight: 500; line-height: 1.45; white-space: nowrap; }
.machines-page .pill-round { border-radius: var(--radius-full); }
.machines-page .pill-neutral { background: var(--bg-muted); color: var(--text-secondary); border: 1px solid var(--border-default); }
.machines-page .pill-blue { background: var(--brand-50); color: var(--brand-700); border: 1px solid var(--brand-200); }
.machines-page .pill-purple { background: var(--purple-50); color: var(--purple-700); border: 1px solid var(--purple-200); }
.machines-page .pill-green { background: var(--green-50); color: var(--green-700); border: 1px solid var(--green-200); }
.machines-page .pill-orange { background: var(--orange-50); color: var(--orange-700); border: 1px solid var(--orange-200); }
.machines-page .pill-amber { background: var(--amber-50); color: var(--amber-700); border: 1px solid var(--amber-200); }
.machines-page .pill-red { background: var(--red-50); color: color-mix(in srgb,var(--red-700) 82%,var(--text-primary)); border: 1px solid var(--red-200); }
.machines-page .switch { position: relative; display: inline-flex; align-items: center; width: 40px; height: 22px; border-radius: var(--radius-full); border: none; padding: 2px; background: #CBD5E1; transition: background-color 0.18s ease; flex-shrink: 0; }
.machines-page .switch.on { background: var(--brand-600); }
.machines-page .alert-strip { background: var(--strip-bg); border: 1px solid var(--strip-border); border-radius: 14px; overflow: hidden; box-shadow: var(--shadow-xs); }
.machines-page .alert-strip-head { padding: 10px 16px; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.machines-page .alert-strip-title { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--amber-700); font-weight: 600; flex-wrap: wrap; }
.machines-page .alert-strip-note { font-weight: 400; color: var(--text-muted); font-size: 12px; }
.machines-page .alert-strip-body { border-top: 1px solid rgba(245, 158, 11, 0.22); padding: 10px 16px 12px; display: flex; flex-direction: column; gap: 8px; background: rgba(255, 255, 255, 0.65); }
.machines-page .alert-item-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 12px; border-radius: 10px; background: var(--bg-surface); border: 1px solid #FDE68A; flex-wrap: wrap; }
.machines-page .alert-item-left { display: flex; align-items: center; gap: 9px; flex: 1; min-width: 260px; flex-wrap: wrap; }
.machines-page .alert-item-msg { font-size: 12.5px; font-weight: 600; color: var(--amber-700); }
.machines-page .alert-item-meta { font-size: 11.5px; color: var(--text-muted); }
.machines-page .main-card { background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-lg); box-shadow: var(--shadow-xs); overflow: hidden; display: grid; grid-template-columns: 252px minmax(0, 1fr); min-height:0;flex:1 0 330px;grid-template-rows:minmax(0,1fr); }
.machines-page .tree-pane { background: var(--bg-subtle); border-right: 1px solid var(--border-subtle); display: flex; flex-direction: column; }
.machines-page .tree-pane-head { padding: 15px 16px 12px; border-bottom: 1px solid var(--border-subtle); display: flex; align-items: center; justify-content: space-between; font-size: 12.5px; font-weight: 600; color: var(--text-secondary); }
.machines-page .tree-pane-body { padding: 10px 10px; flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; }
.machines-page .tree-group { display: flex; flex-direction: column; gap: 2px; }
.machines-page .tree-group-head { padding: 4px 8px; display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 12px; font-weight: 700; color: var(--text-primary); }
.machines-page .tree-group-left { display: flex; align-items: center; gap: 6px; min-width: 0; }
.machines-page .tree-group-left svg { color: var(--text-muted); flex-shrink: 0; }
.machines-page .tree-total { font-size: 11px; color: var(--text-faint); font-weight: 500; }
.machines-page .tree-nav-btn { border: none; background: transparent; width: 100%; padding: 7px 9px 7px 20px; border-radius: 8px; display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 13px; color: var(--text-secondary); text-align: left; transition: background-color 0.12s, color 0.12s; }
.machines-page .tree-nav-btn.top-level { padding-left: 10px; font-weight: 500; }
.machines-page .tree-nav-btn:hover { background: var(--bg-muted); color: var(--text-primary); }
.machines-page .tree-nav-btn.active { background: var(--brand-50); color: var(--brand-700); font-weight: 600; }
.machines-page .tree-nav-left { display: flex; align-items: center; gap: 7px; min-width: 0; }
.machines-page .tree-nav-left svg { color: var(--text-faint); flex-shrink: 0; }
.machines-page .tree-nav-btn.active .tree-nav-left svg { color: var(--brand-600); }
.machines-page .tree-nav-right { display: flex; align-items: center; gap: 5px; flex-shrink: 0; }
.machines-page .tag-readonly { font-size: 10px; font-weight: 600; padding: 0 5px; border-radius: 4px; background: var(--bg-muted); color: var(--text-muted); border: 1px solid var(--border-default); line-height: 1.55; }
.machines-page .dot-warn { width: 6px; height: 6px; border-radius: 50%; background: var(--amber-500); display: inline-block; }
.machines-page .tree-pane-foot { padding: 11px 14px; border-top: 1px solid var(--border-subtle); font-size: 11.5px; color: var(--text-muted); line-height: 1.45; }
.machines-page .table-pane { display: flex; flex-direction: column; min-width: 0; background: var(--bg-surface); }
.machines-page .table-toolbar { padding: 14px 18px; border-bottom: 1px solid var(--border-subtle); display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.machines-page .filter-pill-bar { display: inline-flex; align-items: center; gap: 2px; padding: 3px; border-radius: 10px; background: var(--bg-subtle); border: 1px solid var(--border-subtle); }
.machines-page .filter-pill-btn { border: none; background: transparent; color: var(--text-secondary); height: 28px; padding: 0 11px; border-radius: 7px; font-size: 12.5px; font-weight: 500; display: inline-flex; align-items: center; gap: 6px; transition: background-color 0.15s, color 0.15s, box-shadow 0.15s; }
.machines-page .filter-pill-btn:hover { color: var(--text-primary); }
.machines-page .filter-pill-btn.active { background: var(--bg-surface); color: var(--text-primary); font-weight: 600; box-shadow: var(--shadow-xs); }
.machines-page .pill-cnt { font-size: 11px; padding: 0 6px; border-radius: 99px; background: var(--bg-muted); color: var(--text-muted); line-height: 1.6; }
.machines-page .filter-pill-btn.active .pill-cnt { background: var(--brand-50); color: var(--brand-600); font-weight: 600; }
.machines-page .toolbar-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.machines-page .search-wrap { position: relative; width: 245px; max-width: 100%; }
.machines-page .search-wrap svg { position: absolute; left: 10px; top: 50%; transform: translateY(-50%); pointer-events: none; }
.machines-page .search-wrap .input { height: 32px; padding-left: 31px; padding-right: 40px; border-radius: 9px; background: var(--bg-surface); }
.machines-page .search-wrap .kbd { position: absolute; right: 7px; top: 50%; transform: translateY(-50%); font-size: 10px; background: var(--bg-subtle); border: 1px solid var(--border-default); border-radius: 4px; padding: 0 4px; pointer-events: none; }
.machines-page button.fr-select.toolbar-select[role=combobox] { width: auto; min-width: 140px; height: 32px; font-weight:400; border-radius: 9px; padding: 0 10px; font-size: 12.5px; }
.machines-page .table-scroll { flex: 1; overflow-x: auto; }
.machines-page .node-table { width: 100%; border-collapse: collapse; min-width: 1080px; table-layout:fixed; }
.machines-page .node-table thead th { text-align: left; padding: 11px 16px; font-size: 12px; font-weight: 500; color: var(--text-muted); background: var(--bg-subtle); border-bottom: 1px solid var(--border-subtle); white-space: nowrap; }
.machines-page .node-table tbody tr { border-bottom: 1px solid var(--border-subtle); cursor: pointer; transition: background-color 0.12s; }
.machines-page .node-table tbody tr:hover { background: var(--bg-subtle); }
.machines-page .node-table tbody tr.selected { background: var(--brand-50); }
.machines-page .node-table tbody tr.has-warn { background: linear-gradient(90deg, var(--strip-bg) 0%, var(--bg-surface) 24%); }
.machines-page .node-table tbody tr.has-warn.selected { background: var(--brand-50); }
.machines-page .node-table tbody td { padding: 14px 16px; vertical-align: middle; }
.machines-page .node-cell { display: flex; align-items: flex-start; gap: 11px; }
.machines-page .node-icon-circle { width: 36px; height: 36px; border-radius: 10px; border: 1px solid var(--border-default); background: var(--bg-subtle); color: var(--text-secondary); display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; margin-top: 1px; }
.machines-page .node-icon-circle.online { background: var(--brand-50); border-color: var(--brand-100); color: var(--brand-600); }
.machines-page .node-icon-circle.warn { background: var(--amber-50); border-color: var(--amber-200); color: var(--amber-600); }
.machines-page .node-icon-circle.offline { background: var(--bg-muted); border-color: var(--border-default); color: var(--text-faint); }
.machines-page .node-main-text { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.machines-page .node-line-1 { display: flex; align-items: center; gap: 7px; }
.machines-page .node-name { font-size: 14px; font-weight: 700; color: var(--text-primary); }
.machines-page .node-arch { font-size: 12px; color: var(--text-muted); }
.machines-page .node-line-2 { font-size: 12px; color: var(--text-muted); display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.machines-page .team-chips-cell { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
.machines-page .team-badge { display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 6px; background: var(--bg-subtle); border: 1px solid var(--border-default); font-size: 12px; color: var(--text-secondary); font-weight: 500; white-space: nowrap; }
.machines-page .ver-cell { display: flex; flex-direction: column; gap: 3px; }
.machines-page .ver-main { font-size: 12.5px; font-weight: 600; color: var(--text-primary); }
.machines-page .ver-main.warn { color: var(--amber-700); }
.machines-page .ver-sub { font-size: 11.5px; color: var(--text-muted); }
.machines-page .ver-sub.warn { color: var(--amber-600); font-weight: 500; }
.machines-page .status-inline { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 500; white-space: nowrap; }
.machines-page .st-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
.machines-page .st-dot.online { background: var(--green-500); }
.machines-page .st-dot.paused { background: var(--amber-500); }
.machines-page .st-dot.offline { background: var(--text-faint); }
.machines-page .st-dot.run { background: var(--purple-600); }
.machines-page .load-cell { display: flex; flex-direction: column; gap: 4px; align-items: flex-start; }
.machines-page .load-active { font-size: 12px; font-weight: 600; color: var(--purple-700); }
.machines-page .row-actions-cell { display: flex; align-items: center; justify-content: flex-end; gap: 10px; white-space: nowrap; }
.machines-page .text-action-btn { border: none; background: transparent; color: var(--text-secondary); font-size: 12.5px; font-weight: 500; padding: 4px 2px; display: inline-flex; align-items: center; gap: 4px; }
.machines-page .text-action-btn:hover { color: var(--brand-600); }
.machines-page .table-footer { padding: 8px 18px; border-top: 1px solid var(--border-subtle); display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 12px; color: var(--text-muted); flex-wrap: wrap; background: var(--bg-surface); }
.machines-page .drawer-header { padding: 18px 22px 14px; border-bottom: 1px solid var(--border-default); display: flex; flex-direction: column; gap: 12px; flex-shrink: 0; }
.machines-page .drawer-header-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.machines-page .drawer-title { margin: 0; font-size: 17px; font-weight: 700; line-height: 1.3; }
.machines-page .drawer-sub-row { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
.machines-page .drawer-tabs { display: flex; align-items: center; gap: 2px; margin-bottom: -15px; overflow-x: auto; }
.machines-page .drawer-tab { position: relative; border: none; background: transparent; padding: 8px 13px 11px; font-size: 13px; font-weight: 500; color: var(--text-muted); display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.machines-page .drawer-tab:hover { color: var(--text-primary); }
.machines-page .drawer-tab.active { color: var(--brand-600); font-weight: 600; }
.machines-page .drawer-tab.active::after { content: ""; position: absolute; left: 10px; right: 10px; bottom: 0; height: 2px; border-radius: 2px 2px 0 0; background: var(--brand-600); }
.machines-page .drawer-body { flex: 1; overflow-y: auto; padding: 18px 22px 26px; background: var(--bg-subtle); display: flex; flex-direction: column; gap: 14px; }
.machines-page .drawer-footer { padding: 12px 22px; border-top: 1px solid var(--border-default); background: var(--bg-surface); display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-shrink: 0; }
.machines-page .d-card { background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 15px 16px; display: flex; flex-direction: column; gap: 12px; }
.machines-page .d-card-title { margin: 0; font-size: 13.5px; font-weight: 700; display: flex; align-items: center; gap: 7px; }
.machines-page .model-mode-group { border: 1px solid var(--border-default); border-radius: 11px; overflow: hidden; background: var(--bg-surface); }
.machines-page .model-mode-row { padding: 13px 15px; display: flex; align-items: center; justify-content: space-between; gap: 14px; border-bottom: 1px solid var(--border-subtle); flex-wrap: wrap; }
.machines-page .model-mode-row:last-child { border-bottom: none; }
.machines-page .model-mode-left { display: flex; align-items: flex-start; gap: 12px; flex: 1; min-width: 240px; }
.machines-page .model-mode-title { font-size: 13.5px; font-weight: 700; color: var(--text-primary); }
.machines-page .model-mode-desc { font-size: 12px; color: var(--text-muted); margin-top: 2px; }
.machines-page .info-callout { padding: 10px 13px; border-radius: 9px; background: var(--brand-50); border: 1px solid var(--brand-border); color: var(--info-tx); font-size: 12px; display: flex; align-items: center; gap: 8px; }
.machines-page .warn-callout { background: var(--amber-50); border: 1px solid var(--amber-200); border-left: 3.5px solid var(--amber-500); border-radius: var(--radius-md); padding: 13px 15px; display: flex; flex-direction: column; gap: 8px; }
.machines-page .exec-list { display: flex; flex-direction: column; gap: 8px; }
.machines-page .exec-row { padding: 11px 13px; border-radius: 10px; border: 1px solid var(--border-subtle); background: var(--bg-subtle); display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.machines-page .exec-row-left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; }
.machines-page .exec-row-left a { color: var(--brand-600); text-decoration: none; }
.machines-page .exec-row-left a:hover { text-decoration: underline; }
.machines-page .exec-id { font-weight: 700; color: var(--text-primary); font-size: 13px; }
.machines-page .exec-desc { color: var(--text-secondary); font-size: 13px; }
.machines-page .exec-row-right { display: flex; align-items: center; gap: 10px; flex-shrink: 0; }
.machines-page .exec-time { font-size: 12px; color: var(--text-muted); min-width: 58px; text-align: right; }
.machines-page .cmd-block { background: #111827; color: #F8FAFC; border-radius: 10px; padding: 12px 14px; font-family: var(--font-mono); font-size: 12.5px; line-height: 1.6; display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; word-break: break-all; }
.machines-page .cmd-copy-btn { flex-shrink: 0; border: 1px solid rgba(255, 255, 255, 0.16); background: rgba(255, 255, 255, 0.08); color: #E2E8F0; border-radius: 7px; height: 28px; padding: 0 9px; font-size: 11.5px; font-family: var(--font-sans); display: inline-flex; align-items: center; gap: 5px; }
.machines-page .cmd-copy-btn:hover { background: rgba(255, 255, 255, 0.18); color: #fff; }
.machines-page .team-select-grid { display: flex; flex-wrap: wrap; gap: 8px; }
.machines-page .team-check-chip { display: inline-flex; align-items: center; gap: 6px; padding: 6px 11px; border-radius: 8px; border: 1px solid var(--border-default); background: var(--bg-subtle); font-size: 12.5px; cursor: pointer; user-select: none; }
.machines-page .team-check-chip.checked { border-color: var(--brand-500); background: var(--brand-50); color: var(--brand-700); font-weight: 600; }
.machines-page .team-check-chip input { margin: 0; accent-color: var(--brand-600); }
.machines-page .kv-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 16px; }
.machines-page .kv-item { display: flex; flex-direction: column; gap: 2px; }
.machines-page .kv-label { font-size: 11.5px; color: var(--text-muted); }
.machines-page .kv-val { font-size: 13px; font-weight: 600; color: var(--text-primary); }
.machines-page .modal { width: 100%; max-width: 440px; background: var(--bg-surface); border-radius: var(--radius-lg); box-shadow: var(--shadow-modal); border: 1px solid var(--border-default); overflow: hidden; transform: scale(0.96); transition: transform 0.2s var(--ease-out); }

.machines-page [hidden]{display:none!important}
.machines-page [role=tabpanel],.machines-page .main-card,.machines-page .toolbar-right,.machines-page .page-header-left,.machines-page .form-field,.machines-page .fasfile-pane{min-width:0;max-width:100%}
.machines-page .page-tabs-nav,.machines-page .filter-pill-bar{overflow-x:auto;max-width:100%;white-space:nowrap}
.machines-page :is(.page-tab-btn,.filter-pill-btn){flex:none}
.machines-page .data-table{min-width:930px}
.machines-page th:last-child{text-align:right}
.machines-page .k-code{white-space:pre-wrap;overflow-wrap:anywhere;color:#e2e8f0;background:#0f172a;border-radius:10px;padding:14px;font:12px/1.65 var(--font-mono);margin:0}
.machines-page .k-error{color:var(--danger-tx);padding:10px 20px}
.machines-page .k-empty{text-align:center;padding:36px;color:var(--text-secondary)}
.machines-page .k-row,.machines-page .k-between{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.machines-page .k-between{justify-content:space-between}
.machines-page .k-grow{flex:1;min-width:0}
.machines-page dialog{color:inherit;background:var(--bg-surface);padding:0;border:0;overflow-wrap:anywhere}
.machines-page dialog[open]{display:flex;flex-direction:column}
.machines-page dialog::backdrop{background:rgba(15,23,42,.3);backdrop-filter:blur(2px)}
.machines-page .k-drawer{position:fixed;inset:0 0 0 auto;margin:0;width:min(720px,100vw);height:100dvh;max-width:100vw;max-height:100dvh;box-shadow:var(--shadow-drawer)}
.machines-page .k-modal{width:min(520px,94vw);border-radius:14px;box-shadow:var(--shadow-modal);margin:auto}
.machines-page .drawer-body{min-height:0}
.machines-page .drawer-body>*{flex:none}
.machines-page .drawer-body fieldset{display:flex;flex-direction:column;gap:14px;padding:0;border:0;margin:0;min-width:0}
.machines-page .drawer-header{font-size:16px;margin:0}
.machines-page .fr-drawer-close{width:32px;height:32px;padding:0;flex:none}
.machines-page .form-field{font-size:12.5px;font-weight:600}
.machines-page :is(input,textarea,select){font-weight:400}
.machines-page .btn-primary{background:var(--brand);color:#fff}
.machines-page .proposal-title{background:none;border:0;padding:0;text-align:left}
.machines-page .proposal-strip-note{flex:1}
.machines-page .proposal-strip-body{max-height:280px;overflow:auto}
.machines-page .proposal-strip-head,.machines-page .proposal-row,.machines-page .toolbar-right,.machines-page .source-preview-bar{flex-wrap:wrap}
.machines-page .ver-row{color:inherit;text-align:left;flex-wrap:wrap}
.machines-page .textarea{width:100%}
.machines-page .k-markdown{white-space:pre-wrap}
.machines-page summary{cursor:pointer}
.machines-page :focus-visible{outline:2px solid var(--brand);outline-offset:-2px}

@media(max-width:680px){.machines-page .form-grid{grid-template-columns:minmax(0,1fr)}.machines-page .search-wrap{width:100%}.machines-page .page-tabs-meta{flex-wrap:wrap}.machines-page .drawer-body{padding:12px}.machines-page .drawer-header{padding-inline:14px}}
@media(prefers-reduced-motion:reduce){.machines-page *{animation:none!important;transition:none!important}}
[data-theme="dark"] .machines-page {
 --brand:var(--fasrun-brand-600);--brand-soft:var(--fasrun-brand-50);--brand-border:var(--fasrun-brand-100);
 --bg-canvas:var(--fasrun-bg-canvas);--bg-surface:var(--fasrun-bg-surface);--bg-subtle:var(--fasrun-bg-subtle);--bg-hover:var(--fasrun-bg-hover);
 --border:var(--fasrun-border-default);--border-strong:var(--fasrun-border-strong);--border-subtle:var(--fasrun-border-subtle);
 --text-primary:var(--fasrun-color-text-primary);--text-secondary:var(--fasrun-color-text-secondary);--text-muted:var(--fasrun-color-text-muted);
 --strip-bg:var(--warn-bg);--strip-border:var(--warn-bd);--drift-button-bg:var(--warn-bg);
 --warn-bg:var(--fasrun-color-warning-bg);--warn-bd:#78470e;--warn-tx:var(--fasrun-color-warning);
 --ok-bg:var(--fasrun-color-success-bg);--ok-bd:#145b46;--ok-tx:var(--fasrun-color-success);
 --info-bg:#162d4a;--info-bd:#265380;--info-tx:#93c5fd;

 --purple-50:#2c2142;--purple-200:#594577;--purple-600:#c4b5fd;--purple-700:#d5c8ff;
 --danger-tx:#fca5a5;--danger-bg:#451a23;--danger-bd:#913d44;
}
.machines-page{font-family:var(--font-sans);container-type:inline-size}
.machines-page :is(button,input,select,textarea){font-family:inherit}
.machines-page .mono{font-family:var(--font-mono)}

.machines-page .input,.machines-page .select{padding-inline:11px;border-radius:9px;border:1px solid var(--border-default);background:var(--bg-surface);font-size:12.5px;color:var(--text-primary)}
.machines-page .search-wrap .input{padding-inline:31px 40px}
.machines-page .node-table thead th:last-child{text-align:right}
.machines-page .page-header-right .btn-secondary{background:var(--drift-button-bg);border-color:var(--warn-bd)}
.machines-page .status-inline:has(.online){color:var(--ok-tx)}
.machines-page .status-inline:has(.paused){color:var(--warn-tx)}
.machines-page .status-inline:has(.run){color:var(--purple-700)}
.machines-page .btn-primary{background:#245fde}
.machines-page .btn-primary:hover:not(:disabled){background:#1646a3}
.machines-page .page-tabs-meta{max-width:100%;flex-wrap:wrap}
.machines-page .search-wrap .input{width:100%;font-size:12px}
.machines-page .search-wrap input:placeholder-shown::-webkit-search-cancel-button{display:none}
.machines-page .k-drawer .drawer-header[tabindex="-1"]:focus{outline:none!important;border-color:var(--border-default)!important;box-shadow:none!important}
.machines-page .node-table .st-dot.online{background:#10b981}
.machines-page .node-table .load-cell .pill{white-space:nowrap}
.machines-page .search-wrap{display:block}

.fr-shell .fr-content:has(> .machines-page){height:100%;grid-template-rows:minmax(0,1fr)}
.fr-content > .machines-page{height:100%;min-height:0;overflow:auto}
.machines-page :is(.page-head-block,.alert-strip,.tree-pane-head,.tree-pane-foot,.table-toolbar,.table-footer,.tree-group){flex:none}
.machines-page :is(.table-pane,.tree-pane,.tree-pane-body){min-height:0}
.machines-page .table-scroll{min-width:0;max-width:100%;min-height:0;overflow:auto;overscroll-behavior:contain}
.machines-page .node-table thead th{position:sticky;top:0;z-index:1}

.machines-page .drawer-body :is(.input,.select,.textarea){width:100%;max-width:100%}
.machines-page :is(button,input,textarea,select){min-width:0}
.machines-page .fr-drawer-close{min-width:32px}
.machines-page .page-tabs-nav button,.machines-page .filter-pill-bar button{min-width:max-content}

.machines-page .alert-strip-note{flex:1}
.machines-page .alert-strip-body{max-height:min(20dvh,200px);overflow:auto;background:var(--bg-surface)}
.machines-page .tree-nav-left.truncate{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.machines-page .tree-nav-right{flex:none;white-space:nowrap}
.machines-page .tree-group-head{border:0;background:none;width:100%;text-align:left}
.machines-page .node-table th:last-child{text-align:right}
.machines-page .tree-group,.machines-page .tree-pane,.machines-page .tree-pane-body{min-width:0}
.machines-page .model-mode-row input[role=switch]{appearance:none;width:40px;height:22px;margin:0;border:none;background:var(--border-strong);border-radius:20px;padding:3px;cursor:pointer;flex:none}
.machines-page .model-mode-row input[role=switch]:checked{background:#2563eb}
.machines-page .model-mode-row input[role=switch]::before{content:'';display:block;background:white;border-radius:50%;width:16px;height:16px}
.machines-page .model-mode-row input[role=switch]:checked::before{transform:translateX(18px)}
.machines-page .model-mode-row input[role=switch]:disabled{cursor:default}
@container(max-width:1080px){.machines-page .main-card{grid-template-columns:186px minmax(0,1fr)}.machines-page .tree-pane-foot{display:none}}
@container(max-width:660px){.machines-page .main-card{grid-template-columns:minmax(0,1fr);grid-template-rows:145px minmax(0,1fr);flex-basis:546px}.machines-page .tree-pane{border-right:none;border-bottom:1px solid var(--border-subtle)}}
@container(max-width:660px){.machines-page .kv-grid,.machines-page .team-select-grid{grid-template-columns:minmax(0,1fr)}.machines-page .alert-strip-head{align-items:flex-start}.machines-page .alert-strip-note{flex-basis:100%}}
.machines-page .tree-count,.machines-page .tree-total{font-weight:500;color:var(--text-faint);font-size:11.5px}
.machines-page .tree-nav-btn,.machines-page .tree-group-head{cursor:pointer}
.machines-page .tree-nav-btn span:last-child{font-size:12px}
.machines-page .node-main-text,.machines-page .node-name{min-width:0}
.machines-page .node-name{white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
.machines-page .node-arch{white-space:nowrap;flex:none}
.machines-page .machine-header .drawer-header-top>div:first-child{min-width:0}
.machines-page .drawer-title-row{display:flex;align-items:center;gap:9px;margin-top:4px}
.machines-page .drawer-title-row svg{color:var(--brand-600);flex:none}
.machines-page .drawer-title{overflow-wrap:anywhere}
.machines-page .drawer-tab .pill{padding:0 6px;font-size:11px}
.machines-page .k-drawer .drawer-tabs .drawer-tab:focus-visible{outline:2px solid var(--brand-600)!important;outline-offset:-3px;border-radius:7px;box-shadow:none!important}
.machines-page .drawer-tab:focus:not(:focus-visible){outline:none;box-shadow:none}
.machines-page .fr-drawer-close:focus:not(:focus-visible){box-shadow:none;outline:none}
.machines-page .d-card-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.machines-page .node-link{display:inline-flex;align-items:center;gap:4px;font-weight:500;color:var(--brand-600);background:none;border:none;font-size:12px;cursor:pointer}
.machines-page .served-team{font-size:13px;color:var(--brand-700);background:var(--brand-50);border:1px solid var(--brand-200);border-radius:6px;padding:3px 10px;font-weight:500}
.machines-page .mode-description{flex:1;display:flex;flex-direction:column;gap:2px;min-width:min(220px,100%)}
.machines-page .mode-usage{font-size:12.5px;font-weight:500;color:var(--text-secondary)}
.machines-page .model-mode-row{align-items:flex-start;gap:12px}
.machines-page .mode-usage{align-self:center}
.machines-page .node-fields>label,.machines-page .node-fields>div{display:flex;flex-direction:column;gap:5px;font-size:12px;font-weight:600;min-width:0}
.machines-page .node-fields :is(.input,.select){height:34px;font-size:13px;font-weight:400}
.machines-page .exec-row-left{flex:1;min-width:min(200px,100%);overflow-wrap:anywhere}
.machines-page .exec-row .k-error{width:100%}
.machines-page .kv-val{overflow-wrap:anywhere}
.machines-page .machine-executors { display: grid; gap: 6px; padding-top: 3px; }
.machines-page .machine-executors [role=listitem] { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; }
.machines-page .executor-product { display: inline-flex; gap: 7px; align-items: center; }
.machines-page .executor-product img { flex: none; }
.machines-page .machine-executors .pill { max-width: 100%; padding: 1px 6px; font-size: 11px; white-space: normal; }
.machines-page .info-callout svg{flex:none}
.machines-page .node-table .load-cell .pill{font-size:11px}
.machines-page .k-drawer{border-left:1px solid var(--border-default)}
@media(max-width:560px){
.machines-page .drawer-footer,.machines-page .drawer-header-top{flex-wrap:wrap}
.machines-page .drawer-header-top>div:first-child{flex:1;min-width:0}
.machines-page .node-fields{grid-template-columns:minmax(0,1fr)}
.machines-page .drawer-footer{padding-inline:12px}
}
.machines-page .page-header-right .btn-secondary svg{color:var(--warn-bar)}
.machines-page .upgrade-actions{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.machines-page .version-feedback{flex-basis:100%;color:var(--text-secondary);font-size:12px}
.machines-page .ver-sub.warn,.machines-page .version-callout strong{display:flex;align-items:center;gap:4px}
.machines-page .version-callout strong{gap:7px;color:var(--warn-tx);font-size:13px}
.machines-page .alert-item-left{min-width:min(260px,100%);overflow-wrap:anywhere}
.machines-page .alert-item-row{border-color:var(--warn-bd)}
.machines-page .dot-warn{border-radius:50%}

.machines-page .pool-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;flex:none}
.machines-page .pool-kpis article,.machines-page .machine-executor,.machines-page .pool-result{padding:14px 16px;border:1px solid var(--border);background:var(--bg-surface);border-radius:var(--radius-md);box-shadow:var(--shadow-xs);display:grid;gap:7px;font-size:12px;color:var(--text-secondary);overflow-wrap:anywhere}
.machines-page .pool-kpis strong,.machines-page .pool-kpis .machine-slots b{font-size:21px;line-height:1.2;color:var(--text-primary);font-variant-numeric:tabular-nums}
.machines-page .pool-kpis small,.machines-page .machine-executor small{color:var(--text-muted);font-size:11px}
.machines-page .pool-kpis header{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:4px}
.machines-page .pool-warn,.machines-page .pool-kpis strong.pool-warn{color:var(--warn-tx)}
.machines-page .pool-kpis .pill{font-size:11px;padding:1px 7px}
.machines-page .pool-kpis strong small{font-weight:400}
.machines-page .d-card h4{margin:4px 0 0}
.machines-page .pool-detail{color:var(--text-secondary)}
.machines-page .k-modal .drawer-header[tabindex="-1"]:focus{outline:none}
.machines-page .k-modal .drawer-body :is(.input,.select,[role=combobox]),.machines-page .pool-line .input{height:32px;justify-content:space-between}
.machines-page .k-modal .drawer-footer{justify-content:flex-end}
.machines-page .k-modal .drawer-body label{display:grid;gap:6px}
.machines-page .k-modal .drawer-body .textarea{padding:8px;min-height:78px}
.machines-page .k-modal .drawer-body .select{height:auto}
.machines-page .pool-line .input{flex:1}
.machines-page .pool-kpis strong.pool-warn{font-size:20px}
.machines-page .machine-slots,.machines-page .pool-line,.machines-page .pool-tags{display:flex;align-items:center;gap:8px;min-width:0}
.machines-page .pool-tags{flex-wrap:wrap;gap:5px;overflow-wrap:anywhere}
.machines-page .pool-tags .pill{white-space:normal;max-width:100%;font-size:11px}
.machines-page .node-table .pool-tags{margin-top:5px}
.machines-page .pool-line{justify-content:space-between;padding:6px 0;font-size:12px;overflow-wrap:anywhere}
.machines-page .pool-line+.pool-line{border-top:1px solid var(--border-subtle)}
.machines-page .machine-slots{font-size:12px;width:100%;color:var(--text-secondary)}
.machines-page .machine-slots progress{flex:1;min-width:36px;width:64px;height:7px;border:none;border-radius:6px;background:var(--bg-hover);overflow:hidden;accent-color:var(--brand)}
.machines-page .machine-slots progress::-webkit-progress-bar{background:var(--bg-hover)}
.machines-page .machine-slots progress::-webkit-progress-value{background:var(--brand);border-radius:6px}
.machines-page .machine-executor{background:var(--bg-subtle);margin-top:10px;padding:8px 12px}
.machines-page .pool-result{background:var(--info-bg);border-color:var(--info-bd);color:var(--info-tx);font-size:13px}
.machines-page .k-modal{max-height:90dvh}
.machines-page .k-modal .kv-grid label{font-size:12px;display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.machines-page .k-modal .drawer-footer{flex-wrap:wrap;gap:8px}
@media(max-width:1040px){.machines-page .pool-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:540px){.machines-page .pool-kpis article{padding:10px}.machines-page .pool-line{flex-wrap:wrap}.machines-page .k-modal .kv-grid{grid-template-columns:1fr}}
${joinStyles}
`;
