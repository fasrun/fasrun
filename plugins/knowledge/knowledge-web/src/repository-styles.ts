export const repositoryStyles = `
.repo-page {
      --brand: #1B56C6;
      --brand-hover: #1545A3;
      --brand-soft: #EEF4FF;
      --brand-border: #C7D9FA;
      --brand-ring: rgba(27, 86, 198, 0.18);
      --bg-canvas: #F8FAFC;
      --bg-surface: #FFFFFF;
      --bg-subtle: #F1F5F9;
      --border: #E2E8F0;
      --border-hairline: #EDF2F7;
      --border-strong: #CBD5E1;
      --text-primary: #0F172A;
      --text-secondary: #475569;
      --text-muted: #64748B;
      --ok-tx: #047857;     --ok-bg: #ECFDF5;     --ok-bd: #A7F3D0;
      --danger-tx: #B91C1C; --danger-bg: #FEF2F2; --danger-bd: #FECACA;
      --r-xs: 4px;
      --r-sm: 6px;
      --r-md: 8px;
      --r-lg: 10px;
      --r-xl: 12px;
      --r-pill: 999px;
      --shadow-card: 0 0 0 1px rgba(15, 23, 42, 0.04), 0 1px 2px rgba(15, 23, 42, 0.04);
      --shadow-modal: 0 0 0 1px rgba(15, 23, 42, 0.08), 0 24px 48px -12px rgba(15, 23, 42, 0.22);
      --ease: cubic-bezier(0.2, 0, 0, 1);
      --dur-fast: 140ms;
      --font-sans: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", Inter, sans-serif;
      --font-mono: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;
  width:100%; min-width:0; container: repos / inline-size;
  display:flex;flex-direction:column;gap:16px;
  font:13px/1.5 var(--font-sans);color:var(--text-primary);overflow-wrap:anywhere;
}
.repo-page * {box-sizing:border-box;margin:0;padding:0;min-width:0}
.repo-page button,.repo-page input,.repo-page select {font:inherit;color:inherit;border:none;background:none}
.repo-page button {cursor:pointer;line-height:normal}
.repo-page :focus-visible {outline:2px solid var(--brand);outline-offset:-2px}
.repo-page .mono {font-family:var(--font-mono)}
.repo-page .tabular {font-variant-numeric:tabular-nums}
.repo-page .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      height: 32px; padding: 0 12px; border-radius: var(--r-md);
      font-size: 12.5px; font-weight: 500; transition: all var(--dur-fast); white-space: nowrap;
    }
.repo-page .btn-sm { height: 28px; padding: 0 10px; font-size: 12px; }
.repo-page .btn-xs { height: 24px; padding: 0 8px; font-size: 11.5px; }
.repo-page .btn-primary { background: var(--brand); color: #FFFFFF; box-shadow: 0 1px 2px rgba(27, 86, 198, 0.24); }
.repo-page .btn-primary:hover:not(:disabled) { background: var(--brand-hover); }
.repo-page .btn-outline { background: var(--bg-surface); border: 1px solid var(--border); color: var(--text-primary); box-shadow: var(--shadow-card); }
.repo-page .btn-outline:hover:not(:disabled) { background: var(--bg-canvas); border-color: var(--border-strong); }
.repo-page .icon-btn { width: 28px; height: 28px; border-radius: var(--r-sm); display: inline-flex; align-items: center; justify-content: center; color: var(--text-secondary); }
.repo-page .icon-btn:hover { background: var(--bg-subtle); color: var(--text-primary); }
.repo-page .pill {
      display: inline-flex; align-items: center; gap: 4px; height: 21px; padding: 0 8px;
      border-radius: var(--r-pill); font-size: 11px; font-weight: 600; border: 1px solid transparent; white-space: nowrap;
    }
.repo-page .pill-brand { background: var(--brand-soft);border-color: var(--brand-border); color: var(--brand); }
.repo-page .pill-muted { background: var(--bg-subtle); border-color: var(--border);    color: var(--text-secondary); }
.repo-page .page-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.repo-page .ph-title-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.repo-page .page-header .ph-title-row h1.ph-h1 { font-size: 21px !important; font-weight: 700; letter-spacing: -0.02em; color: var(--text-primary); }
.repo-page .ph-sub { margin-top: 4px; font-size: 12.5px; color: var(--text-secondary); }
.repo-page .kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
    @container repos (max-width: 980px) { .repo-page .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @container repos (max-width: 560px) { .repo-page .kpi-grid { grid-template-columns: 1fr; } }
.repo-page .kpi-card {
      background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--r-xl);
      padding: 13px 16px; box-shadow: var(--shadow-card); text-align: left;
      display: flex; flex-direction: column; gap: 4px; transition: all var(--dur-fast);
    }
.repo-page button.kpi-card:hover { border-color: var(--border-strong); transform: translateY(-1px); }
.repo-page .kpi-top { display: flex; align-items: center; justify-content: space-between; font-size: 12px; color: var(--text-secondary); font-weight: 500; }
.repo-page .kpi-val { font-size: 24px; font-weight: 700; line-height: 1.15; letter-spacing: -0.025em; color: var(--text-primary); }
.repo-page .kpi-sub { font-size: 11.5px; color: var(--text-secondary); }

    /* Filter Toolbar */
.repo-page .toolbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.repo-page .seg-strip {
      display: inline-flex; align-items: center; gap: 2px; padding: 3px;
      background: var(--bg-subtle); border: 1px solid var(--border); border-radius: var(--r-lg);
    }
.repo-page .seg-btn {
      height: 27px; padding: 0 10px; border-radius: var(--r-sm);
      font-size: 12.5px; font-weight: 500; color: var(--text-secondary);
      display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; transition: all var(--dur-fast);
    }
.repo-page .seg-btn:hover { color: var(--text-primary); }
.repo-page .seg-btn.active { background: var(--bg-surface); color: var(--brand); font-weight: 600; box-shadow: var(--shadow-card); }
.repo-page .seg-cnt { font-size: 11px; padding: 0 5px; height: 17px; border-radius: var(--r-pill); background: rgba(15, 23, 42, 0.06); color: var(--text-secondary); display: inline-flex; align-items: center; }
.repo-page .seg-btn.active .seg-cnt { background: var(--brand-soft); color: var(--brand); font-weight: 600; }

.repo-page .tb-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.repo-page .search-box {
      height: 32px; width: 220px; padding: 0 8px 0 10px; border-radius: var(--r-md);
      background: var(--bg-surface); border: 1px solid var(--border); box-shadow: var(--shadow-card);
      display: flex; align-items: center; gap: 6px; color: var(--text-secondary);
    }
.repo-page .search-box:focus-within { border-color: var(--brand); box-shadow: 0 0 0 3px var(--brand-ring); }
.repo-page .search-box input { border: none; outline: none; background: transparent; width: 100%; font-size: 12px; color: var(--text-primary); box-shadow: none !important; }
.repo-page .filter-select {
      height: 32px; padding: 0 8px; border-radius: var(--r-md);
      background: var(--bg-surface); border: 1px solid var(--border); color: var(--text-secondary);
      font-size: 12px; font-weight: 500; box-shadow: var(--shadow-card);
    }
.repo-page .md-grid { display: grid; grid-template-columns: minmax(0, 1fr) 420px; gap: 16px; align-items: start; }
    @container repos (max-width: 1120px) { .repo-page .md-grid { grid-template-columns: 1fr; } }
.repo-page .table-card {
      background: var(--bg-surface); border: 1px solid var(--border);
      border-radius: var(--r-xl); box-shadow: var(--shadow-card); overflow: hidden;
    }
.repo-page .repo-table { width: 100%; border-collapse: collapse; table-layout: fixed; }
.repo-page .repo-table th {
      text-align: left; font-size: 11.5px; font-weight: 600; color: var(--text-secondary);
      padding: 10px 12px; border-bottom: 1px solid var(--border); background: #FAFBFD; user-select: none;
    }
.repo-page .repo-table td {
      padding: 12px; border-bottom: 1px solid var(--border-hairline); vertical-align: middle;
      transition: background var(--dur-fast);
    }
.repo-page .repo-table tbody tr { cursor: pointer; position: relative; }
.repo-page .repo-table tbody tr:hover td { background: #F8FAFC; }
.repo-page .repo-table tbody tr.selected td { background: #F4F7FE; }
.repo-page .repo-table tbody tr.selected td:first-child { box-shadow: inset 3px 0 0 var(--brand); }
.repo-page .repo-table tbody tr:last-child td { border-bottom: none; }

.repo-page .rt-name { font-size: 13.5px; font-weight: 600; color: var(--text-primary); display: flex; align-items: center; gap: 6px; }
.repo-page .rt-sub { font-size: 11.5px; color: var(--text-secondary); margin-top: 3px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.repo-page .lvl-badge {
      font-family: var(--font-mono); font-size: 10.5px; font-weight: 700;
      padding: 0 6px; height: 18px; border-radius: var(--r-xs); display: inline-flex; align-items: center;
    }
.repo-page .lvl-L1 { background: var(--bg-subtle); color: var(--text-secondary); border: 1px solid var(--border); }
.repo-page .lvl-L2 { background: var(--brand-soft); color: var(--brand); border: 1px solid var(--brand-border); }
.repo-page .lvl-L3 { background: var(--ok-bg); color: var(--ok-tx); border: 1px solid var(--ok-bd); }
.repo-page .table-foot {
      padding: 10px 14px; border-top: 1px solid var(--border-hairline); background: #FAFBFD;
      display: flex; align-items: center; justify-content: space-between; font-size: 11.5px; color: var(--text-secondary);
    }
.repo-page .inspector-card {
      position: sticky; top: 16px; max-height: calc(100vh - 96px);
      background: var(--bg-surface); border: 1px solid var(--border);
      border-radius: var(--r-xl); box-shadow: var(--shadow-card);
      display: flex; flex-direction: column; overflow: hidden;
    }
.repo-page .ins-head {
      padding: 14px 16px 12px; border-bottom: 1px solid var(--border-hairline);
      display: flex; flex-direction: column; gap: 8px; flex-shrink: 0;
    }
.repo-page .ins-head-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
.repo-page .ins-title { font-size: 15px; font-weight: 700; color: var(--text-primary); display: flex; align-items: center; gap: 7px; word-break: break-all; }
.repo-page .ins-perm-bar {
      padding: 7px 10px; border-radius: var(--r-md); background: var(--bg-subtle);
      color: var(--text-secondary); font-size: 11.5px; display: flex; align-items: center; gap: 6px;
    }

.repo-page .ins-tabs {
      display: flex; gap: 16px; padding: 0 16px; border-bottom: 1px solid var(--border);
      background: #FAFBFD; flex-shrink: 0;
    }
.repo-page .ins-tab {
      padding: 9px 2px; font-size: 12.5px; font-weight: 500; color: var(--text-secondary); position: relative;
    }
.repo-page .ins-tab:hover { color: var(--text-primary); }
.repo-page .ins-tab.active { color: var(--brand); font-weight: 600; }
.repo-page .ins-tab.active::after { content: ""; position: absolute; left: 0; right: 0; bottom: -1px; height: 2px; background: var(--brand); }

.repo-page .ins-body { flex: 1; overflow-y: auto; padding: 14px 16px; display: flex; flex-direction: column; gap: 14px; }
.repo-page .ins-sec { display: flex; flex-direction: column; gap: 6px; }
.repo-page .ins-k { font-size: 11.5px; font-weight: 600; color: var(--text-secondary); display: flex; align-items: center; justify-content: space-between; }
.repo-page .ladder-box {
      padding: 11px 12px; border-radius: var(--r-lg); border: 1px solid var(--border); background: var(--bg-canvas);
      display: flex; flex-direction: column; gap: 8px;
    }
.repo-page .ladder-box.is-l3 { background: var(--ok-bg); border-color: var(--ok-bd); }
.repo-page .ladder-steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px; }
.repo-page .ladder-step {
      padding: 5px 6px; border-radius: var(--r-sm); font-size: 11px; text-align: center;
      border: 1px solid var(--border); background: var(--bg-surface); color: var(--text-secondary); font-weight: 500;
    }
.repo-page .ladder-step.active { border-color: var(--brand); background: var(--brand-soft); color: var(--brand); font-weight: 700; }
.repo-page .ladder-step.active-l3 { border-color: var(--ok-tx); background: #FFFFFF; color: var(--ok-tx); font-weight: 700; }
.repo-page .ins-foot {
      padding: 12px 16px; border-top: 1px solid var(--border); background: #FAFBFD;
      display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-shrink: 0;
    }
.repo-page .drawer-panel { width: 520px; max-width: 100vw; height: 100%; background: var(--bg-surface); box-shadow: var(--shadow-modal); display: flex; flex-direction: column; animation: repoSlideIn 180ms var(--ease); }
    @keyframes repoSlideIn { from { transform: translateX(100%); } to { transform: translateX(0); } }
.repo-page .drawer-head { height: 56px; padding: 0 20px; border-bottom: 1px solid var(--border); display: flex; align-items: center; justify-content: space-between; flex-shrink: 0; }
.repo-page .drawer-body { flex: 1; overflow-y: auto; padding: 18px 20px; display: flex; flex-direction: column; gap: 14px; }
.repo-page .drawer-foot { padding: 12px 20px; border-top: 1px solid var(--border); background: var(--bg-surface); display: flex; justify-content: flex-end; gap: 8px; flex-shrink: 0; }
.repo-page .form-field { display: flex; flex-direction: column; gap: 5px; }
.repo-page .form-label { font-size: 12px; font-weight: 600; color: var(--text-secondary); }
.repo-page .form-input, .repo-page .form-select, .repo-page .form-textarea { width: 100%; padding: 7px 10px; border-radius: var(--r-md); border: 1px solid var(--border-strong); background: var(--bg-surface); font-size: 12.5px; }
.repo-page .form-input, .repo-page .form-select { height: 34px; }
.repo-page .repo-table th:first-child {width:30%}
.repo-page .repo-table th:nth-child(2) {width:24%}
.repo-page .repo-table th:nth-child(3) {width:23%}
.repo-page .repo-table td {font-size:12px}
.repo-page .rt-name {line-height:1.5;text-align:left;overflow-wrap:anywhere}
.repo-page .ins-title svg,.repo-page .ins-perm-bar svg {flex:none}
.repo-page .ins-sec {flex:none}
.repo-page .ins-body {min-height:0}
.repo-page .env,.repo-page .saved,.repo-page .repo-error {padding:10px 12px;border-radius:8px;background:var(--bg-subtle)}
.repo-page .env {color:var(--brand)}
.repo-page .process-name {display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.repo-page .kpi-card {line-height:normal}
.repo-page .kpi-top {min-height:18px}
.repo-page .kpi-card:nth-child(2) .kpi-val {color:var(--ok-tx)}
.repo-page .kpi-card:nth-child(4) .kpi-val {color:var(--brand)}
.repo-page .saved {background:var(--ok-bg);color:var(--ok-tx)}
.repo-page .repo-error {background:var(--danger-bg);color:var(--danger-tx)}
.repo-page .empty {text-align:center;padding:48px 12px}
.repo-page .empty button {margin-top:12px}
.repo-page .seg-strip {max-width:100%;overflow:auto}
.repo-page .seg-btn {flex:none}
.repo-page .search-box {max-width:100%}
.repo-page .search-box input::placeholder {color:var(--text-secondary)}
.repo-page .drawer-panel {position:fixed;inset:0 0 0 auto;border:0;color:inherit;max-height:100dvh}
.repo-page dialog:not([open]) {display:none}
.repo-page dialog::backdrop {background:rgba(15,23,42,.24)}
.repo-page .discard {margin:auto;padding:20px 20px 0;width:min(400px,90vw);border:none;background:var(--bg-surface);color:inherit;border-radius:12px}
.repo-page .discard p {margin:12px 0}
.repo-page .discard .drawer-foot {padding-inline:0}
@container repos (max-width:1120px){
 .repo-page .inspector-card {position:static;max-height:none}
}
@container repos (max-width:650px){
 .repo-page .repo-table :is(th,td):nth-child(3),.repo-page .repo-table :is(th,td):nth-child(4) {display:none}
 .repo-page .repo-table th:first-child {width:45%}
 .repo-page .repo-table th:nth-child(2) {width:34%}
 .repo-page .repo-table :is(th,td) {padding:10px 7px}
 .repo-page .search-box {width:100%}
}
[data-theme="dark"] .repo-page {
 --brand:#93c5fd;--brand-soft:#172f52;--brand-border:#365780;
 --bg-surface:#182235;--bg-canvas:#111c2e;--bg-subtle:#263449;
 --border:#35455d;--border-strong:#64748b;--border-hairline:#303e54;
 --text-primary:#f1f5f9;--text-secondary:#cbd5e1;--text-muted:#afbed3;
 --ok-bg:#10342d;--ok-bd:#145b46;--ok-tx:#86efac;
 --danger-bg:#4c1b25;--danger-tx:#fecaca;
}
[data-theme="dark"] .repo-page :is(.ins-tabs,.table-foot,.ins-head,.ins-foot,.repo-table th,.repo-table tbody tr:hover td){background:var(--bg-subtle)}
[data-theme="dark"] .repo-page .repo-table tbody tr.selected td {background:var(--brand-soft)}
[data-theme="dark"] .repo-page .btn-primary {background:#1b56c6}
@media(prefers-reduced-motion:reduce){.repo-page * {animation:none!important;transition:none!important}}
`;
