export const wizardStyles = `
.composer-surface:not(.composer-wizard) .wc-single-fields{display:contents}
.composer-surface.composer-wizard .wc-form[data-fasrun-form]{
 max-width:1208px;margin-inline:auto;
 padding-bottom:calc(96px - var(--fasrun-workspace-gap, 0px) + env(safe-area-inset-bottom, 0px));
 --flow-line:color-mix(in srgb,var(--blue) 20%,var(--soft));
 --ink:var(--fasrun-color-text-primary);--blue:var(--fasrun-brand-600);--soft:var(--fasrun-brand-50);
 --paper:var(--fasrun-bg-canvas);--success:var(--fasrun-color-success);
 & .wc-carried{background:var(--soft);color:var(--ink);padding:8px 12px;border-radius:8px;margin-bottom:10px;font-size:12px}
 & .wc-carried button{border:none;background:none;color:var(--blue);cursor:pointer}
 & .wc-node-warning{padding:10px;border-radius:8px;background:var(--fasrun-color-warning-bg);color:var(--ink);border-left:3px solid var(--fasrun-color-warning);font-size:13px;font-weight:600}
 & .wc-ref-filter{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
 & .wc-ref-filter input{max-width:340px;min-height:30px;height:30px;font-size:12px}
 & .wc-context-chips{max-height:156px;overflow:auto}
 & .wc-steps{
  & .step-card:nth-child(n+3) .field-block{gap:6px;min-width:0}
  & .field-label{color:var(--ink);font:600 12px/18px var(--composer-font)}
  & #wc-title{height:31px;min-height:31px;padding:6px 10px;font-size:13px;border-radius:8px}
  & #wc-title:not(:hover,:focus){border-color:var(--line)}
  & .wc-classification,& .wc-single-fields .two-col-fields,& .option-grid-2,& .wc-delivery-options{
    display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;align-items:start
  }
  & .wc-context-chips{display:flex;flex-wrap:wrap;gap:6px;color:var(--wizard-hint);font-size:11.5px}
  & .wc-context-chips button{border-radius:99px;border:1px solid var(--line);background:var(--surface);padding:4px 10px;color:var(--wizard-secondary);font:400 11.5px/16px var(--composer-font);max-width:100%;overflow-wrap:anywhere}
  & .wc-context-chips button:hover{border-color:var(--blue)}
  & .wc-context-chips button[aria-pressed=true]{border-color:var(--blue);color:var(--blue);font-weight:600;background:var(--soft)}
  & .wc-flow,& .wc-single-toggle,& .wc-single-fields,& .wc-delivery-policy{
    border-radius:8px;border:1px solid var(--line);background:var(--paper);padding:9px 11px;font-size:12px;min-width:0
  }
  & .wc-flow{background:var(--soft);border-color:var(--flow-line);display:grid;gap:8px;overflow-wrap:anywhere}
  & .wc-flow>div,& .wc-single-toggle{display:flex;justify-content:space-between;align-items:center;gap:8px}
  & .wc-flow>div{flex-wrap:wrap}
  & .wc-flow [role=status]{display:flex;gap:7px;flex-wrap:wrap;align-items:center}
  & .wc-flow small{padding:2px 7px;border-radius:6px;color:var(--blue);border:1px solid var(--flow-line);font:500 11px/16px var(--composer-font)}
  & .wc-flow a{display:inline-flex;gap:4px;align-items:center;padding:2px 6px;color:var(--blue);font:500 12px/16px var(--composer-font);text-decoration:none}
  & .wc-flow a:hover{text-decoration:underline}
  & :is(.wc-flow,.wc-single-fields) button.fr-select svg{color:inherit}
  & .wc-flow label.field-block{width:166px;max-width:100%;flex:0 1 166px}
  & .wc-flow .field-label,& .wc-single-fields label:has([role=combobox]) .field-label{display:none}
  & :is(.wc-flow,.wc-single-fields) button.fr-select[role=combobox]{height:33px;min-height:0;padding:0 1px 0 14px;font:400 13px/normal var(--composer-font);border-radius:8px;color:var(--ink)}
  & :is(.wc-flow,.wc-single-fields) button.fr-select:not(:hover,:focus){border-color:var(--line)}
  & .wc-flow button.fr-select[role=combobox]{height:26px;font-size:11.5px;padding-left:12px}
  & .wc-single-toggle{cursor:pointer;font-size:11.5px;color:var(--wizard-hint)}
  & .wc-single-toggle strong{display:block;font-size:12.5px;color:var(--ink)}
  & .wc-single-toggle input{appearance:none;flex:none;display:flex;padding:2px;width:34px;height:19px;border:0;border-radius:99px;background:var(--fasrun-border-strong);cursor:pointer;margin:0}
  & .wc-single-toggle input:checked{background:var(--blue);justify-content:flex-end}
  & .wc-single-toggle input::before{content:'';width:15px;height:15px;background:white;border-radius:50%}
  & .wc-single-fields{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;margin-top:-5px}
  & .wc-single-fields .policy-note{margin:0;font-size:11.5px}
  & .wc-delivery-options{grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}
  & .wc-delivery-options button,& .option-grid-2 button.choice-card{
    background:var(--surface);color:var(--wizard-secondary);border:1px solid var(--line);border-radius:8px;
    padding:10px 11px;text-align:left;min-height:61px;display:flex;flex-direction:column;align-items:flex-start;gap:4px;font:400 11.5px/1.5 var(--composer-font)
  }
  & :is(.wc-delivery-options,.option-grid-2) button:is(:hover,:disabled){background:var(--paper)}
  & :is(.wc-delivery-options,.option-grid-2) button:is([aria-pressed=true],.selected){border-color:var(--blue);box-shadow:0 0 0 1px var(--blue);background:var(--soft)}
  & .wc-delivery-options strong,& .option-grid-2 .choice-card-head{color:var(--ink);font:600 12.5px/18px var(--composer-font);display:flex;gap:4px;align-items:center}
  & .option-grid-2 .choice-card-head svg{width:14px;height:14px;color:inherit}
  & .option-grid-2 button.choice-card.selected:hover{background:var(--paper);border-color:var(--fasrun-border-strong)}
  & .option-grid-2 button.choice-card:focus:not(:focus-visible),& .wc-single-toggle input:focus:not(:focus-visible){outline:none}
  & .wc-single-toggle input:focus:not(:focus-visible){box-shadow:none}
  & .wc-single-fields .seg-bar{justify-self:start}
  & .option-grid-2 .choice-card-desc{font:inherit;color:inherit;margin:0}
  & .wc-delivery-policy{color:var(--wizard-secondary);margin-top:13px}
  & .wc-delivery-policy summary{cursor:pointer;display:grid;gap:3px;list-style:none}
  & .wc-delivery-policy summary::-webkit-details-marker{display:none}
  & .wc-delivery-policy label{margin-top:8px;display:flex;gap:8px;align-items:center}
  & .wc-delivery-policy input{width:80px}
  @media(max-width:720px){
    & .wc-classification,& .option-grid-2,& .wc-delivery-options,& .wc-single-fields .two-col-fields{grid-template-columns:minmax(0,1fr)}
    & .seg-bar{flex-wrap:wrap;max-width:100%}
  }
 }
 & .wc-summary{
  font:400 12px/1.5 var(--composer-font);
  & .wc-stats{font:600 11px/16.5px var(--composer-font);color:var(--wizard-hint);letter-spacing:.04em}
  & .wc-stats small{font:500 11px/16.5px var(--composer-font);border-radius:6px;border:1px solid var(--line);padding:2px 7px;color:var(--wizard-secondary);background:var(--paper);letter-spacing:0;max-width:55%}
  & section:first-child small{color:var(--blue);background:var(--soft)}
  & section:first-child .wc-stats small{border-color:var(--flow-line)}
  & li{font-weight:500;padding-left:23px}
  & li small{font:600 10.5px/14px var(--composer-font);padding:2px 6px;border-radius:4px}
  & li:first-child{font-weight:600}
  & li:last-child{height:18px;margin-top:5px}
  & li::before{border-color:var(--fasrun-border-strong);box-sizing:border-box;width:14px;height:14px}
  & li:not(:last-child)::after{top:21px;height:14px;left:6px}
  & ol[data-preview=true] li:first-child::before{box-shadow:0 0 0 3px var(--fasrun-brand-100);background:var(--soft)}
  & .wc-route{background:var(--paper);padding:9px 11px;color:var(--wizard-secondary);font-size:11.5px}
  & strong{color:var(--ink);font-size:12px;font-weight:600}
  & .wc-selected-node{display:flex;align-items:center;gap:6px;font:600 12px/18px var(--wizard-mono);margin-bottom:3px}
  & .wc-selected-node::before{content:'';width:7px;height:7px;border-radius:50%;background:var(--wizard-hint);flex:none}
  & .wc-selected-node[data-online=true]::before{background:var(--success)}
  & .wc-route-gates{display:grid;gap:4px;margin-top:8px;color:var(--wizard-secondary)}
  & .wc-route-gates span{padding:0;background:none;border:0;font:400 12px/18px var(--composer-font);color:inherit}
  & .wc-route-gates span::before{content:'✓';color:var(--success);font-weight:600;margin-right:7px}
  & .wc-budget-track{height:5px;margin:6px 0 4px;background:var(--tint);border-radius:5px;overflow:hidden}
  & .wc-budget-track span{display:block;height:100%;background:var(--blue);border-radius:inherit}
  & .wc-route .wc-stats{letter-spacing:0;font-weight:400}
  & .wc-credential{margin-top:3px}
  & .wc-route b{font-weight:600;color:var(--success)}
  & .wc-route b[data-alert=true]{color:var(--fasrun-color-warning)}
  & .wc-actions{padding:11px 14px;border-top:1px solid var(--line);background:var(--paper)}
  & .wc-actions button{height:34px;font-size:13px}
 }
}
`;
