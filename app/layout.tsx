import type {
  Metadata,
  Viewport,
} from "next";

import {
  connection,
} from "next/server";

import "./globals.css";
import ServiceWorkerRegister from "./service-worker-register";

export const metadata: Metadata = {
  title: {
    default: "Hisab Lah",
    template: "%s · Hisab Lah",
  },

  description:
    "Split household expenses, balances, receipts and payments with your roommates.",

  applicationName: "Hisab Lah",

  manifest: "/manifest.webmanifest",

  appleWebApp: {
    capable: true,
    title: "Hisab Lah",
    statusBarStyle:
      "black-translucent",
  },

  icons: {
    icon: [
      {
        url: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        url: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],

    apple: [
      {
        url: "/icons/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: "#0b0c0e",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: LayoutProps<"/">) {
  // The CSP nonce (proxy.ts) is applied at request time,
  // so no page may be prerendered without one.
  await connection();

  return (
    <html
      lang="en"
      className="h-full antialiased"
    >
      <body className="min-h-full">
        {children}

        <ServiceWorkerRegister />
      </body>
    </html>
  );
}