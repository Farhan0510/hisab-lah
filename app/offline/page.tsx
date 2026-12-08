import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Offline",
};

// Kept self-contained (inline styles, plain link, no client JS) so it
// still renders from the service worker cache when the network is down.
export default function OfflinePage() {
  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 12,
        padding: 24,
        textAlign: "center",
      }}
    >
      <h1 style={{ fontSize: 22, fontWeight: 600, margin: 0 }}>
        You&apos;re offline
      </h1>

      <p
        style={{
          maxWidth: 320,
          margin: 0,
          color: "var(--text-secondary)",
          lineHeight: 1.5,
        }}
      >
        Hisab Lah needs a connection to show your balances and expenses.
        Nothing is stored on this device, so reconnect and try again.
      </p>

      <a
        href="/"
        style={{
          marginTop: 8,
          padding: "10px 20px",
          borderRadius: 12,
          background: "var(--accent)",
          color: "#0b0c0e",
          fontWeight: 600,
          textDecoration: "none",
        }}
      >
        Try again
      </a>
    </main>
  );
}
