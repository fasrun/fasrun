import { createContext, useContext } from 'react';

export type FasrunLocale = 'zh-CN' | 'en' | 'zh-TW';
export const FasrunLocaleContext = createContext<FasrunLocale>('zh-CN');
export const useFasrunLocale = () => useContext(FasrunLocaleContext);

/** Only pass UI messages. Tenant names, descriptions and submitted text stay verbatim. */
export function createMessages(catalog: Readonly<Record<string, readonly [english: string, traditional: string]>>) {
  const forLocale =
    (locale: FasrunLocale) =>
    (source: string): string =>
      locale === 'zh-CN' ? source : (catalog[source]?.[locale === 'en' ? 0 : 1] ?? source);
  const messages = { 'zh-CN': forLocale('zh-CN'), en: forLocale('en'), 'zh-TW': forLocale('zh-TW') };
  return (locale: FasrunLocale) => messages[locale];
}
