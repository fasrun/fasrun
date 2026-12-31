import { FILTER_CSS } from './filter-styles.js';
import { ACTION_CSS, LINK_CSS, FORM_LABEL_CSS } from './action-styles.js';
import { SLIDER_CSS } from './slider-styles.js';
import { FEEDBACK_CSS } from './feedback-styles.js';
import { TIME_PICKER_CSS } from './time-picker-styles.js';
import { GUIDANCE_CSS } from './guidance-styles.js';
import { AVATAR_CSS } from './avatar-styles.js';
import { TAG_CSS } from './tag-styles.js';
import { DATE_PICKER_CSS } from './date-picker-styles.js';
import { FASRUN_DIALOG_CSS } from './dialog-styles.js';
import { FASRUN_DRAWER_CSS } from './drawer-styles.js';
import { FASRUN_FORM_CSS } from './forms.js';
// Programmatic Fasrun design tokens (--fasrun-*) for light/dark themes and Keycloakify/portal reuse (SF-7 T001, D-1, R-platform-019).

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export const FASRUN_FONT_SANS =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Helvetica, Arial, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif";

/** Monospace font stack with explicit Chinese fallback (1.6 编码阶段须知). */
export const FASRUN_FONT_MONO =
  "'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, Consolas, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', monospace";

// Shared workspace geometry (cpamp WorkspaceDrawer). Assistant and notifications own their widths.
const workspaceSizes = {
  '--fasrun-drawer-sm': 'clamp(480px, 42vw, 580px)',
  '--fasrun-drawer-md': 'clamp(540px, 46vw, 720px)',
  '--fasrun-drawer-lg': 'clamp(560px, 50vw, 780px)',
  '--fasrun-dialog-width': 'min(520px, calc(100vw - 48px))',
  '--fasrun-workspace-gap': '20px',
};
// Keep page and overlay typography consistent across both themes.
const typography = {
  '--fasrun-type-body': '400 14px/22px var(--fasrun-font-sans)',
  '--fasrun-type-label': '500 14px/22px var(--fasrun-font-sans)',
  '--fasrun-type-title': '500 18px/26px var(--fasrun-font-sans)',
};
const radii = {
  '--fasrun-radius': '3px',
  '--fasrun-radius-xs': '4px',
  '--fasrun-radius-sm': '6px',
  '--fasrun-radius-md': '8px',
  '--fasrun-radius-lg': '10px',
  '--fasrun-radius-full': '9999px',
};
export const FASRUN_LIGHT_TOKENS: Readonly<Record<string, string>> = {
  ...workspaceSizes,
  '--fasrun-brand-700': '#1546A6',
  '--fasrun-brand-600': '#1B56C6',
  '--fasrun-brand-500': '#2563EB',
  '--fasrun-brand-100': '#DBEAFE',
  '--fasrun-brand-50': '#EFF4FF',
  '--fasrun-bg-canvas': '#F8FAFC',
  '--fasrun-bg-surface': '#FFFFFF',
  '--fasrun-bg-subtle': '#F1F5F9',
  '--fasrun-bg-hover': '#F3F4F6',
  '--fasrun-border-subtle': '#EEF2F6',
  '--fasrun-border-default': '#E5E7EB',
  '--fasrun-border-strong': '#CBD5E1',
  '--fasrun-shadow-xs': '0 1px 2px rgba(15, 23, 42, 0.04)',
  '--fasrun-shadow-sm': '0 1px 3px rgba(15, 23, 42, 0.06), 0 1px 2px -1px rgba(15, 23, 42, 0.04)',
  '--fasrun-shadow-md':
    '0 0 0 1px rgba(15, 23, 42, 0.06), 0 10px 28px -6px rgba(15, 23, 42, 0.12), 0 4px 10px -2px rgba(15, 23, 42, 0.05)',
  '--fasrun-shadow-lg':
    '0 0 0 1px rgba(15, 23, 42, 0.08), 0 24px 48px -12px rgba(15, 23, 42, 0.22), 0 8px 16px -4px rgba(15, 23, 42, 0.08)',
  '--fasrun-topbar-h': '56px',
  '--fasrun-sidebar-w': '200px',
  '--fasrun-sidebar-w-collapsed': '54px',
  '--fasrun-statusbar-h': '32px',
  '--fasrun-ease': 'cubic-bezier(0.22, 1, 0.36, 1)',
  '--fasrun-color-bg': '#f8fafc',
  '--fasrun-color-surface': '#ffffff',
  '--fasrun-color-surface-elevated': '#f1f5f9',
  '--fasrun-color-border': '#cbd5e1',
  '--fasrun-color-text-primary': '#2d2d2e',
  '--fasrun-color-text-secondary': '#575859',
  '--fasrun-color-text-muted': '#68696b',
  '--fasrun-color-placeholder': '#94A3B8',
  '--fasrun-color-accent': '#1d4ed8',
  '--fasrun-color-accent-contrast': '#ffffff',
  '--fasrun-color-info': '#0369a1',
  '--fasrun-color-info-bg': '#e0f2fe',
  '--fasrun-color-success': '#15803d',
  '--fasrun-color-success-bg': '#dcfce7',
  '--fasrun-color-warning': '#b45309',
  '--fasrun-color-warning-bg': '#fef3c7',
  '--fasrun-color-danger': '#b91c1c',
  '--fasrun-color-danger-bg': '#fee2e2',
  '--fasrun-color-waiting': '#6d28d9',
  '--fasrun-color-waiting-bg': '#ede9fe',
  '--fasrun-color-needs-human': '#c2410c',
  '--fasrun-color-needs-human-bg': '#ffedd5',
  '--fasrun-color-cancelled': '#475569',
  '--fasrun-color-cancelled-bg': '#e2e8f0',
  '--fasrun-color-neutral': '#334155',
  '--fasrun-color-neutral-bg': '#f1f5f9',
  '--fasrun-space-1': '4px',
  '--fasrun-space-2': '8px',
  '--fasrun-space-3': '12px',
  '--fasrun-space-4': '16px',
  '--fasrun-space-5': '20px',
  '--fasrun-space-6': '24px',
  '--fasrun-space-8': '32px',
  ...radii,
  ...typography,
  '--fasrun-font-sans': FASRUN_FONT_SANS,
  '--fasrun-font-mono': FASRUN_FONT_MONO,
};

