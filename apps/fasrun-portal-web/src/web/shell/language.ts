import type { FasrunLocale } from '@fasrun/ui';

export function preferenceKey(session?: { orgId: string; user: { memberId: string } }) {
  return 'fasrun.personal.' + (session ? JSON.stringify([session.orgId, session.user.memberId]) : 'offline');
}
export function readTheme(key: string, fallback: 'light' | 'dark') {
  try {
    const stored = localStorage.getItem(key + '.theme');
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    /* Browser storage may be blocked. */
  }
  return fallback;
}
export function storePreference(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Keep the in-memory preference. */
  }
}

export function readPortalLocale(key?: string): FasrunLocale {
  try {
    const value = (key && localStorage.getItem(key + '.locale')) ?? sessionStorage.getItem('wizardLocale');
    if (value === 'zh-CN' || value === 'en' || value === 'zh-TW') return value;
  } catch {
    // The workspace also works when browser storage is blocked.
  }
  return 'zh-CN';
}
export function applyLanguage(locale: FasrunLocale) {
  document.documentElement.lang = locale;
  const name = locale === 'en' ? 'Fasrun' : locale === 'zh-TW' ? 'Fasrun 帆馭' : 'Fasrun 帆驭';
  document.title = name + ' Team';
  return name;
}
