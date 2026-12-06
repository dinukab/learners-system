"use client";

import { useTheme } from "next-themes";
import { Check, Languages, Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useMounted } from "@/hooks/use-mounted";
import { LANG_NAMES, LANGS, useI18n, type Lang, type MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const LANG_FONT: Record<Lang, string> = { si: "font-si", en: "", ta: "font-ta" };

/** Header button: pick Sinhala, English or Tamil. */
export function LanguageMenu({ className }: { className?: string }) {
  const { lang, setLang, t } = useI18n();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon" className={className} aria-label={t("settings.language")} />}
      >
        <Languages />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {LANGS.map((l) => (
          <DropdownMenuItem key={l} onClick={() => setLang(l)} className={cn("h-10 text-base", LANG_FONT[l])}>
            <span className="flex-1">{LANG_NAMES[l]}</span>
            {lang === l ? <Check className="text-primary" /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Header button: one tap between light and dark. */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const { t } = useI18n();
  const mounted = useMounted();
  const dark = mounted && resolvedTheme === "dark";
  return (
    <Button
      variant="ghost"
      size="icon"
      className={className}
      aria-label={dark ? t("theme.toLight") : t("theme.toDark")}
      title={dark ? t("theme.toLight") : t("theme.toDark")}
      onClick={() => setTheme(dark ? "light" : "dark")}
    >
      {dark ? <Sun /> : <Moon />}
    </Button>
  );
}

const THEMES: { value: "light" | "dark" | "system"; key: MessageKey; icon: LucideIcon }[] = [
  { value: "light", key: "theme.light", icon: Sun },
  { value: "dark", key: "theme.dark", icon: Moon },
  { value: "system", key: "theme.system", icon: Monitor },
];

/** "Settings" on My account: language and light/dark, with large touch targets. */
export function PortalSettingsCard() {
  const { lang, setLang, t } = useI18n();
  const { theme, setTheme } = useTheme();
  const mounted = useMounted();
  const currentTheme = mounted ? (theme ?? "light") : null;
  const option = (active: boolean) =>
    cn(
      "flex min-h-12 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
      active && "border-primary bg-primary/5 font-medium text-primary",
    );
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("settings.title")}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-6">
        <section className="grid gap-2">
          <div>
            <h2 className="text-sm font-medium">{t("settings.language")}</h2>
            <p className="text-sm text-muted-foreground">{t("settings.languageHint")}</p>
          </div>
          <div role="radiogroup" aria-label={t("settings.language")} className="grid grid-cols-3 gap-2">
            {LANGS.map((l) => (
              <button
                key={l}
                type="button"
                role="radio"
                aria-checked={lang === l}
                lang={l}
                onClick={() => setLang(l)}
                className={cn(option(lang === l), "text-base", LANG_FONT[l])}
              >
                {LANG_NAMES[l]}
              </button>
            ))}
          </div>
        </section>
        <section className="grid gap-2">
          <div>
            <h2 className="text-sm font-medium">{t("settings.appearance")}</h2>
            <p className="text-sm text-muted-foreground">{t("settings.appearanceHint")}</p>
          </div>
          <div role="radiogroup" aria-label={t("settings.appearance")} className="grid grid-cols-3 gap-2">
            {THEMES.map((choice) => (
              <button
                key={choice.value}
                type="button"
                role="radio"
                aria-checked={currentTheme === choice.value}
                onClick={() => setTheme(choice.value)}
                className={cn(option(currentTheme === choice.value), "flex-col gap-1 text-center")}
              >
                <choice.icon className="size-5" aria-hidden />
                {t(choice.key)}
              </button>
            ))}
          </div>
        </section>
      </CardContent>
    </Card>
  );
}
