import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Hisab Lah",
    short_name: "Hisab Lah",
    description:
      "Split household expenses, payments and recurring bills with roommates.",
    id: "/",
    start_url: "/",
    scope: "/",
    lang: "en",
    categories: ["finance", "productivity"],
    display: "standalone",
    background_color: "#0b0c0e",
    theme_color: "#0b0c0e",
    orientation: "portrait",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/icons/icon-512-maskable.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}