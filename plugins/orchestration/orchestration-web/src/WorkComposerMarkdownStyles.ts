const editorStyles = `
.composer-surface .wc-form[data-fasrun-form] .wc-step-body {
    .md-editor { min-width:0; max-width:100%; }
    .md-editor :where(button) { border:0; background:none; padding:0; font:inherit; color:inherit; }
    .md-editor :focus-visible:not(textarea) { outline:2px solid var(--accent); outline-offset:-2px; }
    .md-toolbar { color:var(--muted);font-size:11.5px; }
    .md-modes { display:flex;gap:2px;padding:2px;height:28px;border:1px solid var(--line);border-radius:8px;background:var(--fasrun-bg-canvas); }
    .md-modes button { padding:0 9px;font-weight:500;border-radius:5px; }
    .md-modes [aria-pressed=true] { font-weight:600;color:var(--fasrun-brand-600);background:var(--surface);box-shadow:var(--fasrun-shadow-xs); }
    .md-tools :is([data-fmt=ul],[data-fmt=ref]) { margin-left:10px;position:relative; }
    .md-tools :is([data-fmt=ul],[data-fmt=ref])::before { content:"";position:absolute;left:-6px;width:1px;height:14px;background:var(--line); }
    .md-editor {
      border: 1px solid var(--line);
      border-radius: 8px;
      background: var(--surface);
      overflow: hidden;
      display: flex;
      flex-direction: column;
      position: relative;
      transition: border-color 0.14s, box-shadow 0.14s;
    }
    .md-editor:focus-within {
      border-color: var(--accent);
      box-shadow: 0 0 0 3px var(--fasrun-brand-100);
    }
    .md-toolbar {
      padding: 6px 10px;
      background: var(--fasrun-bg-canvas);
      border-bottom: 1px solid var(--line);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .md-tools {
      display: flex;
      align-items: center;
      gap: 2px;
      flex-wrap: wrap;
    }
    .md-tool-btn {
      height: 26px;
      min-width: 26px;
      padding: 0 6px;
      border-radius: 6px;
      color: var(--muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      font-size: 11.5px;
      font-weight: 500;
      transition: background 0.12s, color 0.12s;
    }
    .md-tool-btn:hover { background: var(--tint); color: var(--fasrun-color-text-primary); }


    .md-body {
      display: grid;
      grid-template-columns: 1fr;
      min-height: 230px;
      max-height: 360px;
    }
    .md-body.mode-split {
      grid-template-columns: 1fr 1fr;
    }
    .md-source-wrap {
      position: relative;
      display: flex;
      flex-direction: column;
      min-width: 0;
      min-height: 230px;
      max-height: 360px;
    }
    .md-body.mode-split .md-source-wrap {
      border-right: 1px solid var(--line);
    }
    .md-textarea {
      width: 100%;
      flex: 1;
      border: none;
      outline: none;
      resize: none;
      padding: 12px 13px;
      background: transparent;
      color: var(--fasrun-color-text-primary);
      font-family: var(--fasrun-font-mono);
      font-size: 12.5px;
      line-height: 1.65;
      overflow-y: auto;
    }
    .md-textarea::placeholder { color: var(--muted); font-family: var(--fasrun-font-sans); }

    .md-preview {
      padding: 12px 14px;
      overflow-y: auto;
      min-width: 0;
      min-height: 230px;
      max-height: 360px;
      background: var(--surface);
      color: var(--fasrun-color-text-primary);
      font-size: 13px;
      line-height: 1.65;
      word-break: break-word;
    }
    .md-body.mode-split .md-preview { background: var(--fasrun-bg-canvas); }

`;

