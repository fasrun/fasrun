// Programmatic Fasrun design tokens (--fasrun-*) for light/dark themes and Keycloakify/portal reuse (SF-7 T001, D-1, R-platform-019).

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export const FASRUN_FONT_SANS =
  "'Inter', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', system-ui, sans-serif";

/** Monospace font stack with explicit Chinese fallback (1.6 编码阶段须知). */
export const FASRUN_FONT_MONO =
  "'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, Consolas, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', monospace";

export const FASRUN_LIGHT_TOKENS: Readonly<Record<string, string>> = {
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
  '--fasrun-sidebar-w': '240px',
  '--fasrun-sidebar-w-collapsed': '64px',
  '--fasrun-statusbar-h': '32px',
  '--fasrun-ease': 'cubic-bezier(0.22, 1, 0.36, 1)',
  '--fasrun-color-bg': '#f8fafc',
  '--fasrun-color-surface': '#ffffff',
  '--fasrun-color-surface-elevated': '#f1f5f9',
  '--fasrun-color-border': '#cbd5e1',
  '--fasrun-color-text-primary': '#0f172a',
  '--fasrun-color-text-secondary': '#334155',
  '--fasrun-color-text-muted': '#475569',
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
  '--fasrun-radius-sm': '4px',
  '--fasrun-radius-md': '8px',
  '--fasrun-radius-lg': '12px',
  '--fasrun-radius-full': '9999px',
  '--fasrun-font-sans': FASRUN_FONT_SANS,
  '--fasrun-font-mono': FASRUN_FONT_MONO,
};

export const FASRUN_DARK_TOKENS: Readonly<Record<string, string>> = {
  '--fasrun-brand-700': '#BFDBFE',
  '--fasrun-brand-600': '#93C5FD',
  '--fasrun-brand-500': '#60A5FA',
  '--fasrun-brand-100': '#233F6A',
  '--fasrun-brand-50': '#172F51',
  '--fasrun-bg-canvas': '#0B1220',
  '--fasrun-bg-surface': '#111C30',
  '--fasrun-bg-subtle': '#19273E',
  '--fasrun-bg-hover': '#20324E',
  '--fasrun-border-subtle': '#22324A',
  '--fasrun-border-default': '#334761',
  '--fasrun-border-strong': '#526680',
  '--fasrun-shadow-xs': '0 1px 2px rgba(0, 0, 0, 0.4)',
  '--fasrun-shadow-sm': '0 1px 3px rgba(0, 0, 0, 0.6), 0 1px 2px -1px rgba(0, 0, 0, 0.4)',
  '--fasrun-shadow-md':
    '0 0 0 1px rgba(0, 0, 0, 0.6), 0 10px 28px -6px rgba(0, 0, 0, 0.42), 0 4px 10px -2px rgba(0, 0, 0, 0.5)',
  '--fasrun-shadow-lg':
    '0 0 0 1px rgba(0, 0, 0, 0.8), 0 24px 48px -12px rgba(0, 0, 0, 0.52), 0 8px 16px -4px rgba(0, 0, 0, 0.8)',
  '--fasrun-topbar-h': '56px',
  '--fasrun-sidebar-w': '240px',
  '--fasrun-sidebar-w-collapsed': '64px',
  '--fasrun-statusbar-h': '32px',
  '--fasrun-ease': 'cubic-bezier(0.22, 1, 0.36, 1)',
  '--fasrun-color-bg': '#0b1120',
  '--fasrun-color-surface': '#111827',
  '--fasrun-color-surface-elevated': '#1e293b',
  '--fasrun-color-border': '#334155',
  '--fasrun-color-text-primary': '#f8fafc',
  '--fasrun-color-text-secondary': '#cbd5e1',
  '--fasrun-color-text-muted': '#94a3b8',
  '--fasrun-color-accent': '#60a5fa',
  '--fasrun-color-accent-contrast': '#0b1120',
  '--fasrun-color-info': '#7dd3fc',
  '--fasrun-color-info-bg': '#0c4a6e',
  '--fasrun-color-success': '#86efac',
  '--fasrun-color-success-bg': '#14532d',
  '--fasrun-color-warning': '#fcd34d',
  '--fasrun-color-warning-bg': '#78350f',
  '--fasrun-color-danger': '#fca5a5',
  '--fasrun-color-danger-bg': '#7f1d1d',
  '--fasrun-color-waiting': '#ddd6fe',
  '--fasrun-color-waiting-bg': '#4c1d95',
  '--fasrun-color-needs-human': '#fdba74',
  '--fasrun-color-needs-human-bg': '#7c2d12',
  '--fasrun-color-cancelled': '#cbd5e1',
  '--fasrun-color-cancelled-bg': '#334155',
  '--fasrun-color-neutral': '#e2e8f0',
  '--fasrun-color-neutral-bg': '#1e293b',
  '--fasrun-space-1': '4px',
  '--fasrun-space-2': '8px',
  '--fasrun-space-3': '12px',
  '--fasrun-space-4': '16px',
  '--fasrun-space-5': '20px',
  '--fasrun-space-6': '24px',
  '--fasrun-space-8': '32px',
  '--fasrun-radius-sm': '4px',
  '--fasrun-radius-md': '8px',
  '--fasrun-radius-lg': '12px',
  '--fasrun-radius-full': '9999px',
  '--fasrun-font-sans': FASRUN_FONT_SANS,
  '--fasrun-font-mono': FASRUN_FONT_MONO,
};