export const FASRUN_DARK_TOKENS: Readonly<Record<string, string>> = {
  ...workspaceSizes,
  '--fasrun-brand-700': '#BFDBFE',
  '--fasrun-brand-600': '#93C5FD',
  '--fasrun-brand-500': '#60A5FA',
  '--fasrun-brand-100': '#233F6A',
  '--fasrun-brand-50': '#172F51',
  '--fasrun-bg-canvas': '#101014',
  '--fasrun-bg-surface': '#18181c',
  '--fasrun-bg-subtle': '#1e1e23',
  '--fasrun-bg-hover': '#27272e',
  '--fasrun-border-subtle': '#25252b',
  '--fasrun-border-default': '#303037',
  '--fasrun-border-strong': '#62626d',
  '--fasrun-shadow-xs': '0 1px 2px rgba(0, 0, 0, 0.4)',
  '--fasrun-shadow-sm': '0 1px 3px rgba(0, 0, 0, 0.6), 0 1px 2px -1px rgba(0, 0, 0, 0.4)',
  '--fasrun-shadow-md':
    '0 0 0 1px rgba(0, 0, 0, 0.6), 0 10px 28px -6px rgba(0, 0, 0, 0.42), 0 4px 10px -2px rgba(0, 0, 0, 0.5)',
  '--fasrun-shadow-lg':
    '0 0 0 1px rgba(0, 0, 0, 0.8), 0 24px 48px -12px rgba(0, 0, 0, 0.52), 0 8px 16px -4px rgba(0, 0, 0, 0.8)',
  '--fasrun-topbar-h': '56px',
  '--fasrun-sidebar-w': '200px',
  '--fasrun-sidebar-w-collapsed': '54px',
  '--fasrun-statusbar-h': '32px',
  '--fasrun-ease': 'cubic-bezier(0.22, 1, 0.36, 1)',
  '--fasrun-color-bg': '#101014',
  '--fasrun-color-surface': '#18181c',
  '--fasrun-color-surface-elevated': '#1e1e23',
  '--fasrun-color-border': '#393940',
  '--fasrun-color-text-primary': '#f4f4f2',
  '--fasrun-color-text-secondary': '#c5c5cd',
  '--fasrun-color-text-muted': '#a1a1ad',
  '--fasrun-color-placeholder': '#a1a1ad',
  '--fasrun-color-accent': '#60a5fa',
  '--fasrun-color-accent-contrast': '#101014',
  '--fasrun-color-info': '#7dd3fc',
  '--fasrun-color-info-bg': '#152e43',
  '--fasrun-color-success': '#35d6a2',
  '--fasrun-color-success-bg': '#12352e',
  '--fasrun-color-warning': '#fcd34d',
  '--fasrun-color-warning-bg': '#382c18',
  '--fasrun-color-danger': '#fda4af',
  '--fasrun-color-danger-bg': '#441f29',
  '--fasrun-color-waiting': '#ddd6fe',
  '--fasrun-color-waiting-bg': '#302451',
  '--fasrun-color-needs-human': '#fdba74',
  '--fasrun-color-needs-human-bg': '#402a1e',
  '--fasrun-color-cancelled': '#c5c5cd',
  '--fasrun-color-cancelled-bg': '#2b2b32',
  '--fasrun-color-neutral': '#e4e4e9',
  '--fasrun-color-neutral-bg': '#29292f',
  '--fasrun-space-1': '4px',
  '--fasrun-space-2': '8px',
  '--fasrun-space-3': '12px',
  '--fasrun-space-4': '16px',
  '--fasrun-space-5': '20px',
  '--fasrun-space-6': '24px',
  '--fasrun-space-8': '32px',
  ...radii,
  ...typography,
  '--fasrun-font-sans': FASRUN_FONT_SANS,
  '--fasrun-font-mono': FASRUN_FONT_MONO,
};

