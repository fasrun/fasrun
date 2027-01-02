import { AlertTriangle, CheckCircle2, CircleAlert, Info, Sparkles } from './icons.js';
import type { FASRUN_PALETTE_COLORS } from './token-source.js';
export { FASRUN_PALETTE_COLORS } from './token-source.js';
export type PaletteColor = (typeof FASRUN_PALETTE_COLORS)[number];
export type FasrunSize = 'xs' | 'sm' | 'md' | 'lg';
const aliases = {
  small: 'sm',
  default: 'md',
  middle: 'md',
  medium: 'md',
  large: 'lg',
  s: 'sm',
  m: 'md',
  l: 'lg',
} as const;
export type SizeInput = FasrunSize | keyof typeof aliases;
const warned = new Set<string>();
export function warnDeprecated(key: string, message: string) {
  const dev =
    typeof process !== 'undefined'
      ? process.env['NODE_ENV'] !== 'production'
      : (import.meta as ImportMeta & { env?: { DEV?: boolean } }).env?.DEV;
  if (!dev || warned.has(key)) return;
  warned.add(key);
  console.warn('[Fasrun] ' + message);
}
export function normalizeSize(input: SizeInput = 'md', componentName = 'UI'): FasrunSize {
  if (input === 'xs' || input === 'sm' || input === 'md' || input === 'lg') return input;
  const size = aliases[input];
  warnDeprecated(
    componentName + '.size.' + input,
    componentName + ' 的 size="' + input + '" 已弃用，请使用 "' + size + '"。',
  );
  return size;
}

export type FasrunTone = 'neutral' | 'primary' | 'info' | 'success' | 'warning' | 'danger' | 'discovery';
function metadata(tone: FasrunTone, icon: typeof Info) {
  const base = '--fasrun-color-' + tone;
  return {
    icon,
    base: 'var(' + base + ')',
    bg: 'var(' + base + '-bg)',
    text: 'var(' + base + '-text)',
    border: 'var(' + base + '-border)',
  };
}
export const FASRUN_TONE_META = {
  neutral: metadata('neutral', Info),
  primary: metadata('primary', Info),
  info: metadata('info', Info),
  success: metadata('success', CheckCircle2),
  warning: metadata('warning', AlertTriangle),
  danger: metadata('danger', CircleAlert),
  discovery: metadata('discovery', Sparkles),
} satisfies Record<FasrunTone, ReturnType<typeof metadata>>;
