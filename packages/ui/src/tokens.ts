import { LIST_HEADER_CSS } from './list-page-header-styles.js';
import { PATTERN_CSS } from './patterns/pattern-styles.js';
import { LAYOUT_CSS } from './layout-styles.js';
import { PRIMITIVE_CSS } from './primitive-styles.js';
import { FASRUN_VARIABLES_CSS } from './token-source.js';
export { FASRUN_LIGHT_TOKENS, FASRUN_DARK_TOKENS, FASRUN_FONT_SANS, FASRUN_FONT_MONO } from './token-source.js';
import { FILTER_CSS } from './filter-styles.js';
import { ACTION_CSS, LINK_CSS, FORM_LABEL_CSS } from './action-styles.js';
import { SLIDER_CSS } from './slider-styles.js';
import { FEEDBACK_CSS } from './feedback-styles.js';
import { TIME_PICKER_CSS } from './time-picker-styles.js';
import { GUIDANCE_CSS } from './guidance-styles.js';
import { WIDGET_CSS } from './widget-styles.js';
import { STEPS_CSS } from './steps-styles.js';
import { AVATAR_CSS } from './avatar-styles.js';
import { TAG_CSS } from './tag-styles.js';
import { DATE_PICKER_CSS, DATE_GUARDS } from './date-picker-styles.js';
import { FASRUN_DIALOG_CSS } from './dialog-styles.js';
import { FASRUN_DRAWER_CSS } from './drawer-styles.js';
import { FORM_RULES, FORM_GUARDS } from './forms.js';
// Programmatic Fasrun design tokens (--fasrun-*) for light/dark themes and Keycloakify/portal reuse (SF-7 T001, D-1, R-platform-019).

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

// ListPageHeader also supports existing callers supplying a custom first slot.
const pageTab = (state = '') =>
  [
    '[data-fasrun-theme-root] [data-fasrun-page-tabs]',
    '.fr-list-head .fr-list-top > :first-child',
    '.fr-list-page .fr-list-filter-tabs',
  ]
    .map((strip) => strip + ' > button' + state)
    .join(',\n');
const pageTabStyles = `
.fr-tab-bar{display:flex;align-items:stretch;min-width:0;max-width:100%;overflow:auto;scrollbar-width:none;border-bottom:1px solid var(--fasrun-border-default)}
.fr-tab-bar>button{display:inline-flex;align-items:center;justify-content:center;gap:var(--fasrun-tab-gap);flex:none;min-height:var(--fasrun-tab-height);padding:0 10px;outline-offset:-3px;box-sizing:border-box}
.fr-tab-bar[data-variant=page]>button{min-height:var(--fasrun-tab-page-height)}
.fr-tab-bar[data-orientation=vertical]{flex-direction:column;border:0;gap:var(--fasrun-space-1)}
.fr-tab-bar[data-orientation=vertical]>button{justify-content:flex-start;min-height:var(--fasrun-tab-height)}
.fr-tab-bar[data-variant=pill]{border:0;gap:var(--fasrun-space-1)}
.fr-tab-bar[data-variant=pill]>button{min-height:var(--fasrun-tab-pill-height)}
.fr-tab-bar[data-variant] > button:disabled{cursor:not-allowed;color:var(--fasrun-color-text-muted)}
.fr-tab-bar[data-variant] > button:focus-visible{outline:2px solid var(--fasrun-border-focus)}

${pageTab()} {
  font: var(--fasrun-tab-font);
  color: var(--fasrun-tab-text);
  background: transparent;
  border: 0;
  border-radius: 0;
  box-shadow: none;
  white-space: nowrap;
  cursor: pointer;
  transition: color 0.15s;
}
${pageTab(':enabled:hover')},
${pageTab(':focus-visible')} {
  color: var(--fasrun-tab-active);
  background: transparent;
}
${pageTab(':is([aria-selected=true], [aria-pressed=true], [aria-current=page])')} {
  color: var(--fasrun-tab-active);
  box-shadow: inset 0 -3px currentColor;
}
.fr-tab-bar:is([data-variant=pill],[data-orientation=vertical]) > button:is([aria-selected=true],[aria-pressed=true],:enabled:hover){
 background:var(--fasrun-tab-active-bg);color:var(--fasrun-tab-pill-text);border-radius:var(--fasrun-radius-control);box-shadow:none
}
`;

