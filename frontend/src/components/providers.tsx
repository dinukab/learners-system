"use client";

import { useState, type ReactNode } from "react";
import { ThemeProvider } from "next-themes";
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

/** A 401 anywhere means the session ended (expired, revoked, suspended): back to login. */
function onAuthError(error: unknown) {
  if (error instanceof ApiError && error.status === 401 && typeof window !== "undefined") {
    const path = window.location.pathname;
    if (path.startsWith("/portal")) {
      // Learners come back in with the link remembered on the phone (see /p).
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/p");
    } else if (!path.startsWith("/auth") && !path.startsWith("/p/") && path !== "/p") {
      const next = encodeURIComponent(path + window.location.search);
      // A full page load on purpose: it drops every cached query of the ended session.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(`/auth/login?next=${next}&expired=1`);
    }
  }
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        queryCache: new QueryCache({ onError: onAuthError }),
        mutationCache: new MutationCache({ onError: onAuthError }),
        defaultOptions: {
          queries: {
            refetchOnWindowFocus: false,
            retry: (count, error) =>
              !(error instanceof ApiError && error.status < 500) && count < 2,
          },
        },
      }),
  );
  return (
    // Light by default; dark or "same as device" is a per-browser choice (localStorage).
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
      <QueryClientProvider client={client}>
        <TooltipProvider>
          {children}
          <Toaster richColors position="top-right" />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
