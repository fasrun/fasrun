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
};
const darkBrand = {
  50: '#172F51',
  100: '#233F6A',
  200: '#345586',
  300: '#3568B8',
  400: '#3B82F6',
  500: lightBrand[400],
  600: lightBrand[300],
  700: lightBrand[200],
  800: lightBrand[100],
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
  ...radii,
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
  '--fasrun-shadow-xs': '0 1px 2px rgba(15, 23, 42, 0.04)',
  '--fasrun-shadow-sm': '0 1px 3px rgba(15, 23, 42, 0.06), 0 1px 2px -1px rgba(15, 23, 42, 0.04)',
  '--fasrun-shadow-md':
    '0 0 0 1px rgba(15, 23, 42, 0.06), 0 10px 28px -6px rgba(15, 23, 42, 0.12), 0 4px 10px -2px rgba(15, 23, 42, 0.05)',
  '--fasrun-shadow-lg':
    '0 0 0 1px rgba(15, 23, 42, 0.08), 0 24px 48px -12px rgba(15, 23, 42, 0.22), 0 8px 16px -4px rgba(15, 23, 42, 0.08)',

  '--fasrun-shadow-overflow': '0 6px 16px rgba(15, 23, 42, 0.14)',
};
const darkShadows = {
  '--fasrun-shadow-xs': '0 1px 2px rgba(0, 0, 0, 0.4)',
  '--fasrun-shadow-sm': '0 1px 3px rgba(0, 0, 0, 0.6), 0 1px 2px -1px rgba(0, 0, 0, 0.4)',
  '--fasrun-shadow-md':
    '0 0 0 1px rgba(0, 0, 0, 0.6), 0 10px 28px -6px rgba(0, 0, 0, 0.42), 0 4px 10px -2px rgba(0, 0, 0, 0.5)',
  '--fasrun-shadow-lg':
    '0 0 0 1px rgba(0, 0, 0, 0.8), 0 24px 48px -12px rgba(0, 0, 0, 0.52), 0 8px 16px -4px rgba(0, 0, 0, 0.8)',

  '--fasrun-shadow-overflow': '0 8px 24px rgba(0, 0, 0, 0.52)',
};

// The interaction color is also used for fills and icons. Small text on a tinted
// background has a dedicated ink so that it can meet 4.5:1 independently.
interface Tone {
  base: string;
  hover: string;
  active: string;
  bg: string;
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
    [key + '-border']: t.border,
    [key + '-text']: t.text,
  };
}
const lightStatus = {
  success: { base: '#10965E', hover: '#16B070', active: '#0B7A4B', bg: '#ECFDF5', border: '#A7F3D0', text: '#096941' },
  warning: { base: '#D97706', hover: '#F59E0B', active: '#B45309', bg: '#FFFBEB', border: '#FDE68A', text: '#92400E' },
  danger: { base: '#DC2626', hover: '#B91C1C', active: '#991B1B', bg: '#FEF2F2', border: '#FECACA', text: '#B91C1C' },
  info: {
    base: lightBrand[500],
    hover: lightBrand[600],
    active: lightBrand[700],
    bg: lightBrand[50],
    border: lightBrand[200],
    text: lightBrand[700],
  },
};
const darkStatus = {
  success: { base: '#35D6A2', hover: '#6EE7B7', active: '#10B981', bg: '#12352E', border: '#21644E', text: '#35D6A2' },
  warning: { base: '#FCD34D', hover: '#FDE68A', active: '#FBBF24', bg: '#382C18', border: '#785B25', text: '#FCD34D' },
  danger: { base: '#FDA4AF', hover: '#FECDD3', active: '#FB7185', bg: '#441F29', border: '#80323E', text: '#FDA4AF' },
  info: { base: '#7DD3FC', hover: '#BAE6FD', active: '#38BDF8', bg: '#152E43', border: '#285577', text: '#7DD3FC' },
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
  purple: '#6D28D9',
  magenta: '#AC1259',
  gray: '#525860',
};
const darkPalette: Record<keyof typeof lightPalette, string> = {
  blue: darkBrand[600],
  red: darkStatus.danger.base,
  yellow: darkStatus.warning.base,
  orange: '#FDBA74',
  green: darkStatus.success.base,
  teal: '#5EEAD4',
  cyan: darkStatus.info.base,
  kelly: '#BEF264',
  purple: '#C4B5FD',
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
  const inverse = dark ? canvas : surface;
  const active = dark ? brand[400] : brand[700];
  return {
    ...shared,
    ...scale('brand', brand),
    ...scale('palette', dark ? darkPalette : lightPalette),
    ...(dark ? darkShadows : lightShadows),
    ...tone('success', status.success),
    ...tone('warning', status.warning),
    ...tone('danger', status.danger),
    ...tone('info', status.info),
    '--fasrun-color-primary': brand[500],
    '--fasrun-color-primary-hover': brand[600],
    '--fasrun-color-primary-active': active,
    '--fasrun-color-primary-weak': brand[50],
    '--fasrun-color-primary-weak-hover': brand[100],
    '--fasrun-color-primary-active-text': brand[700],
    '--fasrun-color-danger-hover-text': inverse,
    '--fasrun-color-accent': brand[500],
    '--fasrun-color-accent-contrast': inverse,
    '--fasrun-color-link': brand[500],
    '--fasrun-color-link-hover': brand[600],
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
    '--fasrun-color-waiting': dark ? '#DDD6FE' : '#6D28D9',
    '--fasrun-color-waiting-bg': dark ? '#302451' : '#EDE9FE',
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
  return `${selector} {\n${decls}\n}`;
}

export const FASRUN_VARIABLES_CSS = [
  '/* Generated from token-source.ts by pnpm --filter @fasrun/ui sync:tokens */',
  '/* prettier-ignore */\n' + renderCssRule(":root, [data-theme='light']", FASRUN_LIGHT_TOKENS),
  '/* prettier-ignore */\n' + renderCssRule("[data-theme='dark']", FASRUN_DARK_TOKENS),
  `.fasrun-tabular-nums {
  font-family: var(--fasrun-font-mono);
  font-variant-numeric: tabular-nums;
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
