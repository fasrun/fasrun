export const knowledgeStyles = `
.knowledge-page {
      --brand: #1B56C6;
      --brand-hover: #1646A3;
      --brand-soft: #EEF4FF;
      --brand-border: #BFDBFE;
      --brand-ring: rgba(27, 86, 198, 0.18);
      --bg-surface: #FFFFFF;
      --bg-subtle: #F8FAFC;
      --bg-hover: #F1F5F9;
      --bg-dark: #0F172A;
      --border: #E5E7EB;
      --border-subtle: #EAEDF2;
      --border-strong: #CBD5E1;
      --text-primary: #0F172A;
      --text-secondary: #475569;
      --text-muted: #64748B;
      --ok-tx: #047857;     --ok-bg: #ECFDF5;     --ok-bd: #A7F3D0;
      --warn-tx: #92400E;   --warn-bg: #FFFBEB;   --warn-bd: #FDE68A;
      --sys-tx: #475569;    --sys-bg: #F1F5F9;    --sys-bd: #CBD5E1;
      --r-sm: 6px;
      --r-md: 8px;
      --r-lg: 10px;
      --r-xl: 12px;
      --r-pill: 999px;
      --shadow-card: 0 1px 2px rgba(15, 23, 42, 0.04);
      --shadow-modal: 0 24px 48px -12px rgba(15, 23, 42, 0.22), 0 0 0 1px rgba(15, 23, 42, 0.08);
      --ease: cubic-bezier(0.2, 0, 0, 1);
      --dur-fast: 140ms;
      --font-sans: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", Inter, sans-serif;
      --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  width:100%; min-width:0; container: knowledge / inline-size;
  display:flex;flex-direction:column;gap:20px;
  font:13px/1.5 var(--font-sans);color:var(--text-primary);overflow-wrap:anywhere;
}
.knowledge-page * {box-sizing:border-box;margin:0;padding:0;min-width:0}
.knowledge-page button,.knowledge-page input,.knowledge-page select,.knowledge-page textarea {font:inherit;color:inherit;border:none;background:none}
.knowledge-page button {cursor:pointer;line-height:normal}
.knowledge-page :focus-visible {outline:2px solid var(--brand);outline-offset:-2px}
.knowledge-page .mono {font-family:var(--font-mono)}
.knowledge-page .tabular {font-variant-numeric:tabular-nums}
.knowledge-page .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      height: 32px; padding: 0 12px; border-radius: var(--r-md);
      font-size: 12.5px; font-weight: 500; transition: all var(--dur-fast); white-space: nowrap;
    }
.knowledge-page .btn-sm { height: 28px; padding: 0 10px; font-size: 12px; }
.knowledge-page .btn-xs { height: 24px; padding: 0 8px; font-size: 11.5px; }
.knowledge-page .btn-primary { background: var(--brand); color: #FFFFFF; box-shadow: 0 1px 2px rgba(27, 86, 198, 0.24); }
.knowledge-page .btn-primary:hover:not(:disabled) { background: var(--brand-hover); }
.knowledge-page .btn-outline { background: var(--bg-surface); border: 1px solid var(--border); color: var(--text-primary); box-shadow: var(--shadow-card); }
.knowledge-page .btn-outline:hover:not(:disabled) { background: var(--bg-subtle); border-color: var(--border-strong); }
.knowledge-page .icon-btn { width: 28px; height: 28px; border-radius: var(--r-sm); display: inline-flex; align-items: center; justify-content: center; color: var(--text-secondary); }
.knowledge-page .icon-btn:hover { background: var(--bg-hover); color: var(--text-primary); }

.knowledge-page .pill {
      display: inline-flex; align-items: center; gap: 4px; height: 21px; padding: 0 7px;
      border-radius: var(--r-pill); font-size: 11px; font-weight: 600; border: 1px solid transparent; white-space: nowrap;
    }
.knowledge-page .pill-ok     { background: var(--ok-bg);     border-color: var(--ok-bd);     color: var(--ok-tx); }
.knowledge-page .pill-warn   { background: var(--warn-bg);   border-color: var(--warn-bd);   color: var(--warn-tx); }
.knowledge-page .pill-brand  { background: var(--brand-soft);border-color: var(--brand-border); color: var(--brand); }
.knowledge-page .pill-sys    { background: var(--sys-bg);    border-color: var(--sys-bd);    color: var(--sys-tx); }
.knowledge-page .page-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.knowledge-page .page-header > div h1.ph-h1 { font-size: 21px !important; font-weight: 700; letter-spacing: -0.02em; color: var(--text-primary); }
.knowledge-page .ph-sub { margin-top: 4px; font-size: 12.5px; color: var(--text-secondary); }
.knowledge-page .tabs-bar {
      display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
      border-bottom: 1px solid var(--border); padding-bottom: 0; margin-top: -6px;
    }
.knowledge-page .tabs-list { display: flex; align-items: center; gap: 18px; overflow-x: auto; scrollbar-width: none; }
.knowledge-page .tabs-list::-webkit-scrollbar { display: none; }
.knowledge-page .tab-btn {
      padding: 10px 2px; font-size: 13.5px; font-weight: 500; color: var(--text-secondary);
      display: inline-flex; align-items: center; gap: 6px; position: relative; white-space: nowrap;
    }
.knowledge-page .tab-btn:hover { color: var(--text-primary); }
.knowledge-page .tab-btn.active { color: var(--brand); font-weight: 600; }
.knowledge-page .tab-btn.active::after { content: ""; position: absolute; left: 0; right: 0; bottom: -1px; height: 2px; background: var(--brand); border-radius: 2px 2px 0 0; }
.knowledge-page .tab-cnt { font-size: 11px; padding: 0 6px; height: 18px; border-radius: var(--r-pill); background: var(--bg-hover); color: var(--text-secondary); display: inline-flex; align-items: center; }
.knowledge-page .tab-btn.active .tab-cnt { background: var(--brand-soft); color: var(--brand); }
.knowledge-page .page-filter-box {
      height: 30px; width: 210px; padding: 0 9px; margin-bottom: 6px; border-radius: var(--r-md);
      background: var(--bg-surface); border: 1px solid var(--border);
      display: flex; align-items: center; gap: 6px; color: var(--text-secondary);
    }
.knowledge-page .page-filter-box:focus-within { border-color: var(--brand); box-shadow: 0 0 0 3px var(--brand-ring); }
.knowledge-page .page-filter-box input { border: none; outline: none; background: transparent; width: 100%; font-size: 12px; color: var(--text-primary); box-shadow: none !important; }
.knowledge-page .master-detail-card {
      background: var(--bg-surface); border: 1px solid var(--border);
      border-radius: var(--r-xl); box-shadow: var(--shadow-card);
      display: grid; grid-template-columns: 336px minmax(0, 1fr); overflow: hidden;
    }
    @container knowledge (max-width: 1020px) { .knowledge-page .master-detail-card { grid-template-columns: 1fr; } }

.knowledge-page .md-left { border-right: 1px solid var(--border); display: flex; flex-direction: column; background: #FCFDFE; }
.knowledge-page .md-left-head { padding: 14px 16px; border-bottom: 1px solid var(--border-subtle); display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.knowledge-page .md-list { display: flex; flex-direction: column; }
.knowledge-page .flow-item {
      width: 100%; text-align: left; padding: 13px 16px; border-bottom: 1px solid var(--border-subtle);
      display: flex; flex-direction: column; gap: 6px; position: relative; transition: background var(--dur-fast);
    }
.knowledge-page .flow-item:last-child { border-bottom: none; }
.knowledge-page .flow-item:hover { background: var(--bg-subtle); }
.knowledge-page .flow-item.active { background: var(--brand-soft); }
.knowledge-page .flow-item.active::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 3px; background: var(--brand); }
.knowledge-page .fi-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.knowledge-page .fi-name { font-size: 13.5px; font-weight: 600; color: var(--text-primary); display: inline-flex; align-items: center; gap: 6px; }
.knowledge-page .flow-item.active .fi-name { color: var(--brand); }
.knowledge-page .fi-ver { font-family: var(--font-mono); font-size: 11px; color: var(--text-secondary); padding: 0 5px; border-radius: 4px; background: var(--bg-hover); }
.knowledge-page .cond-line { display: flex; align-items: flex-start; gap: 6px; font-size: 11.5px; color: var(--text-secondary); line-height: 1.45; }
.knowledge-page .cond-tag { font-size: 10px; font-weight: 600; padding: 0.5px 5px; border-radius: 4px; flex-shrink: 0; margin-top: 1px; }
.knowledge-page .cond-all  { background: var(--ok-bg);     color: var(--ok-tx);     border: 1px solid var(--ok-bd); }
.knowledge-page .md-right { padding: 18px 22px; display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.knowledge-page .fd-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.knowledge-page .fd-title-group { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.knowledge-page .fd-h2 { font-size: 16px; font-weight: 700; color: var(--text-primary); }
.knowledge-page .info-strip { padding: 9px 12px; border-radius: var(--r-md); background: var(--bg-subtle); border: 1px solid var(--border-subtle); font-size: 12px; color: var(--text-secondary); line-height: 1.55; }
.knowledge-page .info-strip.blue { background: var(--brand-soft); border-color: var(--brand-border); color: var(--brand-hover); }
.knowledge-page .sec-label { font-size: 12px; font-weight: 600; color: var(--text-secondary); margin-bottom: 8px; display: flex; align-items: center; justify-content: space-between; }
.knowledge-page .param-grid-2x2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
    @container knowledge (max-width: 720px) { .knowledge-page .param-grid-2x2 { grid-template-columns: 1fr; } }
.knowledge-page .param-card {
      padding: 11px 13px; border-radius: var(--r-md); border: 1px solid var(--border-subtle);
      background: var(--bg-subtle); display: flex; flex-direction: column; gap: 3px;
    }
.knowledge-page .pc-k { font-size: 11.5px; color: var(--text-secondary); }
.knowledge-page .pc-v { font-size: 13px; font-weight: 600; color: var(--text-primary); }
.knowledge-page .pc-sub { font-size: 11.5px; color: var(--text-secondary); }
.knowledge-page .surface-card {
      background: var(--bg-surface); border: 1px solid var(--border);
      border-radius: var(--r-xl); padding: 18px 20px; box-shadow: var(--shadow-card);
      display: flex; flex-direction: column; gap: 14px;
    }
.knowledge-page .sc-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.knowledge-page .sc-title { font-size: 15px; font-weight: 700; color: var(--text-primary); display: inline-flex; align-items: center; gap: 8px; }

.knowledge-page .repo-tabs { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.knowledge-page .repo-tab {
      height: 32px; padding: 0 12px; border-radius: var(--r-md);
      background: var(--bg-subtle); border: 1px solid var(--border); color: var(--text-secondary);
      font-family: var(--font-mono); font-size: 12px; font-weight: 500;
      display: inline-flex; align-items: center; gap: 6px; transition: all var(--dur-fast);
    }
.knowledge-page .repo-tab:hover { border-color: var(--border-strong); color: var(--text-primary); }
.knowledge-page .repo-tab.active { background: var(--brand-soft); border-color: var(--brand); color: var(--brand); font-weight: 600; }
.knowledge-page .r-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
.knowledge-page .r-dot.ok { background: #10B981; }
.knowledge-page .r-dot.missing { border: 1.5px solid var(--warn-tx); background: transparent; }

.knowledge-page .fasfile-box { border: 1px solid var(--border); border-radius: var(--r-lg); overflow: hidden; }
.knowledge-page .ff-head {
      padding: 12px 16px; background: var(--bg-subtle); border-bottom: 1px solid var(--border);
      display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
    }
.knowledge-page .gov-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; }
    @container knowledge (max-width: 900px) { .knowledge-page .gov-grid-2 { grid-template-columns: 1fr; } }

.knowledge-page .std-row {
      width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 10px 12px; border-radius: var(--r-md); border: 1px solid var(--border-subtle);
      background: var(--bg-subtle); text-align: left; transition: all var(--dur-fast);
    }
.knowledge-page .std-row:hover { border-color: var(--brand); background: var(--brand-soft); }
.knowledge-page .chapter-chain { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.knowledge-page .chap-pill {
      padding: 5px 10px; border-radius: var(--r-md); font-size: 12px; font-weight: 500;
      background: var(--bg-subtle); border: 1px solid var(--border); color: var(--text-primary);
    }
.knowledge-page .drawer-panel { width: var(--fasrun-drawer-md); max-width: 100vw; height: 100%; background: var(--bg-surface); box-shadow: var(--shadow-modal); display: flex; flex-direction: column; animation: knowledgeSlideIn 180ms var(--ease); }
    @keyframes knowledgeSlideIn { from { transform: translateX(100%); } to { transform: translateX(0); } }
.knowledge-page .drawer-head { height: 56px; padding: 0 20px; border-bottom: 1px solid var(--border); display: flex; align-items: center; justify-content: space-between; flex-shrink: 0; }
.knowledge-page .drawer-body { flex: 1; overflow-y: auto; padding: 18px 20px; display: flex; flex-direction: column; gap: 14px; }
.knowledge-page .drawer-foot { padding: 12px 20px; border-top: 1px solid var(--border); background: var(--bg-surface); display: flex; justify-content: flex-end; gap: 8px; flex-shrink: 0; }
.knowledge-page #knowledge-content {display:grid;grid-template-columns:minmax(0,1fr);gap:20px}
.knowledge-page [hidden],.knowledge-page dialog:not([open]) {display:none}
.knowledge-page .tabs-list {max-width:100%}
.knowledge-page .tab-btn {flex:none}
.knowledge-page .tab-cnt {color:var(--text-secondary)}
.knowledge-page .page-filter-box input::placeholder {color:var(--text-muted)}
.knowledge-page .md-left-head h2 {font-size:14px}
.knowledge-page .subtle {color:var(--text-secondary);font-size:12px}
.knowledge-page .repo-tab {min-height:32px;height:auto;max-width:100%;flex-wrap:wrap;padding-block:5px}
.knowledge-page .sync-time {padding:12px 16px}
.knowledge-page a {text-decoration:none}
.knowledge-page .knowledge-rows,.knowledge-page .template-item {display:grid;gap:8px;text-align:left}
.knowledge-page .template-item:hover,.knowledge-page .template-item[aria-pressed=true] {color:var(--brand)}
.knowledge-page .summary {display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:4px}
.knowledge-page .std-row svg {flex:none}
.knowledge-page .drawer-panel {position:fixed;inset:0 0 0 auto;border:0;color:inherit;max-height:100dvh}
.knowledge-page .drawer-panel::backdrop {background:rgba(15,23,42,.24)}
.knowledge-page .drawer-head {min-height:56px;height:auto;padding-block:10px}
.knowledge-page .drawer-body>* {flex:none}
.knowledge-page .markdown,.knowledge-page pre {white-space:pre-wrap}
.knowledge-page pre {padding:14px;border-radius:8px;background:var(--bg-dark);color:#e2e8f0;font-size:12px;line-height:1.65}
.knowledge-page form,.knowledge-page label {display:grid;gap:10px}
.knowledge-page form input,.knowledge-page select,.knowledge-page textarea {border:1px solid var(--border-strong);border-radius:8px;width:100%;padding:8px 10px;background:var(--bg-surface);resize:vertical}
.knowledge-page details textarea {margin:12px 0}
.knowledge-page summary {cursor:pointer;color:var(--brand);font-weight:600}
.knowledge-page .sc-title {flex-wrap:wrap}
@container knowledge (max-width:1020px) {
 .knowledge-page .md-left {border-right:none;border-bottom:1px solid var(--border)}
}
[data-theme="dark"] .knowledge-page {
 --brand:var(--fasrun-brand-600);--brand-hover:var(--fasrun-brand-700);--brand-soft:var(--fasrun-brand-50);--brand-border:var(--fasrun-brand-100);
 --bg-canvas:var(--fasrun-bg-canvas);--bg-surface:var(--fasrun-bg-surface);--bg-subtle:var(--fasrun-bg-subtle);--bg-hover:var(--fasrun-bg-hover);
 --border:var(--fasrun-border-default);--border-strong:var(--fasrun-border-strong);--border-subtle:var(--fasrun-border-subtle);
 --text-primary:var(--fasrun-color-text-primary);--text-secondary:var(--fasrun-color-text-secondary);--text-muted:var(--fasrun-color-text-muted);
 --warn-bg:var(--fasrun-color-warning-bg);--warn-bd:#78470e;--warn-tx:var(--fasrun-color-warning);
 --ok-bg:var(--fasrun-color-success-bg);--ok-bd:#145b46;--ok-tx:var(--fasrun-color-success);
 --sys-bg:var(--fasrun-bg-subtle);--sys-bd:var(--fasrun-border-strong);--sys-tx:var(--fasrun-color-text-secondary);
}
[data-theme="dark"] .knowledge-page .md-left {background:var(--bg-surface)}
[data-theme="dark"] .knowledge-page .btn-primary {background:#1b56c6}
@media(prefers-reduced-motion:reduce){.knowledge-page * {animation:none!important;transition:none!important}}
`;
