"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ClipboardPaste, Loader2 } from "lucide-react";
import { SchoolLogo } from "@/components/school-logo";
import { LanguageMenu } from "@/components/portal-controls";
import { PwaSetup } from "@/components/install-app";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMounted } from "@/hooks/use-mounted";
import { I18nProvider, useT } from "@/lib/i18n";
import { rememberedPortalLink, tokenFromLink } from "@/lib/pwa";

/*
 * One automatic sign-in per 30 s: if the session still doesn't stick (cookies
 * blocked), the learner sees the form instead of the app bouncing forever.
 */
const AUTO_KEY = "portal-auto-signin-at";

function triedRecently(): boolean {
  try {
    return Date.now() - Number(window.sessionStorage.getItem(AUTO_KEY) ?? 0) < 30_000;
  } catch {
    return false;
  }
}

function markTried() {
  try {
    window.sessionStorage.setItem(AUTO_KEY, String(Date.now()));
  } catch {
    // No storage: the form shows on the next visit anyway.
  }
}

export function OpenPortal() {
  return (
    <I18nProvider>
      <PwaSetup />
      <OpenPortalScreen />
    </I18nProvider>
  );
}

function OpenPortalScreen() {
  const t = useT();
  const router = useRouter();
  const mounted = useMounted();
  const remembered = mounted && !triedRecently() ? rememberedPortalLink() : null;
  const [value, setValue] = useState("");
  const [invalid, setInvalid] = useState(false);

  // This phone already has the learner's link: straight back in.
  useEffect(() => {
    if (!remembered) return;
    markTried();
    router.replace(`/p/${remembered}`);
  }, [remembered, router]);

  function open(input: string) {
    const token = tokenFromLink(input);
    if (!token) {
      setInvalid(true);
      return;
    }
    router.replace(`/p/${token}`);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    open(value);
  }

  async function pasteFromClipboard() {
    try {
      const text = await navigator.clipboard.readText();
      setValue(text);
      setInvalid(false);
      if (tokenFromLink(text)) open(text);
    } catch {
      // Permission refused: the learner can long-press the box and paste.
    }
  }

  if (!mounted || remembered) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-5 bg-muted/40 px-4 py-12">
        <SchoolLogo size={112} priority className="shadow-md ring-1 ring-black/5" />
        {mounted ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <Loader2 className="size-4 animate-spin" aria-hidden /> {t("open.opening")}
          </p>
        ) : null}
      </main>
    );
  }

  return (
    <main className="flex flex-1 flex-col bg-muted/40 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <div className="flex justify-end p-3">
        <LanguageMenu />
      </div>
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col items-center justify-center gap-6 px-4 pb-12">
        <SchoolLogo size={104} priority className="shadow-md ring-1 ring-black/5" />
        <div className="grid gap-1.5 text-center">
          <h1 className="text-xl font-semibold">{t("open.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("open.text")}</p>
        </div>

        <form onSubmit={onSubmit} className="grid w-full gap-3 rounded-xl border bg-card p-4 shadow-xs" noValidate>
          <Label htmlFor="portal-link">{t("open.label")}</Label>
          <Input
            id="portal-link"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="https://…/p/…"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setInvalid(false);
            }}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? "portal-link-error" : "portal-link-help"}
            className="h-11"
          />
          {invalid ? (
            <p id="portal-link-error" className="text-sm text-destructive" role="alert">
              {t("open.invalid")}
            </p>
          ) : (
            <p id="portal-link-help" className="text-xs text-muted-foreground">
              {t("open.how")}
            </p>
          )}
          <div className="grid gap-2">
            <Button type="submit" size="lg" disabled={!value.trim()}>
              {t("open.button")}
            </Button>
            <Button type="button" size="lg" variant="outline" onClick={() => void pasteFromClipboard()}>
              <ClipboardPaste aria-hidden /> {t("open.paste")}
            </Button>
          </div>
        </form>

        <Link href="/auth/login" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
          {t("open.staff")}
        </Link>
      </div>
    </main>
  );
}
