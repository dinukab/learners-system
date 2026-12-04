"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { SchoolLogo } from "@/components/school-logo";
import { api, ApiError } from "@/lib/api";

export function PortalLinkSignIn() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [failed, setFailed] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    // Once only, even under React's development double-run.
    if (started.current) return;
    started.current = true;
    api("/auth/portal-link", { method: "POST", body: { token } })
      .then(() => {
        queryClient.clear();
        router.replace("/portal");
      })
      .catch((error: unknown) => {
        if (error instanceof ApiError || error instanceof Error) setFailed(true);
      });
  }, [token, router, queryClient]);

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-5 bg-muted/40 px-4 py-12 text-center">
      <SchoolLogo size={112} priority className="shadow-md ring-1 ring-black/5" />
      {failed ? (
        <div className="grid max-w-sm gap-2">
          <h1 className="text-lg font-semibold">This link no longer works</h1>
          <p className="font-si text-sm text-muted-foreground">
            මෙම සබැඳිය තවදුරටත් ක්‍රියා නොකරයි. කරුණාකර නව සබැඳියක් ලබා ගැනීමට පාසල අමතන්න.
          </p>
          <p className="text-sm text-muted-foreground">Please contact the school for a new link.</p>
        </div>
      ) : (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Opening your page… <span className="font-si">ඔබගේ පිටුව විවෘත වෙමින්…</span>
        </p>
      )}
    </main>
  );
}
