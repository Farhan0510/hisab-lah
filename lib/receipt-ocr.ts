import {
  parseReceiptText,
  type ParsedReceiptItem,
  type ReceiptOcrLine,
} from "@/lib/receipt-parser";

export type ReceiptOcrResult = {
  rawText: string;

  title: string;
  amount: string;
  date: string;
  category: string;

  confidence: number;

  items: ParsedReceiptItem[];
  warnings: string[];

  receiptType:
    | "purchase"
    | "payment_slip";
};

type OcrProgressCallback = (
  progress: number,
  status: string
) => void;

type ReceiptOcrApiResponse = {
  ok?: boolean;
  text?: string;
  characters?: number;
  provider?: string;
  lines?: ReceiptOcrLine[];
  error?: string;
};

/* =========================================================
   MAIN OCR
========================================================= */

export async function scanReceipt(
  file: File,
  onProgress?: OcrProgressCallback
): Promise<ReceiptOcrResult> {
  onProgress?.(
    10,
    "Preparing receipt..."
  );

  const formData =
    new FormData();

  formData.append(
    "file",
    file
  );

  onProgress?.(
    30,
    "Sending receipt for smart scan..."
  );

  const response =
    await fetch(
      "/api/receipt-ocr",
      {
        method: "POST",
        body: formData,
      }
    );

  onProgress?.(
    70,
    "Reading receipt..."
  );

  let data:
    | ReceiptOcrApiResponse
    | null = null;

  try {
    data =
      (await response.json()) as ReceiptOcrApiResponse;
  } catch {
    data = null;
  }

  if (
    !response.ok ||
    !data?.ok
  ) {
    throw new Error(
      data?.error ||
        "Receipt scan failed."
    );
  }

  const rawText =
    data.text || "";

  if (
    !rawText.trim()
  ) {
    throw new Error(
      "No readable text was found on this receipt."
    );
  }

  onProgress?.(
    85,
    "Understanding receipt..."
  );

  const parsed =
    parseReceiptText(
      rawText,
      data.lines ?? []
    );

  const receiptType =
    detectReceiptType(
      rawText
    );

  const category =
    detectCategory(
      rawText,
      parsed.merchant
    );

  const confidence =
    calculateOverallConfidence({
      merchant:
        parsed.merchant,
      date:
        parsed.date,
      total:
        parsed.total,
      items:
        parsed.items,
      warnings:
        parsed.warnings,
      receiptType,
    });

  onProgress?.(
    100,
    "Receipt scanned"
  );

  return {
    rawText,

    title:
      parsed.merchant || "",

    amount:
      parsed.total !== null
        ? parsed.total.toFixed(
            2
          )
        : "",

    date:
      parsed.date || "",

    category,

    confidence,

    items:
      parsed.items,

    warnings:
      parsed.warnings,

    receiptType,
  };
}

/* =========================================================
   RECEIPT TYPE
========================================================= */

function detectReceiptType(
  text: string
):
  | "purchase"
  | "payment_slip" {
  const upper =
    text.toUpperCase();

  const paymentSignals = [
    "CONTACTLESS ENTRY",
    "APPR CODE",
    "APPROVAL CODE",
    "RRN:",
    "NO PIN REQUIRED",
    "NO SIGNATURE REQUIRED",
    "CUSTOMER COPY",
    "DEBIT MASTERCARD",
    "CARD ISSUER",
  ];

  const matches =
    paymentSignals.filter(
      (signal) =>
        upper.includes(
          signal
        )
    ).length;

  const purchaseSignals = [
    "QTY PRODUCT",
    "ITEM #",
    "JENIS BARANG",
    "KUANTITI",
    "U.PRICE",
  ];

  const hasPurchaseTable =
    purchaseSignals.some(
      (signal) =>
        upper.includes(
          signal
        )
    );

  if (
    matches >= 3 &&
    !hasPurchaseTable
  ) {
    return "payment_slip";
  }

  return "purchase";
}

/* =========================================================
   CATEGORY
========================================================= */

function detectCategory(
  text: string,
  merchant:
    | string
    | null
) {
  const value =
    `${merchant || ""} ${text}`
      .toLowerCase();

  const rules: {
    category: string;
    keywords: string[];
  }[] = [
    {
      category:
        "electricity",
      keywords: [
        "tenaga nasional",
        "tnb",
        "electricity",
        "electric",
      ],
    },

    {
      category:
        "water",
      keywords: [
        "air selangor",
        "water bill",
      ],
    },

    {
      category:
        "wifi",
      keywords: [
        "unifi",
        "maxis fibre",
        "time internet",
        "broadband",
        "wifi",
      ],
    },

    {
      category:
        "transport",
      keywords: [
        "grab",
        "airasia ride",
        "rapid kl",
        "petronas",
        "shell",
        "caltex",
        "parking",
        "toll",
        "touch n go",
        "touch 'n go",
      ],
    },

    {
      category:
        "groceries",
      keywords: [
        "lotus",
        "lotus's",
        "econsave",
        "aeon",
        "jaya grocer",
        "village grocer",
        "99 speedmart",
        "speedmart",
        "mydin",
        "giant",
        "supermarket",
        "grocery",
        "groceries",
      ],
    },

    {
      category:
        "food",
      keywords: [
        "restaurant",
        "restoran",
        "mamak",
        "cafe",
        "coffee",
        "food",
        "mcdonald",
        "kfc",
        "subway",
        "starbucks",
        "tealive",
        "zus coffee",
      ],
    },

    {
      category:
        "household",
      keywords: [
        "ikea",
        "mr diy",
        "mr.diy",
        "daiso",
        "hardware",
        "household",
        "cleaning",
      ],
    },

    {
      category:
        "rent",
      keywords: [
        "rent",
        "rental",
      ],
    },
  ];

  for (
    const rule of rules
  ) {
    if (
      rule.keywords.some(
        (keyword) =>
          value.includes(
            keyword
          )
      )
    ) {
      return rule.category;
    }
  }

  return "other";
}

/* =========================================================
   CONFIDENCE
========================================================= */

function calculateOverallConfidence({
  merchant,
  date,
  total,
  items,
  warnings,
  receiptType,
}: {
  merchant:
    | string
    | null;

  date:
    | string
    | null;

  total:
    | number
    | null;

  items: ParsedReceiptItem[];

  warnings: string[];

  receiptType:
    | "purchase"
    | "payment_slip";
}) {
  let score = 0;

  /*
   * Core fields:
   * merchant 20
   * date     20
   * total    30
   * items    30
   */

  if (merchant) {
    score += 20;
  }

  if (date) {
    score += 20;
  }

  if (
    total !== null
  ) {
    score += 30;
  }

  if (
    receiptType ===
    "payment_slip"
  ) {
    /*
     * Payment slips intentionally
     * have no purchased item rows.
     */
    score += 25;
  } else if (
    items.length > 0
  ) {
    const averageItemConfidence =
      items.reduce(
        (
          sum,
          item
        ) =>
          sum +
          item.confidence,
        0
      ) /
      items.length;

    score +=
      averageItemConfidence *
      30;
  }

  const mismatch =
    warnings.some(
      (warning) =>
        warning.includes(
          "does not match receipt total"
        )
    );

  if (mismatch) {
    score -= 15;
  }

  const reconstructedDate =
    warnings.some(
      (warning) =>
        warning
          .toLowerCase()
          .includes(
            "date was reconstructed"
          )
    );

  if (reconstructedDate) {
    score -= 5;
  }

  return Math.max(
    0,
    Math.min(
      100,
      Math.round(score)
    )
  );
}