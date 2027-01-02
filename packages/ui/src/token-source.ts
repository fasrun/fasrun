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
  50: '#EFF4FF',
  100: '#DBEAFE',
  200: '#BFDBFE',
  300: '#93C5FD',
  400: '#60A5FA',
  500: '#2563EB',
  600: '#1D4ED8',
  700: '#1546A6',
  800: '#1E3A8A',
  900: '#172554',
  950: '#0B1437',
};
const darkBrand = {
  50: lightBrand[950],
  100: lightBrand[900],
  200: lightBrand[800],
  300: lightBrand[700],
  400: lightBrand[500],
  500: lightBrand[400],
  600: lightBrand[300],
  700: lightBrand[200],
  800: lightBrand[100],
  900: lightBrand[50],
  950: lightBrand[50],
};
export const controlHeights = { xs: 24, sm: 24, md: 30, lg: 36 } as const;
export const fontSizes = { xs: 12, sm: 13, md: 14, lg: 16, xl: 18, '2xl': 20 } as const;
const lineHeights = { xs: 20, sm: 20, md: 22, lg: 24, xl: 26, '2xl': 28 };
const weights = { regular: 400, medium: 500, bold: 600 };
function scale(prefix: string, values: Record<string, string | number>, unit = '') {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => ['--fasrun-' + prefix + '-' + key, String(value) + unit]),
  );
}
function type(weight: keyof typeof weights, size: keyof typeof fontSizes) {
  return weights[weight] + ' ' + fontSizes[size] + 'px/' + lineHeights[size] + 'px var(--fasrun-font-sans)';
}
const shared = {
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
  '--fasrun-type-label': type('medium', 'md'),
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
    base: '#0C66E4',
    hover: '#0055CC',
    active: '#09326C',
    bg: '#E9F2FF',
    bgHover: '#CCE0FF',
    border: '#85B8FF',
    text: '#0055CC',
  },
  success: {
    base: '#10965E',
    hover: '#0D7A4C',
    active: '#095C39',
    bg: '#ECFDF5',
    bgHover: '#D1FAE5',
    border: '#6EE7B7',
    text: '#0D7A4C',
  },
  warning: {
    base: '#D97706',
    hover: '#B45309',
    active: '#92400E',
    bg: '#FFFBEB',
    bgHover: '#FEF3C7',
    border: '#FCD34D',
    text: '#92400E',
  },
  danger: {
    base: '#DC2626',
    hover: '#B91C1C',
    active: '#991B1B',
    bg: '#FEF2F2',
    bgHover: '#FEE2E2',
    border: '#FCA5A5',
    text: '#B91C1C',
  },
  discovery: {
    base: '#6E5DC6',
    hover: '#5E4DB2',
    active: '#403294',
    bg: '#F3F0FF',
    bgHover: '#DFD8FD',
    border: '#B8ACF6',
    text: '#5E4DB2',
  },
};
const darkStatus = {
  info: {
    base: '#579DFF',
    hover: '#85B8FF',
    active: '#CCE0FF',
    bg: '#092957',
    bgHover: '#09326C',
    border: '#0055CC',
    text: '#85B8FF',
  },
  success: {
    base: '#34D399',
    hover: '#6EE7B7',
    active: '#A7F3D0',
    bg: '#063726',
    bgHover: '#094D35',
    border: '#0D7A4C',
    text: '#6EE7B7',
  },
  warning: {
    base: '#F59E0B',
    hover: '#FBBF24',
    active: '#FCD34D',
    bg: '#3B2306',
    bgHover: '#523108',
    border: '#B45309',
    text: '#FCD34D',
  },
  danger: {
    base: '#F87171',
    hover: '#FCA5A5',
    active: '#FECACA',
    bg: '#451212',
    bgHover: '#5E1818',
    border: '#B91C1C',
    text: '#FCA5A5',
  },
  discovery: {
    base: '#9F8FEF',
    hover: '#B8ACF6',
    active: '#DFD8FD',
    bg: '#2B2252',
    bgHover: '#3A2E6E',
    border: '#5E4DB2',
    text: '#B8ACF6',
  },
};
const lightPalette = {
  blue: lightBrand[600],
  red: lightStatus.danger.text,
  yellow: '#875600',
  orange: '#B44107',
  green: lightStatus.success.text,
  teal: '#006864',
  cyan: '#075E87',
  kelly: '#456500',
  purple: lightStatus.discovery.text,
  magenta: '#AC1259',
  gray: '#525860',
};
const darkPalette: Record<keyof typeof lightPalette, string> = {
  blue: darkBrand[600],
  red: darkStatus.danger.text,
  yellow: darkStatus.warning.text,
  orange: '#FDBA74',
  green: darkStatus.success.text,
  teal: '#5EEAD4',
  cyan: darkStatus.info.base,
  kelly: '#BEF264',
  purple: darkStatus.discovery.text,
  magenta: '#F9A8D4',
  gray: '#C5C5CD',
};

