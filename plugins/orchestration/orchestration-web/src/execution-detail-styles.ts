export const executionDetailStyles = `
.b5-execution {
      --brand: #1B56C6;
      --brand-hover: #1646A3;
      --brand-soft: #EEF4FF;
      --brand-border: #C7DBFF;
      --brand-ring: rgba(27, 86, 198, 0.18);
      --bg-canvas: #F7F8FA;
      --bg-surface: var(--fasrun-color-surface);
      --bg-muted: #F1F3F6;
      --bg-hover: #F8FAFC;
      --bg-dark: #0F172A;
      --bg-dark-elevated: #1E293B;
      --border: #E5E7EB;
      --border-subtle: #EEF0F4;
      --border-strong: #D1D5DB;
      --text-primary: var(--fasrun-color-text-primary);
      --text-secondary: #475569;
      --text-muted: #5f7087;
      --text-faint: #94A3B8;
      --wait-tx: #6D28D9;    --wait-bg: #F5F3FF;    --wait-bd: #DDD6FE;
      --run-tx: #1B56C6;     --run-bg: #EEF4FF;     --run-bd: #C7DBFF;
      --ok-tx: #047857;      --ok-bg: #ECFDF5;      --ok-bd: #A7F3D0;
      --warn-tx: #B45309;    --warn-bg: #FFFBEB;    --warn-bd: #FDE68A;
      --danger-tx: #cf2424;  --danger-bg: #FEF2F2;  --danger-bd: #FECACA;
      --r-sm: 6px;
      --r-md: 8px;
      --r-lg: 10px;
      --r-xl: 12px;
      --r-pill: 999px;
      --ease: cubic-bezier(0.2, 0, 0, 1);
      --font-sans: -apple-system, BlinkMacSystemFont, "PingFang SC", "Inter", "Segoe UI", sans-serif;
      --font-mono: "SFMono-Regular", ui-monospace, Menlo, Consolas, monospace;
    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      height: 32px; padding: 0 12px; border-radius: var(--r-md);
      font-size: 12.5px; font-weight: 500; transition: all var(--dur-fast); white-space: nowrap;
    }
    .btn-sm { height: 28px; padding: 0 10px; font-size: 12px; }
    .btn-xs { height: 24px; padding: 0 8px; font-size: 11.5px; }
    .btn-primary { background: var(--brand); color: #FFFFFF; box-shadow: 0 1px 2px rgba(27, 86, 198, 0.24); }
    .btn-primary:hover:not(:disabled) { background: var(--brand-hover); }
    .btn-outline { background: var(--bg-surface); border: 1px solid var(--border); color: var(--text-primary); box-shadow: var(--shadow-card); }
    .btn-outline:hover:not(:disabled) { background: var(--bg-canvas); border-color: var(--border-strong); }
    .btn-danger-outline { background: var(--bg-surface); border: 1px solid var(--danger-bd); color: var(--danger-tx); }
    .btn-danger-outline:hover:not(:disabled) { background: var(--danger-tx); border-color: var(--danger-tx); color: #FFFFFF; }
    .btn-danger { background: var(--danger-tx); color: #FFFFFF; }
    .btn-danger:hover:not(:disabled) { background: #B91C1C; }
    .btn-ghost { color: var(--text-secondary); }
    .btn-ghost:hover:not(:disabled) { background: var(--bg-muted); color: var(--text-primary); }
    .status-pill {
      display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 10px;
      border-radius: var(--r-pill); font-size: 12px; font-weight: 600; border: 1px solid transparent; white-space: nowrap;
    }
    .st-waiting_input { background: var(--wait-bg);   border-color: var(--wait-bd);   color: var(--wait-tx); }
    .st-running       { background: var(--run-bg);    border-color: var(--run-bd);    color: var(--run-tx); }
    .st-paused        { background: var(--warn-bg);   border-color: var(--warn-bd);   color: var(--warn-tx); }
    .st-takeover      { background: var(--warn-bg);   border-color: var(--warn-bd);   color: var(--warn-tx); }
    .st-completed     { background: var(--ok-bg);     border-color: var(--ok-bd);     color: var(--ok-tx); }
    .st-failed        { background: var(--danger-bg); border-color: var(--danger-bd); color: var(--danger-tx); }
    .st-cancelled     { background: var(--bg-muted);  border-color: var(--border-strong); color: var(--text-secondary); }
    .ctx-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
    .ctx-left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .ctx-sep { width: 1px; height: 14px; background: var(--border-strong); }
    .copy-id-pill {
      font-family: var(--font-mono); font-size: 12px; font-weight: 600; color: var(--text-secondary);
      padding: 2px 8px; border-radius: var(--r-sm); background: var(--bg-surface); border: 1px solid var(--border);
      display: inline-flex; align-items: center; gap: 5px;
    }
    .copy-id-pill:hover { border-color: var(--brand); color: var(--brand); background: var(--brand-soft); }
    .snapshot-pill {
      height: 24px; padding: 0 9px; border-radius: var(--r-pill); font-size: 11.5px; font-weight: 500;
      background: var(--bg-muted); border: 1px solid var(--border); color: var(--text-secondary);
      display: inline-flex; align-items: center; gap: 5px;
    }
    .snapshot-pill:hover { border-color: var(--border-strong); color: var(--text-primary); }
    .title-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-top: 2px; }
    .page-h1 { font-size: 20px; font-weight: 700; color: var(--text-primary); letter-spacing: -0.02em; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .repo-chip {
      font-family: var(--font-mono); font-size: 11.5px; font-weight: 500; color: var(--text-secondary);
      background: var(--bg-surface); border: 1px solid var(--border); padding: 2px 8px; border-radius: var(--r-sm);
      display: inline-flex; align-items: center; gap: 5px;
    }
    .telemetry-strip {
      display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));
      background: var(--bg-surface); border: 1px solid var(--border);
      border-radius: var(--r-lg); box-shadow: var(--shadow-card); overflow: hidden;
    }
    @media (max-width: 1080px) { .telemetry-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 600px) { .telemetry-strip { grid-template-columns: 1fr; } }
    .tel-cell {
      padding: 12px 16px; border-right: 1px solid var(--border-subtle);
      display: flex; flex-direction: column; gap: 4px; min-width: 0;
    }
    .tel-cell:last-child { border-right: none; }
    .tel-label { font-size: 11.5px; color: var(--text-muted); display: flex; align-items: center; gap: 5px; }
    .tel-val { font-size: 13.5px; font-weight: 600; color: var(--text-primary); display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
    .tel-sub { font-size: 11.5px; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .mini-avatar { width: 18px; height: 18px; border-radius: 5px; background: #E0E7FF; color: #3730A3; font-size: 10px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .token-bar { height: 4px; border-radius: var(--r-pill); background: var(--bg-muted); overflow: hidden; display: flex; gap: 1px; margin-top: 3px; }
    .token-in { background: #4F46E5; height: 100%; }
    .token-out { background: #0EA5E9; height: 100%; }
    .hero-card {
      background: var(--bg-surface); border: 1px solid var(--border);
      border-radius: var(--r-lg); box-shadow: var(--shadow-card); overflow: hidden;
      position: relative;
    }
    .hero-card.clarify { border-color: var(--wait-bd); border-left: 3px solid var(--wait-tx); }
    .hero-head {
      padding: 12px 18px; background: linear-gradient(180deg, var(--wait-bg) 0%, var(--bg-surface) 100%);
      border-bottom: 1px solid var(--border-subtle);
      display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
    }
    .hero-title { display: inline-flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 700; color: var(--text-primary); }
    .sync-channels { display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--text-muted); }
    .hero-body { padding: 14px 18px 16px; display: flex; flex-direction: column; gap: 12px; }
    .question-box {
      padding: 11px 14px; border-radius: var(--r-md);
      background: var(--wait-bg); border: 1px solid var(--wait-bd);
      color: var(--wait-tx); font-size: 13.5px; font-weight: 500;
      display: flex; align-items: flex-start; gap: 9px; line-height: 1.55;
    }
    .rec-row {
      display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
      font-size: 12.5px; color: var(--text-secondary);
    }
    .rec-tag {
      font-size: 11px; font-weight: 600; color: var(--brand); background: var(--brand-soft);
      border: 1px solid var(--brand-border); padding: 1px 7px; border-radius: var(--r-sm);
    }
    .quick-chip {
      height: 24px; padding: 0 9px; border-radius: var(--r-pill);
      background: var(--bg-canvas); border: 1px solid var(--border); color: var(--text-secondary);
      font-size: 11.5px; font-weight: 500; transition: all var(--dur-fast);
    }
    .quick-chip:hover { border-color: var(--brand); color: var(--brand); background: var(--brand-soft); }
    .reply-row { display: flex; align-items: center; gap: 10px; }
    .text-input {
      flex: 1; height: 36px; padding: 0 12px; border-radius: var(--r-md);
      background: var(--bg-surface); border: 1px solid var(--border-strong); color: var(--text-primary);
      font-size: 13px; transition: border-color var(--dur-fast), box-shadow var(--dur-fast);
    }
    .text-input:focus { border-color: var(--brand); box-shadow: 0 0 0 3px var(--brand-ring); outline: none; }
    .status-banner {
      display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
      padding: 12px 16px; border-radius: var(--r-lg); border: 1px solid transparent;
    }
    .status-banner.ok     { background: var(--ok-bg);     border-color: var(--ok-bd);     color: var(--ok-tx); }
    .status-banner.warn   { background: var(--warn-bg);   border-color: var(--warn-bd);   color: var(--warn-tx); }
    .status-banner.danger { background: var(--danger-bg); border-color: var(--danger-bd); color: var(--danger-tx); }
    .ctrl-card {
      background: var(--bg-surface); border: 1px solid var(--border);
      border-radius: var(--r-lg); box-shadow: var(--shadow-card);
      padding: 12px 16px; display: flex; flex-direction: column; gap: 10px;
    }
    .ctrl-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
    .ctrl-left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .ctrl-title { font-size: 13.5px; font-weight: 600; color: var(--text-primary); display: inline-flex; align-items: center; gap: 6px; }
    .ctrl-btns { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .inject-row { display: flex; align-items: center; gap: 8px; }
    .inject-input-wrap {
      flex: 1; height: 34px; padding: 0 10px; border-radius: var(--r-md);
      background: var(--bg-canvas); border: 1px solid var(--border);
      display: flex; align-items: center; gap: 8px; transition: all var(--dur-fast);
    }
    .inject-input-wrap:focus-within { background: var(--bg-surface); border-color: var(--brand); box-shadow: 0 0 0 3px var(--brand-ring); }
    .inject-prefix { font-size: 11.5px; font-weight: 600; color: var(--text-muted); padding-right: 8px; border-right: 1px solid var(--border); white-space: nowrap; }
    .inject-input-wrap input { border: none; outline: none; background: transparent; width: 100%; font-size: 12.5px; box-shadow: none !important; }
    .split-bottom {
      display: grid; grid-template-columns: minmax(340px, 42%) minmax(0, 58%);
      gap: 16px; align-items: stretch;
    }
    @media (max-width: 1020px) { .split-bottom { grid-template-columns: 1fr; } }
    .panel-card {
      background: var(--bg-surface); border: 1px solid var(--border);
      border-radius: var(--r-lg); box-shadow: var(--shadow-card);
      display: flex; flex-direction: column; min-height: 440px; max-height: 540px; overflow: hidden;
    }
    .panel-head {
      padding: 12px 16px; border-bottom: 1px solid var(--border-subtle);
      display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-shrink: 0; flex-wrap: wrap;
    }
    .panel-title { font-size: 13.5px; font-weight: 600; color: var(--text-primary); display: inline-flex; align-items: center; gap: 7px; }
    .panel-body { flex: 1; overflow-y: auto; padding: 14px 16px; }
    .step-list { display: flex; flex-direction: column; gap: 10px; }
    .step-card {
      width: 100%; text-align: left; padding: 12px 14px; border-radius: var(--r-md);
      border: 1px solid var(--border); background: var(--bg-surface);
      display: flex; align-items: flex-start; justify-content: space-between; gap: 12px;
      position: relative; transition: all var(--dur-fast);
    }
    .step-card:hover { border-color: var(--border-strong); background: var(--bg-canvas); }
    .step-card.selected { border-color: var(--brand); background: var(--brand-soft); box-shadow: inset 3px 0 0 var(--brand); }
    .step-left { display: flex; align-items: flex-start; gap: 10px; min-width: 0; }
    .step-node {
      width: 22px; height: 22px; border-radius: 50%; flex-shrink: 0; margin-top: 1px;
      display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700;
      border: 1.5px solid var(--border-strong); color: var(--text-muted); background: var(--bg-surface);
    }
    .step-node.done { background: var(--ok-bg); border-color: var(--ok-bd); color: var(--ok-tx); }
    .step-node.wait { background: var(--wait-bg); border-color: var(--wait-tx); color: var(--wait-tx); box-shadow: 0 0 0 3px rgba(109, 40, 217, 0.14); }
    .step-node.run  { background: var(--run-bg); border-color: var(--run-tx); color: var(--run-tx); box-shadow: 0 0 0 3px rgba(27, 86, 198, 0.14); }
    .step-node.fail { background: var(--danger-bg); border-color: var(--danger-tx); color: var(--danger-tx); }
    .step-name { font-size: 13px; font-weight: 600; color: var(--text-primary); line-height: 1.35; }
    .step-meta { margin-top: 4px; display: flex; align-items: center; gap: 7px; font-size: 11.5px; color: var(--text-muted); flex-wrap: wrap; }
    .security-pill {
      display: inline-flex; align-items: center; gap: 4px; height: 20px; padding: 0 7px;
      border-radius: var(--r-pill); background: var(--ok-bg); border: 1px solid var(--ok-bd);
      color: var(--ok-tx); font-size: 11px; font-weight: 600;
    }
    .log-tools { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .log-search {
      height: 26px; width: 130px; padding: 0 8px; border-radius: var(--r-sm);
      border: 1px solid var(--border); background: var(--bg-canvas); font-size: 11.5px;
    }
    .log-filter-bar {
      padding: 6px 14px; background: var(--brand-soft); border-bottom: 1px solid var(--brand-border);
      display: flex; align-items: center; justify-content: space-between; font-size: 12px; color: var(--brand);
    }
    .log-console {
      flex: 1; overflow-y: auto; padding: 12px 14px;
      font-family: var(--font-mono); font-size: 12px; line-height: 1.65;
      background: var(--bg-hover); color: var(--text-primary);
    }
    .log-console.dark { background: #0F172A; color: #E2E8F0; }
    .log-line { display: grid; grid-template-columns: 64px 1fr; gap: 10px; padding: 4px 6px; border-radius: var(--r-sm); }
    .log-line:hover { background: rgba(15, 23, 42, 0.04); }
    .log-console.dark .log-line:hover { background: rgba(255, 255, 255, 0.05); }
    .log-ts { color: var(--text-faint); user-select: none; }
    .log-step-tag { font-weight: 600; color: var(--text-secondary); margin-right: 6px; }
    .log-console.dark .log-step-tag { color: #94A3B8; }
    .log-line.warn .log-msg { color: #C2410C; }
    .log-console.dark .log-line.warn .log-msg { color: #FDBA74; }
    .log-line.ok .log-msg { color: var(--ok-tx); }
    .log-console.dark .log-line.ok .log-msg { color: #6EE7B7; }
    .log-line.err .log-msg { color: var(--danger-tx); }
    .log-console.dark .log-line.err .log-msg { color: #FCA5A5; }
    .panel-foot {
      padding: 8px 14px; border-top: 1px solid var(--border-subtle); background: var(--bg-canvas);
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      font-size: 11.5px; color: var(--text-muted); flex-shrink: 0;
    }
    --dur-fast: 140ms;
    --shadow-card: 0 1px 2px rgba(15,23,42,.04);
    font: 13px/1.5 var(--font-sans);
    color:var(--text-primary);
    display:grid;
    grid-template-columns:minmax(0,1fr);
    gap:16px;
    min-width:0;
    justify-self:stretch;
    margin-top:-4px;
    padding-bottom:84px;
    overflow-wrap:anywhere;
    :where(button,input) {font:inherit;color:inherit;min-width:0}
    :where(button) {cursor:pointer;background:none;border:none;padding:0}
    button:disabled {cursor:default}
    .btn:disabled {opacity:.65}
    button:focus-visible,.log-console:focus-visible,.log-search:focus-visible {outline:2px solid var(--brand);outline-offset:2px}
    svg {flex-shrink:0}
    .ctx-row {min-height:30px}
    & > header .title-row h1.page-h1 {margin:0;font-size:20px !important;letter-spacing:-.02em}
    .question-box {padding-block:12px}
    .hero-title .status-pill {height:20px}
    .panel-title .snapshot-pill {height:22px}
    &, & * {box-sizing:border-box}
    .step-card {line-height:normal}
    .step-name {display:block}
    .panel-card .step-card {flex-shrink:0}
    .panel-card .security-pill {height:auto;min-height:20px}
    .page-h1 span,.mono {font-family:var(--font-mono)}
    .page-h1 span {color:var(--text-muted);font-weight:600}
    .ctx-left .btn-ghost {margin-left:-8px}
    .tel-sub {white-space:normal}
    .quota {align-self:start;padding:1px 6px;border-radius:4px;background:var(--bg-muted);font-size:11px;font-weight:600;color:var(--text-secondary)}
    .hero-title svg {color:var(--wait-tx)}
    .reply-row .btn {height:36px;padding:0 16px}
    .inject-input-wrap,.step-left>span {min-width:0}
    .log-ts {color:var(--text-muted)}
    .log-console.dark .log-ts {color:#94a3b8}
    .st-queued {background:var(--bg-muted);color:var(--text-muted)}
    .step-card .status-pill {height:21px;font-size:11px;padding:0 7px}
    .copy-result:not(:empty) {position:fixed;bottom:60px;left:50%;transform:translateX(-50%);background:var(--bg-dark);color:white;border-radius:8px;padding:8px 14px;z-index:10}
    .copy-result:empty {position:absolute}
    dialog {background:var(--bg-surface);color:inherit;border:1px solid var(--border);width:var(--fasrun-dialog-width);padding:20px;border-radius:12px}
    dialog::backdrop {background:rgba(15,23,42,.36)}
    dialog .ctrl-btns {justify-content:flex-end}
    @media(prefers-reduced-motion:no-preference){.step-node.run,.step-node.wait {animation:b5-pulse 1.6s infinite}}
    @media(max-width:600px){
      margin-top:0;
      .page-h1 {display:block}
      .reply-row,.inject-row {display:grid;grid-template-columns:minmax(0,1fr)}
      .ctrl-btns {gap:4px}
      .hero-title,.panel-title,.step-card {flex-wrap:wrap}
      .step-card {gap:6px}
      .log-line {grid-template-columns:1fr;gap:2px}
      .tel-cell {border-bottom:1px solid var(--border-subtle)}
    }
}
@keyframes b5-pulse {50% {box-shadow:0 0 0 6px transparent}}
[data-theme="dark"] .b5-execution {
  --bg-canvas:var(--fasrun-bg-canvas);--bg-muted:var(--fasrun-bg-subtle);--bg-hover:var(--fasrun-bg-hover);
  --border:var(--fasrun-border-default);--border-strong:var(--fasrun-border-strong);--border-subtle:var(--fasrun-border-subtle);
  --text-secondary:var(--fasrun-color-text-secondary);--text-muted:var(--fasrun-color-text-muted);
  --wait-bg:#302451;--wait-tx:#d4bcff;--wait-bd:#614595;
  --brand-soft:var(--fasrun-brand-50);--brand-border:var(--fasrun-brand-100);
  --ok-bg:var(--fasrun-color-success-bg);--ok-tx:var(--fasrun-color-success);--ok-bd:#176c59;
  --danger-bg:var(--fasrun-color-danger-bg);--danger-tx:var(--fasrun-color-danger);--danger-bd:#92303c;
  --warn-bg:var(--fasrun-color-warning-bg);--warn-tx:var(--fasrun-color-warning);--warn-bd:#84512b;
  --run-bg:#203765;--run-tx:#93c5fd;--run-bd:#3964a2;
  .rec-tag,.log-filter-bar,.copy-id-pill:hover,.quick-chip:hover {color:var(--run-tx)}
  .log-line.warn .log-msg {color:var(--warn-tx)}
  .btn-danger,.btn-danger-outline:hover {background:#b91c1c}
}
`;
