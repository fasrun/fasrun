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
      --text-muted: #5C6D84;
      --text-disabled: #94A3B8;
      --strip-bg:#FFFDF6; --strip-border:#F6D58E; --drift-button-bg:#FFFDF7;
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
  display:flex;flex-direction:column;gap:14px;
  font:13.5px/1.5 var(--font-sans); color:var(--text-primary);overflow-wrap:anywhere;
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
.living-specs .dp-head-right { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.living-specs .df-pill {
      height: 25px; padding: 0 9px; border-radius: var(--r-pill); font-size: 11.5px; font-weight: 500;
      background: var(--bg-surface); border: 1px solid var(--border); color: var(--text-secondary);
      display: inline-flex; align-items: center; gap: 4px;
    }
.living-specs .df-pill:hover { border-color: var(--border-strong); color: var(--text-primary); }
.living-specs .df-pill.active { background: var(--brand-soft); border-color: var(--brand-border); color: var(--brand); font-weight: 600; }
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
.living-specs .spec-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.living-specs .spec-search {
      flex: 1; min-width: 220px; height: 34px; padding: 0 10px; border-radius: var(--r-sm);
      background: var(--bg-surface); border: 1px solid var(--border); box-shadow: var(--shadow-card);
      display: flex; align-items: center; gap: 7px; color: var(--text-disabled);
    }
.living-specs .spec-search input { border: none; outline: none; background: transparent; width: 100%; font-size: 12.5px; color: var(--text-primary); box-shadow: none; }
.living-specs .seg-density { display: inline-flex; padding: 2px; background: var(--bg-hover); border: 1px solid var(--border); border-radius: var(--r-sm); }
.living-specs .seg-d-btn { height: 26px; padding: 0 10px; border-radius: 5px; font-size: 12px; font-weight: 500; color: var(--text-muted); }
.living-specs .seg-d-btn.active { background: var(--bg-surface); color: var(--text-primary); font-weight: 600; box-shadow: var(--shadow-card); }
.living-specs .code-view {
      background: #0F172A; color: #E2E8F0; border-radius: var(--r-md); padding: 14px;
      font-family: var(--font-mono); font-size: 12px; line-height: 1.65; overflow-x: auto; white-space: pre;
    }
.living-specs .dr-right,.living-specs .sc-actions,.living-specs .drawer-tabs,.living-specs .tests {display:flex;flex-wrap:wrap;gap:6px;max-width:100%}
.living-specs .pill {max-width:100%;white-space:normal;overflow-wrap:anywhere}
.living-specs .spec-search {min-width:min(230px,100%)}
.living-specs .empty {padding:44px 12px;text-align:center;color:var(--text-secondary)}
.living-specs .drawer-body > * {flex:none}
.living-specs .copy-status {position:fixed;bottom:52px;right:24px;background:var(--bg-dark);color:white;border-radius:8px;padding:8px 14px;z-index:10}
.living-specs .copy-status:empty {display:none}
[data-theme="dark"] .living-specs {
 --brand:var(--fasrun-brand-600);--brand-soft:var(--fasrun-brand-50);--brand-border:var(--fasrun-brand-100);
 --bg-canvas:var(--fasrun-bg-canvas);--bg-surface:var(--fasrun-bg-surface);--bg-subtle:var(--fasrun-bg-subtle);--bg-hover:var(--fasrun-bg-hover);
 --border:var(--fasrun-border-default);--border-strong:var(--fasrun-border-strong);--border-subtle:var(--fasrun-border-subtle);
 --text-primary:var(--fasrun-color-text-primary);--text-secondary:var(--fasrun-color-text-secondary);--text-muted:var(--fasrun-color-text-muted);
 --strip-bg:var(--warn-bg);--strip-border:var(--warn-bd);--drift-button-bg:var(--warn-bg);
 --warn-bg:var(--fasrun-color-warning-bg);--warn-bd:#78470e;--warn-tx:var(--fasrun-color-warning);
 --ok-bg:var(--fasrun-color-success-bg);--ok-bd:#145b46;--ok-tx:var(--fasrun-color-success);
 --info-bg:#162d4a;--info-bd:#265380;--info-tx:#93c5fd;
}
[data-theme="dark"] .living-specs .confirm-box {background:var(--bg-subtle)}
[data-theme="dark"] .living-specs .btn-primary {background:#1b56c6}
 .living-specs .repo-overview,.living-specs .repo-picker {background:var(--bg-surface);border:1px solid var(--border);border-radius:12px;box-shadow:var(--shadow-card);overflow:hidden}
.living-specs .repo-overview h2{font-size:14px;margin-right:auto}
.living-specs .repo-overview .spec-toolbar{padding:12px 16px}
.living-specs .repo-overview .fr-select{width:auto;min-width:130px;padding:0 12px;height:34px;border:1px solid var(--border);border-radius:8px;background:var(--bg-surface)}
.living-specs .repo-table{overflow:auto;max-height:max(300px,calc(100dvh - 360px));border-block:1px solid var(--border)}
.living-specs .repo-table table{width:100%;border-collapse:collapse;white-space:nowrap;text-align:left;font-variant-numeric:tabular-nums}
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
.living-specs button:disabled{cursor:not-allowed;opacity:.6}
@media(prefers-reduced-motion:reduce){.living-specs * {animation:none!important;transition:none!important}}
.living-specs {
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
}
.living-specs .page-head-block { display: flex; flex-direction: column; gap: 12px; }

.living-specs .page-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }
.living-specs .page-header-left { display: flex; align-items: center; gap: 13px; }
.living-specs .page-icon-badge {
      width: 40px;
      height: 40px;
      border-radius: 11px;
      background: var(--brand-50);
      border: 1px solid var(--brand-100);
      color: var(--brand-600);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
.living-specs .page-header .page-title { margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.25; }
.living-specs .page-subtitle { margin: 2px 0 0; font-size: 12.5px; color: var(--text-muted); }
.living-specs .page-header-right { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }

.living-specs .page-tabs-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      border-bottom: 1px solid var(--border-default);
      flex-wrap: wrap;
    }
.living-specs .page-tabs-nav { display: flex; align-items: center; gap: 4px; margin-bottom: -1px; }
.living-specs .page-tab-btn {
      position: relative;
      border: none;
      background: transparent;
      color: var(--text-muted);
      padding: 8px 14px 11px;
      font-size: 13.5px;
      font-weight: 500;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      border-bottom: 2px solid transparent;
      transition: color 0.15s, border-color 0.15s;
    }
.living-specs .page-tab-btn:hover { color: var(--text-primary); }
.living-specs .page-tab-btn.active { color: var(--brand-600); font-weight: 600; border-bottom-color: var(--brand-600); }
.living-specs .page-tab-count { font-size: 11.5px; font-weight: 600; padding: 0 7px; line-height: 1.65; border-radius: var(--radius-full); background: var(--bg-muted); color: var(--text-muted); }
.living-specs .page-tab-btn.active .page-tab-count { background: var(--brand-50); color: var(--brand-600); }

.living-specs .page-tabs-meta {
      font-size: 12px;
      color: var(--text-muted);
      padding-bottom: 8px;
      display: inline-flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
.living-specs .meta-divider { width: 1px; height: 12px; background: var(--border-strong); opacity: 0.7; }
.living-specs .inline-stat-btn {
      border: 1px solid transparent;
      background: transparent;
      padding: 2px 7px;
      margin: -2px -4px;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 500;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      transition: background-color 0.14s, border-color 0.14s;
    }
.living-specs .inline-stat-btn.ok { color: var(--green-700); }
.living-specs .inline-stat-btn.ok:hover { background: var(--green-50); border-color: var(--green-200); }
.living-specs .inline-stat-btn.err { color: var(--red-600); }
.living-specs .inline-stat-btn.err:hover { background: var(--red-50); border-color: var(--red-200); }

.living-specs .header-status-pill {
      height: 36px;
      padding: 0 13px;
      border-radius: 10px;
      border: 1px solid var(--border-default);
      background: var(--bg-surface);
      box-shadow: var(--shadow-xs);
      font-size: 12.5px;
      font-weight: 500;
      color: var(--text-primary);
      display: inline-flex;
      align-items: center;
      gap: 7px;
      transition: border-color 0.15s, background-color 0.15s;
    }
.living-specs .header-status-pill:hover { border-color: var(--border-strong); background: var(--bg-subtle); }
.living-specs .header-status-pill.has-warn { border-color: var(--amber-200); background: var(--drift-button-bg); }
.living-specs .header-status-pill .pill-ico { color: var(--warn-bar); display: inline-flex; }

.living-specs .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      height: 36px;
      padding: 0 15px;
      border-radius: 10px;
      border: 1px solid transparent;
      font-size: 13px;
      font-weight: 500;
      line-height: 1;
      white-space: nowrap;
      user-select: none;
      transition: background-color 0.15s, border-color 0.15s, color 0.15s;
    }
.living-specs .btn-sm { height: 30px; padding: 0 11px; font-size: 12.5px; border-radius: 8px; }
.living-specs .btn-xs { height: 26px; padding: 0 9px; font-size: 12px; border-radius: 7px; }
.living-specs .btn-icon { width: 30px; padding: 0; }

.living-specs .btn-primary { background: var(--brand-600); color: #fff; box-shadow: 0 1px 2px rgba(37, 99, 235, 0.25); }
.living-specs .btn-primary:hover:not(:disabled) { background: var(--brand-700); }
.living-specs .btn-secondary { background: var(--bg-surface); color: var(--text-primary); border-color: var(--border-default); box-shadow: var(--shadow-xs); }
.living-specs .btn-secondary:hover:not(:disabled) { background: var(--bg-subtle); border-color: var(--border-strong); }
.living-specs .btn-ghost { background: transparent; color: var(--text-secondary); }
.living-specs .btn-ghost:hover:not(:disabled) { background: var(--bg-muted); color: var(--text-primary); }
.living-specs .btn-danger-soft { background: var(--bg-surface); color: var(--red-600); border-color: var(--red-200); }
.living-specs .btn-danger-soft:hover:not(:disabled) { background: var(--red-50); }
.living-specs .btn-danger { background: var(--red-600); color: #fff; }
.living-specs .btn-danger:hover:not(:disabled) { background: var(--red-700); }

.living-specs .pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 8px;
      border-radius: 6px;
      font-size: 11.5px;
      font-weight: 500;
      line-height: 1.45;
      white-space: nowrap;
    }
.living-specs .pill-neutral { background: var(--bg-muted); color: var(--text-secondary); border: 1px solid var(--border-default); }
.living-specs .pill-blue { background: var(--brand-50); color: var(--brand-700); border: 1px solid var(--brand-200); }
.living-specs .pill-green { background: var(--green-50); color: var(--green-700); border: 1px solid var(--green-200); }
.living-specs .pill-orange { background: var(--orange-50); color: var(--orange-700); border: 1px solid var(--orange-200); }
.living-specs .pill-amber { background: var(--amber-50); color: var(--amber-700); border: 1px solid var(--amber-200); }
.living-specs .pill-red { background: var(--red-50); color: var(--red-700); border: 1px solid var(--red-200); }

.living-specs .segmented {
      display: inline-flex;
      align-items: center;
      padding: 2px;
      border-radius: 9px;
      background: var(--bg-surface);
      border: 1px solid var(--border-default);
      box-shadow: var(--shadow-xs);
    }
.living-specs .segmented-btn {
      border: none;
      background: transparent;
      color: var(--text-secondary);
      height: 28px;
      padding: 0 11px;
      border-radius: 7px;
      font-size: 12.5px;
      font-weight: 500;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      transition: background-color 0.14s, color 0.14s;
    }
.living-specs .segmented-btn:hover { color: var(--text-primary); }
.living-specs .segmented-btn.active { background: var(--brand-50); color: var(--brand-600); font-weight: 600; }

.living-specs .input, .living-specs .select, .living-specs .textarea {
      width: 100%;
      height: 34px;
      padding: 0 11px;
      border-radius: 9px;
      border: 1px solid var(--border-default);
      background: var(--bg-surface);
      color: var(--text-primary);
      font-size: 12.5px;
      outline: none;
      transition: border-color 0.15s, box-shadow 0.15s;
    }
.living-specs .input:hover, .living-specs .select:hover, .living-specs .textarea:hover { border-color: var(--border-strong); }
.living-specs .textarea { height: auto; min-height: 76px; padding: 9px 11px; resize: vertical; line-height: 1.55; }

.living-specs .drift-strip { background: var(--strip-bg); border: 1px solid var(--strip-border); border-radius: 14px; overflow: hidden; box-shadow: var(--shadow-xs); }
.living-specs .drift-strip-head { padding: 10px 16px; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.living-specs .drift-strip-title { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--amber-700); font-weight: 600; flex-wrap: wrap; }
.living-specs .drift-strip-note { font-weight: 400; color: var(--text-muted); font-size: 12px; }
.living-specs .drift-strip-body { border-top: 1px solid rgba(245, 158, 11, 0.22); padding: 10px 16px 12px; display: flex; flex-direction: column; gap: 8px; background: rgba(255, 255, 255, 0.65); }
.living-specs .drift-item-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 12px; border-radius: 10px; background: var(--bg-surface); border: 1px solid var(--warn-bd); flex-wrap: wrap; }
.living-specs .drift-item-left { display: flex; align-items: center; gap: 9px; flex: 1; min-width: min(100%,260px); flex-wrap: wrap; }
.living-specs .drift-item-msg { font-size: 12.5px; font-weight: 600; color: var(--amber-700); }
.living-specs .drift-item-meta { font-size: 11.5px; color: var(--text-muted); }
.living-specs .drift-item-actions { display: flex; align-items: center; gap: 7px; flex-shrink: 0; }

.living-specs .main-card {
      background: var(--bg-surface);
      border: 1px solid var(--border-default);
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow-xs);
      overflow: hidden;
      display: grid;
      grid-template-columns: 252px minmax(0, 1fr);
      min-height:0;flex:1;grid-template-rows:minmax(0,1fr);
    }