// L2. Both CSS entry points and the public token maps share this projection.
function theme(dark: boolean): Readonly<Record<string, string>> {
  const brand = dark ? darkBrand : lightBrand;
  const status = dark ? darkStatus : lightStatus;
  const canvas = dark ? '#101014' : '#F8FAFC';
  const surface = dark ? '#18181c' : '#FFFFFF';
  const subtle = dark ? '#1e1e23' : '#F1F5F9';
  const strong = dark ? '#62626d' : '#CBD5E1';
  const muted = dark ? '#a1a1ad' : '#62646A';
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
    '--fasrun-terminal-fg': dark ? '#F1F5F9' : '#E2E8F0',
    '--fasrun-terminal-muted': dark ? '#A1AFC6' : '#94A3B8',
    '--fasrun-terminal-border': dark ? '#263244' : '#334155',
    ...scale('chart', {
      1: brand[500],
      2: palette.cyan,
      3: status.discovery.base,
      4: palette.orange,
      5: status.success.base,
      6: palette.magenta,
      7: palette.kelly,
      8: palette.yellow,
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
    ...scale('palette', dark ? darkPalette : lightPalette),
    ...(dark ? darkShadows : lightShadows),
    ...tone('success', status.success),
    ...tone('warning', status.warning),
    ...tone('danger', status.danger),
    ...tone('info', status.info),
    ...tone('discovery', status.discovery),
    ...tone('primary', {
      base: brand[500],
      hover: brand[600],
      active: brand[700],
      bg: brand[50],
      bgHover: brand[100],
      border: brand[300],
      text: brand[600],
    }),
    '--fasrun-color-primary-active-text': brand[700],
    '--fasrun-color-danger-hover-text': inverse,
    '--fasrun-color-accent': brand[500],
    '--fasrun-color-accent-contrast': inverse,
    '--fasrun-color-link': brand[600],
    '--fasrun-color-link-hover': brand[700],
    '--fasrun-color-text-primary': dark ? '#f4f4f2' : '#2d2d2e',
    '--fasrun-color-text-secondary': dark ? '#c5c5cd' : '#575859',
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
    '--fasrun-bg-hover': dark ? '#27272e' : '#F3F4F6',
    '--fasrun-bg-active': dark ? '#34343c' : '#E5E7EB',
    '--fasrun-bg-selected': brand[50],
    '--fasrun-bg-disabled': dark ? '#29292F' : '#EEF0F3',
    '--fasrun-bg-mask': dark ? 'rgba(0, 0, 0, 0.64)' : 'rgba(15, 23, 42, 0.42)',
    '--fasrun-bg-dark': dark ? subtle : '#0F172A',
    '--fasrun-bg-dark-elevated': dark ? '#27272e' : '#1E293B',
    '--fasrun-bg-tooltip': dark ? '#E4E4E9' : '#303137',
    '--fasrun-border-subtle': dark ? '#25252b' : '#EEF2F6',
    '--fasrun-border-default': dark ? '#303037' : '#E5E7EB',
    '--fasrun-border-strong': strong,
    '--fasrun-border-hover': brand[500],
    '--fasrun-border-focus': brand[500],
    '--fasrun-border-control': dark ? '#737582' : '#BCBEC2',
    '--fasrun-color-border': dark ? '#393940' : strong,
    '--fasrun-color-ring': dark ? 'rgba(147, 197, 253, 0.42)' : 'rgba(37, 99, 235, 0.22)',
    '--fasrun-focus-ring': '0 0 0 2px var(--fasrun-color-ring)',
    '--fasrun-focus-ring-danger': '0 0 0 2px color-mix(in srgb, var(--fasrun-color-danger) 28%, transparent)',
    '--fasrun-shadow-brand': '0 1px 2px color-mix(in srgb, var(--fasrun-color-primary) 25%, transparent)',
    '--fasrun-shadow-inset': 'inset 0 1px 0 rgba(255, 255, 255, 0.2)',
    '--fasrun-color-waiting': status.discovery.text,
    '--fasrun-color-waiting-bg': status.discovery.bg,
    '--fasrun-color-needs-human': dark ? '#FDBA74' : '#AF390C',
    '--fasrun-color-needs-human-bg': dark ? '#402A1E' : '#FFEDD5',
    '--fasrun-color-cancelled': dark ? '#C5C5CD' : '#475569',
    '--fasrun-color-cancelled-bg': dark ? '#2B2B32' : '#E2E8F0',
    '--fasrun-color-neutral': dark ? '#E4E4E9' : '#334155',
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
