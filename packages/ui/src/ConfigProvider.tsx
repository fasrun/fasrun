import { MessageHost } from './Messages.js';
import { createContext, useContext, useInsertionEffect, useState, type ReactNode } from 'react';
import { FasrunLocaleContext, useFasrunLocale, type FasrunLocale } from './locale.js';
import type { ResolvedTheme } from './tokens.js';
// Static hosts define this constant to allow the bundler to remove the fallback import.
declare const __FASRUN_STATIC_UI__: boolean;
export interface FasrunThemeProviderProps {
  readonly theme: ResolvedTheme;
  readonly children: ReactNode;
}

export interface FasrunConfigProviderProps {
  readonly theme?: ResolvedTheme;
  readonly children: ReactNode;
  readonly icons?: { clear?: ReactNode; expand?: ReactNode; empty?: ReactNode };
  readonly getPopupContainer?: (trigger: HTMLElement) => HTMLElement;

  readonly locale?: FasrunLocale;
  readonly timeZone?: string;
  readonly density?: 'compact' | 'default' | 'comfortable';
  readonly renderEmpty?: (context?: string) => ReactNode;
}
const Config = createContext<{
  icons: NonNullable<FasrunConfigProviderProps['icons']>;
  getPopupContainer: FasrunConfigProviderProps['getPopupContainer'];
  theme: ResolvedTheme;
  timeZone: string;
  density: NonNullable<FasrunConfigProviderProps['density']>;
  renderEmpty: FasrunConfigProviderProps['renderEmpty'];
}>({
  icons: {},
  getPopupContainer: undefined,
  theme: 'light',
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  density: 'default',
  renderEmpty: undefined,
});
export function useFasrunConfig() {
  const config = useContext(Config);
  return { ...config, locale: useFasrunLocale() };
}

// Use the configured wall clock for "today" and "now". Stored calendar values remain date strings.
export function wallClock(timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const p = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return {
    date: p['year'] + '-' + p['month'] + '-' + p['day'],
    time: p['hour'] + ':' + p['minute'] + ':' + p['second'],
  };
}
export const OverlayRoot = createContext<HTMLElement | null | undefined>(undefined);
// Multiple React roots can share a document. Release the fallback only after the last root leaves.
let fallback: HTMLStyleElement | undefined;
let owners = 0;
function useStyles(nested: boolean) {
  useInsertionEffect(() => {
    if (typeof __FASRUN_STATIC_UI__ !== 'undefined' && __FASRUN_STATIC_UI__) return;
    if (nested || typeof document === 'undefined') return;
    if (!fallback?.isConnected) {
      if (getComputedStyle(document.documentElement).getPropertyValue('--fasrun-ui-styles-loaded').trim()) return;
      fallback = document.createElement('style');
      fallback.dataset['fasrunUiStyles'] = 'fallback';
      const target = fallback;
      void import('./tokens.js').then(({ FASRUN_TOKENS_CSS }) => {
        if (target === fallback) target.textContent = FASRUN_TOKENS_CSS;
      });
      document.head.append(fallback);
    }
    owners++;
    return () => {
      owners = Math.max(0, owners - 1);
      if (owners === 0) {
        fallback?.remove();
        fallback = undefined;
      }
    };
  }, [nested]);
}
// Multiple independent React roots may share a document.
const themes = new Map<symbol, ResolvedTheme>();
let previous: { theme: string | undefined; scheme: string };
function useDocumentTheme(nested: boolean, theme: ResolvedTheme) {
  useInsertionEffect(() => {
    if (nested || typeof document === 'undefined') return;
    const html = document.documentElement;
    const owner = Symbol();
    if (!themes.size) previous = { theme: html.dataset.theme, scheme: html.style.colorScheme };
    themes.set(owner, theme);
    html.dataset.theme = theme;
    html.style.colorScheme = theme;
    return () => {
      themes.delete(owner);
      const active = [...themes.values()].at(-1);
      const restored = active ?? previous.theme;
      if (restored === undefined) delete html.dataset.theme;
      else html.dataset.theme = restored;
      html.style.colorScheme = active ?? previous.scheme;
    };
  }, [nested, theme]);
}
export function FasrunConfigProvider(props: FasrunConfigProviderProps) {
  const parent = useFasrunConfig();
  const nested = useContext(OverlayRoot) !== undefined;
  useStyles(nested);
  const {
    theme = parent.theme,
    icons = parent.icons,
    getPopupContainer = parent.getPopupContainer,
    children,
    locale = parent.locale,
    timeZone = parent.timeZone,
    density = parent.density,
    renderEmpty = parent.renderEmpty,
  } = props;
  useDocumentTheme(nested, theme);
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  return (
    <Config.Provider value={{ icons, getPopupContainer, theme, timeZone, density, renderEmpty }}>
      <FasrunLocaleContext.Provider value={locale}>
        <div
          data-fasrun-density={density}
          ref={setRoot}
          data-theme={theme}
          data-fasrun-theme-root="true"
          style={{
            backgroundColor: 'var(--fasrun-color-bg)',
            color: 'var(--fasrun-color-text-primary)',
            fontFamily: 'var(--fasrun-font-sans)',
            minHeight: '100%',
          }}
        >
          <OverlayRoot.Provider value={root}>
            {children}
            {!nested && <MessageHost />}
          </OverlayRoot.Provider>
        </div>
      </FasrunLocaleContext.Provider>
    </Config.Provider>
  );
}