.living-specs .tree-pane { background: var(--bg-subtle); border-right: 1px solid var(--border-subtle); display: flex; flex-direction: column; }
.living-specs .tree-pane-head { padding: 15px 16px 12px; border-bottom: 1px solid var(--border-subtle); display: flex; align-items: center; justify-content: space-between; font-size: 12.5px; font-weight: 600; color: var(--text-secondary); }
.living-specs .tree-pane-body { padding: 10px 10px; flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; }
.living-specs .tree-summary {font-size:11.5px;font-weight:500;color:#5e7088}
[data-theme="dark"] .living-specs .tree-summary {color:#94a3b8}
.living-specs .tree-label{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.living-specs .repo-header-row:hover{background:var(--bg-muted);border-radius:8px}
.living-specs .repo-group,.living-specs .repo-total,.living-specs .repo-collapsed{flex-shrink:0}
.living-specs .cap-nav-right .tabular{font-size:12px;color:var(--text-muted)}
.living-specs .cap-nav-btn.active .tabular{color:inherit}
.living-specs .tree-trace{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;margin-top:6px}
.living-specs .repo-group { display: flex; flex-direction: column; gap: 2px; }
.living-specs .repo-header-row { padding: 4px 8px; display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 12px; font-weight: 700; color: var(--text-primary); }
.living-specs .repo-header-left { display: flex; align-items: center; gap: 6px; min-width: 0; }
.living-specs .repo-header-left svg { color: var(--text-muted); flex-shrink: 0; }
.living-specs .repo-total { font-size: 11px; color: var(--text-faint); font-weight: 500; }

.living-specs .cap-nav-btn { border: none; background: transparent; width: 100%; padding: 7px 9px 7px 30px; border-radius: 8px; display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 13px; color: var(--text-secondary); text-align: left; transition: background-color 0.12s, color 0.12s; }
.living-specs .cap-nav-btn:hover { background: var(--bg-muted); color: var(--text-primary); }
.living-specs .cap-nav-btn.active { background: var(--brand-50); color: var(--brand-700); font-weight: 600; }
.living-specs .cap-nav-left { display: flex; align-items: center; gap: 7px; min-width: 0; }
.living-specs .cap-nav-left svg { color: var(--text-faint); flex-shrink: 0; }
.living-specs .cap-nav-btn.active .cap-nav-left svg { color: var(--brand-600); }
.living-specs .cap-nav-right { display: flex; align-items: center; gap: 5px; flex-shrink: 0; }

.living-specs .tag-changing { font-size: 10.5px; font-weight: 600; padding: 0 5px; border-radius: 5px; background: var(--orange-50); color: var(--orange-700); border: 1px solid var(--orange-200); line-height: 1.55; }
.living-specs .dot-warn { width: 6px; height: 6px; border-radius: 50%; background: var(--red-500); display: inline-block; }
.living-specs .tree-pane-foot { padding: 11px 14px; border-top: 1px solid var(--border-subtle); font-size: 11.5px; color: var(--text-muted); line-height: 1.45; }


.living-specs .table-pane { display: flex; flex-direction: column; min-width: 0; background: var(--bg-surface); }
.living-specs .table-toolbar { padding: 14px 18px; border-bottom: 1px solid var(--border-subtle); display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.living-specs .filter-pill-bar { display: inline-flex; align-items: center; gap: 2px; padding: 3px; border-radius: 10px; background: var(--bg-subtle); border: 1px solid var(--border-subtle); }
.living-specs .filter-pill-btn { border: none; background: transparent; color: var(--text-secondary); height: 28px; padding: 0 11px; border-radius: 7px; font-size: 12.5px; font-weight: 500; display: inline-flex; align-items: center; gap: 6px; transition: background-color 0.15s, color 0.15s, box-shadow 0.15s; }
.living-specs .filter-pill-btn:hover { color: var(--text-primary); }
.living-specs .filter-pill-btn.active { background: var(--bg-surface); color: var(--text-primary); font-weight: 600; box-shadow: var(--shadow-xs); }
.living-specs .pill-cnt { font-size: 11px; padding: 0 6px; border-radius: 99px; background: var(--bg-muted); color: var(--text-muted); line-height: 1.6; }
.living-specs .filter-pill-btn.active .pill-cnt { background: var(--brand-50); color: var(--brand-600); font-weight: 600; }

.living-specs .toolbar-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.living-specs .search-wrap { position: relative; width: 245px; max-width: 100%; }
.living-specs .search-wrap svg { position: absolute; left: 10px; top: 50%; transform: translateY(-50%); pointer-events: none; }
.living-specs .search-wrap .input { height: 32px; padding-left: 31px; padding-right: 40px; border-radius: 9px; background: var(--bg-surface); }
.living-specs .search-wrap .kbd { position: absolute; right: 7px; top: 50%; transform: translateY(-50%); font-size: 10px; background: var(--bg-subtle); border: 1px solid var(--border-default); border-radius: 4px; padding: 0 4px; pointer-events: none; }
.living-specs .toolbar-select { width: auto; min-width: 116px; height: 32px; border-radius: 9px; padding: 0 10px; font-size: 12.5px; }

.living-specs .table-scroll { flex: 1; min-height:0; overflow:auto; overscroll-behavior:contain; }
.living-specs :is(.table-scroll,.tree-pane-body,.repo-table,.spec-results) { scrollbar-width:none; }
.living-specs :is(.table-scroll,.tree-pane-body,.repo-table,.spec-results)::-webkit-scrollbar { display:none; }
.living-specs .spec-table { width: 100%; border-collapse: collapse; min-width: 820px; }
.living-specs .spec-table thead th { text-align: left; padding: 11px 16px; font-size: 12px; font-weight: 500; color: var(--text-muted); background: var(--bg-subtle); border-bottom: 1px solid var(--border-subtle); white-space: nowrap; }
.living-specs .spec-table tbody tr { border-bottom: 1px solid var(--border-subtle); cursor: pointer; transition: background-color 0.12s; }
.living-specs .spec-table tbody tr:hover { background: var(--bg-subtle); }
.living-specs .spec-table tbody tr.selected { background: var(--brand-soft); }
.living-specs .spec-table tbody tr.has-issue { background: linear-gradient(90deg, color-mix(in srgb,var(--amber-50) 55%,var(--bg-surface)) 0%, var(--bg-surface) 24%); }
.living-specs .spec-table tbody tr.has-issue.selected { background: var(--brand-soft); }
.living-specs .spec-table tbody td { padding: 14px 16px; vertical-align: middle; }

.living-specs .req-cell { display: flex; align-items: flex-start; gap: 11px; }
.living-specs .req-icon-circle { width: 34px; height: 34px; border-radius: 10px; border: 1px solid var(--border-default); background: var(--bg-subtle); color: var(--text-secondary); display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; margin-top: 1px; }
.living-specs .req-icon-circle.fail { background: var(--red-50); border-color: var(--red-200); color: var(--red-600); }
.living-specs .req-icon-circle.warn { background: var(--amber-50); border-color: var(--amber-200); color: var(--amber-600); }
[data-theme="light"] .living-specs .req-icon-circle.warn {color:#d97706}
.living-specs .req-icon-circle.ok { background: var(--bg-subtle); border-color: var(--border-default); color: var(--brand-600); }
.living-specs .req-main-text { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.living-specs .req-line-1 { display:flex; align-items:center; gap:7px; min-width:0; }
.living-specs .req-main-text .tag-changing {align-self:flex-start; max-width:100%; overflow-wrap:anywhere; font-weight:500; padding:0 6px;}
.living-specs .req-line-1 .req-code {flex-shrink:0; max-width:65%;}
.living-specs .req-code,.living-specs .req-name,.living-specs .scene-sub-pill,.living-specs .delta-scenario {max-width:100%; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; text-align:left;}
.living-specs .scene-cell {max-width:100%;}
.living-specs .delta-scenario {font-size:11px;color:var(--text-muted);}
.living-specs .status-inline.ok{color:var(--green-700)}
.living-specs .status-inline.warn{color:var(--amber-600)}
.living-specs .status-inline.fail{color:var(--red-600)}
.living-specs .req-code { font-size: 13.5px; font-weight: 700; color: var(--text-primary); }
.living-specs .req-name { font-size: 13.5px; font-weight: 600; color: var(--text-primary); }
.living-specs .req-line-2 { font-size: 12px; color: var(--text-muted); display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }

.living-specs .cap-badge-cell { display: inline-flex; align-items: center; padding: 3px 9px; border-radius: 7px; background: var(--bg-subtle); border: 1px solid var(--border-default); font-size: 12px; color: var(--text-secondary); font-weight: 500; white-space: nowrap; }
.living-specs .scene-cell { display: flex; flex-direction: column; gap: 4px; align-items: flex-start; }
.living-specs .scene-main { font-size: 12.5px; font-weight: 500; color: var(--text-primary); }
.living-specs .scene-sub-pill { font-size: 11px; color: var(--text-muted); background: var(--bg-subtle); border: 1px solid var(--border-default); border-radius: 5px; padding: 1px 6px; }

.living-specs .status-inline { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 500; white-space: nowrap; }
.living-specs .st-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
.living-specs .st-dot.ok { background: var(--green-500); }
.living-specs .st-dot.warn { background: var(--amber-500); }
.living-specs .st-dot.fail { background: var(--red-500); }

.living-specs .delta-cell { display: flex; flex-direction: column; gap: 3px; align-items: flex-start; }
.living-specs .delta-fail-note { font-size: 11.5px; color: var(--red-600); font-weight: 600; display: inline-flex; align-items: center; gap: 4px; }
.living-specs .row-actions-cell { display: flex; align-items: center; justify-content: flex-end; gap: 10px; white-space: nowrap; }
.living-specs .text-action-btn { border: none; background: transparent; color: var(--text-secondary); font-size: 12.5px; font-weight: 500; padding: 4px 2px; display: inline-flex; align-items: center; gap: 4px; }
.living-specs .text-action-btn:hover { color: var(--brand-600); }

.living-specs .table-footer { padding: 12px 18px; border-top: 1px solid var(--border-subtle); display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 12px; color: var(--text-muted); flex-wrap: wrap; background: var(--bg-surface); }
.living-specs .spec-results{flex:1}
.living-specs .repo-header-row[aria-expanded=false] .repo-toggle{transform:rotate(-90deg)}
.living-specs .drift-strip>.drift-strip-body{max-height:min(310px,30dvh);overflow:auto;scrollbar-width:none;overscroll-behavior:contain}
.living-specs .drift-strip-title>button{white-space:nowrap}
.living-specs .drift-strip-title{flex:1;min-width:0}
.living-specs .drift-item-actions{flex-wrap:wrap;max-width:100%}
.living-specs .drift-strip-body::-webkit-scrollbar,.living-specs .drift-strip::-webkit-scrollbar{display:none}
.living-specs .drift-strip-head [aria-expanded=true] svg{transform:rotate(180deg)}
[data-theme="light"] .living-specs :is(.page-header-right,.page-tabs-bar,.tree-pane,.spec-table,.drawer){
 --brand-600:#2563EB;--brand-700:#1D4ED8;--brand-50:#EFF6FF;--green-50:#ecfdf5;--green-200:#a7f3d0;--green-500:#10B981;--green-700:#047857;--red-500:#EF4444;--red-700:#b91c1c;--amber-500:#f59e0b;--orange-50:#FFF7ED;--orange-200:#FED7AA;--orange-700:#C2410C;
}

.living-specs .changes-stack { display: flex; flex-direction: column; gap: 12px; }
.living-specs .change-card { background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-lg); box-shadow: var(--shadow-xs); padding: 16px 18px; display: flex; flex-direction: column; gap: 12px; }
.living-specs .drawer { position: fixed; top: 0; right: 0; bottom: 0; z-index: 65; width: min(var(--drawer-width), 100vw); background: var(--bg-surface); box-shadow: var(--shadow-drawer); border-left: 1px solid var(--border-default); display: flex; flex-direction: column; }

.living-specs .drawer-header { padding: 18px 22px 14px; border-bottom: 1px solid var(--border-default); display: flex; flex-direction: column; gap: 12px; flex-shrink: 0; }
.living-specs .drawer-header-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.living-specs .drawer-title { margin: 5px 0 0; font-size: 16.5px; font-weight: 700; line-height: 1.3; }
.living-specs .drawer-sub-row { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
.living-specs .drawer-tabs { display: flex; align-items: center; gap: 2px; margin-bottom: -15px; overflow-x: auto; }
.living-specs .drawer-tab { position: relative; border: none; background: transparent; padding: 8px 12px 11px; font-size: 13px; font-weight: 500; color: var(--text-muted); display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.living-specs .drawer-tab:hover { color: var(--text-primary); }
.living-specs .drawer-tab.active { color: var(--brand-600); font-weight: 600; }
.living-specs .drawer-tab.active::after { content: ""; position: absolute; left: 10px; right: 10px; bottom: 0; height: 2px; border-radius: 2px 2px 0 0; background: var(--brand-600); }

.living-specs .drawer-body { flex: 1; overflow-y: auto; padding: 16px 22px 26px; background: var(--bg-subtle); display: flex; flex-direction: column; gap: 14px; }
.living-specs .drawer-footer { padding: 12px 22px; border-top: 1px solid var(--border-default); background: var(--bg-surface); display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-shrink: 0; }


.living-specs .fail-callout{background:color-mix(in srgb,var(--red-50) 55%,var(--bg-surface));border:1px solid var(--red-200);border-left:3.5px solid var(--red-500);border-radius:var(--radius-md);padding:13px 15px;display:flex;flex:none;flex-direction:column;gap:8px;overflow-wrap:anywhere}
.living-specs .fail-callout.warn-type{background:var(--amber-50);border-color:var(--amber-200);border-left-color:var(--amber-500)}
.living-specs .fail-callout-title{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;color:var(--red-700);font-size:13px}
.living-specs .fail-callout-title strong{display:inline-flex;align-items:center;gap:6px;font-weight:700}
.living-specs .fail-callout-title strong svg{flex:none}
.living-specs .warn-type .fail-callout-title{color:var(--amber-700)}
.living-specs .fail-source,.living-specs .fail-evidence{font-size:12px;color:var(--text-muted)}
.living-specs .fail-callout-desc{margin:0;font-size:12.5px;color:var(--text-primary);line-height:1.55}
.living-specs .fail-log-box{margin:0;background:#0f172a;color:#fca5a5;border-radius:8px;padding:9px 12px;font-family:var(--font-mono);font-size:11.5px;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere}
.living-specs .warn-type .fail-log-box{color:#fcd34d}
.living-specs .fail-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:2px}
.living-specs .fail-evidence[open]{width:100%}
.living-specs .fail-evidence summary{cursor:pointer}
.living-specs .fail-evidence[open] summary{margin-bottom:8px}
.living-specs .fail-evidence:not([open]){margin-left:auto}
.living-specs .d-card { background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 14px 16px; display: flex; flex-direction: column; gap: 11px; }
.living-specs .d-card-title { margin: 0; font-size: 13.5px; font-weight: 700; display: flex; align-items: center; gap: 7px; }


.living-specs .drawer-tab .pill {height:18px;padding:0 6px;font-size:11px}
.living-specs .drawer-sub-row .pill {max-width:100%;white-space:normal;overflow-wrap:anywhere}
.living-specs .drawer-header-top>div,.living-specs .drawer-footer>div {min-width:0;overflow-wrap:anywhere}
.living-specs .drawer-body {scrollbar-width:none;overscroll-behavior:contain;overflow-wrap:anywhere}
.living-specs .drawer-body::-webkit-scrollbar{display:none}
.living-specs .spec-description p{margin:0;font-size:13.5px;line-height:1.65;white-space:pre-wrap}
.living-specs .spec-origin{display:grid;gap:4px;padding:10px 12px;border:1px solid var(--border-subtle);border-radius:8px;background:var(--bg-subtle);color:var(--text-secondary);font-size:12px}
.living-specs .scene-tools,.living-specs .scenario-heading,.living-specs .sc-foot,.living-specs .tc-item-row{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
.living-specs .trace-caption,.living-specs .scene-tools{color:var(--text-muted);font-size:12px}
.living-specs .scene-tools{padding:0 2px}
.living-specs .scene-tools .btn{color:var(--brand-700)}
.living-specs .scenario-card{gap:9px;padding:13px 15px}
.living-specs .scenario-heading strong{font-size:13.5px}
.living-specs .scenario-card.missing {border-color:var(--amber-200)}
.living-specs .bdd-grid{display:grid;gap:6px}
.living-specs .trace-card{padding:14px 15px;gap:10px}
.living-specs .trace-card:focus{border-color:var(--brand-600)}
.living-specs .trace-card .bdd-grid{padding:9px 10px;background:var(--bg-subtle);border-radius:8px}
.living-specs .case-tags{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.living-specs .tc-pill,.living-specs .sc-foot>*,.living-specs .issue-notice strong{display:inline-flex;gap:5px;align-items:center}
.living-specs .tc-pill,.living-specs .tc-item-row{color:var(--green-700);background:var(--green-50);border:1px solid var(--green-200)}
.living-specs .tc-pill{border-radius:99px;font-size:11px;font-weight:600;padding:1px 8px;line-height:1.4}
.living-specs .tc-pill:hover{text-decoration:underline}
.living-specs .tc-pill.missing{color:var(--amber-700);border-color:var(--amber-200);background:var(--amber-50)}
.living-specs .tc-pill.unchecked {color:var(--text-secondary);border-color:var(--border-default);background:var(--bg-muted)}
.living-specs .tc-item-row{font-size:12.5px;padding:8px 11px;border-radius:8px;flex-wrap:nowrap;color:var(--text-primary)}
.living-specs .tc-item-row strong,.living-specs .sc-foot .ok,.living-specs .inspector-empty svg{color:var(--green-700)}
.living-specs .tc-item-row .trace-caption{font-size:11.5px;margin-top:2px;color:var(--text-secondary)}
.living-specs .tc-item-row .btn{flex:none;padding:0}
.living-specs .issue-notice,.living-specs .scenario-card.failed,.living-specs .tc-item-row.failed {background:var(--red-50);border-color:var(--red-200)}
.living-specs .tc-item-row.failed strong,.living-specs .sc-foot .fail,.living-specs .issue-notice strong{color:var(--red-700)}
.living-specs .sc-foot{border-top:1px solid var(--border-subtle);padding-top:8px;color:var(--text-secondary);font-size:12px}
.living-specs .inspector-empty{padding:32px 16px;text-align:center;color:var(--text-muted);align-items:center;font-size:13px}
.living-specs .inspector-empty strong{color:var(--text-primary);font-size:14px}
.living-specs .trace-summary{padding:11px 14px;background:var(--brand-50);color:var(--brand-700);border:1px solid var(--brand-200);border-radius:12px;font-size:12.5px}
.living-specs .trace-card .bind-tc-form{grid-template-columns:120px minmax(0,1fr) minmax(0,1fr) auto}
.living-specs .trace-card .bind-tc-form input{min-width:0;height:32px;font-size:12px}
.living-specs .trace-card .bind-tc-form .btn{height:32px}
@media(max-width:650px){.living-specs .trace-card .bind-tc-form{grid-template-columns:1fr}}

.living-specs .source-preview-bar {
      background: var(--bg-surface);
      border: 1px solid var(--border-default);
      border-radius: 13px;
      padding: 10px 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      box-shadow: var(--shadow-xs);
    }
.living-specs .source-path-wrap {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      color: var(--text-secondary);
      font-size: 13px;
      min-width: 0;
    }
.living-specs .source-path-wrap svg { color: var(--text-muted); flex-shrink: 0; }
.living-specs .source-bar-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

.living-specs .code-line { display: grid; grid-template-columns: 40px minmax(0, 1fr); padding: 1px 14px 1px 0; }
.living-specs .code-line:hover { background: rgba(255, 255, 255, 0.04); }
.living-specs .bind-tc-form {
      display: grid;
      grid-template-columns: 112px 1fr 1fr auto;
      gap: 7px;
      align-items: center;
      padding-top: 8px;
      border-top: 1px dashed var(--border-default);
    }
.living-specs .bdd-row { display: grid; grid-template-columns: 52px minmax(0, 1fr); gap: 8px; align-items: baseline; font-size: 12.5px; }
.living-specs .bdd-kw { font-family: var(--font-mono); font-size: 10.5px; font-weight: 700; color: var(--text-muted); background: var(--bg-muted); padding: 1px 5px; border-radius: 4px; text-align: center; }
.living-specs .bdd-kw.when { background: var(--brand-50); color: var(--brand-700); }
.living-specs .bdd-kw.then { background: var(--green-50); color: var(--green-700); }
.living-specs .form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.living-specs .form-field { display: flex; flex-direction: column; gap: 5px; }
.living-specs .form-field.full { grid-column: 1 / -1; }
.living-specs .form-label { font-size: 12px; font-weight: 600; color: var(--text-primary); }
.living-specs .req-star { color: var(--red-500); margin-left: 2px; }
.living-specs .bdd-edit-row {display:grid;grid-template-columns:52px minmax(0,1fr);gap:8px;align-items:center}
.living-specs .drawer-header .drawer-title[data-initial-focus]:focus {outline:none;box-shadow:none !important}
.living-specs #spec-editor .form-field {min-width:0}
.living-specs #spec-editor .fr-select {min-width:0;height:34px;font-weight:400;border-color:var(--border-default);border-radius:9px;color:var(--text-primary)}
.living-specs #spec-editor .mono {font-family:var(--font-mono)}
.living-specs #spec-editor .pill {max-width:100%;white-space:normal;overflow-wrap:anywhere}
.living-specs .sc-edit-card { background: var(--bg-subtle); border: 1px solid var(--border-default); border-radius: var(--radius-sm); padding: 12px; display: flex; flex-direction: column; gap: 8px; }
.fr-shell .fr-body > main:has(> .fr-content > .living-specs){overflow:hidden}
.fr-shell .fr-content:has(> .living-specs){height:100%;grid-template-rows:minmax(0,1fr)}
.fr-shell .fr-content .living-specs .page-header h1.page-title{font-size:20px!important}
.fr-content > .living-specs{min-height:0;height:100%;overflow:clip}
.living-specs .spec-stack,.living-specs .repo-overview {display:flex;flex-direction:column;flex:1;min-height:0}
.living-specs .spec-stack{gap:14px}
.living-specs .change-list,.living-specs .spec-results{overflow:auto;min-height:0}
.living-specs .change-list{align-content:start}
.living-specs .spec-results .spec-hit{display:block;text-align:left;width:100%}
.living-specs .repo-table{min-height:0;max-height:none;flex:1}
.living-specs .spec-table thead th,.living-specs .repo-table th{position:sticky;top:0;z-index:1;background:var(--bg-subtle)}
.living-specs .spec-stack>.drift-strip{flex:none;max-height:45%;overflow:auto;scrollbar-width:none}
.living-specs .tree-pane,.living-specs .table-pane,.living-specs .tree-pane-body{min-height:0}
.living-specs .table-footer,.living-specs .table-toolbar,.living-specs .tree-pane-head,.living-specs .tree-pane-foot{flex:none}
.living-specs .page-header-right .repo-switch>.btn{max-width:min(260px,45vw);overflow:hidden;white-space:nowrap}

.living-specs .spec-table {white-space:normal;table-layout:fixed}
.living-specs .spec-table th:last-child{text-align:right}
.living-specs .spec-table .row-actions-cell{flex-wrap:wrap}
.living-specs .spec-table td:last-child{padding-left:0}
.living-specs .cap-badge-cell {max-width:100%;white-space:normal;text-align:left}
.living-specs .req-line-2{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;width:100%}
.living-specs .sc-title-btn{text-align:left}
.living-specs .st-dot{background:var(--border-strong)}
.living-specs .repo-controls{gap:8px}
.living-specs .repo-controls .search-wrap .input:not(:placeholder-shown){padding-right:9px}
.living-specs .toolbar-right .search-wrap {width:245px}
.living-specs .toolbar-right .fr-select {height:32px;border:1px solid var(--border);border-radius:9px;padding-inline:10px;background:var(--bg-surface);font-size:12px;width:140px}
.living-specs .repo-controls .repo-switch>.btn{max-width:190px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.living-specs .spec-table .btn-outline,.living-specs .drawer .btn-outline{border:1px solid var(--border)}
.living-specs dialog{padding:0;max-height:100dvh;max-width:100vw;border:none;color:inherit;overscroll-behavior:contain}
.living-specs .drawer{margin:0 0 0 auto;height:100dvh}
.living-specs dialog:not([open]){display:none}
.living-specs .spec-modal::backdrop{background:rgba(15,23,42,.30);backdrop-filter:blur(2px)}
.living-specs .drawer-tabs,.living-specs .page-tabs-nav,.living-specs .filter-pill-bar{max-width:100%;overflow:auto;scrollbar-width:none}
.living-specs .page-tab-btn,.living-specs .drawer-tab,.living-specs .filter-pill-btn{flex-shrink:0}
.living-specs .drawer-body{min-height:0}
.living-specs .drawer-body p,.living-specs .code-view{white-space:pre-wrap;overflow-wrap:anywhere}
.living-specs .drawer-body .d-card,.living-specs .drawer-body .source-preview-bar{flex-shrink:0}
.living-specs .drawer-footer,.living-specs .drawer-header{flex-shrink:0}
.living-specs .drawer-footer .btn{height:30px;padding-inline:11px;font-size:12.5px}
.living-specs .fr-drawer-close{height:32px;width:32px;flex:none;border-radius:8px}
.living-specs .fr-drawer-close:is(:hover,:focus-visible){background:var(--bg-hover)}
.living-specs .spec-modal{margin:auto;width:min(480px,94vw);background:var(--bg-surface);border-radius:16px;padding:22px;box-shadow:var(--shadow-modal)}
.living-specs .spec-modal h2{font-size:16px}
.living-specs .spec-modal p{margin:12px 0}
.living-specs .change-list {display:grid;gap:12px}
.living-specs .change-card{text-align:left}
.living-specs .change-card:hover{border-color:var(--brand)}
.living-specs .textarea{font-family:inherit}
.living-specs .pulse-hl {outline:2px solid var(--brand);outline-offset:-2px;background:var(--brand-soft)}

.living-specs .drawer-header-top,.living-specs .drawer-footer,.living-specs .drift-item-row{flex-wrap:wrap}
.living-specs .drawer-header-top>div:first-child{flex:1}
.living-specs .spec-table tr:hover{background:var(--bg-hover)}
[data-theme="dark"] .living-specs{--danger-bg:#3c1a22;--danger-tx:#fda4af;--danger-bd:#873945}
[data-theme="dark"] .living-specs .drift-strip-body{background:var(--bg-subtle)}
.living-specs .drawer-header.drawer-header-top {flex-direction:row;align-items:flex-start;flex-wrap:nowrap}
.living-specs .page-header-right .repo-picker{right:0}
.living-specs .spec-table .btn-xs{white-space:nowrap}
@container specs (max-width:1250px){
 .living-specs .filter-pill-btn,.living-specs .seg-d-btn{padding-inline:5px}
 .living-specs .toolbar-right .search-wrap{width:174px}
 .living-specs .spec-table .btn-xs{padding-inline:5px}
 .living-specs .spec-table thead th:nth-child(5),.living-specs .spec-table tbody td:nth-child(5){padding-inline:8px}
 .living-specs .spec-table .row-actions-cell{gap:6px}
}
@container specs (max-width:1100px){
 .living-specs .main-card {grid-template-columns:minmax(0,1fr);grid-template-rows: auto minmax(0,1fr)}
 .living-specs .tree-pane {max-height: min(140px,18dvh);border-right:none;border-bottom:1px solid var(--border)}
 .living-specs .tree-pane .repo-collapsed,.living-specs .tree-pane-foot>div:first-child{display:none}
 .living-specs .tree-pane .tree-pane-foot{padding:3px 12px}
 .living-specs .tree-pane .tree-trace{margin:0}
 .living-specs .tree-pane-head{padding:7px 12px}
 .living-specs .tree-pane-body{flex:auto;padding:4px 10px}
 .living-specs .tree-pane .repo-group{display:flex;flex-direction:row;align-items:center;gap:6px;overflow-x:auto}
 .living-specs .tree-pane .repo-group>button{width:auto;flex:none;gap:10px}
 .living-specs .table-toolbar,.living-specs .table-footer{padding:8px 12px;gap:6px}
 .living-specs .page-tabs-bar,.living-specs .page-header{gap:6px}
 .living-specs .spec-stack{gap:8px}
}
@container specs (max-width:680px){
 .living-specs .page-subtitle,.living-specs .drift-strip-note{display:none}
 .living-specs .page-header-right{gap:6px}
 .living-specs .page-header-right .repo-switch>.btn{max-width:29vw}
 .living-specs .page-header-right .btn,.living-specs .header-status-pill{font-size:12px;padding-inline:7px}
 .living-specs .toolbar-right{width:100%;justify-content:space-between}
 .living-specs .toolbar-right .search-wrap{width:120px}
 .living-specs .toolbar-right .fr-select{width:120px}
 .living-specs .table-footer .pager-group{width:100%;justify-content:space-between}
 .living-specs .table-toolbar .repo-controls{flex:1}
 .living-specs .toolbar-right .repo-controls:has(.seg-density){flex-basis:100%}
 .living-specs .repo-controls .search-wrap{flex:1}
 .living-specs .page-tabs-meta{gap:5px}
 .living-specs .tree-pane-head{padding-block:4px}
 .living-specs .drift-strip-head{padding:6px 10px}
 .living-specs .tree-pane-body{padding:2px 6px}
 .living-specs .page-tabs-meta{white-space:nowrap;overflow-x:auto;flex-wrap:nowrap}
 .living-specs .repo-picker{max-width:82vw}
 .living-specs .repo-options{max-height:32dvh}
 .living-specs .page-header-right .repo-picker{right:auto;left:0}
 .living-specs .form-grid,.living-specs .bind-tc-form{grid-template-columns:1fr}
 .living-specs .toolbar-right,.living-specs .repo-controls,.living-specs .search-wrap{max-width:100%}
 .living-specs .drawer-header,.living-specs .drawer-body,.living-specs .drawer-footer{padding-inline:12px}
 .living-specs .drawer-footer .row-actions-cell{flex-wrap:wrap}

}
.living-specs .health-cards,.living-specs .claim-grid {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:12px;padding:16px;background:var(--bg-canvas)}
.living-specs .health-cards article,.living-specs .claim-grid>div{display:grid;gap:8px;padding:16px;background:var(--bg-surface);border:1px solid var(--border);border-radius:12px;box-shadow:var(--shadow-card);font-size:13px;color:var(--text-secondary)}
.living-specs .health-cards header,.living-specs .health-cards article>div{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.living-specs .health-cards header{justify-content:space-between;font-weight:600}
.living-specs .health-cards article>div{font-size:12px;color:var(--text-muted)}
.living-specs .health-cards .spec-meter progress{flex:1}
.living-specs .health-cards strong{font-size:23px;color:var(--text-primary);font-variant-numeric:tabular-nums}
.living-specs .health-cards article:last-child strong,.living-specs .warning{color:var(--warn-tx)}
.living-specs .spec-meter{display:flex;align-items:center;gap:6px;font-size:12px;font-variant-numeric:tabular-nums}
.living-specs .spec-meter progress{width:72px;height:7px;accent-color:var(--ok-bar);border:none;border-radius:8px;overflow:hidden}
.living-specs .spec-meter progress::-webkit-progress-bar{background:var(--border)}
.living-specs .spec-meter progress::-webkit-progress-value{background:var(--ok-bar)}
.living-specs .health-cards .spec-meter{flex-direction:row-reverse;justify-content:flex-end;flex-wrap:wrap}
.living-specs .muted,.living-specs .health-cards article>span{color:var(--text-muted)}
.living-specs .repo-overview:has(.health-cards){overflow:auto}
.living-specs .repo-overview:has(.health-cards) .repo-table{min-height:180px}
.living-specs .repo-overview .spec-toolbar,.living-specs .editor-tabs{justify-content:flex-start}
.living-specs .spec-archive{display:flex;flex-direction:column;gap:12px;overflow:auto;padding:12px;overflow-wrap:anywhere;min-height:0}
.living-specs .spec-archive>*{flex:none}
.living-specs .spec-archive input{max-width:320px}
.living-specs .spec-archive .fr-select{width:auto;min-width:130px}
.living-specs .spec-notice{background:var(--brand-soft);color:var(--brand);border-radius:8px;padding:10px 14px;font-size:12px}
.living-specs .spec-notice.warning{color:var(--warn-tx);background:var(--warn-bg)}
.living-specs .adr-row{border-top:1px solid var(--border);padding-top:12px;margin-top:12px;line-height:1.65}
.living-specs .spec-pipeline,.living-specs .spec-pipeline>div,.living-specs .spec-checks,.living-specs .dr-right{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px}
.living-specs .spec-pipeline a{margin-left:5px;color:var(--brand)}
.living-specs a.pill{text-decoration:none;width:fit-content}
.living-specs .editor-tabs,.living-specs .spec-checks{padding:10px 22px;border-top:1px solid var(--border);flex:none}
.living-specs .spec-checks{justify-content:space-between}
.living-specs .pass,.living-specs .delta-preview ins{color:var(--ok-tx)}
.living-specs .invalid,.living-specs .delta-preview del{color:var(--danger-tx)}
.living-specs .delta-preview{white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.7 monospace}
.living-specs .delta-preview ins,.living-specs .delta-preview del{display:block;padding:12px;text-decoration:none;background:var(--ok-bg)}
.living-specs .delta-preview del{background:var(--danger-bg)}
.living-specs #spec-editor[hidden]{display:none}
.living-specs .test-fields summary{font-size:12px;cursor:pointer;color:var(--text-secondary);padding:5px 0}
.living-specs .sc-edit-card>.locate-link{justify-self:end;align-self:flex-end}
.living-specs .bdd-group,.living-specs .confirm-box label{display:grid;gap:6px}
.living-specs .bdd-group .locate-link{justify-self:end}
.living-specs .bdd-edit-row{grid-template-columns:52px minmax(0,1fr) auto}
.living-specs .spec-modal{color:var(--text-primary);max-height:92dvh;overflow:auto;border:1px solid var(--border)}
.living-specs .spec-modal .form-field,.living-specs .spec-modal .row-actions-cell{margin:12px 0}
.living-specs .spec-modal fieldset{border:1px solid var(--border);padding:10px;border-radius:8px}
.living-specs .spec-modal fieldset label{display:flex;align-items:center;gap:6px;margin-block:5px}
.living-specs .spec-evidence{width:100%;min-width:0;overflow-wrap:anywhere;color:var(--text-secondary);line-height:1.65}
.living-specs .claim-grid{padding:0}
`;
