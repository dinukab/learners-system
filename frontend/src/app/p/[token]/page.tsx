import { Suspense } from "react";
import type { Metadata } from "next";
import { PortalLinkSignIn } from "./portal-link-sign-in";

export const metadata: Metadata = { title: "Opening your page", robots: { index: false } };

/** A learner's personal portal link (sent by WhatsApp): signs them in and opens the portal. */
export default function PortalLinkPage() {
  return (
    <Suspense>
      <PortalLinkSignIn />
    </Suspense>
  );
}
