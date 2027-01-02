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
const radii = {
  '--fasrun-radius': '3px',
  '--fasrun-radius-xs': '4px',
  '--fasrun-radius-sm': '6px',
  '--fasrun-radius-md': '8px',
  '--fasrun-radius-lg': '10px',
  '--fasrun-radius-full': '9999px',
};

// L1. The brand ramp is expressed in theme order for legacy --fasrun-brand-* consumers.
const lightBrand = {
  50: '#EEF3FF',
  100: '#E0E9FF',
  200: '#C7D7FF',
  300: '#B8CCFF',
  400: '#3669FF',
  500: '#245BFF',
  600: '#1F51E6',
  700: '#1847D6',
  800: '#1438AD',
  900: '#102A80',
  950: '#0B1847',
};
const darkBrand = {
  50: '#172347',
  100: '#1F3061',
  200: '#294287',
  300: '#3252A8',
  400: '#7CA2FF',
  500: '#5B89FF',
  600: '#85A8FF',
  700: '#3F70F5',
  800: '#C7D7FF',
  900: '#E0E9FF',
  950: '#EEF3FF',
};
export const controlHeights = { xs: 24, sm: 24, md: 30, lg: 36 } as const;
export const fontSizes = { xs: 12, sm: 13, md: 14, lg: 16, xl: 18, '2xl': 20 } as const;
const lineHeights = { xs: 18, sm: 20, md: 22, lg: 24, xl: 26, '2xl': 28 };
const weights = { regular: 400, medium: 500, bold: 600 };
function scale(prefix: string, values: Record<string, string | number>, unit = '') {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => ['--fasrun-' + prefix + '-' + key, String(value) + unit]),
  );
}
function type(weight: keyof typeof weights, size: keyof typeof fontSizes) {
  return weights[weight] + ' ' + fontSizes[size] + 'px/' + lineHeights[size] + 'px var(--fasrun-font-sans)';
}
// L3 defaults are aliases so both schemes inherit the same component contract.
const components = {
  '--fasrun-btn-primary': 'var(--fasrun-color-primary)',
  '--fasrun-btn-primary-hover': 'var(--fasrun-color-primary-hover)',
  '--fasrun-btn-primary-active': 'var(--fasrun-color-primary-active)',
  '--fasrun-btn-surface': 'var(--fasrun-bg-surface)',
  '--fasrun-btn-focus': 'var(--fasrun-border-focus)',
  '--fasrun-btn-border': 'var(--fasrun-border-control)',
  '--fasrun-btn-disabled-text': 'var(--fasrun-color-text-secondary)',
  '--fasrun-btn-disabled-bg': 'var(--fasrun-bg-disabled)',
  '--fasrun-alert-warning-icon': 'var(--fasrun-color-warning-text)',
  '--fasrun-alert-success-icon': 'var(--fasrun-color-success-text)',
  '--fasrun-tab-text': 'var(--fasrun-color-text-secondary)',
  '--fasrun-tab-active': 'var(--fasrun-color-accent)',
  '--fasrun-tab-height': 'var(--fasrun-control-height-lg)',
  '--fasrun-tab-page-height': 'var(--fasrun-space-12, 48px)',
  '--fasrun-tab-pill-height': 'var(--fasrun-control-height)',
  '--fasrun-tab-active-bg': 'var(--fasrun-color-primary-bg)',
  '--fasrun-tab-pill-text': 'var(--fasrun-color-primary-text)',
  '--fasrun-tab-gap': 'var(--fasrun-space-2)',
  '--fasrun-page-header-compact-font': 'var(--fasrun-type-section-title)',
  '--fasrun-page-header-subtitle': 'var(--fasrun-type-body-sm)',
  '--fasrun-page-header-meta': 'var(--fasrun-type-caption)',
  '--fasrun-alert-title': 'var(--fasrun-type-card-title)',
  '--fasrun-alert-compact': 'var(--fasrun-type-body-sm)',
  '--fasrun-alert-error-text': 'var(--fasrun-color-danger-text)',
  '--fasrun-tab-font': 'var(--fasrun-type-body)',
  '--fasrun-page-header-font': 'var(--fasrun-type-page-title)',
  '--fasrun-page-header-text': 'var(--fasrun-color-text-primary)',
  '--fasrun-page-header-gap': 'var(--fasrun-space-4)',
  '--fasrun-alert-text': 'var(--fasrun-color-text-primary)',
  '--fasrun-alert-radius': 'var(--fasrun-radius-card)',
  '--fasrun-alert-font': 'var(--fasrun-type-body)',
  '--fasrun-drawer-inset': 'var(--fasrun-space-6)',
  '--fasrun-drawer-action-size': 'var(--fasrun-control-height)',
  '--fasrun-drawer-action-radius': 'var(--fasrun-radius-sm)',
  '--fasrun-drawer-gap': 'var(--fasrun-space-2)',
  '--fasrun-dialog-mask': 'var(--fasrun-bg-mask)',
  '--fasrun-dialog-shadow': 'var(--fasrun-shadow-lg)',
  '--fasrun-dialog-radius': 'var(--fasrun-radius-control)',
  '--fasrun-dialog-inset': 'var(--fasrun-space-5)',
  '--fasrun-dialog-control': 'var(--fasrun-control-height)',
  '--fasrun-input-border': 'var(--fasrun-border-control)',
  '--fasrun-input-text': 'var(--fasrun-color-text-primary)',
  '--fasrun-input-placeholder': 'var(--fasrun-color-placeholder)',
  '--fasrun-card-border': 'var(--fasrun-border-default)',
  '--fasrun-card-radius': 'var(--fasrun-radius-card)',
  '--fasrun-card-bg': 'var(--fasrun-bg-surface)',
  '--fasrun-metric-label': 'var(--fasrun-type-label)',
  '--fasrun-metric-value': 'var(--fasrun-type-metric)',
  '--fasrun-metric-gap': 'var(--fasrun-space-2)',
};
const shared = {
  ...components,
  ...workspaceSizes,
  ...scale('primitive-brand', lightBrand),
  ...radii,
  '--fasrun-radius-control': 'var(--fasrun-radius)',
  '--fasrun-radius-card': 'var(--fasrun-radius-sm)',
  '--fasrun-radius-overlay': 'var(--fasrun-radius-md)',
  '--fasrun-radius-panel': 'var(--fasrun-radius-lg)',
  '--fasrun-radius-pill': 'var(--fasrun-radius-full)',
  '--fasrun-font-size-2xs': '11px',
  '--fasrun-line-height-2xs': '16px',
  '--fasrun-table-row-h': '38px',
  '--fasrun-table-header-h': '34px',
  '--fasrun-card-padding': '16px',
  '--fasrun-table-header-bg': 'var(--fasrun-bg-subtle)',
  '--fasrun-table-row-hover': 'var(--fasrun-bg-hover)',
  '--fasrun-space-0': '0',
  '--fasrun-radius-xl': '12px',
  ...scale('control-height', controlHeights, 'px'),
  '--fasrun-control-height': 'var(--fasrun-control-height-md)',
  ...scale('font-size', fontSizes, 'px'),
  ...scale('line-height', lineHeights, 'px'),
  ...scale('font-weight', weights),
  '--fasrun-font-sans': FASRUN_FONT_SANS,
  '--fasrun-font-mono': FASRUN_FONT_MONO,
  '--fasrun-type-body': type('regular', 'md'),
  '--fasrun-type-label': type('medium', 'sm'),
  '--fasrun-type-page-title': type('bold', 'xl'),
  '--fasrun-type-section-title': type('bold', 'lg'),
  '--fasrun-type-card-title': type('medium', 'md'),
  '--fasrun-type-body-sm': type('regular', 'sm'),
  '--fasrun-type-caption': type('regular', 'xs'),
  '--fasrun-type-metric': type('bold', '2xl'),
  '--fasrun-type-title': type('medium', 'xl'),
  '--fasrun-opacity-disabled': '0.5',
  '--fasrun-opacity-loading': '0.5',
  ...scale('z', { sticky: 100, drawer: 900, modal: 1200, dropdown: 1500, popconfirm: 1550, toast: 1600 }),
  '--fasrun-topbar-h': '56px',
  '--fasrun-sidebar-w': '200px',
  '--fasrun-sidebar-w-collapsed': '54px',
  '--fasrun-statusbar-h': '32px',
  '--fasrun-ease': 'cubic-bezier(0.22, 1, 0.36, 1)',
  '--fasrun-space-1': '4px',
  '--fasrun-space-2': '8px',
  '--fasrun-space-3': '12px',
  '--fasrun-space-4': '16px',
  '--fasrun-space-5': '20px',
  '--fasrun-space-6': '24px',
  '--fasrun-space-8': '32px',
};
const lightShadows = {
  '--fasrun-shadow-xs': '0 1px 2px rgba(9, 30, 66, 0.05)',
  '--fasrun-shadow-sm': '0 1px 3px rgba(9, 30, 66, 0.08), 0 1px 2px rgba(9, 30, 66, 0.04)',
  '--fasrun-shadow-md': '0 4px 12px rgba(9, 30, 66, 0.10), 0 1px 3px rgba(9, 30, 66, 0.06)',
  '--fasrun-shadow-lg': '0 12px 32px rgba(9, 30, 66, 0.16), 0 2px 6px rgba(9, 30, 66, 0.08)',

  '--fasrun-shadow-overflow': '0 6px 16px rgba(15, 23, 42, 0.14)',
};
const darkShadows = {
  '--fasrun-shadow-xs': '0 1px 2px rgba(0, 0, 0, 0.35)',
  '--fasrun-shadow-sm': '0 1px 3px rgba(0, 0, 0, 0.45)',
  '--fasrun-shadow-md': '0 6px 16px rgba(0, 0, 0, 0.55)',
  '--fasrun-shadow-lg': '0 16px 36px rgba(0, 0, 0, 0.65)',

  '--fasrun-shadow-overflow': '0 8px 24px rgba(0, 0, 0, 0.52)',
};