function renderCssRule(selector: string, tokens: Readonly<Record<string, string>>): string {
  const decls = Object.entries(tokens)
    .map(([key, value]) => `  ${key}: ${value};`)
    .join('\n');
  return `${selector} {\n${decls}\n}`;
}

// Page-level navigation only. Toolbar toggles, vertical navigation and drawer tabs
// keep their own controls. ListPageHeader reserves its first slot for the tab strip.
const pageTab = (state = '') =>
  [
    '[data-fasrun-theme-root] [data-fasrun-page-tabs]',
    '.fr-list-head .fr-list-top > :first-child',
    '.fr-list-page .fr-list-filter-tabs',
  ]
    .map((strip) => strip + ' > button' + state)
    .join(',\n');
const pageTabStyles = `
${pageTab()} {
  font: var(--fasrun-type-body);
  color: var(--fasrun-color-text-secondary);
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
  color: var(--fasrun-color-accent);
  background: transparent;
}
${pageTab(':is([aria-selected=true], [aria-pressed=true], [aria-current=page])')} {
  color: var(--fasrun-color-accent);
  box-shadow: inset 0 -3px currentColor;
}
`;

/** Complete CSS stylesheet defining light & dark `--fasrun-*` variables and tabular-nums helper. */
export const FASRUN_TOKENS_CSS = [
  `@layer fasrun-overlays {
    /* Retain scrolling, including keyboard and touch, without a gutter or visible thumb. */
    :is(.fr-drawer,.fr-dialog,[role=dialog][aria-modal=true]),
    :is(.fr-drawer,.fr-dialog,[role=dialog][aria-modal=true]) * {
      scrollbar-width: none !important;
      scrollbar-gutter: auto !important;
    }
    :is(.fr-drawer,.fr-dialog,[role=dialog][aria-modal=true])::-webkit-scrollbar,
    :is(.fr-drawer,.fr-dialog,[role=dialog][aria-modal=true]) *::-webkit-scrollbar {
      display: none !important;
      width: 0 !important;
      height: 0 !important;
    }
  }`,
  `:where([data-fasrun-theme-root], .fr-backdrop) {
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    font-variant-numeric: tabular-nums;
  }
  :where(.config-center, .fr-dialog, .fr-drawer, [data-fasrun-form]) :where(h1,h2,h3,h4,h5,h6,th) {
    font-weight: 500;
  }`,
  pageTabStyles,
  `
  .fr-config-skeleton{display:grid;width:100%;min-width:0;gap:16px;align-content:start;pointer-events:none}
  .fr-config-skeleton .fr-sk-row{display:grid;grid-template-columns:25% 1fr;gap:20px;padding:12px 0;border-bottom:1px solid var(--fasrun-border-subtle)}
  .fr-config-skeleton .fr-sk-heading,.fr-config-skeleton .fr-sk-row>span{
    display:block;background:color-mix(in srgb,var(--fasrun-color-text-muted) 15%,var(--fasrun-bg-surface));
    height:12px;border-radius:var(--fasrun-radius);animation:fr-config-pulse 1.6s ease-in-out infinite
  }
  .fr-config-skeleton .fr-sk-heading{width:min(45%,128px);height:20px;margin-block:4px 10px}
  .fr-config-skeleton .fr-sk-row:nth-child(even)>span:last-child{width:75%}
  .fr-config-skeleton[data-variant=form]{max-width:280px;gap:20px}
  .fr-config-skeleton[data-variant=form] .fr-sk-row{grid-template-columns:1fr;gap:10px;padding:0;border:none}
  .fr-config-skeleton[data-variant=form] .fr-sk-row>span:first-child{width:78px}
  .fr-config-skeleton[data-variant=form] .fr-sk-row>span:last-child{width:100%;height:30px}
  .fr-config-skeleton[data-variant=line]{display:inline-grid;width:min(100%,200px);vertical-align:middle}
  .fr-config-skeleton[data-variant=line] .fr-sk-row{padding:0;border:0;gap:8px}
  @keyframes fr-config-pulse{50%{opacity:.5}}
  @media(prefers-reduced-motion:reduce){.fr-config-skeleton .fr-sk-heading,.fr-config-skeleton .fr-sk-row>span{animation:none}}
  `,
  FASRUN_DIALOG_CSS,
  FASRUN_DRAWER_CSS,
  GUIDANCE_CSS,
  AVATAR_CSS,
  TAG_CSS,
  FASRUN_FORM_CSS,
  ACTION_CSS,
  FILTER_CSS,
  LINK_CSS,
  FORM_LABEL_CSS,
  DATE_PICKER_CSS,
  SLIDER_CSS,
  FEEDBACK_CSS,
  TIME_PICKER_CSS,
  `.fr-progress{position:fixed;top:var(--fasrun-topbar-h);height:2px;left:0;right:0;overflow:hidden;z-index:1500}
.fr-progress span{display:block;height:100%;width:45%;background:linear-gradient(90deg,transparent,var(--fasrun-brand-500),transparent);animation:fr-flow 1s linear infinite}
@keyframes fr-flow{from{transform:translateX(-100%)}to{transform:translateX(240%)}}
button.fr-select[role=combobox]{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:space-between;gap:10px;min-width:0;max-width:100%;height:var(--fasrun-control-height,36px);padding:0 12px;border-radius:var(--fasrun-control-radius,var(--fasrun-radius,3px));border:1px solid var(--fasrun-border-strong);color:var(--fasrun-color-text-secondary);background:var(--fasrun-bg-surface);font:400 13px/1.5 var(--fasrun-font-sans);cursor:pointer;text-align:left}

nav.fr-table-pagination{display:flex;align-items:center;gap:12px;flex-wrap:wrap;font:400 12px/1.5 var(--fasrun-font-sans);font-variant-numeric:tabular-nums;color:var(--fasrun-color-text-muted);white-space:nowrap}
nav.fr-table-pagination button.fr-select[role=combobox],nav.fr-table-pagination button.pager-btn{display:inline-flex;align-items:center;box-sizing:border-box;height:26px;border:1px solid var(--fasrun-border-default);border-radius:var(--fasrun-radius,3px);background:var(--fasrun-bg-surface);color:var(--fasrun-color-text-secondary);font:inherit;cursor:pointer}
nav.fr-table-pagination button.fr-select[role=combobox]{width:100px;min-width:100px;padding:0 9px;gap:6px}
nav.fr-table-pagination .pager-btns{display:inline-flex;align-items:center;gap:6px}
nav.fr-table-pagination button.pager-btn{width:26px;justify-content:center;padding:0}
nav.fr-table-pagination button.pager-btn:disabled{opacity:.48;cursor:not-allowed}
nav.fr-table-pagination button.pager-btn:hover:not(:disabled){background:var(--fasrun-bg-subtle);color:var(--fasrun-color-text-primary)}
button.fr-select[hidden]{display:none}
button.fr-select[role=combobox]>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
button.fr-select[role=combobox]>svg{flex:none;color:var(--fasrun-color-text-muted)}
button.fr-select[aria-expanded=true]>svg{transform:rotate(180deg)}
button.fr-select[role=combobox]:disabled{cursor:not-allowed;opacity:.65}
span.fr-select-search:not([hidden]){display:inline-flex;align-items:center;box-sizing:border-box;position:relative;min-width:0;max-width:100%;height:var(--fasrun-control-height,32px);color:var(--fasrun-color-text-primary);border:1px solid var(--fasrun-border-strong);border-radius:var(--fasrun-radius);background:var(--fasrun-bg-surface);font:400 14px/1.5 var(--fasrun-font-sans)}
span.fr-select-search:focus-within{border-color:var(--fasrun-brand-500);box-shadow:0 0 0 2px var(--fasrun-brand-50)}
span.fr-select-search>input[role=combobox]{width:100%;height:100%;box-sizing:border-box;border:0;outline:none;box-shadow:none;color:inherit;background:transparent;padding:0 30px 0 10px;font:inherit;min-width:0}
span.fr-select-search>svg{position:absolute;right:9px;pointer-events:none;color:var(--fasrun-color-text-muted)}
span.fr-select-search>input[aria-expanded=true]+svg{color:var(--fasrun-brand-600);transform:rotate(180deg)}
span.fr-select-search:hover:has(>input:enabled){border-color:var(--fasrun-brand-500)}
span.fr-select-search:has(>input:disabled){background:var(--fasrun-bg-subtle);border-color:var(--fasrun-border-default);color:var(--fr-input-hint)}
span.fr-select-search>input:disabled{cursor:not-allowed}
span.fr-select-search>input::placeholder{color:var(--fr-input-hint);opacity:1}
span.fr-select-search>input:disabled::placeholder{opacity:.6}
span.fr-select-search:has(>input[aria-invalid=true]),button.fr-select[aria-invalid=true]{border-color:var(--fasrun-color-danger) !important}
span.fr-select-search>svg.fr-execution-spinner,button.fr-select[role=combobox]>svg.fr-execution-spinner{color:var(--fasrun-brand-500)}
span.fr-select-search:not(:has(>svg))>input[role=combobox]{padding-right:10px}
span.fr-select-search:has(.fr-select-clear)>input[role=combobox]{padding-right:54px}
span.fr-select-search:not(:has(>svg)):has(.fr-select-clear)>input[role=combobox]{padding-right:32px}
.fr-select-clear{display:grid;place-items:center;position:absolute;right:6px;top:50%;transform:translateY(-50%);width:22px;height:24px;border:0;background:transparent;cursor:pointer;padding:0}
.fr-select-search>svg~.fr-select-clear{right:29px}
.fr-select-clear svg{padding:1px;border-radius:50%;color:var(--fasrun-bg-surface);background:var(--fr-input-hint)}
.fr-select-clear:hover svg{background:var(--fasrun-color-text-secondary)}
span.fr-select-list[role=listbox]{position:fixed;inset:auto;margin:0;box-sizing:border-box;padding:10px 0;border:1px solid var(--fasrun-border-subtle);border-radius:var(--fasrun-radius);z-index:1500;background:var(--fasrun-bg-surface);color:var(--fasrun-color-text-primary);box-shadow:var(--fasrun-shadow-md);font:400 14px/1.5 var(--fasrun-font-sans);overflow:auto;overscroll-behavior:contain;text-align:left}
.fr-select-list [role=option]{display:flex;box-sizing:border-box;align-items:center;gap:6px;min-height:34px;padding:0 10px;cursor:pointer;overflow-wrap:anywhere}
.fr-select-list [role=option]:is([data-active=true]:not([aria-selected=true]),:hover){background:var(--fasrun-bg-hover)}
.fr-select-list [role=option][aria-selected=true]{color:var(--fasrun-brand-500)}
.fr-select-list [role=option][aria-disabled=true]{opacity:.6;cursor:not-allowed}
.fr-select-list .fr-select-check{margin-left:auto;flex:none}
.fr-select-list:has([role=option]:hover) [role=option][data-active=true]:not(:hover){background:transparent}
.fr-select-grouped .fr-select-heading,.fr-select-grouped .fr-member-email{
  font-size:12px;color:color-mix(in srgb,var(--fasrun-color-text-muted) 72%,var(--fasrun-bg-surface));
}
.fr-select-grouped .fr-select-heading{display:block;line-height:24px;padding:0 10px;margin-bottom:5px;background:var(--fasrun-bg-canvas)}
.fr-select-grouped[role=listbox] [role=option]{white-space:nowrap}
.fr-select-grouped [role=option][aria-selected=true]{font-weight:600;background:var(--fasrun-brand-50);color:var(--fasrun-brand-600)}
.fr-select-grouped :is(.fr-member-name,.fr-member-email){min-width:0;overflow:hidden;text-overflow:ellipsis}
.fr-select-grouped .fr-member-name{flex-shrink:0;max-width:55%}

.fr-banner{box-sizing:border-box;min-height:42px;display:flex;align-items:center;justify-content:space-between;flex:none;gap:12px;padding:8px 20px;font-size:12.5px;line-height:1.5;border-bottom:1px solid var(--info-border,#bfdbfe);background:#eff6ff;color:var(--fasrun-brand-700);animation:fr-in 180ms var(--ease,var(--fasrun-ease))}
.fr-banner[data-tone=warning]{background:var(--warning-soft,#fffbeb);border-color:var(--warning-border,#fde68a);color:#92400e}
.fr-banner[data-tone=danger]{background:var(--danger-soft,#fef2f2);border-color:var(--danger-border,#fecaca);color:#991b1b}
.fr-banner[data-tone=offline]{background:#0f172a;border-color:#1e293b;color:#f8fafc}
[data-theme=dark] .fr-banner[data-tone=info]{background:var(--fasrun-color-info-bg);color:var(--fasrun-color-info);border-color:var(--fasrun-color-border)}
[data-theme=dark] .fr-banner[data-tone=warning]{background:var(--fasrun-color-warning-bg);color:var(--fasrun-color-warning);border-color:var(--fasrun-color-border)}
[data-theme=dark] .fr-banner[data-tone=danger]{background:var(--fasrun-color-danger-bg);color:var(--fasrun-color-danger);border-color:var(--fasrun-color-border)}
.fr-banner-copy,.fr-banner-actions{display:flex;align-items:center;gap:9px;min-width:0}
.fr-banner-copy>svg,.fr-banner-copy>strong{flex:none}
.fr-banner-copy>strong{font-weight:600}
.fr-banner-copy>span{opacity:.92;overflow-wrap:anywhere}
.fr-banner-actions{flex:none;gap:8px}
.fr-banner-actions button{display:inline-flex;align-items:center;justify-content:center;cursor:pointer;font:inherit;color:inherit;white-space:nowrap}
.fr-banner-actions button:not(.fr-banner-close){padding:3px 10px;font-size:12px;line-height:17px;font-weight:500;border-radius:var(--fasrun-radius,3px);border:1px solid rgba(15,23,42,.12);background:rgba(255,255,255,.85)}
[data-theme=dark] .fr-banner-actions button:not(.fr-banner-close){background:var(--fasrun-color-surface);border-color:var(--fasrun-color-border)}
.fr-banner[data-tone=offline] .fr-banner-actions button:not(.fr-banner-close){background:var(--fasrun-brand-600);color:var(--fasrun-color-accent-contrast);border-color:transparent}
.fr-banner-close{padding:0;width:24px;height:24px;border:0;border-radius:var(--fasrun-radius,3px);background:transparent}
.fr-banner-actions button:hover{box-shadow:inset 0 0 0 24px rgba(15,23,42,.07)}
@media(max-width:720px){.fr-banner{flex-wrap:wrap;padding:8px 12px;gap:6px}.fr-banner-copy{flex-wrap:wrap;gap:4px 9px;flex:1 1 200px}.fr-banner-copy>strong+span{flex-basis:100%}.fr-banner-actions{margin-left:auto}}
@media(prefers-reduced-motion:reduce){.fr-banner{animation:none}}

.fr-toasts{position:fixed;top:calc(var(--fasrun-topbar-h) + 16px + env(safe-area-inset-top, 0px));left:50%;transform:translateX(-50%);width:max-content;max-width:100%;max-height:calc(100dvh - var(--fasrun-topbar-h) - 16px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));overflow:auto;padding:0 16px 20px;box-sizing:border-box;display:grid;justify-items:center;gap:8px;z-index:1600;pointer-events:none}
.fr-toast{pointer-events:auto;overflow-wrap:anywhere}
.fr-drawer,.fr-dialog{box-sizing:border-box;background:var(--fasrun-bg-surface);color:var(--fasrun-color-text-primary);box-shadow:var(--fasrun-shadow-lg);border-radius:var(--fasrun-radius,3px);overflow:hidden}
.fr-toast{--toast:#2175ff;box-sizing:border-box;display:flex;align-items:flex-start;gap:10px;padding:10px 12px;max-width:min(540px,calc(100vw - 32px - env(safe-area-inset-right) - env(safe-area-inset-left)));color:white;background:var(--toast);border-radius:3px;box-shadow:0 8px 20px color-mix(in srgb,var(--toast) 24%,transparent);font-size:14px;line-height:20px}
.fr-toast[data-tone=success]{--toast:#1ab37a}
.fr-toast[data-tone=error]{--toast:#f14b38}
.fr-toast[data-tone=warning]{--toast:#f59e14}
.fr-toast>svg{flex:none;fill:white;stroke:var(--toast)}
.fr-toast[data-tone=loading]>svg{animation:fr-spin .8s linear infinite;fill:none;stroke:currentColor}
.fr-toast-copy{min-width:0;white-space:pre-wrap;font-weight:500}
.fr-toast-copy small{display:block;font-size:12px;font-weight:400;margin-top:3px;line-height:18px}
.fr-toast button{display:inline-flex;align-items:center;min-height:20px;padding:0;flex:none;background:none;border:0;font:inherit;color:inherit;cursor:pointer;text-decoration:underline;text-underline-offset:3px}
.fr-toast button:focus-visible{outline:2px solid currentColor;outline-offset:2px}
@media(prefers-reduced-motion:no-preference){.fr-toast{animation:fr-in .2s}}
.fr-badge{display:inline-flex;box-sizing:border-box;align-items:center;justify-content:center;flex:none;min-width:16px;height:16px;padding-inline:4px;border-radius:999px;background:#f23620;color:white;font:400 12px/1 var(--fasrun-font-sans,sans-serif);font-variant-numeric:tabular-nums;vertical-align:middle;white-space:nowrap}
.fr-badge[data-size=large]{min-width:20px;height:20px;padding-inline:6px}
.fr-badge[data-color=gray]{background:#edeef0;color:#575859}
[data-theme=dark] .fr-badge[data-color=gray]{background:#393940;color:#e1e2e4}
.fr-badge[data-color=gray]:hover,:is(button,a):is(:hover,:focus-visible)>.fr-badge[data-color=gray]{background:#e5efff;color:#06f}
.fr-badge[data-color=blue],.fr-badge[data-color=gray][data-selected=true],:is(button,a)>.fr-badge[data-color=gray][data-selected=true]{background:#06f;color:#fff}
[data-fasrun-page-tabs] .fr-badge{margin-inline-start:6px}
.fr-loading{display:inline-flex;align-items:center;justify-content:center;gap:5px;vertical-align:middle;color:var(--fasrun-color-text-primary);font-size:14px;font-weight:400;line-height:20px}
.fr-loading[data-direction=vertical]{flex-direction:column;gap:8px;text-align:center}
.fr-loading:not([data-size="16"]){font-size:16px;font-weight:500;line-height:24px}
.fr-loading-indicator{flex:none;display:block;color:var(--fasrun-brand-500,#06f)}
@media(prefers-reduced-motion:no-preference){.fr-execution-spinner{animation:fr-spin .85s linear infinite}}
@keyframes fr-spin{to{transform:rotate(360deg)}}
@keyframes fr-deplete{to{transform:scaleX(0)}}
@keyframes fr-in{from{opacity:0;transform:translateY(-6px)}}
.fr-backdrop{position:fixed;inset:0;z-index:1200;display:grid;place-items:center}
.fr-backdrop[data-drawer=true]{z-index:900;justify-items:end}
.fr-drawer,.fr-dialog{display:flex;flex-direction:column;font-size:14px;outline:none}
@media(max-width:768px){
 :root,[data-theme]{--fasrun-drawer-sm:100vw;--fasrun-drawer-md:100vw;--fasrun-drawer-lg:100vw;--fasrun-workspace-gap:12px}
}
.fr-provider-heading{display:flex;gap:12px;align-items:flex-start;line-height:1.5}
.fr-provider-heading>div,.fr-drawer-heading:has(.fr-provider-heading){min-width:0}
.fr-provider-badges{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-bottom:3px}
.fr-provider-mode,.fr-provider-name{font-size:11px;font-weight:600;border-radius:var(--fasrun-radius,3px);padding:1px 7px;background:var(--fasrun-bg-subtle);color:var(--fasrun-color-text-secondary)}
.fr-provider-mode.create{background:var(--fasrun-brand-100);color:var(--fasrun-brand-700)}
.fr-provider-mode.edit{background:var(--fasrun-color-warning-bg);color:var(--fasrun-color-warning)}
.fr-provider-name{font-size:11.5px;border:1px solid var(--fasrun-brand-100);background:var(--fasrun-brand-50);color:var(--fasrun-brand-700)}
[data-theme=light] .fr-provider-mode.edit{background:#fef3c7;color:#b45309}
[data-theme=light] .fr-provider-name{background:#f0f6ff;border-color:#dbeafe}
.fr-provider-heading h2{font-size:16.5px;line-height:1.3;margin:0;font-weight:500;overflow-wrap:anywhere;max-height:3.9em;overflow:auto}
.fr-overlay-content{overflow:auto;padding:16px 18px;flex:1;min-height:0}
.fr-dialog :where(input:not([data-fr-input], .fr-input input)){background:var(--fasrun-bg-canvas);color:inherit;border:1px solid var(--fasrun-border-strong)}
`,
  renderCssRule(":root, [data-theme='light']", FASRUN_LIGHT_TOKENS),
  renderCssRule("[data-theme='dark']", FASRUN_DARK_TOKENS),
  '.fasrun-tabular-nums { font-family: var(--fasrun-font-mono); font-variant-numeric: tabular-nums; }',
].join('\n\n');

export function resolveThemeMode(preference: ThemePreference, systemPrefersDark = false): ResolvedTheme {
  if (preference === 'system') return systemPrefersDark ? 'dark' : 'light';
  return preference;
}
