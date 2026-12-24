export const workCreateStyles = `
.fr-drawer[data-size=lg]:has(.wc-heading){width:min(820px,96vw);box-sizing:border-box;border-left:1px solid var(--fasrun-border-default);font-size:13.5px}
.fr-drawer>header:has(.wc-heading){background:var(--fasrun-bg-surface);height:auto;align-items:flex-start;padding:20px 24px 16px;gap:12px;border-color:var(--fasrun-border-default)}
.fr-drawer .wc-heading .wc-edit-label{display:inline-flex;padding:2px 8px;margin-bottom:6px;border:1px solid light-dark(#fed7aa,#9a3412);border-radius:6px;background:light-dark(#fff7ed,#431407);color:light-dark(#c2410c,#fdba74);font:500 11.5px/1.4 var(--fasrun-font-sans)}
.fr-drawer .wc-heading h2{overflow-wrap:anywhere;margin:0;font:700 20px/1.25 var(--fasrun-font-sans);letter-spacing:-.02em;color:var(--fasrun-color-text-primary)}
.fr-drawer .wc-heading p{font:400 13px/1.5 var(--fasrun-font-sans);margin:5px 0 0;color:var(--fasrun-color-text-muted)}
.fr-drawer .wc-form[data-fasrun-form]{
  container-type:inline-size;overflow-wrap:anywhere;
  & .fr-form-body{--fasrun-control-height:38px;--fasrun-control-radius:9px;--fasrun-control-font:13.5px;padding:18px 24px 28px;display:flex;flex-direction:column;gap:16px;background:var(--fasrun-bg-canvas)}
  & .fr-form-body{padding-right:0}
  & .step-card{width:calc(100cqi - 48px);max-width:100%;box-sizing:border-box}
  & .step-card{flex:none;min-width:0}
  & h3{margin:0}
  & button:not(:disabled){cursor:pointer}
  & .seg-tab:disabled{cursor:not-allowed;opacity:.6}
  & .seg-tab:disabled:has([data-logo]){opacity:1;color:var(--fasrun-color-text-muted)}
  & .seg-tab [data-logo]{flex:none}
  & .field-block{min-width:0}
  & :is(.field-input,button.fr-select[role=combobox]){min-width:0;width:100%;height:38px;border-radius:9px;font-size:13.5px;padding-inline:12px}
  & textarea.field-input{min-height:96px;height:auto}
  & .wc-reset{min-width:51px;background:none;border:none;color:var(--fasrun-color-text-secondary);box-shadow:none;padding:6px 12px}
  & .fr-form-footer{box-sizing:border-box;justify-content:space-between;padding:13px 24px;gap:14px}
  & .footer-summary{font-size:12px;color:var(--fasrun-color-text-muted);display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0}
  & .wc-pill{border:1px solid var(--fasrun-brand-100);font:500 12px/1.5 var(--fasrun-font-mono);color:var(--fasrun-brand-700);background:var(--fasrun-brand-50);border-radius:6px;padding:2px 7px}
  & :is(.step-summary,.wc-pill){overflow:hidden;max-width:100%;white-space:nowrap;text-overflow:ellipsis}
  & .footer-actions{display:flex;align-items:center;gap:8px;flex:none}
  & .footer-actions button{height:32px;font:500 12.5px/1 var(--fasrun-font-sans);border-radius:8px}
  & .footer-actions button[type=submit]{background:#2563eb;color:white;padding-inline:12px}
  & [role=alert]{color:var(--fasrun-color-text-primary);padding:8px 24px}
  & .mini-chip{line-height:14px}
  & .step-card:nth-child(-n+2) :is(.step-summary,.choice-card-head,.fr-select){font-family:var(--fasrun-font-mono)}
  & .choice-card{font:400 13.5px/normal var(--fasrun-font-sans)}
  & .choice-card-head{line-height:16px}
  & .knowledge-ref-btn:hover{text-decoration:underline}
    .step-card {
      background: var(--fasrun-bg-surface);
      border: 1px solid var(--fasrun-border-default);
      border-radius: 14px;
      padding: 18px 20px 20px;
      box-shadow: var(--fasrun-shadow-xs);
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .step-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--fasrun-border-subtle);
      flex-wrap: wrap;
    }
    .step-head-left { display: flex; align-items: center; gap: 10px; }
    .step-num {
      width: 24px; height: 24px; border-radius: 50%;
      background: var(--fasrun-brand-50); color: var(--fasrun-brand-500);
      font-size: 12.5px; font-weight: 700;
      display: inline-flex; align-items: center; justify-content: center;
      flex-shrink: 0;
    }
    .step-title { font-size: 14.5px; font-weight: 700; color: var(--fasrun-color-text-primary); }
    .step-hint { font-size: 13px; color: var(--fasrun-color-text-muted); }
    .step-summary { font-size: 12.5px; color: var(--fasrun-color-text-secondary); font-weight: 500; text-align: right; }


    .seg-bar {
      display: inline-flex;
      align-items: center;
      background: var(--fasrun-bg-subtle);
      border-radius: 10px;
      padding: 3px;
      gap: 2px;
      width: fit-content;
      max-width: 100%;
      flex-wrap: wrap;
    }
    .seg-tab {
      border: none;
      background: transparent;
      color: var(--fasrun-color-text-secondary);
      height: 32px;
      padding: 0 13px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 500;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      transition: background-color 0.14s, color 0.14s, box-shadow 0.14s;
    }
    .seg-tab:hover { color: var(--fasrun-color-text-primary); }
    .seg-tab.active {
      background: var(--fasrun-bg-surface);
      color: var(--fasrun-brand-500);
      font-weight: 600;
      box-shadow: var(--fasrun-shadow-xs);
    }
    .seg-tab.active.dark-text { color: var(--fasrun-color-text-primary); }


    .field-block { display: flex; flex-direction: column; gap: 6px; }
    .field-label { font-size: 12.5px; font-weight: 600; color: var(--fasrun-color-text-secondary); }
    .field-note { font-size: 12px; color: var(--fasrun-color-text-muted); margin: 0; }

    .two-col-fields {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
    }


    .search-field-wrap { position: relative; max-width: 440px; }
    .search-field-wrap svg {
      position: absolute; left: 12px; top: 50%; transform: translateY(-50%);
      color: var(--fasrun-color-text-muted); pointer-events: none;
    }
    .search-field-wrap #wc-source.field-input { padding-inline-start: 36px;line-height:normal; font-family: var(--fasrun-font-mono); }

    & .wc-origin:not(.chat) .field-input{font-family:var(--fasrun-font-mono)}
    & .search-field-wrap svg{color:var(--fasrun-color-text-subtle,#94a3b8)}
    & .ticket-match-bar .mini-chip{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:var(--fasrun-bg-canvas);font-family:var(--fasrun-font-mono)}
    & .ticket-match-bar .mini-chip:hover{border-color:var(--fasrun-brand-500);background:var(--fasrun-brand-50)}
    & .ticket-quick-chips{max-width:100%;margin-left:auto;justify-content:flex-end}
    .ticket-match-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      font-size: 12px;
      color: var(--fasrun-color-text-muted);
    }
    .ticket-quick-chips { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .mini-chip {
      border: 1px solid var(--fasrun-border-default);
      background: var(--fasrun-bg-subtle);
      color: var(--fasrun-color-text-secondary);
      border-radius: 6px;
      padding: 2px 8px;
      font-size: 11.5px;
      transition: border-color 0.12s, background-color 0.12s, color 0.12s;
    }
    .mini-chip:hover { border-color: var(--fasrun-brand-100); background: var(--fasrun-brand-50); color: var(--fasrun-brand-700); }


    .option-grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
    .option-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }

    .choice-card {
      position: relative;
      border: 1.5px solid var(--fasrun-border-default);
      border-radius: 11px;
      padding: 13px 14px;
      background: var(--fasrun-bg-surface);
      text-align: left;
      display: flex;
      flex-direction: column;
      gap: 6px;
      transition: border-color 0.15s, background-color 0.15s, box-shadow 0.15s;
    }
    .choice-card:hover:not(:disabled) {
      border-color: var(--fasrun-border-strong);
      background: var(--fasrun-bg-subtle);
    }
    .choice-card.selected {
      border-color: var(--fasrun-brand-500);
      background: color-mix(in srgb,var(--fasrun-brand-50) 65%,var(--fasrun-bg-surface));
      box-shadow: 0 0 0 1px rgba(37, 99, 235, 0.14);
    }
    .choice-card:disabled {
      background: var(--fasrun-bg-subtle);
      border-color: var(--fasrun-border-subtle);
      color: var(--fasrun-color-text-muted);
      cursor: not-allowed;
    }

    .choice-card-head {
      display: flex;
      align-items: center;
      gap: 7px;
      font-size: 13.5px;
      font-weight: 700;
      color: var(--fasrun-color-text-primary);
    }
    .choice-card.selected .choice-card-head svg { color: var(--fasrun-brand-500); }
    .choice-card:disabled .choice-card-head { color: var(--fasrun-color-text-muted); }
    .choice-card-head svg { color: var(--fasrun-color-text-secondary); flex-shrink: 0; }

    .choice-card-desc {
      font-size: 12px;
      color: var(--fasrun-color-text-muted);
      line-height: 1.55;
    }
    .choice-card:disabled .choice-card-desc { color: var(--fasrun-color-text-muted); }

    .policy-note {
      font-size: 12px;
      color: var(--fasrun-color-text-muted);
      margin: 0;
      padding: 2px 0 0;
    }


    .knowledge-ref-btn {
      border: none;
      background: transparent;
      padding: 0;
      color: var(--fasrun-brand-500);
      font-size: 12px;
      font-weight: 500;
    }
  & .wc-machine-label{display:flex;align-items:center;justify-content:space-between}
  & .wc-machine-label button{border:1px solid var(--fasrun-border-default);border-radius:6px;width:26px;height:26px;display:inline-grid;place-items:center;padding:0;margin-left:6px;background:var(--fasrun-bg-surface);color:var(--fasrun-color-text-secondary)}
  & .wc-machine-label button:disabled{opacity:.4}
  & .wc-machines{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x proximity;scroll-padding-inline:4px;overscroll-behavior-inline:contain;padding:4px;margin:-4px;scrollbar-width:thin}
  & .wc-machines .choice-card{flex:0 0 calc((100% - 24px)/3);min-width:0;box-sizing:border-box;scroll-snap-align:start}
  & .wc-machines .choice-card-head{max-width:100%;overflow-wrap:anywhere}
  & .wc-machines .choice-card:only-child{flex-basis:100%}
  @media(prefers-reduced-motion:no-preference){& .wc-machines{scroll-behavior:smooth}}
  @container(max-width:620px){& .wc-machines .choice-card{flex-basis:82%}}
  @media(max-width:720px){
   & .fr-form-body{padding:18px 14px 28px}
   & .fr-form-body{padding-right:0}
   & .step-card{width:calc(100cqi - 28px)}
   & .step-card{padding:14px}
   & .step-head-left{flex-wrap:wrap;gap:6px}
   & :is(.two-col-fields,.option-grid-3,.option-grid-2){grid-template-columns:minmax(0,1fr)}
   & .fr-form-footer{padding:13px 14px;flex-wrap:wrap;gap:14px;min-height:120.25px}
   & .footer-actions{max-width:100%;flex-wrap:wrap;gap:8px}
  }
  @media(prefers-reduced-motion:reduce){& button{transition:none}}
}
@media(max-width:720px){.fr-drawer>header:has(.wc-heading){padding:20px 14px 16px}}
`;
