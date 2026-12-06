import type { Metadata } from "next";
import { OpenPortal } from "./open-portal";

export const metadata: Metadata = { title: "Open your page", robots: { index: false } };

/**
 * Where the installed app (and any /portal visit without a session) lands:
 * signs in again with the link remembered on this phone, or asks for it once.
 */
export default function OpenPortalPage() {
  return <OpenPortal />;
}
