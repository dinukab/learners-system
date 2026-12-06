import type { MetadataRoute } from "next";

/**
 * Makes the learner portal installable ("Add to Home screen"): it opens
 * full-screen at /portal with the school's icon, like an app from a store.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/portal",
    name: "Sonega Learners",
    short_name: "Sonega",
    description: "Your driving lessons, videos, payments and exams — Sonega Driving School.",
    lang: "si",
    start_url: "/portal",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "#032a63",
    categories: ["education"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
