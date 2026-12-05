import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { bengali } from './translations';

type Language = 'en' | 'bn';
const STORAGE_KEY = 'nexshelf-ui-language';
const LocaleContext = createContext({ language: 'en' as Language, setLanguage: (_value: Language) => {}, t: (text: string) => text });

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'en' || saved === 'bn') return saved;
    } catch { /* Storage can be disabled. */ }
    return navigator.language.toLowerCase().startsWith('bn') ? 'bn' : 'en';
  });
  useEffect(() => {
    document.documentElement.lang = language;
    try { localStorage.setItem(STORAGE_KEY, language); } catch { /* The current selection still applies. */ }
  }, [language]);
  const t = (text: string) => language === 'bn' && Object.hasOwn(bengali, text) ? bengali[text] : text;

  return <LocaleContext.Provider value={{ language, setLanguage, t }}>{children}</LocaleContext.Provider>;
}

export const useLocale = () => useContext(LocaleContext);

export function LanguageSetting() {
  const { language, setLanguage, t } = useLocale();
  return (
    <label className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/15 px-3 py-2 text-sm">
      {t('Interface language')}
      <select value={language} onChange={event => setLanguage(event.target.value === 'bn' ? 'bn' : 'en')}
        className="rounded-md border border-white/15 bg-slate-950 px-2 py-1 text-slate-100">
        <option value="en" lang="en">English</option>
        <option value="bn" lang="bn">বাংলা</option>
      </select>
    </label>
  );
}