// The interaction color is also used for fills and icons. Small text on a tinted
// background has a dedicated ink so that it can meet 4.5:1 independently.
interface Tone {
  base: string;
  hover: string;
  active: string;
  bg: string;
  bgHover: string;
  border: string;
  text: string;
}
function tone(name: string, t: Tone) {
  const key = '--fasrun-color-' + name;
  return {
    [key]: t.base,
    [key + '-hover']: t.hover,
    [key + '-active']: t.active,
    [key + '-bg']: t.bg,
    [key + '-weak']: t.bg,
    [key + '-weak-hover']: t.bgHover,
    [key + '-bg-hover']: t.bgHover,
    [key + '-border']: t.border,
    [key + '-text']: t.text,
  };
}
const lightStatus = {
  info: {
    base: '#0284C7',
    hover: '#0EA5E9',
    active: '#0369A1',
    bg: '#E8F6FF',
    bgHover: '#D0EDFF',
    border: '#93D5FF',
    text: '#0369A1',
  },
  success: {
    base: '#0EB06B',
    hover: '#24C77E',
    active: '#0A8F56',
    bg: '#EAFBF3',
    bgHover: '#D4F5E5',
    border: '#8BE6BF',
    text: '#0B7D4C',
  },
  warning: {
    base: '#F59E0B',
    hover: '#FFB020',
    active: '#D97706',
    bg: '#FFF7E6',
    bgHover: '#FFECC2',
    border: '#FFD480',
    text: '#B45309',
  },
  danger: {
    base: '#D9261C',
    hover: '#DF3127',
    active: '#B91C1C',
    bg: '#FEF0EE',
    bgHover: '#FDE0DC',
    border: '#FDA8A2',
    text: '#C62828',
  },
  discovery: {
    base: '#7C5CFF',
    hover: '#957AFF',
    active: '#6445E6',
    bg: '#F3F0FF',
    bgHover: '#E6DFFF',
    border: '#C7B9FF',
    text: '#5B3FD9',
  },
};
const darkStatus = {
  info: {
    base: '#38BDF8',
    hover: '#60CEFF',
    active: '#0EA5E9',
    bg: '#0B2C44',
    bgHover: '#0D405F',
    border: '#17668B',
    text: '#7DD3FC',
  },
  success: {
    base: '#1FD185',
    hover: '#49E69E',
    active: '#10AB6A',
    bg: '#093524',
    bgHover: '#0A4831',
    border: '#117E54',
    text: '#5CE6A9',
  },
  warning: {
    base: '#FFB020',
    hover: '#FFC24B',
    active: '#E69511',
    bg: '#3B2608',
    bgHover: '#50340B',
    border: '#925913',
    text: '#FFD166',
  },
  danger: {
    base: '#FF6B63',
    hover: '#FF8980',
    active: '#F7544C',
    bg: '#401618',
    bgHover: '#571F20',
    border: '#A93634',
    text: '#FFA39E',
  },
  discovery: {
    base: '#9C82FF',
    hover: '#B09BFF',
    active: '#8667FD',
    bg: '#281E52',
    bgHover: '#382A6D',
    border: '#6245AF',
    text: '#C4B5FF',
  },
};
export const FASRUN_PALETTE_COLORS = [
  'blue',
  'red',
  'yellow',
  'orange',
  'green',
  'teal',
  'cyan',
  'kelly',
  'purple',
  'magenta',
  'gray',
] as const;
type Palette = Record<
  (typeof FASRUN_PALETTE_COLORS)[number],
  readonly [ink: string, bg: string, fill: string, onFill: string]
