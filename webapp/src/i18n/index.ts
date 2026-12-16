import i18n from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';
import arAreas from './ar.areas.json';
import arApp from './ar.json';

export type Lang = 'ar' | 'en';
const LANG_KEY = 'shaqah.lang';

function savedLang(): Lang {
  try {
    const v = localStorage.getItem(LANG_KEY);
    if (v === 'en' || v === 'ar') return v;
  } catch {
    /* storage blocked: use the default */
  }
  return 'ar'; // Arabic first, like Shattab
}

// Keys are the English UI text; ar.json holds the Arabic. Unknown text stays English.
const ar = { ...arAreas, ...arApp } as Record<string, string>;

void i18n.use(initReactI18next).init({
  resources: { ar: { translation: ar }, en: { translation: {} } },
  lng: savedLang(),
  fallbackLng: false,
  keySeparator: false,
  nsSeparator: false,
  returnNull: false,
  interpolation: { prefix: '{', suffix: '}', escapeValue: false },
});

export type Args = Record<string, string | number | null | undefined>;

function fill(s: string, args?: Args) {
  if (!args) return s;
  return Object.entries(args).reduce((out, [k, v]) => out.split(`{${k}}`).join(String(v ?? '')), s);
}

export function translate(lang: Lang, en: string, args?: Args): string {
  if (!en) return '';
  return fill(lang === 'ar' ? (ar[en] ?? en) : en, args);
}

export function currentLang(): Lang {
  return i18n.language === 'en' ? 'en' : 'ar';
}

export function setLang(lang: Lang) {
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    /* fine: just not remembered */
  }
  void i18n.changeLanguage(lang);
}

export function applyDocumentLang(lang: Lang) {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}

/** `const { t, lang, ar } = useT();` re-renders when the language changes. */
export function useT() {
  const { i18n: inst } = useTranslation();
  const lang: Lang = inst.language === 'en' ? 'en' : 'ar';
  return { t: (en: string, args?: Args) => translate(lang, en, args), lang, ar: lang === 'ar' };
}

export default i18n;
