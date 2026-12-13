import { createContext, useContext, useLayoutEffect, useState } from 'react';

export const SitePreferences = createContext(null);

export function useSite() {
  return useContext(SitePreferences);
}

function readPreference(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

export function useSitePreferences() {
  const [language, setLanguage] = useState(() => readPreference('resonance-language') === 'pt' ? 'pt' : 'en');
  useLayoutEffect(() => {
    document.documentElement.lang = language === 'pt' ? 'pt-BR' : 'en';
    try {
      localStorage.setItem('resonance-language', language);
    } catch {
      // The controls still work when browser storage is unavailable.
    }
  }, [language]);

  return {
    language, setLanguage,
    t: (english, portuguese) => language === 'pt' ? portuguese : english,
  };
}
