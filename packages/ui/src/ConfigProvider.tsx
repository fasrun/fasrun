import { MessageHost } from './Messages.js';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { FasrunLocaleContext, useFasrunLocale, type FasrunLocale } from './locale.js';
import { FASRUN_TOKENS_CSS, type ResolvedTheme } from './tokens.js';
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
export function FasrunConfigProvider(props: FasrunConfigProviderProps) {
  const parent = useFasrunConfig();
  const nested = useContext(OverlayRoot) !== undefined;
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
          <style>{FASRUN_TOKENS_CSS}</style>
          <OverlayRoot.Provider value={root}>
            {children}
            {!nested && <MessageHost />}
          </OverlayRoot.Provider>
        </div>
      </FasrunLocaleContext.Provider>
    </Config.Provider>
  );
}
