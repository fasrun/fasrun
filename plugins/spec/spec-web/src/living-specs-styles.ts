export const livingSpecsStyles = `
.living-specs {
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
      --text-muted: #64748B;
      --text-disabled: #94A3B8;
      --ok-tx: #15803D;     --ok-bg: #F0FDF4;     --ok-bd: #BBF7D0;     --ok-bar: #16A34A;
      --warn-tx: #B45309;   --warn-bg: #FFFBEB;   --warn-bd: #FDE68A;   --warn-bar: #D97706;
      --danger-tx: #DC2626; --danger-bg: #FEF2F2; --danger-bd: #FECACA;
      --info-tx: #1D4ED8;   --info-bg: #EFF6FF;   --info-bd: #BFDBFE;
      --r-xs: 4px;
      --r-sm: 7px;
      --r-md: 8px;
      --r-lg: 10px;
      --r-pill: 999px;
      --shadow-card: 0 1px 2px rgba(15, 23, 42, 0.04);
      --shadow-float: 0 10px 30px -6px rgba(15, 23, 42, 0.12), 0 0 0 1px rgba(15, 23, 42, 0.06);
      --shadow-modal: 0 24px 48px -12px rgba(15, 23, 42, 0.22), 0 0 0 1px rgba(15, 23, 42, 0.08);
      --shadow-dark: 0 10px 24px -4px rgba(15, 23, 42, 0.45), 0 0 0 1px rgba(255, 255, 255, 0.1);
      --ease: cubic-bezier(0.2, 0, 0, 1);
      --dur-fast: 140ms;
      --dur-shell: 200ms;
      --font-sans: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", Inter, sans-serif;
      --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  width:100%; min-width:0; container: specs / inline-size;
  display:flex;flex-direction:column;gap:18px;
  font:13px/1.5 var(--font-sans); color:var(--text-primary);overflow-wrap:anywhere;
}
.living-specs * {box-sizing:border-box;margin:0;padding:0;min-width:0}
.living-specs button,.living-specs input {font:inherit;line-height:normal;color:inherit;border:none;background:none}
.living-specs button {cursor:pointer}
.living-specs button:focus-visible {outline:2px solid var(--brand);outline-offset:-2px}
.living-specs .mono {font-family:var(--font-mono)}
.living-specs .tabular {font-variant-numeric:tabular-nums}
.living-specs .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      height: 32px; padding: 0 12px; border-radius: var(--r-sm);
      font-size: 12.5px; font-weight: 500; transition: all var(--dur-fast); white-space: nowrap;
    }
.living-specs .btn-sm { height: 28px; padding: 0 10px; font-size: 12px; }
.living-specs .btn-xs { height: 24px; padding: 0 8px; font-size: 11.5px; }
.living-specs .btn-primary { background: var(--brand); color: #FFFFFF; box-shadow: 0 1px 2px rgba(27, 86, 198, 0.24); }
.living-specs .btn-primary:hover:not(:disabled) { background: var(--brand-hover); }
.living-specs .btn-outline { background: var(--bg-surface); border: 1px solid var(--border); color: var(--text-primary); box-shadow: var(--shadow-card); }
.living-specs .btn-outline:hover:not(:disabled) { background: var(--bg-subtle); border-color: var(--border-strong); }
.living-specs .btn-ghost { color: var(--text-secondary); }
.living-specs .btn-ghost:hover:not(:disabled) { background: var(--bg-hover); color: var(--text-primary); }
.living-specs .icon-btn { width: 28px; height: 28px; border-radius: var(--r-sm); display: inline-flex; align-items: center; justify-content: center; color: var(--text-muted); }
.living-specs .icon-btn:hover { background: var(--bg-hover); color: var(--text-primary); }
.living-specs .pill {
      display: inline-flex; align-items: center; gap: 4px; height: 22px; padding: 0 8px;
      border-radius: var(--r-pill); font-size: 11.5px; font-weight: 600; border: 1px solid transparent; white-space: nowrap;
    }
.living-specs .pill-ok { background: var(--ok-bg);     border-color: var(--ok-bd);     color: var(--ok-tx); }
.living-specs .pill-warn { background: var(--warn-bg);   border-color: var(--warn-bd);   color: var(--warn-tx); }
.living-specs .pill-info { background: var(--info-bg);   border-color: var(--info-bd);   color: var(--info-tx); }
.living-specs .pill-muted { background: var(--bg-hover);  border-color: var(--border);    color: var(--text-muted); }
.living-specs .pill-btn { transition: all var(--dur-fast); }
.living-specs .pill-btn:hover { filter: brightness(0.95); }
.living-specs .page-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.living-specs .ph-title { font-size: 22px; font-weight: 700; letter-spacing: -0.02em; color: var(--text-primary); display: flex; align-items: center; gap: 9px; }
.living-specs .ph-sub { margin-top: 4px; font-size: 12.5px; color: var(--text-muted); }
.living-specs .ph-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.living-specs .kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
    @container specs (max-width: 980px) { .living-specs .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @container specs (max-width: 560px) { .living-specs .kpi-grid { grid-template-columns: 1fr; } }
.living-specs .kpi-card {
      background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--r-lg);
      padding: 13px 16px; box-shadow: var(--shadow-card); text-align: left;
      display: flex; flex-direction: column; gap: 5px; transition: all var(--dur-fast);
    }
.living-specs .kpi-card:hover { border-color: var(--border-strong); transform: translateY(-1px); }
.living-specs .kpi-top { display: flex; align-items: center; justify-content: space-between; font-size: 12px; color: var(--text-muted); font-weight: 500; }
.living-specs .kpi-val-row { display: flex; align-items: baseline; gap: 8px; }
.living-specs .kpi-val { font-size: 24px; font-weight: 700; line-height: 1.15; letter-spacing: -0.025em; color: var(--text-primary); }
.living-specs .kpi-sub { font-size: 11.5px; color: var(--text-muted); }
.living-specs .kpi-bar { height: 4px; border-radius: var(--r-pill); background: var(--bg-hover); overflow: hidden; margin-top: 2px; }
.living-specs .kpi-bar-fill { height: 100%; border-radius: var(--r-pill); background: var(--ok-bar); transition: width 260ms var(--ease); }
.living-specs .drift-panel {
      background: var(--bg-surface); border: 1px solid var(--border);
      border-radius: var(--r-lg); box-shadow: var(--shadow-card); overflow: hidden;
    }
.living-specs .dp-head {
      padding: 12px 16px; background: linear-gradient(180deg, #FFFDF7 0%, #FFFFFF 100%);
      border-bottom: 1px solid var(--border-subtle);
      display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
    }
.living-specs .dp-head.all-clear { background: linear-gradient(180deg, #F4FDF7 0%, #FFFFFF 100%); }
.living-specs .dp-head-left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.living-specs .dp-title { font-size: 14px; font-weight: 700; color: var(--text-primary); display: inline-flex; align-items: center; gap: 7px; }
.living-specs .dp-hint { font-size: 12px; color: var(--text-muted); }
.living-specs .dp-head-right { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.living-specs .df-pill {
      height: 25px; padding: 0 9px; border-radius: var(--r-pill); font-size: 11.5px; font-weight: 500;
      background: var(--bg-surface); border: 1px solid var(--border); color: var(--text-secondary);
      display: inline-flex; align-items: center; gap: 4px;
    }
.living-specs .df-pill:hover { border-color: var(--border-strong); color: var(--text-primary); }
.living-specs .df-pill.active { background: var(--brand-soft); border-color: var(--brand-border); color: var(--brand); font-weight: 600; }
.living-specs .dp-body { padding: 12px 16px; display: flex; flex-direction: column; gap: 10px; }
.living-specs .drift-row {
      border: 1px solid var(--border); border-radius: var(--r-md); padding: 12px 14px;
      background: var(--bg-surface); transition: all var(--dur-fast);
    }
.living-specs .drift-row.confirmed { background: var(--ok-bg); border-color: var(--ok-bd); }
.living-specs .dr-main { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; flex-wrap: wrap; }
.living-specs .dr-left { flex: 1; min-width: 260px; display: flex; flex-direction: column; gap: 5px; }
.living-specs .dr-title-line { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.living-specs .dr-title { font-size: 13.5px; font-weight: 600; color: var(--text-primary); }
.living-specs .dr-desc { font-size: 12.5px; color: var(--text-secondary); }
.living-specs .dr-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 11.5px; color: var(--text-muted); margin-top: 2px; }
.living-specs .meta-chip {
      font-family: var(--font-mono); font-size: 11px; padding: 1px 6px; border-radius: var(--r-xs);
      background: var(--bg-subtle); border: 1px solid var(--border); color: var(--text-secondary);
    }
.living-specs .locate-link { font-size: 11.5px; font-weight: 500; color: var(--brand); padding: 1px 6px; border-radius: var(--r-xs); }
.living-specs .locate-link:hover { background: var(--brand-soft); text-decoration: underline; }
.living-specs .dr-right { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.living-specs .confirm-box {
      margin-top: 12px; padding: 12px 14px; border-radius: var(--r-md);
      background: #F8FAFF; border: 1px solid #93C5FD;
      display: flex; flex-direction: column; gap: 10px;
      animation: specFadeDown 150ms var(--ease);
    }
    @keyframes specFadeDown { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: translateY(0); } }
.living-specs .cb-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.living-specs .cb-text { font-size: 13px; font-weight: 600; color: var(--text-primary); }
.living-specs .cb-bottom { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.living-specs .workspace-grid { display: grid; grid-template-columns: 244px minmax(0, 1fr); gap: 18px; align-items: start; }
    @container specs (max-width: 960px) { .living-specs .workspace-grid { grid-template-columns: 1fr; } }
.living-specs .dir-card {
      position: sticky; top: 18px;
      background: var(--bg-surface); border: 1px solid var(--border);
      border-radius: var(--r-lg); padding: 14px 12px; box-shadow: var(--shadow-card);
      display: flex; flex-direction: column; gap: 12px;
    }
.living-specs .dir-sec-title { font-size: 11px; font-weight: 700; color: var(--text-muted); padding: 0 8px 4px; letter-spacing: 0.03em; }
.living-specs .dir-list { display: flex; flex-direction: column; gap: 2px; }
.living-specs .dir-btn {
      width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 7px 9px; border-radius: var(--r-sm); font-size: 12.5px; color: var(--text-secondary); text-align: left;
      transition: all var(--dur-fast);
    }
.living-specs .dir-btn:hover { background: var(--bg-hover); color: var(--text-primary); }
.living-specs .dir-btn.active { background: var(--brand-soft); color: var(--brand); font-weight: 600; }
.living-specs .dir-left { display: inline-flex; align-items: center; gap: 7px; min-width: 0; }
.living-specs .dir-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
.living-specs .dir-dot.ok { background: var(--ok-bar); }
.living-specs .dir-dot.warn { background: var(--warn-bar); }
.living-specs .dir-right { display: inline-flex; align-items: center; gap: 5px; flex-shrink: 0; font-size: 11px; }
.living-specs .dir-drift-tag { padding: 0 5px; height: 17px; border-radius: var(--r-pill); background: var(--warn-bg); color: var(--warn-tx); border: 1px solid var(--warn-bd); font-weight: 600; display: inline-flex; align-items: center; }
.living-specs .dir-div { height: 1px; background: var(--border-subtle); }
.living-specs .spec-col { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.living-specs .spec-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.living-specs .spec-search {
      flex: 1; min-width: 220px; height: 34px; padding: 0 10px; border-radius: var(--r-sm);
      background: var(--bg-surface); border: 1px solid var(--border); box-shadow: var(--shadow-card);
      display: flex; align-items: center; gap: 7px; color: var(--text-disabled);
    }
.living-specs .spec-search:focus-within { border-color: var(--brand); box-shadow: 0 0 0 3px var(--brand-ring); }
.living-specs .spec-search input { border: none; outline: none; background: transparent; width: 100%; font-size: 12.5px; color: var(--text-primary); box-shadow: none !important; }
.living-specs .seg-density { display: inline-flex; padding: 2px; background: var(--bg-hover); border: 1px solid var(--border); border-radius: var(--r-sm); }
.living-specs .seg-d-btn { height: 26px; padding: 0 10px; border-radius: 5px; font-size: 12px; font-weight: 500; color: var(--text-muted); }
.living-specs .seg-d-btn.active { background: var(--bg-surface); color: var(--text-primary); font-weight: 600; box-shadow: var(--shadow-card); }
.living-specs .active-chips { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.living-specs .af-chip {
      height: 24px; padding: 0 8px; border-radius: var(--r-pill); font-size: 11.5px; font-weight: 500;
      background: var(--brand-soft); border: 1px solid var(--brand-border); color: var(--brand);
      display: inline-flex; align-items: center; gap: 5px;
    }
.living-specs .spec-card {
      background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--r-lg);
      box-shadow: var(--shadow-card); overflow: hidden; position: relative; transition: all var(--dur-fast);
    }
.living-specs .spec-card::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 3px; }
.living-specs .spec-card.bar-warn::before { background: var(--warn-bar); }
.living-specs .spec-card.bar-ok::before { background: var(--ok-bar); }
.living-specs .spec-card.bar-info::before { background: var(--brand); }
.living-specs .spec-card.pulse-hl, .living-specs .scenario-box.pulse-hl {
      animation: specHighlightPulse 1.6s var(--ease);
    }
    @keyframes specHighlightPulse {
      0%   { box-shadow: 0 0 0 0 rgba(27, 86, 198, 0.45); border-color: var(--brand); }
      40%  { box-shadow: 0 0 0 6px rgba(27, 86, 198, 0.16); border-color: var(--brand); }
      100% { box-shadow: var(--shadow-card); }
    }
.living-specs .sc-inner { padding: 15px 18px 16px 20px; display: flex; flex-direction: column; gap: 12px; }
.living-specs .sc-head-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.living-specs .sc-title-btn { font-size: 15px; font-weight: 700; color: var(--text-primary); text-align: left; letter-spacing: -0.01em; }
.living-specs .sc-title-btn:hover { color: var(--brand); }
.living-specs .sc-head-meta { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; font-size: 12px; color: var(--text-muted); margin-top: 3px; }
.living-specs .sc-actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.living-specs .scenario-list { display: flex; flex-direction: column; gap: 10px; }
.living-specs .scenario-box {
      border: 1px solid var(--border); border-radius: var(--r-md);
      background: var(--bg-subtle); padding: 12px 14px; transition: all var(--dur-fast);
    }
.living-specs .scenario-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 8px; }
.living-specs .scenario-title { font-size: 13px; font-weight: 600; color: var(--text-primary); display: inline-flex; align-items: center; gap: 6px; }
.living-specs .gherkin-grid { display: grid; grid-template-columns: 54px 1fr; gap: 5px 10px; align-items: baseline; font-size: 12.5px; }
.living-specs .g-kw {
      font-family: var(--font-mono); font-size: 11px; font-weight: 700;
      padding: 1px 5px; border-radius: 4px; text-align: center;
    }
.living-specs .g-kw.given { background: #E0E7FF; color: #3730A3; }
.living-specs .g-kw.when { background: #FEF3C7; color: #92400E; }
.living-specs .g-kw.then { background: #DCFCE7; color: #166534; }
.living-specs .g-txt { color: var(--text-secondary); }
.living-specs .drawer-panel { width: var(--fasrun-drawer-md); max-width: 100vw; height: 100%; background: var(--bg-surface); box-shadow: var(--shadow-modal); display: flex; flex-direction: column; animation: specSlideIn 180ms var(--ease); }
    @keyframes specSlideIn { from { transform: translateX(100%); } to { transform: translateX(0); } }
.living-specs .drawer-head { height: 56px; padding: 0 20px; border-bottom: 1px solid var(--border); display: flex; align-items: center; justify-content: space-between; flex-shrink: 0; }
.living-specs .drawer-tabs { display: flex; gap: 6px; padding: 8px 20px; border-bottom: 1px solid var(--border); background: var(--bg-subtle); flex-shrink: 0; }
.living-specs .d-tab { padding: 5px 10px; border-radius: var(--r-sm); font-size: 12px; font-weight: 500; color: var(--text-muted); }
.living-specs .d-tab.active { background: var(--bg-surface); color: var(--brand); font-weight: 600; box-shadow: var(--shadow-card); }
.living-specs .drawer-body { flex: 1; overflow-y: auto; padding: 18px 20px; display: flex; flex-direction: column; gap: 14px; }
.living-specs .code-view {
      background: #0F172A; color: #E2E8F0; border-radius: var(--r-md); padding: 14px;
      font-family: var(--font-mono); font-size: 12px; line-height: 1.65; overflow-x: auto; white-space: pre;
    }
.living-specs .info-box { padding: 12px 14px; border-radius: var(--r-md); border: 1px solid var(--border); background: var(--bg-subtle); }
.living-specs .pill-muted,.living-specs .seg-d-btn:not(.active),.living-specs .d-tab:not(.active) {color:var(--text-secondary)}
.living-specs .kpi-top .pill {height:18px;font-size:10.5px}
.living-specs .sc-head-meta .icon-btn {width:20px;height:20px}
.living-specs .dr-left {min-width:min(260px,100%)}
.living-specs .dr-right,.living-specs .sc-actions,.living-specs .drawer-tabs,.living-specs .tests {display:flex;flex-wrap:wrap;gap:6px;max-width:100%}
.living-specs .pill,.living-specs .meta-chip {max-width:100%;white-space:normal;overflow-wrap:anywhere}
.living-specs .spec-search {min-width:min(230px,100%)}
.living-specs .spec-search input::placeholder {color:var(--text-muted)}
.living-specs .empty {padding:44px 12px;text-align:center;color:var(--text-secondary)}
.living-specs .drawer-panel {position:fixed;inset:0 0 0 auto;border:0;color:inherit;max-height:100dvh}
.living-specs .drawer-panel:not([open]) {display:none}
.living-specs .drawer-panel::backdrop {background:rgba(15,23,42,.24)}
.living-specs .drawer-body > * {flex:none}
.living-specs .info-box {display:grid;gap:8px}
.living-specs .drift-row.pulse-hl {animation:specHighlightPulse 1.6s var(--ease)}
.living-specs .copy-status {position:fixed;bottom:52px;right:24px;background:var(--bg-dark);color:white;border-radius:8px;padding:8px 14px;z-index:10}
.living-specs .copy-status:empty {display:none}
.living-specs .dir-card {max-height:calc(100dvh - 160px);overflow:auto}
@container specs (max-width:960px) {
 .living-specs .dir-card {position:static;max-height:none}
}
[data-theme="dark"] .living-specs {
 --brand:var(--fasrun-brand-600);--brand-soft:var(--fasrun-brand-50);--brand-border:var(--fasrun-brand-100);
 --bg-canvas:var(--fasrun-bg-canvas);--bg-surface:var(--fasrun-bg-surface);--bg-subtle:var(--fasrun-bg-subtle);--bg-hover:var(--fasrun-bg-hover);
 --border:var(--fasrun-border-default);--border-strong:var(--fasrun-border-strong);--border-subtle:var(--fasrun-border-subtle);
 --text-primary:var(--fasrun-color-text-primary);--text-secondary:var(--fasrun-color-text-secondary);--text-muted:var(--fasrun-color-text-muted);
 --warn-bg:var(--fasrun-color-warning-bg);--warn-bd:#78470e;--warn-tx:var(--fasrun-color-warning);
 --ok-bg:var(--fasrun-color-success-bg);--ok-bd:#145b46;--ok-tx:var(--fasrun-color-success);
 --info-bg:#162d4a;--info-bd:#265380;--info-tx:#93c5fd;
}
[data-theme="dark"] .living-specs .dp-head,[data-theme="dark"] .living-specs .confirm-box {background:var(--bg-subtle)}
[data-theme="dark"] .living-specs .btn-primary {background:#1b56c6}
 .living-specs .repo-overview,.living-specs .repo-picker {background:var(--bg-surface);border:1px solid var(--border);border-radius:12px;box-shadow:var(--shadow-card);overflow:hidden}
.living-specs .repo-overview h2{font-size:14px;margin-right:auto}
.living-specs .repo-overview .spec-toolbar{padding:12px 16px}
.living-specs .repo-overview .fr-select{width:auto;min-width:130px;padding:0 12px;height:34px;border:1px solid var(--border);border-radius:8px;background:var(--bg-surface)}
.living-specs .repo-table{overflow:auto;max-height:max(300px,calc(100dvh - 360px));border-block:1px solid var(--border)}
.living-specs table{width:100%;border-collapse:collapse;white-space:nowrap;text-align:left;font-variant-numeric:tabular-nums}
.living-specs th,.living-specs td{padding:13px 16px;border-bottom:1px solid var(--border-subtle)}
.living-specs th{position:sticky;top:0;background:var(--bg-subtle);color:var(--text-secondary);font-size:12px}
.living-specs tbody tr{cursor:pointer}
.living-specs tbody tr:hover,.living-specs tbody tr:focus-within,.living-specs .spec-hit:hover,.living-specs .repo-options button:hover{background:var(--bg-hover)}
.living-specs .repo-switch{position:relative;max-width:100%}
.living-specs .repo-switch>.btn{max-width:100%;height:auto;min-height:34px;white-space:normal;overflow-wrap:anywhere}
.living-specs .repo-picker{position:absolute;z-index:10;top:calc(100% + 6px);padding:8px;width:min(348px,82vw);box-shadow:var(--shadow-float)}
.living-specs .repo-options{max-height:42dvh;overflow:auto}
.living-specs .repo-options button,.living-specs .spec-hit{display:block;text-align:left;width:100%;padding:10px 12px;overflow-wrap:anywhere}
.living-specs .repo-options button[aria-pressed=true]{color:var(--brand);background:var(--brand-soft)}
.living-specs .spec-hit{border-top:1px solid var(--border);padding:14px 16px}
.living-specs .spec-hit div{margin-top:6px;color:var(--text-secondary)}
.living-specs .spec-tabs{display:flex;gap:24px;border-bottom:1px solid var(--border)}
.living-specs .spec-tabs button{padding:8px 2px 12px;color:var(--text-secondary);font-weight:600;border-bottom:2px solid transparent}
.living-specs .spec-stack{display:grid;gap:16px}
.living-specs .spec-tabs button[aria-selected=true]{color:var(--brand);border-color:currentColor}
.living-specs .spec-notice{background:var(--warn-bg);color:var(--warn-tx);padding:8px 14px;border:1px solid var(--warn-bd);border-radius:8px;text-align:left}
.living-specs button:disabled{cursor:not-allowed;opacity:.6}
.living-specs .dr-left summary{cursor:pointer;color:var(--brand);margin:6px 0}
.living-specs .dr-left pre{white-space:pre-wrap;overflow-wrap:anywhere}
@media(prefers-reduced-motion:reduce){.living-specs * {animation:none!important;transition:none!important}}
`;
