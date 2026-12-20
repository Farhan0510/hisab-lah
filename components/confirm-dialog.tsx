"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

/*
 * In-app replacement for window.confirm / alert.
 *
 * Built on the native <dialog> opened with showModal(), which gives
 * a real focus trap, an inert background, Esc to close and focus
 * restore to the opener, on desktop and mobile browsers.
 *
 * Two ways to use it:
 *
 *   1. <ConfirmDialog open ... onConfirm onCancel />      (controlled)
 *   2. const { confirm, dialog } = useConfirm();          (promise style,
 *      const ok = await confirm({ title, ... });           drop-in for
 *      ... render {dialog} once in the component ...       window.confirm)
 *
 * While `pending` is true both buttons are disabled and Esc / backdrop
 * clicks do nothing, so an action can't be confirmed or dismissed twice.
 */

export type ConfirmVariant = "default" | "danger";

export type ConfirmOptions = {
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: ConfirmVariant;
};

type ConfirmDialogProps = ConfirmOptions & {
  open: boolean;
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "default",
  pending = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const dialog = ref.current;

    if (!dialog) {
      return;
    }

    if (open && !dialog.open) {
      dialog.showModal();
      // Safe default: focus Cancel, not the destructive button.
      cancelRef.current?.focus();
    }

    if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Lock page scroll behind the dialog.
  useEffect(() => {
    if (!open) {
      return;
    }

    const previous =
      document.body.style.overflow;

    document.body.style.overflow =
      "hidden";

    return () => {
      document.body.style.overflow =
        previous;
    };
  }, [open]);

  const danger = variant === "danger";

  return (
    <dialog
      ref={ref}
      aria-labelledby="confirm-dialog-title"
      aria-describedby={
        description
          ? "confirm-dialog-description"
          : undefined
      }
      onCancel={(event) => {
        // Esc: let React state close it, never the browser alone.
        event.preventDefault();

        if (!pending) {
          onCancel();
        }
      }}
      onClick={(event) => {
        // Click on the backdrop (the <dialog> itself).
        if (
          event.target === ref.current &&
          !pending
        ) {
          onCancel();
        }
      }}
      className="m-auto w-[calc(100%-2.5rem)] max-w-sm rounded-[22px] border border-[var(--border-strong)] bg-[var(--surface)] p-0 text-[var(--text-primary)] shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-[2px]"
    >
      <div className="p-5">
        <h2
          id="confirm-dialog-title"
          className="text-[17px] font-semibold tracking-[-0.02em]"
        >
          {title}
        </h2>

        {description && (
          <div
            id="confirm-dialog-description"
            className="mt-2 text-sm leading-6 text-[var(--text-secondary)]"
          >
            {description}
          </div>
        )}

        <div className="mt-5 grid grid-cols-2 gap-2">
          <button
            ref={cancelRef}
            type="button"
            disabled={pending}
            onClick={onCancel}
            className="rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] py-3 text-sm font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {cancelLabel}
          </button>

          <button
            type="button"
            disabled={pending}
            onClick={onConfirm}
            className={`rounded-[14px] py-3 text-sm font-semibold transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 ${
              danger
                ? "border border-[var(--danger)]/40 bg-[var(--danger-soft)] text-[var(--danger)] hover:border-[var(--danger)]/60"
                : "bg-[var(--accent)] text-[#0b0d10]"
            }`}
          >
            {pending
              ? "Working..."
              : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}

/*
 * Promise-style helper: a drop-in for `window.confirm(...)`.
 *
 * confirm(options)         resolves true/false and closes the dialog
 *                          as soon as the user answers.
 * confirm(options, run)    on Confirm, keeps the dialog open with its
 *                          buttons disabled ("Working...") until
 *                          `run()` settles, then closes. Prefer this
 *                          for server actions: a fast second tap can't
 *                          confirm twice, and it can't fall through
 *                          to whatever is underneath the closed dialog.
 */
export function useConfirm() {
  const [options, setOptions] =
    useState<ConfirmOptions | null>(null);

  const resolver = useRef<
    ((value: boolean) => void) | null
  >(null);

  const handler = useRef<
    (() => Promise<unknown>) | null
  >(null);

  const running = useRef(false);

  const [pending, setPending] =
    useState(false);

  const settle = useCallback(
    (value: boolean) => {
      resolver.current?.(value);
      resolver.current = null;
      handler.current = null;
      running.current = false;
      setPending(false);
      setOptions(null);
    },
    []
  );

  const confirm = useCallback(
    (
      next: ConfirmOptions,
      run?: () => Promise<unknown>
    ) =>
      new Promise<boolean>((resolve) => {
        // A second call while open cancels the first.
        resolver.current?.(false);
        resolver.current = resolve;
        handler.current = run ?? null;
        setOptions(next);
      }),
    []
  );

  const onConfirm = useCallback(async () => {
    if (running.current) {
      return;
    }

    const run = handler.current;

    if (!run) {
      settle(true);
      return;
    }

    running.current = true;
    setPending(true);

    try {
      await run();
    } finally {
      settle(true);
    }
  }, [settle]);

  const dialog = (
    <ConfirmDialog
      open={options !== null}
      title={options?.title ?? ""}
      description={options?.description}
      confirmLabel={options?.confirmLabel}
      cancelLabel={options?.cancelLabel}
      variant={options?.variant}
      pending={pending}
      onConfirm={onConfirm}
      onCancel={() => settle(false)}
    />
  );

  return { confirm, dialog };
}
