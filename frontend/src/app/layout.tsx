import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Noto_Sans_Sinhala, Noto_Sans_Tamil } from "next/font/google";
import { Providers } from "@/components/providers";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

/** Sinhala labels (Geist has no Sinhala glyphs). */
const notoSinhala = Noto_Sans_Sinhala({
  variable: "--font-sinhala",
  subsets: ["sinhala"],
});

/** Tamil, for learners who choose it in the portal; loaded only when Tamil text appears. */
const notoTamil = Noto_Sans_Tamil({
  variable: "--font-tamil",
  subsets: ["tamil"],
  preload: false,
});

export const metadata: Metadata = {
  title: {
    default: "Sonega Learners",
    template: "%s · Sonega Learners",
  },
  description: "Driving school management and online learning platform",
  applicationName: "Sonega Learners",
  // iPhone "Add to Home Screen": open full-screen with the school's name.
  appleWebApp: { capable: true, title: "Sonega", statusBarStyle: "default" },
};

/**
 * The phone's status bar matches the page (light or dark). `cover` lets the
 * installed app use the full screen; the portal pads for notches (safe-area).
 */
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${notoSinhala.variable} ${notoTamil.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-background text-foreground">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
