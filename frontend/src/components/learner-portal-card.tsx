"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Link2, Mail, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormError } from "@/components/form-field";
import { StatusBadge } from "@/components/status-badge";
import { useCan, useMe } from "@/hooks/use-me";
import { api, ApiError } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { Learner } from "@/lib/learners";
import { portalLinkMessage, whatsappNumber, whatsappUrl, type PortalLink } from "@/lib/portal-link";

/** WhatsApp's own glyph (Lucide has none). */
function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4 fill-current">
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21c5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2Zm5.8 14.03c-.24.68-1.42 1.3-1.95 1.35-.5.05-.97.23-3.27-.68-2.77-1.09-4.52-3.92-4.66-4.1-.13-.18-1.11-1.48-1.11-2.82 0-1.34.7-2 .95-2.27.25-.27.54-.34.72-.34h.52c.17 0 .39-.06.61.47.24.54.79 1.88.86 2.02.07.13.11.3.02.48-.09.18-.13.29-.27.45-.13.16-.28.36-.4.48-.13.13-.27.28-.12.55.16.27.7 1.15 1.5 1.86 1.03.92 1.9 1.2 2.17 1.34.27.13.43.11.59-.07.16-.18.68-.79.86-1.06.18-.27.36-.23.61-.14.25.09 1.58.75 1.85.88.27.14.45.2.52.32.07.11.07.65-.17 1.32Z" />
    </svg>
  );
}

/**
 * How the learner gets into their portal. The main way is a personal link
 * sent by WhatsApp (no email or password needed); an emailed invitation is
 * still offered when the learner has an email address.
 */
