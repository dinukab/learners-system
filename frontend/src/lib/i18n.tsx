"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { LANG_LOCALES, LANGS, MESSAGES, type Lang, type MessageKey } from "@/lib/i18n-messages";

export { LANG_NAMES, LANGS, type Lang, type MessageKey } from "@/lib/i18n-messages";

/** Most learners read Sinhala; they can switch in the header or on My account. */
const DEFAULT_LANG: Lang = "si";
const STORAGE_KEY = "portal-lang";
const CHANGE_EVENT = "portal-lang-change";

type Vars = Record<string, string | number>;
export type Translate = (key: MessageKey, vars?: Vars) => string;

function translate(lang: Lang, key: MessageKey, vars?: Vars): string {
  const text = MESSAGES[lang][key] ?? MESSAGES.en[key] ?? key;
  return vars ? text.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? `{${name}}`)) : text;
}

type I18n = { lang: Lang; locale: string; t: Translate; setLang: (lang: Lang) => void };

/** Outside the portal (staff screens) everything stays in English. */
const I18nContext = createContext<I18n>({
  lang: "en",
  locale: LANG_LOCALES.en,
  t: (key, vars) => translate("en", key, vars),
  setLang: () => {},
});

function readLang(): Lang {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return (LANGS as readonly string[]).includes(saved ?? "") ? (saved as Lang) : DEFAULT_LANG;
  } catch {
    return DEFAULT_LANG;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

/** The learner's chosen language, saved on this phone/browser. */
export function I18nProvider({ children }: { children: ReactNode }) {
  const lang = useSyncExternalStore(subscribe, readLang, () => DEFAULT_LANG);

  // Screen readers and the Sinhala/Tamil fonts follow <html lang>.
  useEffect(() => {
    const html = document.documentElement;
    const previous = html.lang;
    html.lang = lang;
    return () => {
      html.lang = previous || "en";
    };
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Private mode: the choice lasts until the page closes.
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);

  const value = useMemo<I18n>(
    () => ({ lang, locale: LANG_LOCALES[lang], t: (key, vars) => translate(lang, key, vars), setLang }),
    [lang, setLang],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  return useContext(I18nContext);
}

export function useT(): Translate {
  return useContext(I18nContext).t;
}

/** "2026-12-04" → "Friday, 4 December 2026" in the chosen language. */
export function formatLongDateIn(date: string, locale: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}
