"use client";

import { useEffect, useState } from "react";

const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID ?? "dev";

export default function ServiceWorkerRegister() {
  const [waitingWorker, setWaitingWorker] =
    useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (
      !("serviceWorker" in navigator) ||
      process.env.NODE_ENV !== "production"
    ) {
      return;
    }

    let reloading = false;

    const onControllerChange = () => {
      if (reloading) {
        return;
      }

      reloading = true;
      window.location.reload();
    };

    navigator.serviceWorker.addEventListener(
      "controllerchange",
      onControllerChange
    );

    // A worker only counts as an "update" when one is already
    // controlling the page; the first install needs no prompt.
    const watch = (registration: ServiceWorkerRegistration) => {
      if (
        registration.waiting &&
        navigator.serviceWorker.controller
      ) {
        setWaitingWorker(registration.waiting);
      }

      registration.addEventListener("updatefound", () => {
        const installing = registration.installing;

        installing?.addEventListener("statechange", () => {
          if (
            installing.state === "installed" &&
            navigator.serviceWorker.controller
          ) {
            setWaitingWorker(installing);
          }
        });
      });
    };

    let registration: ServiceWorkerRegistration | undefined;

    // The build ID in the URL makes each deploy a new worker script.
    navigator.serviceWorker
      .register(`/sw.js?v=${BUILD_ID}`)
      .then((reg) => {
        registration = reg;
        watch(reg);
      })
      .catch((error) => {
        console.error(
          "Service worker registration failed:",
          error
        );
      });

    const checkForUpdate = () => {
      if (document.visibilityState === "visible") {
        registration?.update().catch(() => {});
      }
    };

    document.addEventListener(
      "visibilitychange",
      checkForUpdate
    );

    return () => {
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        onControllerChange
      );
      document.removeEventListener(
        "visibilitychange",
        checkForUpdate
      );
    };
  }, []);

  if (!waitingWorker) {
    return null;
  }

  return (
    <div
      role="status"
      className="fixed inset-x-0 z-[60] flex justify-center px-4"
      style={{
        bottom:
          "calc(env(safe-area-inset-bottom) + 84px)",
      }}
    >
      <div className="flex items-center gap-3 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-raised)] px-4 py-3 text-sm shadow-lg">
        <span>New version available</span>

        <button
          type="button"
          onClick={() =>
            waitingWorker.postMessage({
              type: "SKIP_WAITING",
            })
          }
          className="rounded-lg bg-[var(--accent)] px-3 py-1.5 font-semibold text-[#0b0c0e] active:scale-95"
        >
          Refresh
        </button>
      </div>
    </div>
  );
}