export function LearnerPortalCard({ learner }: { learner: Learner }) {
  const can = useCan();
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const [confirmReset, setConfirmReset] = useState(false);
  const canManage = can("learner.update");
  const withdrawn = learner.status === "WITHDRAWN";
  const account = learner.portalAccount;
  const switchedOff = account?.status === "SUSPENDED" || account?.status === "DEACTIVATED";
  const waNumber = whatsappNumber(learner.mobile);
  const tz = me?.school.timezone;

  const linkKey = ["portal-link", learner.id];
  const link = useQuery({
    queryKey: linkKey,
    queryFn: ({ signal }) => api<{ link: PortalLink | null }>(`/learners/${learner.id}/portal-link`, { signal }),
    enabled: canManage,
    select: (d) => d.link,
  });
  const refresh = (saved: PortalLink) => {
    queryClient.setQueryData(linkKey, { link: saved });
    queryClient.invalidateQueries({ queryKey: ["learner", learner.id] });
    queryClient.invalidateQueries({ queryKey: ["learner-timeline", learner.id] });
  };
  const create = useMutation({
    mutationFn: () => api<PortalLink>(`/learners/${learner.id}/portal-link`, { method: "POST" }),
    onSuccess: refresh,
  });
  const reset = useMutation({
    mutationFn: () => api<PortalLink>(`/learners/${learner.id}/portal-link/reset`, { method: "POST" }),
    onSuccess: (saved) => {
      refresh(saved);
      setConfirmReset(false);
      toast.success("New link made. The old link no longer works.");
    },
  });
  const invite = useMutation({
    mutationFn: () => api<Learner>(`/learners/${learner.id}/portal-invite`, { method: "POST" }),
    onSuccess: (saved) => {
      queryClient.setQueryData(["learner", saved.id], saved);
      queryClient.invalidateQueries({ queryKey: ["learner-timeline", saved.id] });
      toast.success(`Invitation sent to ${saved.email}`);
    },
  });

  const message = (url: string) =>
    portalLinkMessage(learner.nameWithInitials, me?.school.name ?? "the driving school", url);

  async function sendOnWhatsApp() {
    if (!waNumber) return;
    // Open the window now (inside the click) so pop-up blockers allow it, then point it at WhatsApp.
    const win = window.open("", "_blank");
    try {
      const saved = link.data ?? (await create.mutateAsync());
      const target = whatsappUrl(waNumber, message(saved.url));
      if (win) win.location.href = target;
      else window.location.href = target;
    } catch {
      win?.close();
    }
  }

  async function copyLink() {
    try {
      const saved = link.data ?? (await create.mutateAsync());
      await navigator.clipboard.writeText(saved.url);
      toast.success("Link copied. Paste it into any chat.");
    } catch (error) {
      if (!(error instanceof ApiError)) toast.error("Could not copy. Select the link and copy it by hand.");
    }
  }

  const error = [create.error, reset.error, invite.error].find((e) => e instanceof ApiError) as ApiError | undefined;
  const busy = create.isPending || reset.isPending;

  let status: string;
  if (withdrawn) status = "Withdrawn learners can’t use the portal.";
  else if (switchedOff) status = "Their portal account is switched off.";
  else if (link.data?.lastUsedAt) status = `Opened ${link.data.useCount} ${link.data.useCount === 1 ? "time" : "times"}, last on ${formatDateTime(link.data.lastUsedAt, tz)}.`;
  else if (link.data) status = "Link made; not opened yet.";
  else if (account?.status === "ACTIVE") status = "They can sign in to the portal.";
  else status = "Send their personal link on WhatsApp. They tap it and they’re in — no email or password.";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Learner portal</CardTitle>
        <CardDescription>{status}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        <FormError messages={error ? error.messages : null} />

        {account?.status && account.status !== "ACTIVE" ? (
          <div className="flex items-center gap-2">
            <StatusBadge status={account.status} />
            {account.invitation ? (
              <span className="text-muted-foreground">
                Email invitation {account.invitation.expired ? "expired" : "expires"}{" "}
                {formatDateTime(account.invitation.expiresAt, tz)}
              </span>
            ) : null}
          </div>
        ) : null}

        {canManage && !withdrawn && !switchedOff ? (
          <>
            <Button
              className="bg-[#25d366] text-[#063d1b] hover:bg-[#1ebe5b] focus-visible:ring-[#25d366]/40"
              disabled={!waNumber || busy}
              onClick={sendOnWhatsApp}
            >
              <WhatsAppIcon />
              {busy ? "Preparing…" : "Send portal link on WhatsApp"}
            </Button>
            {!waNumber ? (
              <p className="text-muted-foreground">
                Add a mobile number (07X XXX XXXX) to send on WhatsApp, or copy the link below.
              </p>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" disabled={busy} onClick={copyLink}>
                <Copy />
                Copy link
              </Button>
              {link.data ? (
                <Button variant="ghost" size="sm" disabled={busy} onClick={() => setConfirmReset(true)}>
                  <RefreshCw />
                  Make a new link
                </Button>
              ) : null}
              {learner.email && (!account || account.status === "INVITED") ? (
                <Button variant="ghost" size="sm" disabled={invite.isPending} onClick={() => invite.mutate()}>
                  <Mail />
                  {invite.isPending ? "Sending…" : account ? "Resend email invitation" : "Invite by email instead"}
                </Button>
              ) : null}
            </div>

            {link.data ? (
              <p className="flex items-start gap-1.5 text-xs break-all text-muted-foreground">
                <Link2 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                {link.data.url}
              </p>
            ) : null}
          </>
        ) : null}

        {account?.lastLoginAt ? (
          <p className="text-muted-foreground">Last sign-in {formatDateTime(account.lastLoginAt, tz)}</p>
        ) : null}
      </CardContent>

      <ConfirmDialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title="Make a new link?"
        description="The old link stops working at once, and anyone using it is signed out. Use this if the link was sent to the wrong person or the phone was lost. Then send the new link."
        confirmLabel="Make new link"
        destructive
        pending={reset.isPending}
        onConfirm={() => reset.mutate()}
      />
    </Card>
  );
}
