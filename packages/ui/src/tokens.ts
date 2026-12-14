// Programmatic Fasrun design tokens (--fasrun-*) for light/dark themes and Keycloakify/portal reuse (SF-7 T001, D-1, R-platform-019).

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export const FASRUN_FONT_SANS =
  "'Inter', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', system-ui, sans-serif";

/** Monospace font stack with explicit Chinese fallback (1.6 编码阶段须知). */
export const FASRUN_FONT_MONO =
  "'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, Consolas, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', monospace";

export const FASRUN_LIGHT_TOKENS: Readonly<Record<string, string>> = {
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
  renderCssRule(":root, [data-theme='light']", FASRUN_LIGHT_TOKENS),
  renderCssRule("[data-theme='dark']", FASRUN_DARK_TOKENS),
  '.fasrun-tabular-nums { font-family: var(--fasrun-font-mono); font-variant-numeric: tabular-nums; }',
].join('\n\n');

export function resolveThemeMode(preference: ThemePreference, systemPrefersDark = false): ResolvedTheme {
  if (preference === 'system') return systemPrefersDark ? 'dark' : 'light';
  return preference;
}