export const markdownTypography = `
    /* GFM Typography */
    .md-preview > *:first-child { margin-top: 0; }
    .md-preview > *:last-child { margin-bottom: 0; }
    .md-preview h1 { font-size: 16.5px; font-weight: 700; margin: 12px 0 6px; padding-bottom: 4px; border-bottom: 1px solid var(--line); }
    .md-preview h2 { font-size: 15px; font-weight: 700; margin: 12px 0 6px; }
    .md-preview h3 { font-size: 13.5px; font-weight: 700; margin: 10px 0 5px; color: var(--fasrun-color-text-primary); }
    .md-preview h4 { font-size: 12.5px; font-weight: 700; margin: 8px 0 4px; color: var(--muted); }
    .md-preview p { margin: 6px 0; }
    .md-preview strong { font-weight: 700; color: var(--fasrun-color-text-primary); }
    .md-preview em { font-style: italic; }
    .md-preview del { text-decoration: line-through; color: var(--muted); }
    .md-preview a { color: var(--accent); text-decoration: none; border-bottom: 1px solid var(--fasrun-brand-100); }
    .md-preview a:hover { border-bottom-color: var(--accent); }
    .md-preview hr { border: none; border-top: 1px solid var(--line); margin: 10px 0; }
    .md-preview blockquote {
      margin: 8px 0;
      padding: 6px 11px;
      border-left: 3px solid var(--accent);
      background: var(--fasrun-brand-50);
      border-radius: 0 6px 6px 0;
      color: var(--muted);
      font-size: 12.5px;
    }
    .md-preview code.md-inline-code {
      font-family: var(--fasrun-font-mono);
      font-size: 11.5px;
      padding: 1px 5px;
      border-radius: 4px;
      background: var(--tint);
      border: 1px solid var(--line);
      color: var(--accent);
    }
    .md-code-block {
      margin: 8px 0;
      border-radius: 6px;
      border: 1px solid var(--line);
      background: var(--fasrun-terminal-bg);
      color: var(--fasrun-terminal-fg);
      overflow: hidden;
    }
    [data-theme="dark"] & .md-code-block { background: var(--fasrun-terminal-bg); border-color: var(--fasrun-border-default); }
    .md-code-head {
      padding: 3px 10px;
      background: var(--fasrun-terminal-surface);
      border-bottom: 1px solid var(--fasrun-terminal-border);
      font-family: var(--fasrun-font-mono);
      font-size: 10.5px;
      color: var(--fasrun-terminal-muted);
      display: flex;
      justify-content: space-between;
    }
    .md-code-block pre {
      margin: 0;
      padding: 9px 11px;
      overflow-x: auto;
      font-family: var(--fasrun-font-mono);
      font-size: 11.5px;
      line-height: 1.55;
    }
    .md-preview ul, .md-preview ol { margin: 6px 0; padding-left: 20px; }
    .md-preview li { margin: 3px 0; }
    .md-task-list { list-style: none; padding-left: 2px !important; }
    .md-task-item {
      display: flex;
      align-items: flex-start;
      gap: 7px;
      padding: 2px 4px;
      border-radius: 4px;
      cursor: pointer;
    }
    .md-task-item:hover { background: var(--tint); }
    .md-task-item input[type="checkbox"] {
      margin-top: 3px;
      accent-color: var(--accent);
      width: 14px;
      height: 14px;
      cursor: pointer;
      flex-shrink: 0;
    }
    .md-task-item.checked .md-task-text { text-decoration: line-through; color: var(--muted); }

    .md-table-wrap { overflow-x: auto; margin: 8px 0; border: 1px solid var(--line); border-radius: 6px; }
    .md-preview table { width: 100%; border-collapse: collapse; font-size: 12px; }
    .md-preview th, .md-preview td { padding: 6px 9px; border-bottom: 1px solid var(--line); border-right: 1px solid var(--line); text-align: left; }
    .md-preview th:last-child, .md-preview td:last-child { border-right: none; }
    .md-preview tr:last-child td { border-bottom: none; }
    .md-preview th { background: var(--tint); font-weight: 600; color: var(--fasrun-color-text-primary); }

    .md-ref-badge {
      display: inline-flex;
      align-items: center;
      padding: 0 6px;
      margin: 0 1px;
      border-radius: 4px;
      font-size: 11.5px;
      font-weight: 600;
      background: var(--fasrun-brand-50);
      color: var(--accent);
      border: 1px solid var(--fasrun-brand-100);
      font-family: var(--fasrun-font-mono);
    }
`;

export const markdownStyles = `${editorStyles}${markdownTypography}
    .md-empty {
      height: 100%;
      min-height: 180px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      color: var(--muted);
      text-align: center;
      font-size: 12.5px;
    }
    .md-footer {
      padding: 6px 11px;
      background: var(--fasrun-bg-canvas);
      border-top: 1px solid var(--line);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 11.5px;
      color: var(--muted);
      flex-wrap: wrap;
    }
    .md-footer-stats { display: flex; align-items: center; gap: 10px; }
    .md-mention-popover {
      position: absolute;
      left: 12px;
      bottom: 38px;
      width: 270px;
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: 8px;
      box-shadow: var(--fasrun-shadow-md);
      padding: 4px;
      z-index: 60;
    }


    .md-source-wrap[hidden] { display:none; }
    .md-editor .md-textarea { min-height:0;height:auto;box-shadow:none;border-radius:0; }
    .md-preview,.md-task-text,.md-ref-badge { overflow-wrap:anywhere;min-width:0;max-width:100%; }
    .md-preview .md-task-item input[type=checkbox] { flex:none;width:14px;height:14px;min-height:0; }
    .md-toolbar,.md-empty,.md-footer,.md-textarea::placeholder { color:var(--wizard-hint,var(--fasrun-color-text-muted)); }
    .md-modes button:not([aria-pressed=true]),.md-tools button:not(:hover) {color:var(--wizard-secondary,var(--muted));}
    .md-footer button { margin-left:8px;padding:1px 6px;color:var(--fasrun-brand-600);font-weight:600; }
    .md-empty button { border:1px solid var(--line);border-radius:6px;padding:3px 8px;color:var(--fasrun-color-text-primary);background:var(--surface);font:600 11.5px/16px var(--composer-font); }
    .md-empty button:hover { background:var(--fasrun-bg-hover); }
    .md-footer-stats { font-variant-numeric:tabular-nums;min-height:19px; }
    .md-footer-stats [data-complete] { line-height:18.5px;padding:2px 6px;color:var(--accent);background:var(--tint);border-radius:6px; }
    .md-footer-stats [data-complete=true] { color:var(--fasrun-color-success,var(--accent)); }
    .md-mention-popover { max-height:175px; overflow:auto;max-width:calc(100% - 24px);font-size:12px; }
    .md-mention-popover :is(button,strong,span) { display:flex;justify-content:space-between;gap:6px;width:100%;padding:6px;text-align:left;overflow-wrap:anywhere; }
    .md-mention-popover small { flex:none;color:var(--muted); }
    .md-mention-popover button:hover { background:var(--tint); }
    .md-sr { position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%); }
    @media (max-width:480px) {
      .md-tools { gap:0; }
      .md-tools .md-tool-btn { min-width:24px;padding-inline:4px; }
      .md-tools :is([data-fmt=ul],[data-fmt=ref]) { margin-left:7px; }
      .md-tools :is([data-fmt=ul],[data-fmt=ref])::before { left:-4px; }
    }
    @media (max-width:780px) {
      .md-body.mode-split { grid-template-columns:minmax(0,1fr);max-height:none; }
      .md-body.mode-split .md-source-wrap { border-right:none;border-bottom:1px solid var(--line); }
    }
}
`;
