import { Button, Select, FasrunLocaleContext, useFasrunLocale, type FasrunLocale } from '@fasrun/ui';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { readPortalLocale, storePreference, applyLanguage } from './language.js';

const changeLanguage = createContext<(locale: FasrunLocale) => void>(() => {});
const languages = [
  ['zh-CN', '中文', '简体中文'],
  ['en', 'EN', 'English'],
  ['zh-TW', '繁體', '繁體中文'],
] as const;

export function PortalLanguage({ children, account }: { account: string; children: ReactNode }) {
  const [locale, setLocale] = useState(() => readPortalLocale(account));
  useEffect(() => {
    applyLanguage(locale);
  }, [locale]);
  function choose(next: FasrunLocale) {
    setLocale(next);
    storePreference(account + '.locale', next);
  }
  return (
    <FasrunLocaleContext.Provider value={locale}>
      <changeLanguage.Provider value={choose}>{children}</changeLanguage.Provider>
    </FasrunLocaleContext.Provider>
  );
}

export function LanguageSwitch({ segmented = false }: { segmented?: boolean } = {}) {
  const locale = useFasrunLocale();
  const choose = useContext(changeLanguage);
  return (
    <div role="group" aria-label="Language" className={segmented ? 'fr-segmented' : 'fr-language'}>
      {languages.map(([id, short, name]) => (
        <Button
          variant="rimless"
          embedded
          type="button"
          lang={id}
          key={id}
          data-language={id}
          aria-pressed={locale === id}
          title={name}
          onClick={() => choose(id)}
        >
          {short}
        </Button>
      ))}
      {!segmented && (
        <Select
          aria-label="Language"
          value={locale}
          onValueChange={(selectedValue) => choose(selectedValue as FasrunLocale)}
        >
          {languages.map(([id, short, name]) => (
            <option key={id} value={id} lang={id}>
              {locale === id ? short : name}
            </option>
          ))}
        </Select>
      )}
    </div>
  );
}
