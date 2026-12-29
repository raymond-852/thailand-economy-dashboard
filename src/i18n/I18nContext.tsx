import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { UI_TEXT, type UiText } from './ui';

export type Language = 'en' | 'th';

const STORAGE_KEY = 'thailand-econ-lang';

function resolveInitialLanguage(): Language {
  if (typeof window === 'undefined') return 'en';
  try {
    const params = new URLSearchParams(window.location.search);
    const q = params.get('lang')?.toLowerCase();
    if (q === 'th' || q === 'en') return q;
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'th' || saved === 'en') return saved;
  } catch {
    // Ignore storage/URL access errors
  }
  return 'en';
}

interface I18nContextValue {
  lang: Language;
  setLang: (next: Language) => void;
  t: UiText;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'en',
  setLang: () => {},
  t: UI_TEXT.en,
});

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Language>(resolveInitialLanguage);

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
      const url = new URL(window.location.href);
      if (url.searchParams.has('lang')) {
        url.searchParams.set('lang', next);
        window.history.replaceState({}, '', url.toString());
      }
    } catch {
      // Ignore storage/history errors
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title =
      lang === 'th'
        ? 'ชีพจรเศรษฐกิจไทย — แดชบอร์ดเศรษฐกิจและแนวโน้มธุรกิจไทย'
        : 'Thailand Economy & Business Prospects Dashboard';
  }, [lang]);

  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      setLang,
      t: UI_TEXT[lang],
    }),
    [lang, setLang]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