>;
const lightPalette: Palette = {
  blue: ['#245BFF', '#EBF1FF', '#245BFF', '#FFFFFF'],
  red: ['#C62828', '#FFECEA', '#D9261C', '#FFFFFF'],
  yellow: ['#9A5B00', '#FFF6DC', '#F59E0B', '#422006'],
  orange: ['#C2410C', '#FFF0E5', '#D1450D', '#FFFFFF'],
  green: ['#0B7D4C', '#E6F9F0', '#098752', '#FFFFFF'],
  teal: ['#00747C', '#E4F8FA', '#00828B', '#FFFFFF'],
  cyan: ['#0369A1', '#E6F5FF', '#027BC4', '#FFFFFF'],
  kelly: ['#467000', '#EFFAE0', '#558200', '#FFFFFF'],
  purple: ['#5B3FD9', '#F2EEFF', '#6B4EFF', '#FFFFFF'],
  magenta: ['#BE185D', '#FFEDF5', '#D4216B', '#FFFFFF'],
  gray: ['#525866', '#F2F4F8', '#525866', '#FFFFFF'],
};
const darkPalette: Palette = {
  blue: ['#85A8FF', '#172347', '#5B89FF', '#101218'],
  red: ['#FFA39E', '#401618', '#FF6B63', '#101218'],
  yellow: ['#FFD166', '#3B2608', '#FFB020', '#101218'],
  orange: ['#FFB17A', '#401F0C', '#FF914D', '#101218'],
  green: ['#5CE6A9', '#093524', '#1FD185', '#101218'],
  teal: ['#5EEAD4', '#093337', '#24C9C2', '#101218'],
  cyan: ['#7DD3FC', '#0B2C44', '#38BDF8', '#101218'],
  kelly: ['#BEF264', '#233317', '#95D842', '#101218'],
  purple: ['#C4B5FF', '#281E52', '#9C82FF', '#101218'],
  magenta: ['#F9A8D4', '#43152E', '#FA6FA8', '#101218'],
  gray: ['#BFC5D4', '#292D3B', '#9AA2B5', '#101218'],
};
function paletteTokens(colors: Palette) {
  return Object.fromEntries(
    FASRUN_PALETTE_COLORS.flatMap((name) => {
      const key = '--fasrun-palette-' + name;
      const [ink, bg, fill, onFill] = colors[name];
      return [
        [key, ink],
        [key + '-bg', bg],
        [key + '-fill', fill],
        [key + '-on-fill', onFill],
      ];
    }),
  );
}

