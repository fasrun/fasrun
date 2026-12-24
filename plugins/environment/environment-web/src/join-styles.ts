export const joinStyles = `
.machines-page .k-drawer.join-drawer{
  --brand-50: #eff6ff;
  --brand-100: #dbeafe;
  --brand-200: #bfdbfe;
  --brand-500: #3b82f6;
  --brand-600: #2563eb;
  --brand-700: #1d4ed8;
  --success-50: #ecfdf5;
  --success-200: #a7f3d0;
  --success-600: #059669;
  --success-700: #047857;
  --warning-50: #fffbeb;
  --warning-200: #fde68a;
  --warning-700: #b45309;
  --bg-canvas: #f1f5f9;
  --bg-surface: #ffffff;
  --bg-subtle: #f8fafc;
  --bg-muted: #f1f5f9;
  --bg-code: #0f172a;
  --bg-code-header: #1e293b;
  --border-subtle: #e2e8f0;
  --border-default: #cbd5e1;
  --border-code: #334155;
  --text-primary: #0f172a;
  --text-secondary: #475569;
  --text-muted: #64748b;
  --text-code: #f8fafc;
  --text-code-muted: #94a3b8;
  --font-sans: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", Roboto, sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  --radius-sm: 6px;
  --radius-md: 10px;
  --radius-lg: 14px;
  --radius-full: 9999px;
  --shadow-sm: 0 1px 2px rgba(15, 23, 42, 0.05);
  --shadow-md: 0 6px 16px -4px rgba(15, 23, 42, 0.08), 0 2px 6px -2px rgba(15, 23, 42, 0.04);
  --shadow-drawer: -12px 0 36px rgba(15, 23, 42, 0.14);
  --shadow-modal: 0 20px 50px rgba(15, 23, 42, 0.22);
  --drawer-width: 640px;
  --transition: 180ms cubic-bezier(0.2, 0.8, 0.2, 1);
  width:min(var(--drawer-width),100vw);
  background:var(--bg-surface);
  border:none;
  font:14px/1.55 var(--font-sans);
  color:var(--text-primary);
  -webkit-font-smoothing:antialiased;
}
.machines-page .join-drawer :is(h2,h3,p){margin:0;padding:0}
.machines-page .join-drawer button:not(.btn){font-family:inherit;line-height:normal;margin:0}
.machines-page .join-drawer .code-box code{font:inherit;color:inherit;background:none;padding:0}
.machines-page .join-drawer .drawer-header{padding: 18px 24px 16px; border-bottom: 1px solid var(--border-subtle); background: var(--bg-surface); display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-shrink: 0;}
.machines-page .join-drawer .drawer-badges{display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 8px;}
.machines-page .join-drawer .badge{display: inline-flex; align-items: center; gap: 5px; padding: 2px 9px; border-radius: var(--radius-sm); font-size: 12px; font-weight: 500; line-height: 1.5;}
.machines-page .join-drawer .badge-brand{background: var(--brand-50); color: var(--brand-700); border: 1px solid var(--brand-100);}
.machines-page .join-drawer .badge-neutral{background: var(--bg-muted); color: var(--text-secondary); border: 1px solid var(--border-subtle); font-family: var(--font-mono); font-size: 11.5px;}
.machines-page .join-drawer .badge-success{background: var(--success-50); color: var(--success-700); border: 1px solid var(--success-200);}
.machines-page .join-drawer .badge-recommend{background: var(--brand-600); color: #fff; font-size: 11px; padding: 1px 7px; border-radius: var(--radius-full);}
.machines-page .join-drawer .drawer-title{font-size: 18px; font-weight: 600; color: var(--text-primary); letter-spacing: -0.015em; line-height: 1.3;}
.machines-page .join-drawer .drawer-subtitle{font-size: 13px; color: var(--text-muted); margin-top: 3px;}
.machines-page .join-drawer .icon-btn{width: 32px; height: 32px; border-radius: var(--radius-sm); border: 1px solid transparent; background: transparent; color: var(--text-muted); display: grid; place-items: center; cursor: pointer; transition: all var(--transition); flex-shrink: 0;}
.machines-page .join-drawer .icon-btn:hover{background: var(--bg-muted); color: var(--text-primary);}
.machines-page .join-drawer .drawer-body{flex: 1; overflow-y: auto; padding: 20px 24px 28px; background: var(--bg-subtle); display: flex; flex-direction: column; gap: 16px;}
.machines-page .join-drawer .config-bar{background: var(--bg-surface); border: 1px solid var(--border-subtle); border-radius: var(--radius-md); padding: 14px 16px; display: flex; align-items: center; justify-content: space-between; gap: 16px; box-shadow: var(--shadow-sm);}
.machines-page .join-drawer .config-bar-info{min-width: 0;}
.machines-page .join-drawer .config-bar-label{font-size: 13.5px; font-weight: 600; color: var(--text-primary); display: flex; align-items: center; gap: 6px;}
.machines-page .join-drawer .config-bar-desc{font-size: 12px; color: var(--text-muted); margin-top: 2px;}
.machines-page .join-drawer .select-wrap{position: relative; flex-shrink: 0;}
.machines-page .join-drawer .select-control{appearance: none; background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-sm); padding: 7px 34px 7px 12px; font-size: 13px; font-weight: 500; color: var(--text-primary); min-width: 168px; cursor: pointer; transition: border-color var(--transition), box-shadow var(--transition);}
.machines-page .join-drawer .select-control:hover{border-color: var(--brand-500);}
.machines-page .join-drawer .select-control:focus{outline: none; border-color: var(--brand-600); box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.14);}
.machines-page .join-drawer .section-eyebrow{font-size: 12px; font-weight: 600; color: var(--text-muted); letter-spacing: 0.02em; margin-bottom: 8px;}
.machines-page .join-drawer .method-tabs{display: grid; grid-template-columns: 1fr 1fr; gap: 10px;}
.machines-page .join-drawer .method-tab{text-align: left; background: var(--bg-surface); border: 1.5px solid var(--border-subtle); border-radius: var(--radius-md); padding: 12px 14px; cursor: pointer; transition: all var(--transition); display: flex; flex-direction: column; gap: 4px; position: relative;}
.machines-page .join-drawer .method-tab:hover{border-color: var(--border-default); background: #fcfdff;}
.machines-page .join-drawer .method-tab.is-active{border-color: var(--brand-600); background: var(--brand-50); box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.1);}
.machines-page .join-drawer .method-tab-top{display: flex; align-items: center; justify-content: space-between; gap: 8px;}
.machines-page .join-drawer .method-tab-title{display: flex; align-items: center; gap: 7px; font-size: 13.5px; font-weight: 600; color: var(--text-primary);}
.machines-page .join-drawer .method-tab.is-active .method-tab-title{color: var(--brand-700);}
.machines-page .join-drawer .method-tab-desc{font-size: 12px; color: var(--text-muted); line-height: 1.45;}
.machines-page .join-drawer .panel-card{background: var(--bg-surface); border: 1px solid var(--border-subtle); border-radius: var(--radius-lg); padding: 20px; box-shadow: var(--shadow-sm); display: flex; flex-direction: column; gap: 18px;}
.machines-page .join-drawer .panel-head{display: flex; align-items: flex-start; justify-content: space-between; gap: 12px;}
.machines-page .join-drawer .panel-head h3{font-size: 15px; font-weight: 600; color: var(--text-primary); line-height: 1.4;}
.machines-page .join-drawer .panel-head p{font-size: 13px; color: var(--text-secondary); margin-top: 4px;}
.machines-page .join-drawer .code-box{border-radius: var(--radius-md); overflow: hidden; background: var(--bg-code); border: 1px solid #1e293b; box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04);}
.machines-page .join-drawer .code-box-header{display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 12px 8px 14px; background: var(--bg-code-header); border-bottom: 1px solid rgba(148, 163, 184, 0.14);}
.machines-page .join-drawer .code-box-label{display: flex; align-items: center; gap: 7px; font-size: 12px; font-weight: 500; color: var(--text-code-muted);}
.machines-page .join-drawer .code-box-actions{display: flex; align-items: center; gap: 6px;}
.machines-page .join-drawer .code-action-btn{display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: var(--radius-sm); border: 1px solid rgba(148, 163, 184, 0.25); background: rgba(15, 23, 42, 0.45); color: #e2e8f0; font-size: 12px; font-weight: 500; cursor: pointer; transition: all var(--transition);}
.machines-page .join-drawer .code-action-btn:hover{background: rgba(51, 65, 85, 0.9); border-color: rgba(148, 163, 184, 0.45); color: #fff;}
.machines-page .join-drawer .code-action-btn.is-copied{background: rgba(5, 150, 105, 0.22); border-color: rgba(52, 211, 153, 0.5); color: #6ee7b7;}
.machines-page .join-drawer .code-box-body{padding: 14px 16px; color: var(--text-code); font-size: 13px; line-height: 1.65; overflow-x: auto;}
.machines-page .join-drawer .code-box-body.is-mono{font-family: var(--font-mono); white-space: pre; font-size: 12.5px;}
.machines-page .join-drawer .code-box-body.is-prompt{font-family: var(--font-sans); white-space: pre-wrap; word-break: break-word;}
.machines-page .join-drawer .prompt-highlight{display: inline; background: rgba(59, 130, 246, 0.24); color: #93c5fd; padding: 1px 5px; border-radius: 4px; font-weight: 500;}
.machines-page .join-drawer .cmd-prompt-sign{color: #64748b; user-select: none; margin-right: 8px;}
.machines-page .join-drawer .segment-group{display: inline-flex; background: var(--bg-muted); padding: 3px; border-radius: 8px; border: 1px solid var(--border-subtle); gap: 2px; flex-wrap: wrap;}
.machines-page .join-drawer .segment-btn{border: none; background: transparent; color: var(--text-secondary); padding: 5px 12px; border-radius: 6px; font-size: 12.5px; font-weight: 500; cursor: pointer; transition: all var(--transition);}
.machines-page .join-drawer .segment-btn:hover{color: var(--text-primary);}
.machines-page .join-drawer .segment-btn.is-active{background: var(--bg-surface); color: var(--brand-700); box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);}
.machines-page .join-drawer .stepper{display: flex; flex-direction: column; gap: 20px;}
.machines-page .join-drawer .step-item{display: grid; grid-template-columns: 26px 1fr; gap: 12px; position: relative;}
.machines-page .join-drawer .step-item:not(:last-child)::before{content: ""; position: absolute; left: 12px; top: 28px; bottom: -16px; width: 1.5px; background: var(--border-subtle);}
.machines-page .join-drawer .step-num{width: 26px; height: 26px; border-radius: 50%; background: var(--brand-50); border: 1.5px solid var(--brand-200); color: var(--brand-700); font-size: 12px; font-weight: 700; display: grid; place-items: center; position: relative; z-index: 1;}
.machines-page .join-drawer .step-num.is-done{background: var(--success-50); border-color: var(--success-200); color: var(--success-700);}
.machines-page .join-drawer .step-content{min-width: 0; display: flex; flex-direction: column; gap: 10px;}
.machines-page .join-drawer .step-header{display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;}
.machines-page .join-drawer .step-title{font-size: 14px; font-weight: 600; color: var(--text-primary);}
.machines-page .join-drawer .step-desc{font-size: 12.5px; color: var(--text-secondary); margin-top: -4px;}
.machines-page .join-drawer .token-panel{background: var(--bg-subtle); border: 1px dashed var(--border-default); border-radius: var(--radius-md); padding: 12px 14px; display: flex; flex-direction: column; gap: 10px;}
.machines-page .join-drawer .token-panel.has-token{background: #f8fbff; border-style: solid; border-color: var(--brand-200);}
.machines-page .join-drawer .token-top{display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;}
.machines-page .join-drawer .token-meta{display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--text-secondary);}
.machines-page .join-drawer .token-timer{font-family: var(--font-mono); font-size: 11.5px; color: var(--warning-700); background: var(--warning-50); border: 1px solid var(--warning-200); padding: 1px 7px; border-radius: var(--radius-full);}
.machines-page .join-drawer .token-value-row{display: flex; align-items: center; gap: 8px; background: var(--bg-surface); border: 1px solid var(--border-subtle); border-radius: var(--radius-sm); padding: 7px 10px;}
.machines-page .join-drawer .token-code{flex: 1; font-family: var(--font-mono); font-size: 12.5px; color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;}
.machines-page .join-drawer .callout-info{display: flex; align-items: flex-start; gap: 9px; padding: 10px 12px; border-radius: var(--radius-sm); background: var(--bg-subtle); border: 1px solid var(--border-subtle); font-size: 12px; color: var(--text-secondary); line-height: 1.5;}
.machines-page .join-drawer .callout-info svg{flex-shrink: 0; margin-top: 2px; color: var(--text-muted);}
.machines-page .join-drawer .callout-success{display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 14px; border-radius: var(--radius-md); background: var(--success-50); border: 1px solid var(--success-200); color: var(--success-700); font-size: 13px;}
.machines-page .join-drawer .join-body .btn{display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 36px; padding: 0 14px; border-radius: var(--radius-sm); font-size: 13px; font-weight: 500; cursor: pointer; border: 1px solid transparent; transition: all var(--transition); white-space: nowrap;}
.machines-page .join-drawer .join-body .btn-sm{height: 30px; padding: 0 10px; font-size: 12.5px;}
.machines-page .join-drawer .join-body .btn-primary{background: var(--brand-600); color: #fff; box-shadow: 0 1px 2px rgba(37, 99, 235, 0.25);}
.machines-page .join-drawer .join-body .btn-primary:hover{background: var(--brand-700);}
.machines-page .join-drawer .join-body .btn-secondary{background: var(--bg-surface); color: var(--text-primary); border-color: var(--border-default);}
.machines-page .join-drawer .join-body .btn-secondary:hover{background: var(--bg-subtle); border-color: #94a3b8;}
.machines-page .join-drawer .heartbeat-status{display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--text-muted);}
.machines-page .join-drawer .pulse-dot{width: 8px; height: 8px; border-radius: 50%; background: var(--success-600); position: relative;}
.machines-page .join-drawer .pulse-dot::after{content: ""; position: absolute; inset: -3px; border-radius: 50%; border: 1.5px solid var(--success-600); opacity: 0.5; animation: join-pulse 2s ease-out infinite;}
 @keyframes join-pulse {0% {transform: scale(0.8); opacity: 0.7;}
 100% {transform: scale(1.7); opacity: 0;}
}
.machines-page .join-drawer .spin{animation: join-spin 0.8s linear infinite;}
 @keyframes join-spin {to {transform: rotate(360deg);}
}
.machines-page .join-drawer .join-doc{width: min(560px, 100%); max-height: 82vh; background: var(--bg-surface); border-radius: var(--radius-lg); box-shadow: var(--shadow-modal); display: flex; flex-direction: column; overflow: hidden;}
.machines-page .join-drawer .modal-header{padding: 14px 18px; border-bottom: 1px solid var(--border-subtle); display: flex; align-items: center; justify-content: space-between;}
.machines-page .join-drawer .modal-body{padding: 16px 18px; overflow-y: auto; background: #0f172a; color: #e2e8f0; font-family: var(--font-mono); font-size: 12.5px; line-height: 1.65; white-space: pre-wrap;}
.machines-page .join-drawer .toast{position: fixed; top: 20px; left: 50%; transform: translate(-50%, -16px); background: #0f172a; color: #fff; padding: 9px 16px; border-radius: var(--radius-full); font-size: 13px; font-weight: 500; box-shadow: var(--shadow-md); z-index: 90; opacity: 0; pointer-events: none; display: flex; align-items: center; gap: 7px; transition: all 200ms ease;}
.machines-page .join-drawer .toast.is-show{opacity: 1; transform: translate(-50%, 0);}

.machines-page .join-drawer .join-doc{margin:auto;max-width:calc(100vw - 32px);color:var(--text-primary)}
.machines-page .join-drawer .modal-header{gap:8px;flex-wrap:wrap}
.machines-page .join-drawer .modal-header a{max-width:100%;overflow-wrap:anywhere;white-space:normal}
.machines-page .join-drawer .modal-body{overflow-wrap:anywhere}
.machines-page .join-drawer .drawer-header{font-size:14px;flex-direction:row}
.machines-page .join-drawer .drawer-body,.machines-page .join-drawer .code-box-body{scrollbar-width:none}
.machines-page .join-drawer .drawer-body::-webkit-scrollbar,.machines-page .join-drawer .code-box-body::-webkit-scrollbar{display:none}
.machines-page .join-drawer .code-action-btn{height:27px}
.machines-page .join-drawer .method-tab.is-active .method-tab-desc{color:#5d6e85}
[data-theme=dark] .machines-page .join-drawer .method-tab.is-active .method-tab-desc{color:var(--text-muted)}
.machines-page .join-drawer .heartbeat-status{line-height:1.55}
.machines-page .join-drawer .join-doc .modal-header strong{white-space:nowrap}
.machines-page .join-drawer .drawer-header>div{min-width:0;overflow-wrap:anywhere}
.machines-page .join-drawer .fr-drawer-close{border-radius:8px}
.machines-page .join-drawer .drawer-badges{flex-wrap:wrap}
.machines-page .join-drawer .drawer-badges .badge-neutral{white-space:normal;overflow-wrap:anywhere}
.machines-page .join-drawer .join-address{display:grid;gap:6px;font-size:12.5px}
.machines-page .join-drawer .select-wrap{min-width:0}
.machines-page .join-drawer .select-control.join-team{min-width:0;width:168px;height:32px;padding:0 10px 0 12px}
.machines-page .join-drawer .token-value-row:has([aria-pressed=true]) .token-code{overflow-wrap:anywhere;white-space:normal}
.machines-page .join-drawer .token-help{color:var(--text-muted)}
.machines-page .join-drawer .token-value-row .icon-btn{width:28px;height:28px;position:relative}
.machines-page .join-drawer .eye-slash{position:absolute;transform:rotate(45deg);width:17px;height:1.5px;background:currentColor}
.machines-page .join-drawer .code-box-actions{flex-shrink:0}
.machines-page .join-drawer .code-box-label svg,.machines-page .join-drawer .pulse-dot{flex:none}
.machines-page .join-drawer .step-desc,.machines-page .join-drawer .callout-info,.machines-page .join-drawer .callout-success{overflow-wrap:anywhere}
.machines-page .join-drawer .join-connect{min-width:0}
.machines-page .join-drawer .toast svg{color:#34d399}
.machines-page .join-drawer [role=alert]{color:var(--danger-tx);font-size:13px}
.machines-page .join-drawer .toast{max-width:calc(100vw - 32px);width:max-content;overflow-wrap:anywhere}
[data-theme=dark] .machines-page .k-drawer.join-drawer{
 --bg-surface:#182334;--bg-subtle:#111827;--bg-muted:#27364b;
 --border-subtle:#334155;--border-default:#526378;--text-primary:#f8fafc;--text-secondary:#e2e8f0;--text-muted:#b2c1d5;
 --brand-50:#172f56;--brand-100:#20406b;--brand-200:#3b6399;--brand-700:#a5c8ff;
 --warning-50:#48290d;--warning-200:#965924;--warning-700:#ffdc94;
 --success-50:#08372f;--success-200:#157959;--success-700:#80ebc5;
}
[data-theme=dark] .machines-page .join-drawer .token-panel.has-token{background:var(--brand-50)}
[data-theme=dark] .machines-page .join-drawer .join-body .btn-primary:hover:not(:disabled){background:#1d4ed8}
@media(max-width:600px){
 .machines-page .join-drawer .method-tabs{grid-template-columns:1fr}
 .machines-page .join-drawer .config-bar{flex-direction:column;align-items:stretch}
 .machines-page .join-drawer .select-control.join-team{width:100%}
 .machines-page .join-drawer :is(.code-box-header,.callout-success){flex-wrap:wrap}
 .machines-page .join-drawer .token-meta{min-width:0}
 .machines-page .join-drawer .token-meta svg{flex:none}
 .machines-page .join-drawer .token-value-row:has([aria-pressed=true]){flex-wrap:wrap}
 .machines-page .join-drawer .token-value-row:has([aria-pressed=true]) .token-code{flex-basis:100%}
 .machines-page .join-drawer .heartbeat-status{min-width:0}
 .machines-page .join-footer .k-row{margin-left:auto}
}
@media(prefers-reduced-motion:reduce){
 .machines-page .join-drawer *,.machines-page .join-drawer .pulse-dot::after{animation:none;transition:none}
}
`;
