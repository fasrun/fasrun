export const todoInboxStyles = `
.todo-inbox {
      --brand: #1B56C6;
      --brand-hover: #1545A3;
      --brand-soft: #EFF4FF;
      --brand-border: #C7D8FA;
      --brand-ring: rgba(27, 86, 198, 0.18);
      --bg-canvas: #F8FAFC;
      --bg-surface: var(--fasrun-color-surface);
      --bg-subtle: #F1F5F9;
      --bg-hover: #F8FAFC;
      --bg-dark: #0F172A;
      --bg-dark-elevated: #1E293B;
      --border: #E2E8F0;
      --border-subtle: #EEF2F6;
      --border-strong: #CBD5E1;
      --text-primary: var(--fasrun-color-text-primary);
      --text-secondary: #475569;
      --text-tertiary: #5b6b83;
      --text-muted: #60718a;
      --wait-tx: #7C3AED;   --wait-bg: #F5F3FF;   --wait-bd: #DDD6FE;
      --human-tx: #a94b04;  --human-bg: #FFFBEB;  --human-bd: #FDE68A;
      --danger-tx: #cc2424; --danger-bg: #FEF2F2; --danger-bd: #FECACA;
      --ok-tx: #047455;     --ok-bg: #ECFDF5;     --ok-bd: #A7F3D0;
      --info-tx: #03689c;   --info-bg: #F0F9FF;   --info-bd: #BAE6FD;
      --r-sm: 6px;
      --r-md: 8px;
      --r-lg: 10px;
      --r-xl: 12px;
      --r-pill: 9999px;
      --shadow-card: 0 0 0 1px rgba(15, 23, 42, 0.04), 0 1px 2px rgba(15, 23, 42, 0.04);
      --shadow-card-hover: 0 0 0 1px rgba(27, 86, 198, 0.14), 0 6px 18px -4px rgba(15, 23, 42, 0.08);
      --shadow-float: 0 0 0 1px rgba(15, 23, 42, 0.06), 0 12px 28px -6px rgba(15, 23, 42, 0.14), 0 4px 10px -2px rgba(15, 23, 42, 0.05);
      --shadow-modal: 0 0 0 1px rgba(15, 23, 42, 0.08), 0 24px 48px -12px rgba(15, 23, 42, 0.22);
      --shadow-dark: 0 0 0 1px rgba(255, 255, 255, 0.1), 0 10px 24px -4px rgba(15, 23, 42, 0.45);
      --ease: cubic-bezier(0.2, 0, 0, 1);
      --dur-fast: 140ms;
      --dur-shell: 200ms;
      --font-sans: -apple-system, BlinkMacSystemFont, "PingFang SC", "Inter", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      --font-mono: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;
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
    .btn-ghost { color: var(--text-secondary); }
    .btn-ghost:hover:not(:disabled) { background: var(--bg-subtle); color: var(--text-primary); }
    .icon-btn { width: 30px; height: 30px; border-radius: var(--r-md); display: inline-flex; align-items: center; justify-content: center; color: var(--text-tertiary); }
    .icon-btn:hover { background: var(--bg-subtle); color: var(--text-primary); }
    .pill {
      display: inline-flex; align-items: center; gap: 4px; height: 22px; padding: 0 8px;
      border-radius: var(--r-pill); font-size: 11.5px; font-weight: 600; border: 1px solid transparent; white-space: nowrap;
    }
    .pill-wait   { background: var(--wait-bg);   border-color: var(--wait-bd);   color: var(--wait-tx); }
    .pill-human  { background: var(--human-bg);  border-color: var(--human-bd);  color: var(--human-tx); }
    .pill-review { background: var(--human-bg);  border-color: var(--human-bd);  color: #B45309; }
    .pill-danger { background: var(--danger-bg); border-color: var(--danger-bd); color: var(--danger-tx); }
    .pill-ok     { background: var(--ok-bg);     border-color: var(--ok-bd);     color: var(--ok-tx); }
    .pill-info   { background: var(--info-bg);   border-color: var(--info-bd);   color: var(--info-tx); }
    .pill-muted  { background: var(--bg-subtle); border-color: var(--border);    color: var(--text-tertiary); }
    .page-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
    .ph-title-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .ph-h1 { font-size: 20px; font-weight: 700; letter-spacing: -0.02em; color: var(--text-primary); }
    .ph-sub { margin-top: 4px; font-size: 12.5px; color: var(--text-tertiary); }
    .toolbar {
      display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
    }
    .tb-left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .tb-sep { width: 1px; height: 20px; background: var(--border-strong); margin: 0 2px; }
    .seg-group {
      display: inline-flex; align-items: center; gap: 2px; padding: 3px;
      background: var(--bg-subtle); border: 1px solid var(--border); border-radius: var(--r-lg);
    }
    .seg-tab {
      height: 27px; padding: 0 10px; border-radius: var(--r-sm);
      font-size: 12.5px; font-weight: 500; color: var(--text-secondary);
      display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; transition: all var(--dur-fast);
    }
    .seg-tab:hover { color: var(--text-primary); }
    .seg-tab.active { background: var(--bg-surface); color: var(--brand); font-weight: 600; box-shadow: var(--shadow-card); }
    .seg-cnt { font-size: 11px; padding: 0 5px; height: 17px; border-radius: var(--r-pill); background: rgba(15, 23, 42, 0.06); color: var(--text-tertiary); display: inline-flex; align-items: center; }
    .seg-tab.active .seg-cnt { background: var(--brand-soft); color: var(--brand); font-weight: 600; }
    .type-filters { display: inline-flex; align-items: center; gap: 5px; flex-wrap: wrap; }
    .tf-pill {
      height: 27px; padding: 0 10px; border-radius: var(--r-pill);
      background: var(--bg-surface); border: 1px solid var(--border); color: var(--text-secondary);
      font-size: 12px; font-weight: 500; display: inline-flex; align-items: center; gap: 4px; transition: all var(--dur-fast);
    }
    .tf-pill:hover { border-color: var(--border-strong); color: var(--text-primary); }
    .tf-pill.zero { color: var(--text-muted); }
    .tf-pill.active { background: var(--brand-soft); border-color: var(--brand-border); color: var(--brand); font-weight: 600; }
    .tb-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .search-box {
      height: 32px; width: 200px; padding: 0 8px 0 10px; border-radius: var(--r-md);
      background: var(--bg-surface); border: 1px solid var(--border);
      display: flex; align-items: center; gap: 6px; color: var(--text-muted); box-shadow: var(--shadow-card);
    }
    .search-box:focus-within { border-color: var(--brand); box-shadow: 0 0 0 3px var(--brand-ring); }
    .search-box input { border: none; outline: none; background: transparent; width: 100%; font-size: 12px; color: var(--text-primary); box-shadow: none !important; }
    .sort-select {
      height: 32px; padding: 0 8px; border-radius: var(--r-md);
      background: var(--bg-surface); border: 1px solid var(--border); color: var(--text-secondary);
      font-size: 12px; font-weight: 500; box-shadow: var(--shadow-card);
    }
    .card-stack { display: flex; flex-direction: column; gap: 14px; }
    .dec-card {
      background: var(--bg-surface); border: 1px solid var(--border);
      border-radius: var(--r-xl); box-shadow: var(--shadow-card);
      overflow: hidden; position: relative; transition: all var(--dur-fast) var(--ease);
    }
    .dec-card:hover { box-shadow: var(--shadow-card-hover); }
    .dec-card:focus-visible { border-color: var(--brand); box-shadow: 0 0 0 3px var(--brand-ring); }
    .dec-card::before {
      content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 3.5px;
    }
    .dec-card.bar-l1::before     { background: var(--danger-tx); }
    .dec-card.bar-human::before  { background: var(--human-tx); }
    .dec-card.bar-wait::before   { background: var(--wait-tx); }
    .dec-card.bar-review::before { background: #a94b04; }
    .dec-card.bar-done::before   { background: var(--ok-tx); }
    .dec-card.bar-void::before   { background: var(--text-muted); }
    .dc-inner { padding: 15px 18px 14px 20px; display: flex; flex-direction: column; gap: 11px; }
    .dc-head-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
    .dc-title-wrap { display: flex; align-items: center; gap: 8px; min-width: 0; flex-wrap: wrap; }
    .id-chip {
      font-family: var(--font-mono); font-size: 11.5px; font-weight: 700;
      padding: 1px 7px; border-radius: var(--r-sm); background: var(--bg-subtle);
      border: 1px solid var(--border); color: var(--text-secondary); flex-shrink: 0;
    }
    .dc-title-btn {
      font-size: 14.5px; font-weight: 700; color: var(--text-primary); text-align: left;
      letter-spacing: -0.01em; transition: color var(--dur-fast);
    }
    .dc-title-btn:hover { color: var(--brand); }
    .dc-head-right { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; flex-shrink: 0; }
    .sla-pill {
      height: 22px; padding: 0 8px; border-radius: var(--r-pill); font-size: 11px; font-weight: 600;
      display: inline-flex; align-items: center; gap: 4px; background: var(--bg-subtle); color: var(--text-secondary);
    }
    .sla-pill.overdue { background: var(--danger-bg); color: var(--danger-tx); border: 1px solid var(--danger-bd); }
    .dc-head-meta {
      display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
      font-size: 12px; color: var(--text-tertiary); margin-top: -4px;
    }
    .mini-av {
      width: 18px; height: 18px; border-radius: 5px; font-size: 10px; font-weight: 700;
      display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
    }
    .exec-link { font-family: var(--font-mono); font-size: 11.5px; color: var(--brand); padding: 0 4px; border-radius: 4px; }
    .exec-link:hover { background: var(--brand-soft); text-decoration: underline; }
    .blocker-strip {
      padding: 9px 12px; border-radius: var(--r-md); font-size: 12.5px; line-height: 1.5;
      display: flex; align-items: flex-start; gap: 8px;
      background: var(--bg-canvas); border: 1px solid var(--border-subtle); color: var(--text-primary);
    }
    .blocker-strip.tone-danger { background: #FFF8F8; border-color: var(--danger-bd); }
    .blocker-strip.tone-wait   { background: #FAF8FF; border-color: var(--wait-bd); }
    .delta-card {
      border-radius: var(--r-md); background: var(--info-bg); border: 1px solid var(--info-bd);
      padding: 8px 12px; font-size: 12px;
    }
    .delta-head {
      width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 8px;
      color: var(--info-tx); font-weight: 600; font-size: 12px; text-align: left;
    }
    .new-tag { font-size: 9.5px; font-weight: 700; padding: 0 5px; border-radius: 4px; background: var(--info-tx); color: #FFFFFF; letter-spacing: 0.04em; }
    .delta-list { margin-top: 6px; padding-left: 16px; color: var(--text-secondary); display: flex; flex-direction: column; gap: 3px; }
    .opt-group { display: flex; flex-direction: column; gap: 7px; }
    .opt-card {
      width: 100%; text-align: left; padding: 10px 12px; border-radius: var(--r-md);
      border: 1px solid var(--border); background: var(--bg-surface);
      display: flex; align-items: flex-start; gap: 10px; transition: all var(--dur-fast);
    }
    .opt-card:hover { border-color: var(--border-strong); background: var(--bg-canvas); }
    .opt-card.selected { border-color: var(--brand); background: #F5F8FF; box-shadow: 0 0 0 1px var(--brand); }
    .opt-body { flex: 1; min-width: 0; }
    .opt-top { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .opt-label { font-size: 13px; font-weight: 600; color: var(--text-primary); }
    .rec-badge {
      font-size: 10.5px; font-weight: 600; padding: 1px 7px; border-radius: var(--r-pill);
      background: var(--ok-bg); border: 1px solid var(--ok-bd); color: var(--ok-tx);
    }
    .opt-reason { margin-top: 3px; font-size: 12px; color: var(--text-tertiary); line-height: 1.45; }
    .note-wrap { display: flex; flex-direction: column; gap: 6px; }
    .note-input {
      width: 100%; height: 34px; padding: 0 11px; border-radius: var(--r-md);
      background: var(--bg-canvas); border: 1px solid var(--border); font-size: 12.5px; color: var(--text-primary);
      transition: all var(--dur-fast);
    }
    .note-input:focus { background: var(--bg-surface); border-color: var(--brand); box-shadow: 0 0 0 3px var(--brand-ring); outline: none; }
    .quick-phrases { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .qp-chip {
      height: 22px; padding: 0 8px; border-radius: var(--r-pill);
      background: var(--bg-subtle); border: 1px solid var(--border); color: var(--text-secondary); font-size: 11px;
    }
    .qp-chip:hover { border-color: var(--brand); color: var(--brand); background: var(--brand-soft); }
    .dc-footer {
      display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
      padding-top: 10px; border-top: 1px solid var(--border-subtle);
    }
    .dc-foot-left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .compact-row {
      padding: 12px 16px 12px 18px; display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap;
    }
    .cr-left { flex: 1; min-width: 240px; display: flex; flex-direction: column; gap: 4px; }
    .cr-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; flex-shrink: 0; }
    .rec-summary-pill {
      max-width: 240px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      font-size: 11.5px; color: var(--ok-tx); background: var(--ok-bg); border: 1px solid var(--ok-bd);
      padding: 2px 8px; border-radius: var(--r-pill);
    }
    .inbox-zero {
      background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--r-xl);
      padding: 52px 24px; text-align: center; box-shadow: var(--shadow-card);
      display: flex; flex-direction: column; align-items: center; gap: 12px;
    }
    .iz-icon {
      width: 52px; height: 52px; border-radius: 14px; background: var(--ok-bg); border: 1px solid var(--ok-bd);
      color: var(--ok-tx); display: flex; align-items: center; justify-content: center;
    }
    .drawer-head { height: 56px; padding: 0 20px; border-bottom: 1px solid var(--border); display: flex; align-items: center; justify-content: space-between; flex-shrink: 0; }
    .drawer-body { flex: 1; overflow-y: auto; padding: 18px 20px; display: flex; flex-direction: column; gap: 14px; }
    .drawer-foot { padding: 12px 20px; border-top: 1px solid var(--border); background: var(--bg-surface); display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-shrink: 0; }
    .ev-box { padding: 13px 15px; border-radius: var(--r-lg); border: 1px solid var(--border); background: var(--bg-canvas); }
    display:flex;
    flex-direction:column;
    min-width:0;
    gap:16px;
    padding-bottom:88px;
    color:var(--text-primary);
    font:13px/1.5 var(--font-sans);
    overflow-wrap:anywhere;
    &, & * {box-sizing:border-box}
    :where(button,input,select) {font:inherit;color:inherit;min-width:0}
    :where(button){border:none;background:none;cursor:pointer;padding:0}
    :where(button,select,input):focus-visible {outline:2px solid var(--brand);outline-offset:2px}
    button:disabled {opacity:.6;cursor:default}
    svg {flex-shrink:0}
    & .page-header .ph-title-row h1.ph-h1 {margin:0;letter-spacing:-.02em;font-size:20px !important}
    .density .seg-tab {height:24px;padding:0 9px;font-size:12px}
    .resolution {flex-direction:column;gap:4px;background:var(--ok-bg);border-color:var(--ok-bd)}
    .resolution>strong {color:var(--ok-tx)}
    .bar-void .dc-title-btn {color:var(--text-secondary);font-weight:600}
    .bar-void .blocker-strip strong {flex:none}
    .cr-left .sla-pill {height:18px;padding:0 6px}
    .dc-title-btn,.btn,.seg-tab,.note-input,.sort-select {line-height:normal}
    .blocker-strip svg {margin-top:3px}
    .blocker-strip {min-height:41.75px}
    .delta-head span:last-child {flex:none}
    .dec-card:focus-visible {outline:2px solid var(--brand);outline-offset:2px}
    .dc-head-right,.cr-right,.cr-left,.tb-right,.tb-left,.seg-group {min-width:0;max-width:100%}
    .dc-head-right,.cr-right,.cr-left {flex-shrink:1}
    .cr-left {flex-basis:240px;color:var(--text-secondary);font-size:12px}
    .cr-left .dc-head-meta {margin:0}
    .repo {font-family:var(--font-mono)}
    .mini-av {background:var(--wait-bg);color:var(--wait-tx)}
    .tone-wait svg {color:var(--wait-tx)}
    .tone-danger svg {color:var(--danger-tx)}
    .delta-list {margin-bottom:0}
    .opt-card {cursor:pointer}
    .opt-card input {accent-color:var(--brand);width:16px;height:16px;margin:2px 0 0;flex:none}
    .opt-card:has(:disabled) {cursor:default}
    .opt-reason {display:block}
    .qp-chip {height:auto;min-height:22px}
    .channels {font-size:11.5px;color:var(--text-tertiary)}
    .todo-context {position:fixed;margin:0 0 0 auto;width:var(--fasrun-drawer-md);height:100dvh;max-width:100vw;max-height:none;padding:0;border:0;color:inherit;background:var(--bg-surface);box-shadow:var(--shadow-modal)}
    .todo-context::backdrop {background:rgba(15,23,42,.24)}
    .drawer-panel {display:flex;flex-direction:column;height:100%}
    .drawer-body {min-height:0;overscroll-behavior:contain}
    .drawer-body>* {flex-shrink:0}
    .drawer-body h2 {margin:0;font-size:16px}
    .drawer-body p {margin:6px 0 0}
    .drawer-foot {flex-wrap:wrap}
    @media(prefers-reduced-motion:no-preference){.todo-context[open]{animation:todo-slide 180ms var(--ease)}}
    @media(max-width:760px){
      .tb-sep {display:none}
      .seg-group,.quick-phrases {flex-wrap:wrap}
      .seg-tab {padding:0 6px}
      .tb-right,.search-box {width:100%}
      .dc-inner,.compact-row {padding:14px}
      .cr-left {flex-basis:100%}
      .rec-summary-pill {max-width:100%}
      .drawer-foot,.drawer-body {padding:12px}
    }
}
@keyframes todo-slide {from{transform:translateX(100%)}}
[data-theme="dark"] .todo-inbox {
    --bg-canvas:var(--fasrun-bg-canvas);--bg-subtle:var(--fasrun-bg-subtle);
    --border:var(--fasrun-border-default);--border-subtle:var(--fasrun-border-subtle);--border-strong:var(--fasrun-border-strong);
    --text-secondary:var(--fasrun-color-text-secondary);--text-tertiary:var(--fasrun-color-text-muted);--text-muted:var(--fasrun-color-text-muted);
    --brand:var(--fasrun-brand-600);--brand-soft:var(--fasrun-brand-50);--brand-border:var(--fasrun-brand-100);
    --wait-bg:#302451;--wait-tx:#d4bcff;--wait-bd:#614595;
    --ok-bg:var(--fasrun-color-success-bg);--ok-tx:var(--fasrun-color-success);--ok-bd:#176c59;
    --danger-bg:var(--fasrun-color-danger-bg);--danger-tx:var(--fasrun-color-danger);--danger-bd:#92303c;
    --human-bg:#412d19;--human-tx:#fdba74;--human-bd:#84512b;
    --info-bg:#122e45;--info-bd:#175772;--info-tx:#7dd3fc;
    .btn-primary {background:#1b56c6}
    .pill-review {color:var(--human-tx)}
    .opt-card.selected {background:var(--brand-soft)}
    .blocker-strip.tone-danger {background:var(--danger-bg)}
    .blocker-strip.tone-wait {background:var(--wait-bg)}
    .new-tag {color:#0f172a}
}
`;
