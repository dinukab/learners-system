"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Download, Share, Smartphone, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMounted } from "@/hooks/use-mounted";
import { useT } from "@/lib/i18n";
import { installState, promptInstall, registerServiceWorker, subscribeInstall, type InstallState } from "@/lib/pwa";
import { cn } from "@/lib/utils";

const DISMISS_KEY = "install-dismissed-at";
const DISMISS_DAYS = 14;

/** Registers the service worker once the portal has loaded. */
export function PwaSetup() {
  useEffect(() => {
    registerServiceWorker();
  }, []);
  return null;
}

function useInstallState(): InstallState {
  // The server renders nothing ("installed"); the phone decides after hydration.
  return useSyncExternalStore(subscribeInstall, installState, () => "installed");
}

function recentlyDismissed(): boolean {
  try {
    const at = Number(window.localStorage.getItem(DISMISS_KEY) ?? 0);
    return Date.now() - at < DISMISS_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

/**
 * "Install the Sonega app": a one-tap install where the browser allows it
 * (Android Chrome), step-by-step words on iPhone and other browsers. Hidden
 * once the app is installed or opened from the home screen.
 */
export function InstallAppCard({ dismissible = false, className }: { dismissible?: boolean; className?: string }) {
  const t = useT();
  const state = useInstallState();
  const mounted = useMounted();
  const [hidden, setHidden] = useState(false);
  // localStorage is read only after hydration: the server can't know.
  if (state === "installed" || hidden || !mounted || (dismissible && recentlyDismissed())) return null;

  function dismiss() {
    try {
      window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // Private mode: hide for this visit only.
    }
    setHidden(true);
  }

  return (
    <section
      aria-labelledby="install-title"
      className={cn(
        "relative overflow-hidden rounded-xl border bg-gradient-to-br from-[#032a63] to-[#0356c5] p-4 text-white shadow-sm sm:p-5",
        className,
      )}
    >
      {dismissible ? (
        <button
          type="button"
          onClick={dismiss}
          aria-label={t("install.later")}
          className="absolute top-2 right-2 grid size-8 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none"
        >
          <X className="size-4" aria-hidden />
        </button>
      ) : null}
      <div className="flex gap-3 pr-6">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/15">
          <Smartphone className="size-6" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 id="install-title" className="font-semibold">
            {t("install.title")}
          </h2>
          <p className="mt-0.5 text-sm text-white/80">{t("install.text")}</p>
        </div>
      </div>

      {state === "prompt" ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            size="lg"
            className="bg-white text-[#032a63] hover:bg-white/90"
            onClick={() => void promptInstall()}
          >
            <Download aria-hidden /> {t("install.button")}
          </Button>
          {dismissible ? (
            <Button size="lg" variant="ghost" className="text-white hover:bg-white/10 hover:text-white" onClick={dismiss}>
              {t("install.later")}
            </Button>
          ) : null}
        </div>
      ) : (
        <p className="mt-4 flex items-start gap-2 rounded-lg bg-white/10 p-3 text-sm">
          {state === "ios" ? (
            <Share className="mt-0.5 size-4 shrink-0" aria-hidden />
          ) : (
            <Download className="mt-0.5 size-4 shrink-0" aria-hidden />
          )}
          <span>{t(state === "ios" ? "install.ios" : "install.manual")}</span>
        </p>
      )}
    </section>
  );
}
