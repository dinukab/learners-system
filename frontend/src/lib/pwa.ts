"use client";

/**
 * Installable portal ("Add to Home screen") helpers: the service worker, the
 * browser's install prompt, and the learner's personal link remembered on
 * this phone so the installed app can sign them back in.
 */

// ─── Service worker ──────────────────────────────────────────────────────────

/** Production only: in `next dev` a cached build file would hide code changes. */
export function registerServiceWorker() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  if (process.env.NODE_ENV !== "production") {
    void navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => void r.unregister()));
    return;
  }
  void navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
    // Not fatal: the portal works without it, just without the offline page.
  });
}

// ─── Install prompt ──────────────────────────────────────────────────────────

/** Chrome/Edge/Samsung Internet's install event (not in TypeScript's DOM types). */
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

if (typeof window !== "undefined") {
  // Captured as early as possible: the browser fires it once, soon after load.
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    installed = true;
    notify();
  });
}

export function subscribeInstall(listener: () => void) {
  listeners.add(listener);
  const media = window.matchMedia("(display-mode: standalone)");
  media.addEventListener("change", listener);
  return () => {
    listeners.delete(listener);
    media.removeEventListener("change", listener);
  };
}

export type InstallState = "installed" | "prompt" | "ios" | "manual";

/** What the install card should offer on this device. */
export function installState(): InstallState {
  if (installed || isStandalone()) return "installed";
  if (deferredPrompt) return "prompt";
  if (isIos()) return "ios";
  return "manual";
}

/** Shows the browser's own install dialog (Android Chrome and similar). */
export async function promptInstall(): Promise<boolean> {
  const event = deferredPrompt;
  if (!event) return false;
  await event.prompt();
  const { outcome } = await event.userChoice;
  deferredPrompt = null;
  notify();
  return outcome === "accepted";
}

/** Opened from the home-screen icon rather than in a browser tab. */
export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** iPhone/iPad (Safari has no install dialog: it is Share → Add to Home Screen). */
export function isIos(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

// ─── Remembered personal link ────────────────────────────────────────────────

const LINK_KEY = "portal-link";
const TOKEN_RE = /^[A-Za-z0-9_-]{20,128}$/;

/**
 * The learner's personal link token, kept on this phone after it signs them in,
 * so the installed app can start a new session when the old one ends.
 * Cleared on sign-out and when the school replaces the link.
 */
export function rememberPortalLink(token: string) {
  try {
    if (TOKEN_RE.test(token)) window.localStorage.setItem(LINK_KEY, token);
  } catch {
    // Private mode: nothing to remember.
  }
}

export function rememberedPortalLink(): string | null {
  try {
    const token = window.localStorage.getItem(LINK_KEY);
    return token && TOKEN_RE.test(token) ? token : null;
  } catch {
    return null;
  }
}

export function forgetPortalLink() {
  try {
    window.localStorage.removeItem(LINK_KEY);
  } catch {
    // Nothing stored.
  }
}

/** Accepts the whole WhatsApp link ("https://…/p/AbC…") or just the code. */
export function tokenFromLink(input: string): string | null {
  const text = input.trim();
  const match = text.match(/\/p\/([A-Za-z0-9_-]+)/);
  const token = match ? match[1] : text;
  return TOKEN_RE.test(token) ? token : null;
}
