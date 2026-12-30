export const proactiveStyles = `
.pw-page,.pw-form{display:flex;flex-direction:column;gap:16px;min-width:0;font-size:14px;color:var(--fasrun-color-text-primary)}
.pw-page h1{font:var(--fasrun-type-title);margin:0;line-height:30px}
.pw-page h2{font-size:16px;margin:4px 0 0}
.pw-line,.pw-tabs,.pw-segment{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.pw-segment{gap:0}
.pw-tabs{border-bottom:1px solid var(--fasrun-border-default);gap:16px}
.pw-tabs button,.pw-segment button{font:inherit;color:inherit;background:transparent;cursor:pointer}
.pw-segment button{border:1px solid var(--fasrun-border-default);height:30px;padding:0 16px;margin-left:-1px}
.pw-segment button:first-child{border-radius:3px 0 0 3px}
.pw-segment button:last-child{border-radius:0 3px 3px 0}
.pw-tabs button{padding:10px 4px;border:0;border-bottom:3px solid transparent}
.pw-page button[aria-pressed=true],.pw-page a{color:var(--fasrun-brand-600)}
.pw-page button[aria-pressed=true]{border-color:var(--fasrun-brand-500);position:relative}
.pw-segment button[aria-pressed=true],.pw-page tr[data-target=true]{background:var(--fasrun-brand-50)}
.pw-page button:disabled{opacity:.5;cursor:not-allowed}
.pw-page button:not(:disabled):hover,.pw-page tbody tr:hover{background-color:var(--fasrun-bg-hover)}
.pw-pair,.pw-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:16px}
.pw-metrics{grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:0}
.pw-metrics,.pw-box,.pw-scroll{border:1px solid var(--fasrun-border-default);border-radius:var(--fasrun-radius);background:var(--fasrun-bg-surface)}
.pw-metrics>div,.pw-box{padding:14px 16px}
.pw-box .pw-line strong{margin-right:4px}
.pw-box .pw-line>.btn:last-child{margin-left:auto}
.pw-page p,.pw-metrics span,.pw-page small{color:var(--fasrun-color-text-muted);font-size:13px;line-height:20px;margin:6px 0 0}
.pw-page small,.pw-metrics strong{display:block;font-size:12px;margin-top:4px}
.pw-metrics strong{font-size:20px;font-weight:500}
.pw-scroll{overflow:auto}
.pw-scroll>p{text-align:center;padding:30px}
.pw-scroll table{width:100%;border-collapse:collapse;font-size:13px;text-align:left}
.pw-scroll :is(th,td){padding:10px 12px;min-width:72px;overflow-wrap:anywhere}
.pw-scroll th{background:var(--fasrun-bg-canvas);white-space:nowrap;text-align:left}
.pw-scroll td{border-top:1px solid var(--fasrun-border-default)}
.pw-scroll .pw-line{flex-wrap:nowrap;white-space:nowrap;gap:6px}
.pw-page .pw-danger,.pw-page [data-full=true],.pw-form [role=alert],.pw-page [role=alert]{color:var(--fasrun-color-danger)}
.pw-badge{background:var(--fasrun-bg-canvas);border-radius:3px;padding:2px 8px}
.pw-badge[data-level=high]{color:var(--fasrun-color-success);background:var(--fasrun-color-success-bg)}
.pw-badge[data-level=medium]{color:var(--fasrun-brand-600);background:var(--fasrun-brand-50)}
.pw-form label{display:grid;gap:6px}
.pw-form :is(.field-input,.fr-select){width:100%}
.pw-recommend{display:flex;align-items:center;flex-wrap:wrap;gap:10px;background:var(--fasrun-brand-50);border-left:3px solid var(--fasrun-brand-500);padding:12px 16px;border-radius:var(--fasrun-radius);width:100%;box-sizing:border-box;line-height:22px}
.pw-recommend>div{flex:1 1 280px}
.pw-recommend strong{color:var(--fasrun-brand-600)}
.pw-triage{min-width:210px;max-width:380px;line-height:20px}
.pw-triage summary{cursor:pointer;color:var(--fasrun-brand-600);margin-top:4px}
.pw-triage ul{margin:4px 0;padding-left:18px}
.pw-duplicates{display:flex;flex-wrap:wrap;gap:6px;padding:6px 8px;margin-top:6px;border-left:3px solid var(--fasrun-color-danger);background:var(--fasrun-bg-canvas)}
.pw-duplicates strong{color:var(--fasrun-color-danger)}
.pw-labels{display:flex;flex-wrap:wrap;gap:4px}
.pw-guards,.pw-clause{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.pw-clause{grid-template-columns:minmax(0,1fr) 112px minmax(0,1fr) auto}
.pw-form label.pw-exclude{grid-template-columns:auto 1fr;align-items:start;overflow-wrap:anywhere}
.pw-form small{display:block;color:var(--fasrun-color-text-secondary);overflow-wrap:anywhere}
@media(max-width:600px){.pw-guards,.pw-clause{grid-template-columns:1fr 1fr}}
.pw-fields{display:grid;grid-template-columns:1fr 1fr auto;gap:8px}
.pw-page>.pw-line .fr-select{width:128px}
.pw-page>.pw-line .field-input{width:min(100%,300px)}
`;