// L2. Both CSS entry points and the public token maps share this projection.
function theme(dark: boolean): Readonly<Record<string, string>> {
  const brand = dark ? darkBrand : lightBrand;
  const status = dark ? darkStatus : lightStatus;
  const canvas = dark ? '#101218' : '#F7F8FA';
  const surface = dark ? '#171922' : '#FFFFFF';
  const subtle = dark ? '#1F222E' : '#F2F4F8';
  const strong = dark ? '#62626d' : '#CBD5E1';
  const muted = dark ? '#9AA2B5' : '#666D7A';
  const palette = dark ? darkPalette : lightPalette;
  const ansi = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];
  const terminal = dark
    ? [
        '#475569',
        '#FCA5A5',
        '#6EE7B7',
        '#FCD34D',
        '#93C5FD',
        '#D8B4FE',
        '#67E8F9',
        '#E2E8F0',
        '#94A3B8',
        '#FECACA',
        '#A7F3D0',
        '#FDE68A',
        '#BFDBFE',
        '#E9D5FF',
        '#A5F3FC',
        '#FFFFFF',
      ]
    : [
        '#334155',
        '#F87171',
        '#34D399',
        '#FBBF24',
        '#60A5FA',
        '#C084FC',
        '#22D3EE',
        '#CBD5E1',
        '#94A3B8',
        '#FCA5A5',
        '#6EE7B7',
        '#FCD34D',
        '#93C5FD',
        '#D8B4FE',
        '#67E8F9',
        '#F8FAFC',
      ];
  const inverse = dark ? canvas : surface;
  return {
    ...scale(
      'terminal-ansi',
      Object.fromEntries(terminal.map((value, i) => [(i >= 8 ? 'bright-' : '') + ansi[i % 8], value])),
    ),
    '--fasrun-terminal-bg': dark ? '#070B13' : '#0F172A',
    '--fasrun-terminal-surface': dark ? '#101826' : '#1E293B',
    '--fasrun-terminal-fg': dark ? '#F2F4F8' : '#E2E8F0',
    '--fasrun-terminal-muted': dark ? '#A1AFC6' : '#94A3B8',
    '--fasrun-terminal-border': dark ? '#263244' : '#334155',
    ...scale('chart', {
      1: brand[500],
      2: palette.cyan[2],
      3: status.discovery.base,
      4: palette.orange[2],
      5: status.success.base,
      6: palette.magenta[2],
      7: palette.kelly[2],
      8: palette.yellow[2],
      grid: strong,
      axis: muted,
      'tooltip-bg': dark ? subtle : surface,
      'tooltip-text': 'var(--fasrun-color-text-primary)',
    }),
    '--fasrun-surface-tint': dark ? 'rgba(255,255,255,.08)' : 'rgba(15,23,42,.07)',
    '--fasrun-border-hairline': dark ? 'rgba(255,255,255,.16)' : 'rgba(15,23,42,.12)',
    '--fasrun-overlay-scrim': dark ? 'rgba(0,0,0,.65)' : 'rgba(15,23,42,.42)',
    '--fasrun-glass-bg': dark ? 'rgba(24,24,28,.88)' : 'rgba(255,255,255,.88)',
    ...shared,
    ...scale('brand', brand),
    ...paletteTokens(palette),
    ...(dark ? darkShadows : lightShadows),
    ...tone('success', status.success),
    ...tone('warning', status.warning),
    ...tone('danger', status.danger),
    ...tone('info', status.info),
    ...tone('discovery', status.discovery),
    ...tone('primary', {
      base: brand[500],
      hover: brand[400],
      active: brand[700],
      bg: brand[50],
      bgHover: brand[100],
      border: brand[300],
      text: dark ? brand[600] : brand[500],
    }),
    '--fasrun-color-primary-active-text': dark ? brand[600] : brand[700],
    '--fasrun-color-primary-hover-text': inverse,
    '--fasrun-color-primary-active-contrast': dark ? '#060912' : inverse,
    '--fasrun-color-link-hover-text': dark ? brand[400] : brand[600],
    '--fasrun-color-danger-hover-text': inverse,
    '--fasrun-color-accent': brand[500],
    '--fasrun-color-accent-contrast': inverse,
    '--fasrun-color-link': dark ? brand[600] : brand[500],
    '--fasrun-color-link-hover': brand[400],
    '--fasrun-color-text-primary': dark ? '#F3F5FA' : '#1F2329',
    '--fasrun-color-text-secondary': dark ? '#BFC5D4' : '#525866',
    '--fasrun-color-text-muted': muted,
    '--fasrun-color-text-weakest': dark ? '#888995' : '#87888A',
    '--fasrun-color-placeholder': muted,
    '--fasrun-color-text-inverse': inverse,
    '--fasrun-color-on-dark': '#F8FAFC',
    '--fasrun-color-on-dark-muted': '#E2E8F0',
    '--fasrun-bg-canvas': canvas,
    '--fasrun-surface-canvas': canvas,
    '--fasrun-text-primary': 'var(--fasrun-color-text-primary)',
    '--fasrun-color-bg': canvas,
    '--fasrun-bg-surface': surface,
    '--fasrun-color-surface': surface,
    '--fasrun-bg-subtle': subtle,
    '--fasrun-bg-raised': dark ? subtle : surface,
    '--fasrun-bg-sunken': dark ? canvas : subtle,
    '--fasrun-color-surface-elevated': subtle,
    '--fasrun-bg-hover': dark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 36, 84, 0.04)',
    '--fasrun-bg-active': dark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(15, 36, 84, 0.07)',
    '--fasrun-bg-selected': brand[50],
    '--fasrun-bg-disabled': dark ? '#29292F' : '#EEF0F3',
    '--fasrun-bg-mask': dark ? 'rgba(0, 0, 0, 0.64)' : 'rgba(15, 23, 42, 0.42)',
    '--fasrun-bg-dark': dark ? subtle : '#0F172A',
    '--fasrun-bg-dark-elevated': dark ? '#27272e' : '#1E293B',
    '--fasrun-bg-tooltip': dark ? '#E4E4E9' : '#303137',
    '--fasrun-border-subtle': dark ? '#232734' : '#ECEFF4',
    '--fasrun-border-default': dark ? '#2D3242' : '#E2E6EE',
    '--fasrun-border-strong': strong,
    '--fasrun-border-hover': brand[500],
    '--fasrun-border-focus': brand[500],
    '--fasrun-border-control': dark ? '#4C536A' : '#D0D5DD',
    '--fasrun-color-border': dark ? '#393940' : strong,
    '--fasrun-color-ring': dark ? 'rgba(91, 137, 255, 0.40)' : 'rgba(36, 91, 255, 0.24)',
    '--fasrun-focus-ring': '0 0 0 2px var(--fasrun-color-ring)',
    '--fasrun-focus-ring-danger': '0 0 0 2px color-mix(in srgb, var(--fasrun-color-danger) 28%, transparent)',
    '--fasrun-shadow-brand': dark
      ? '0 3px 10px -2px rgba(91, 137, 255, 0.30), 0 0 0 1px rgba(91, 137, 255, 0.14)'
      : '0 3px 10px -2px rgba(36, 91, 255, 0.30), 0 0 0 1px rgba(36, 91, 255, 0.14)',
    '--fasrun-shadow-inset': 'inset 0 1px 0 rgba(255, 255, 255, 0.2)',
    '--fasrun-color-waiting': status.discovery.text,
    '--fasrun-color-waiting-bg': status.discovery.bg,
    '--fasrun-color-needs-human': dark ? '#FFB17A' : '#C2410C',
    '--fasrun-color-needs-human-bg': dark ? '#401F0C' : '#FFF1E6',
    '--fasrun-color-cancelled': dark ? '#BFC5D4' : '#525866',
    '--fasrun-color-cancelled-bg': dark ? '#252936' : '#EEF1F6',
    '--fasrun-color-neutral': dark ? '#E4E4E9' : '#334155',
    '--fasrun-color-neutral-text': dark ? '#F3F5FA' : '#1F2329',
    '--fasrun-color-neutral-border': dark ? '#2D3242' : '#E2E6EE',
    '--fasrun-color-neutral-bg': dark ? '#29292F' : subtle,
  };
}
export const FASRUN_LIGHT_TOKENS = theme(false);
export const FASRUN_DARK_TOKENS = theme(true);