/** Complete CSS stylesheet defining light & dark `--fasrun-*` variables and tabular-nums helper. */
export const FASRUN_TOKENS_CSS = /* @__PURE__ */ (() =>
  [
    '@layer fasrun.reset, fasrun.tokens, fasrun.ui, fasrun.patterns, fasrun.shell, fasrun.page, fasrun.overlays;',
    '@layer fasrun.tokens {',
    FASRUN_VARIABLES_CSS,
    '}',
    '@layer fasrun.ui {',
    `:root{--fasrun-ui-styles-loaded:1}
.fasrun-tabular-nums {font-variant-numeric: tabular-nums;}
.fasrun-mono {font-family:var(--fasrun-font-mono);font-variant-numeric: tabular-nums;}`,
    LAYOUT_CSS,

    `:where([data-fasrun-theme-root], .fr-backdrop) {
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    font-variant-numeric: tabular-nums;
  }
`,
    pageTabStyles,
    `
  .fr-config-skeleton{display:grid;width:100%;min-width:0;gap:16px;align-content:start;pointer-events:none}
  .fr-config-skeleton .fr-sk-row{display:grid;grid-template-columns:25% 1fr;gap:20px;padding:12px 0;border-bottom:1px solid var(--fasrun-border-subtle)}
  .fr-config-skeleton .fr-sk-heading,.fr-config-skeleton .fr-sk-row>span{
    display:block;background:color-mix(in srgb,var(--fasrun-color-text-muted) 15%,var(--fasrun-bg-surface));
    height:12px;border-radius:var(--fasrun-radius);animation:fr-skeleton-pulse 1.6s ease-in-out infinite
  }
  .fr-config-skeleton .fr-sk-heading{width:min(45%,128px);height:20px;margin-block:4px 10px}
  .fr-config-skeleton .fr-sk-row:nth-child(even)>span:last-child{width:75%}
  .fr-config-skeleton[data-variant=form]{max-width:280px;gap:20px}
  .fr-config-skeleton[data-variant=form] .fr-sk-row{grid-template-columns:1fr;gap:10px;padding:0;border:none}
  .fr-config-skeleton[data-variant=form] .fr-sk-row>span:first-child{width:78px}
  .fr-config-skeleton[data-variant=form] .fr-sk-row>span:last-child{width:100%;height:var(--fasrun-control-height)}
  .fr-config-skeleton[data-variant=line]{display:inline-grid;width:min(100%,200px);vertical-align:middle}
  .fr-config-skeleton[data-variant=line] .fr-sk-row{padding:0;border:0;gap:8px}
  @keyframes fr-skeleton-pulse{50%{opacity:var(--fasrun-opacity-disabled)}}
  @media(prefers-reduced-motion:reduce){.fr-config-skeleton .fr-sk-heading,.fr-config-skeleton .fr-sk-row>span{animation:none}}
  `,
    GUIDANCE_CSS,
    AVATAR_CSS,
    STEPS_CSS,
    WIDGET_CSS,
    TAG_CSS,
    FORM_RULES,
    ACTION_CSS,
    FILTER_CSS,
    LINK_CSS,
    FORM_LABEL_CSS,
    DATE_PICKER_CSS,
    SLIDER_CSS,
    FEEDBACK_CSS,
    TIME_PICKER_CSS,
    `.fr-progress{position:fixed;top:var(--fasrun-topbar-h);height:2px;left:0;right:0;overflow:hidden;z-index:var(--fasrun-z-dropdown)}
.fr-progress span{display:block;height:100%;width:45%;background:linear-gradient(90deg,transparent,var(--fasrun-color-primary),transparent);animation:fr-flow 1s linear infinite}
@keyframes fr-flow{from{transform:translateX(-100%)}to{transform:translateX(240%)}}
button.fr-select[role=combobox]{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:space-between;gap:10px;min-width:0;max-width:100%;height:var(--fasrun-control-height);padding:0 12px;border-radius:var(--fasrun-control-radius,var(--fasrun-radius,3px));border:1px solid var(--fasrun-border-control);color:var(--fasrun-color-text-secondary);background:var(--fasrun-bg-surface);font:400 13px/1.5 var(--fasrun-font-sans);cursor:pointer;text-align:left}

nav.fr-table-pagination{display:flex;align-items:center;gap:12px;flex-wrap:wrap;font:400 12px/1.5 var(--fasrun-font-sans);font-variant-numeric:tabular-nums;color:var(--fasrun-color-text-muted);white-space:nowrap}
nav.fr-table-pagination button.fr-select[role=combobox],nav.fr-table-pagination button.pager-btn{display:inline-flex;align-items:center;box-sizing:border-box;height:var(--fasrun-control-height-sm);border-radius:var(--fasrun-radius,3px);background:var(--fasrun-bg-surface);color:var(--fasrun-color-text-secondary);font:inherit;cursor:pointer}
nav.fr-table-pagination button.fr-select[role=combobox]{width:100px;min-width:100px;padding:0 9px;gap:6px}
nav.fr-table-pagination .pager-btns{display:inline-flex;align-items:center;gap:6px}
nav.fr-table-pagination button.pager-btn{border:1px solid var(--fasrun-border-control);width:26px;justify-content:center;padding:0}
nav.fr-table-pagination button.pager-btn:disabled{opacity:var(--fasrun-opacity-disabled);cursor:not-allowed}
nav.fr-table-pagination button.pager-btn:hover:not(:disabled){border-color:var(--fasrun-border-hover);background:var(--fasrun-bg-subtle);color:var(--fasrun-color-text-primary)}
button.fr-select[hidden]{display:none}
button.fr-select[role=combobox]>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
button.fr-select[role=combobox]>svg{flex:none;color:var(--fasrun-color-text-muted)}
button.fr-select[aria-expanded=true]>svg{transform:rotate(180deg)}
button.fr-select[role=combobox]:disabled{cursor:not-allowed;opacity:var(--fasrun-opacity-disabled)}
span.fr-select-search:not([hidden]){display:inline-flex;align-items:center;box-sizing:border-box;position:relative;min-width:0;max-width:100%;height:var(--fasrun-control-height);color:var(--fasrun-color-text-primary);border:1px solid var(--fasrun-border-control);border-radius:var(--fasrun-radius);background:var(--fasrun-bg-surface);font:400 14px/1.5 var(--fasrun-font-sans)}
span.fr-select-search:focus-within{border-color:var(--fasrun-border-focus);box-shadow:var(--fasrun-focus-ring)}
span.fr-select-search>input[role=combobox]{width:100%;height:100%;box-sizing:border-box;border:0;outline:none;box-shadow:none;color:inherit;background:transparent;padding:0 30px 0 10px;font:inherit;min-width:0}
span.fr-select-search>svg{position:absolute;right:9px;pointer-events:none;color:var(--fasrun-color-text-muted)}
span.fr-select-search>input[aria-expanded=true]+svg{color:var(--fasrun-color-primary-hover);transform:rotate(180deg)}
button.fr-select[role=combobox]:enabled:hover,
span.fr-select-search:hover:has(>input:enabled){border-color:var(--fasrun-border-hover)}
span.fr-select-search:has(>input:disabled){background:var(--fasrun-bg-subtle);border-color:var(--fasrun-border-default);color:var(--fasrun-color-placeholder)}
span.fr-select-search>input:disabled{cursor:not-allowed}
span.fr-select-search>input::placeholder{color:var(--fasrun-color-placeholder);opacity:1}
span.fr-select-search>input:disabled::placeholder{opacity:var(--fasrun-opacity-disabled)}

span.fr-select-search>svg.fr-execution-spinner,button.fr-select[role=combobox]>svg.fr-execution-spinner{color:var(--fasrun-color-primary)}
span.fr-select-search:not(:has(>svg))>input[role=combobox]{padding-right:10px}
span.fr-select-search:has(.fr-select-clear)>input[role=combobox]{padding-right:54px}
span.fr-select-search:not(:has(>svg)):has(.fr-select-clear)>input[role=combobox]{padding-right:32px}
.fr-select-clear{display:grid;place-items:center;position:absolute;right:6px;top:50%;transform:translateY(-50%);width:22px;height:24px;border:0;background:transparent;cursor:pointer;padding:0}
.fr-select-search>svg~.fr-select-clear{right:29px}
.fr-select-clear svg{padding:1px;border-radius:50%;color:var(--fasrun-bg-surface);background:var(--fasrun-color-placeholder)}
.fr-select-clear:hover svg{background:var(--fasrun-color-text-secondary)}
span.fr-select-list[role=listbox]{position:fixed;inset:auto;margin:0;box-sizing:border-box;padding:10px 0;border:1px solid var(--fasrun-border-subtle);border-radius:var(--fasrun-radius);z-index:var(--fasrun-z-dropdown);background:var(--fasrun-bg-surface);color:var(--fasrun-color-text-primary);box-shadow:var(--fasrun-shadow-md);font:400 14px/1.5 var(--fasrun-font-sans);overflow:auto;overscroll-behavior:contain;text-align:left}
.fr-select-list [role=option]{display:flex;box-sizing:border-box;align-items:center;gap:6px;min-height:34px;padding:0 10px;cursor:pointer;overflow-wrap:anywhere}
.fr-select-list [role=option]:is([data-active=true]:not([aria-selected=true]),:hover){background:var(--fasrun-bg-hover)}
.fr-select-list [role=option][aria-selected=true]{color:var(--fasrun-color-primary)}
.fr-select-list [role=option][aria-disabled=true]{opacity:var(--fasrun-opacity-disabled);cursor:not-allowed}
.fr-select-list .fr-select-check{margin-left:auto;flex:none}
.fr-select-list:has([role=option]:hover) [role=option][data-active=true]:not(:hover){background:transparent}
.fr-select-grouped .fr-select-heading,.fr-select-grouped .fr-member-email{
  font-size:12px;color:var(--fasrun-color-text-muted);
}
.fr-select-grouped .fr-select-heading{display:block;line-height:24px;padding:0 10px;margin-bottom:5px;background:var(--fasrun-bg-canvas)}
.fr-select-grouped[role=listbox] [role=option]{white-space:nowrap}
.fr-select-grouped [role=option][aria-selected=true]{font-weight:600;background:var(--fasrun-color-primary-weak);color:var(--fasrun-color-primary-text)}
.fr-select-grouped :is(.fr-member-name,.fr-member-email){min-width:0;overflow:hidden;text-overflow:ellipsis}
.fr-select-grouped .fr-member-name{flex-shrink:0;max-width:55%}

.fr-banner{box-sizing:border-box;min-height:42px;display:flex;align-items:center;justify-content:space-between;flex:none;gap:12px;padding:8px 20px;font-size:var(--fasrun-font-size-xs);line-height:1.5;border-bottom:1px solid var(--fasrun-color-primary-border);background:var(--fasrun-color-primary-bg);color:var(--fasrun-color-primary-text);animation:fr-in 180ms var(--fr-panel-ease,var(--fasrun-ease))}
.fr-banner[data-tone=warning]{background:var(--fasrun-color-warning-bg);border-color:var(--fasrun-color-warning-border);color:var(--fasrun-color-warning-text)}
.fr-banner[data-tone=danger]{background:var(--fasrun-color-danger-bg);border-color:var(--fasrun-color-danger-border);color:var(--fasrun-color-danger-text)}
.fr-banner[data-tone=offline]{background:var(--fasrun-bg-dark);border-color:var(--fasrun-bg-dark-elevated);color:var(--fasrun-color-on-dark)}
.fr-banner-copy,.fr-banner-actions{display:flex;align-items:center;gap:9px;min-width:0}
.fr-banner-copy>svg,.fr-banner-copy>strong{flex:none}
.fr-banner-copy>strong{font-weight:600}
.fr-banner-copy>span{overflow-wrap:anywhere}
.fr-banner-actions{flex:none;gap:8px}
.fr-banner-actions button{display:inline-flex;align-items:center;justify-content:center;cursor:pointer;font:inherit;color:inherit;white-space:nowrap}
.fr-banner-actions button:not(.fr-banner-close){padding:3px 10px;font-size:12px;line-height:17px;font-weight:500;border-radius:var(--fasrun-radius,3px);border:1px solid var(--fasrun-border-strong);background:var(--fasrun-bg-surface)}
.fr-banner[data-tone=offline] .fr-banner-actions button:not(.fr-banner-close){background:var(--fasrun-color-primary-hover);color:var(--fasrun-color-primary-hover-text);border-color:transparent}
.fr-banner-close{padding:0;width:24px;height:24px;border:0;border-radius:var(--fasrun-radius,3px);background:transparent}
.fr-banner-actions button:hover{box-shadow:inset 0 0 0 24px color-mix(in srgb,currentColor 8%,transparent)}
@media(max-width:720px){.fr-banner{flex-wrap:wrap;padding:8px 12px;gap:6px}.fr-banner-copy{flex-wrap:wrap;gap:4px 9px;flex:1 1 200px}.fr-banner-copy>strong+span{flex-basis:100%}.fr-banner-actions{margin-left:auto}}
@media(prefers-reduced-motion:reduce){.fr-banner{animation:none}}

:where(.fr-backdrop[popover],.fr-toasts[popover]){border:0;background:transparent;color:inherit;margin:0;width:auto;height:auto;padding:0;overflow:visible}
.fr-toasts{position:fixed;inset:auto;top:calc(var(--fasrun-topbar-h) + 16px + env(safe-area-inset-top, 0px));left:50%;transform:translateX(-50%);width:max-content;max-width:100%;max-height:calc(100dvh - var(--fasrun-topbar-h) - 16px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));overflow:auto;padding:0 16px 20px;box-sizing:border-box;display:grid;justify-items:center;gap:8px;z-index:var(--fasrun-z-toast);pointer-events:none}
.fr-toast{pointer-events:auto;overflow-wrap:anywhere}
.fr-toast{--fr-toast-fill:var(--fasrun-color-primary);box-sizing:border-box;display:flex;align-items:flex-start;gap:10px;padding:10px 12px;max-width:min(540px,calc(100vw - 32px - env(safe-area-inset-right) - env(safe-area-inset-left)));color:var(--fasrun-color-text-inverse);background:var(--fr-toast-fill);border-radius:var(--fasrun-radius);box-shadow:0 8px 20px color-mix(in srgb,var(--fr-toast-fill) 24%,transparent);font-size:14px;line-height:20px}
.fr-toast[data-tone=success]{--fr-toast-fill:var(--fasrun-palette-green-fill)}
.fr-toast[data-tone=error]{--fr-toast-fill:var(--fasrun-color-danger)}
.fr-toast[data-tone=warning]{--fr-toast-fill:var(--fasrun-palette-orange-fill)}
.fr-toast>svg{flex:none;fill:currentColor;stroke:var(--fr-toast-fill)}
.fr-toast[data-tone=loading]>svg{animation:fr-spin .8s linear infinite;fill:none;stroke:currentColor}
.fr-toast-copy{min-width:0;white-space:pre-wrap;font-weight:500}
.fr-toast-copy small{display:block;font-size:12px;font-weight:400;margin-top:3px;line-height:18px}
.fr-toast button{display:inline-flex;align-items:center;min-height:20px;padding:0;flex:none;background:none;border:0;font:inherit;color:inherit;cursor:pointer;text-decoration:underline;text-underline-offset:3px}
.fr-toast button:focus-visible{outline:2px solid currentColor;outline-offset:2px}
@media(prefers-reduced-motion:no-preference){.fr-toast{animation:fr-in .2s}}
.fr-badge{display:inline-flex;box-sizing:border-box;align-items:center;justify-content:center;flex:none;min-width:16px;height:16px;padding-inline:4px;border-radius:999px;background:var(--fasrun-color-danger);color:var(--fasrun-color-text-inverse);font:400 12px/1 var(--fasrun-font-sans,sans-serif);font-variant-numeric:tabular-nums;vertical-align:middle;white-space:nowrap}
.fr-badge:not([data-color=gray]),.fr-ribbon>span:last-child{background:var(--fr-badge-fill);color:var(--fr-badge-ink)}
.fr-badge[data-size=lg]{min-width:20px;height:20px;padding-inline:6px}
.fr-badge[data-color=gray]{background:var(--fasrun-bg-disabled);color:var(--fasrun-color-text-secondary)}
.fr-badge[data-color=gray]:hover,:is(button,a):is(:hover,:focus-visible)>.fr-badge[data-color=gray]{background:var(--fasrun-bg-selected);color:var(--fasrun-color-primary)}
.fr-badge[data-color=gray][data-selected=true],:is(button,a)>.fr-badge[data-color=gray][data-selected=true]{background:var(--fasrun-color-primary);color:var(--fasrun-color-text-inverse)}
[data-fasrun-page-tabs] .fr-badge{margin-inline-start:6px}
.fr-loading{display:inline-flex;align-items:center;justify-content:center;gap:5px;vertical-align:middle;color:var(--fasrun-color-text-primary);font-size:14px;font-weight:400;line-height:20px}
.fr-loading[data-direction=vertical]{flex-direction:column;gap:8px;text-align:center}
.fr-loading:not([data-size="16"]){font-size:16px;font-weight:500;line-height:24px}
.fr-loading-indicator{flex:none;display:block;color:var(--fasrun-color-primary)}
@media(prefers-reduced-motion:no-preference){.fr-execution-spinner{animation:fr-spin .85s linear infinite}}
@keyframes fr-spin{to{transform:rotate(360deg)}}
@keyframes fr-deplete{to{transform:scaleX(0)}}
@keyframes fr-in{from{opacity:0;transform:translateY(-6px)}}
.fr-provider-heading{display:flex;gap:12px;align-items:flex-start;line-height:1.5}
.fr-provider-heading>div,.fr-drawer-heading:has(.fr-provider-heading){min-width:0}
.fr-provider-badges{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-bottom:3px}
.fr-provider-mode,.fr-provider-name{font-size:11px;font-weight:600;border-radius:var(--fasrun-radius,3px);padding:1px 7px;background:var(--fasrun-bg-subtle);color:var(--fasrun-color-text-secondary)}
.fr-provider-mode.create{background:var(--fasrun-color-primary-weak);color:var(--fasrun-color-primary-text)}
.fr-provider-mode.edit{background:var(--fasrun-color-warning-bg);color:var(--fasrun-color-warning-text)}
.fr-provider-name{font-size:var(--fasrun-font-size-2xs);border:1px solid var(--fasrun-color-primary-weak-hover);background:var(--fasrun-color-primary-weak);color:var(--fasrun-color-primary-text)}
.fr-provider-heading h2{font:var(--fasrun-type-section-title);margin:0;overflow-wrap:anywhere;max-height:3.9em;overflow:auto}
.fr-dialog :where(input:not([data-fr-input], .fr-input input)){background:var(--fasrun-bg-canvas);color:inherit;border:1px solid var(--fasrun-border-control)}
`,
    PRIMITIVE_CSS,
    '}',
    '@layer fasrun.patterns {',
    LIST_HEADER_CSS,
    PATTERN_CSS,
    '}',
    '@layer fasrun.overlays {',
    `
.fr-drawer,.fr-dialog{box-sizing:border-box;background:var(--fasrun-bg-surface);color:var(--fasrun-color-text-primary);box-shadow:var(--fasrun-shadow-lg);border-radius:var(--fasrun-radius,3px);overflow:hidden}
.fr-backdrop{position:fixed;inset:0;z-index:var(--fasrun-z-modal);display:grid;place-items:center}
.fr-backdrop[data-drawer=true]{z-index:var(--fasrun-z-drawer);justify-items:end}
.fr-drawer,.fr-dialog{display:flex;flex-direction:column;font-size:14px;outline:none}
.fr-overlay-content{overflow:auto;padding:16px 18px;flex:1;min-height:0}
`,
    FASRUN_DIALOG_CSS,
    FASRUN_DRAWER_CSS,
    FORM_GUARDS,
    DATE_GUARDS,
    `
    /* Retain scrolling, including keyboard and touch, without a gutter or visible thumb. */
    :is(.fr-drawer,.fr-dialog,[role=dialog][aria-modal=true]),
    :is(.fr-drawer,.fr-dialog,[role=dialog][aria-modal=true]) * {
      scrollbar-width: none;
      scrollbar-gutter: auto;
    }
    :is(.fr-drawer,.fr-dialog,[role=dialog][aria-modal=true])::-webkit-scrollbar,
    :is(.fr-drawer,.fr-dialog,[role=dialog][aria-modal=true]) *::-webkit-scrollbar {
      display: none;
      width: 0;
      height: 0;
    }
span.fr-select-search:has(>input[aria-invalid=true]),button.fr-select[aria-invalid=true]{border-color:var(--fasrun-color-danger)}
`,
    '}',
  ]
    .join('\n\n')
    .replace(/[ \t]+$/gm, ''))();

export function resolveThemeMode(preference: ThemePreference, systemPrefersDark = false): ResolvedTheme {
  if (preference === 'system') return systemPrefersDark ? 'dark' : 'light';
  return preference;
}