function renderCssRule(selector: string, tokens: Readonly<Record<string, string>>): string {
  const decls = Object.entries(tokens)
    .map(([key, value]) => `  ${key}: ${value};`)
    .join('\n');
  return `${selector} {\n${decls}\n}`;
}

/** Complete CSS stylesheet defining light & dark `--fasrun-*` variables and tabular-nums helper. */
export const FASRUN_TOKENS_CSS = [
  `.fr-progress{position:fixed;top:var(--fasrun-topbar-h);height:2px;left:0;right:0;overflow:hidden;z-index:1500}
.fr-progress span{display:block;height:100%;width:45%;background:linear-gradient(90deg,transparent,var(--fasrun-brand-500),transparent);animation:fr-flow 1s linear infinite}
@keyframes fr-flow{from{transform:translateX(-100%)}to{transform:translateX(240%)}}
.fr-toast,.fr-drawer>header,.fr-dialog>header,.fr-dialog footer{display:flex;align-items:center;gap:10px;padding:8px 18px;font-size:13px}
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
.fr-banner-actions button:not(.fr-banner-close){padding:3px 10px;font-size:12px;line-height:17px;font-weight:500;border-radius:6px;border:1px solid rgba(15,23,42,.12);background:rgba(255,255,255,.85)}
[data-theme=dark] .fr-banner-actions button:not(.fr-banner-close){background:var(--fasrun-color-surface);border-color:var(--fasrun-color-border)}
.fr-banner[data-tone=offline] .fr-banner-actions button:not(.fr-banner-close){background:var(--fasrun-brand-600);color:var(--fasrun-color-accent-contrast);border-color:transparent}
.fr-banner-close{padding:0;width:24px;height:24px;border:0;border-radius:8px;background:transparent}
.fr-banner-actions button:hover{box-shadow:inset 0 0 0 24px rgba(15,23,42,.07)}
@media(max-width:720px){.fr-banner{flex-wrap:wrap;padding:8px 12px;gap:6px}.fr-banner-copy{flex-wrap:wrap;gap:4px 9px;flex:1 1 200px}.fr-banner-copy>strong+span{flex-basis:100%}.fr-banner-actions{margin-left:auto}}
@media(prefers-reduced-motion:reduce){.fr-banner{animation:none}}
.fr-toast span,.fr-drawer>header strong,.fr-dialog>header strong{flex:1}
.fr-toasts{position:fixed;bottom:44px;right:16px;display:grid;gap:8px;z-index:1600}
.fr-toast,.fr-drawer,.fr-dialog{box-sizing:border-box;background:var(--fasrun-bg-surface);color:var(--fasrun-color-text-primary);box-shadow:var(--fasrun-shadow-lg);border-radius:12px;overflow:hidden}
.fr-toast{position:relative;width:min(360px,92vw);animation:fr-in .2s;transition:color .2s}
.fr-toast[data-tone=success]>svg{color:var(--fasrun-color-success)}
.fr-toast[data-tone=error]>svg{color:var(--fasrun-color-danger)}
.fr-toast[data-tone=warning]>svg{color:var(--fasrun-color-warning)}
.fr-toast[data-tone=loading]>svg{animation:fr-spin .8s linear infinite}
@keyframes fr-spin{to{transform:rotate(360deg)}}
.fr-toast i{position:absolute;bottom:0;left:0;right:0;height:2px;background:var(--fasrun-brand-500);transform-origin:left;animation:fr-deplete linear forwards}
@keyframes fr-deplete{to{transform:scaleX(0)}}
@keyframes fr-in{from{opacity:0;transform:translateY(-6px)}}
.fr-backdrop{position:fixed;inset:0;z-index:1200;background:rgba(15,23,42,.36);display:grid;place-items:center}
.fr-backdrop[data-drawer=true]{z-index:900;justify-items:end}
.fr-drawer,.fr-dialog{width:min(420px,100vw);display:flex;flex-direction:column;font-size:14px;outline:none}
.fr-drawer{height:100dvh;border-radius:0;animation:fr-slide .24s cubic-bezier(.2,0,0,1)}
@keyframes fr-slide{from{transform:translateX(100%)}}
.fr-dialog{max-width:94vw;max-height:92dvh;animation:fr-in .18s}
.fr-overlay-content{overflow:auto;padding:16px 18px;flex:1;min-height:0}
.fr-drawer>header,.fr-dialog>header{box-sizing:border-box;height:56px;border-bottom:1px solid var(--fasrun-border-subtle);font-size:15px}
.fr-dialog footer{justify-content:flex-end;padding:18px 0 0}
.fr-dialog input{display:block;width:100%;box-sizing:border-box;background:var(--fasrun-bg-canvas);color:inherit;border:1px solid var(--fasrun-border-strong);border-radius:6px;margin-top:8px;padding:9px}
`,
  renderCssRule(":root, [data-theme='light']", FASRUN_LIGHT_TOKENS),
  renderCssRule("[data-theme='dark']", FASRUN_DARK_TOKENS),
  '.fasrun-tabular-nums { font-family: var(--fasrun-font-mono); font-variant-numeric: tabular-nums; }',
].join('\n\n');

export function resolveThemeMode(preference: ThemePreference, systemPrefersDark = false): ResolvedTheme {
  if (preference === 'system') return systemPrefersDark ? 'dark' : 'light';
  return preference;
}