function renderCssRule(selector: string, tokens: Readonly<Record<string, string>>): string {
  const decls = Object.entries(tokens)
    .map(([key, value]) => `  ${key}: ${value};`)
    .join('\n');
  return `${selector} {\n  color-scheme: ${tokens === FASRUN_LIGHT_TOKENS ? 'light' : 'dark'};\n${decls}\n}`;
}

export const FASRUN_VARIABLES_CSS = [
  '/* Generated from token-source.ts by pnpm --filter @fasrun/ui sync:tokens */',
  '/* prettier-ignore */\n' + renderCssRule(":root, [data-theme='light']", FASRUN_LIGHT_TOKENS),
  '/* prettier-ignore */\n' + renderCssRule("[data-theme='dark']", FASRUN_DARK_TOKENS),
  `[data-fasrun-density='compact'] {
  --fasrun-control-height: 26px;
  --fasrun-control-height-md: 26px;
  --fasrun-table-row-h: 32px;
  --fasrun-card-padding: 12px;
}
[data-fasrun-density='comfortable'] {
  --fasrun-control-height: 34px;
  --fasrun-control-height-md: 34px;
  --fasrun-table-row-h: 44px;
  --fasrun-card-padding: 20px;
}

@media (max-width: 768px) {
  :root,
  [data-theme] {
    --fasrun-drawer-sm: 100vw;
    --fasrun-drawer-md: 100vw;
    --fasrun-drawer-lg: 100vw;
    --fasrun-workspace-gap: 12px;
  }
}
`,
].join('\n\n');
