"use client";

import {
  useEffect,
  useState,
} from "react";

type ImportedItem = {
  name: string;
  quantity: number;
  amount: number;
};

type ReceiptImportPayload = {
  title?: string;
  date?: string;
  items?: ImportedItem[];
};

export default function ReceiptImportPrefill({
  defaultTitle,
  defaultDate,
}: {
  defaultTitle: string;
  defaultDate: string;
}) {
  const [
    payload,
    setPayload,
  ] = useState<ReceiptImportPayload | null>(
    null
  );

  const [
    title,
    setTitle,
  ] = useState(
    defaultTitle
  );

  const [
    shoppingDate,
    setShoppingDate,
  ] = useState(
    defaultDate
  );

  useEffect(() => {
    const raw =
      sessionStorage.getItem(
        "hisab-lah-receipt-grocery-import"
      );

    if (!raw) {
      return;
    }

    try {
      const parsed =
        JSON.parse(
          raw
        ) as ReceiptImportPayload;

      setPayload(
        parsed
      );

      if (
        parsed.title?.trim()
      ) {
        setTitle(
          parsed.title.trim()
        );
      }

      if (
        parsed.date &&
        /^\d{4}-\d{2}-\d{2}$/.test(
          parsed.date
        )
      ) {
        setShoppingDate(
          parsed.date
        );
      }
    } catch {
      sessionStorage.removeItem(
        "hisab-lah-receipt-grocery-import"
      );
    }
  }, []);

  return (
    <>
      {payload?.items &&
        payload.items.length > 0 && (
          <>
            <input
              type="hidden"
              name="ocrItems"
              value={JSON.stringify(
                payload.items
              )}
            />

            <div className="rounded-[16px] border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-4 py-3.5">
              <p className="text-xs font-semibold text-[var(--accent)]">
                Receipt items ready
              </p>

              <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
                {payload.items.length} detected item
                {payload.items.length === 1
                  ? ""
                  : "s"}{" "}
                will be added to this grocery run.
              </p>
            </div>
          </>
        )}

      <section className="overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
        <div className="p-4">
          <label
            htmlFor="title"
            className="text-xs font-medium text-[var(--text-muted)]"
          >
            Grocery run name
          </label>

          <input
            id="title"
            name="title"
            type="text"
            required
            maxLength={120}
            value={title}
            onChange={(event) =>
              setTitle(
                event.target.value
              )
            }
            placeholder="e.g. Lotus's weekly groceries"
            className="mt-2 w-full rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-3 text-sm outline-none transition placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
          />
        </div>

        <div className="border-t border-[var(--border)] p-4">
          <label
            htmlFor="shoppingDate"
            className="text-xs font-medium text-[var(--text-muted)]"
          >
            Shopping date
          </label>

          <input
            id="shoppingDate"
            name="shoppingDate"
            type="date"
            required
            value={
              shoppingDate
            }
            onChange={(event) =>
              setShoppingDate(
                event.target.value
              )
            }
            className="mt-2 w-full rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-3 text-sm outline-none transition focus:border-[var(--accent)]"
          />
        </div>
      </section>
    </>
  );
}