import { createWorker } from "tesseract.js";

export type ReceiptOcrResult = {
  rawText: string;

  title: string;
  amount: string;
  date: string;
  category: string;

  confidence: number;
};

type OcrProgressCallback = (
  progress: number,
  status: string
) => void;

// =========================================
// MAIN OCR
// =========================================

export async function scanReceipt(
  file: File,
  onProgress?: OcrProgressCallback
): Promise<ReceiptOcrResult> {
  const worker = await createWorker("eng", 1, {
    logger(message) {
      if (
        message.status ===
          "recognizing text" &&
        typeof message.progress ===
          "number"
      ) {
        onProgress?.(
          Math.round(
            message.progress * 100
          ),
          "Reading receipt..."
        );
      } else {
        onProgress?.(
          0,
          formatStatus(
            message.status
          )
        );
      }
    },
  });

  try {
    const result =
      await worker.recognize(
        file
      );

    const text =
      result.data.text || "";

    return {
      rawText: text,

      title:
        detectMerchant(text),

      amount:
        detectAmount(text),

      date:
        detectDate(text),

      category:
        detectCategory(text),

      confidence:
        Math.round(
          result.data.confidence ||
            0
        ),
    };
  } finally {
    await worker.terminate();
  }
}

// =========================================
// MERCHANT / TITLE
// =========================================

function detectMerchant(
  text: string
) {
  const lines = cleanLines(
    text
  );

  const ignoredPatterns = [
    /^receipt$/i,
    /^invoice$/i,
    /^tax invoice$/i,
    /^cash receipt$/i,
    /^official receipt$/i,

    /^tel/i,
    /^phone/i,
    /^fax/i,

    /^gst/i,
    /^sst/i,

    /^date/i,
    /^time/i,

    /^cashier/i,
    /^table/i,
    /^order/i,
    /^receipt no/i,
    /^invoice no/i,

    /^\d+$/,
  ];

  const candidate =
    lines.find((line) => {
      if (
        line.length < 3 ||
        line.length > 60
      ) {
        return false;
      }

      if (
        ignoredPatterns.some(
          (pattern) =>
            pattern.test(line)
        )
      ) {
        return false;
      }

      // Avoid treating prices as merchant names.
      if (
        /^RM\s*[\d.,]+$/i.test(
          line
        )
      ) {
        return false;
      }

      if (
        /^[\d\s.,:/-]+$/.test(
          line
        )
      ) {
        return false;
      }

      return /[a-z]/i.test(
        line
      );
    });

  if (!candidate) {
    return "";
  }

  return titleCase(
    candidate
      .replace(
        /[^a-z0-9 &'().-]/gi,
        " "
      )
      .replace(
        /\s+/g,
        " "
      )
      .trim()
  );
}

// =========================================
// AMOUNT
// =========================================

function detectAmount(
  text: string
) {
  const lines =
    cleanLines(text);

  /*
   * Highest priority:
   *
   * GRAND TOTAL
   * TOTAL
   * AMOUNT DUE
   * NET TOTAL
   * BALANCE DUE
   */

  const priorityPatterns = [
    /\bgrand\s*total\b/i,
    /\bamount\s*due\b/i,
    /\bbalance\s*due\b/i,
    /\bnet\s*total\b/i,
    /\btotal\s*amount\b/i,
    /\btotal\b/i,
  ];

  for (const pattern of priorityPatterns) {
    const matchingLines =
      lines.filter((line) =>
        pattern.test(line)
      );

    for (
      let index =
        matchingLines.length -
        1;
      index >= 0;
      index--
    ) {
      const amount =
        extractLargestAmount(
          matchingLines[index]
        );

      if (amount) {
        return amount;
      }
    }
  }

  /*
   * Fallback:
   * inspect all RM values and return
   * the largest reasonable amount.
   */

  const rmMatches =
    Array.from(
      text.matchAll(
        /\bRM\s*([0-9]+(?:[.,][0-9]{1,2})?)/gi
      )
    );

  const amounts =
    rmMatches
      .map((match) =>
        normalizeAmount(
          match[1]
        )
      )
      .filter(
        (
          value
        ): value is number =>
          value !== null &&
          value > 0 &&
          value <
            1_000_000
      );

  if (amounts.length > 0) {
    return Math.max(
      ...amounts
    ).toFixed(2);
  }

  return "";
}

function extractLargestAmount(
  line: string
) {
  const matches =
    Array.from(
      line.matchAll(
        /(?:RM\s*)?([0-9]+(?:[.,][0-9]{1,2}))/gi
      )
    );

  const amounts =
    matches
      .map((match) =>
        normalizeAmount(
          match[1]
        )
      )
      .filter(
        (
          value
        ): value is number =>
          value !== null &&
          value > 0 &&
          value <
            1_000_000
      );

  if (amounts.length === 0) {
    return "";
  }

  return Math.max(
    ...amounts
  ).toFixed(2);
}

function normalizeAmount(
  value: string
): number | null {
  let cleaned =
    value.trim();

  // 1,234.56
  if (
    cleaned.includes(",") &&
    cleaned.includes(".")
  ) {
    cleaned =
      cleaned.replace(
        /,/g,
        ""
      );
  } else if (
    cleaned.includes(",")
  ) {
    // Malaysian receipts may OCR decimal comma.
    const parts =
      cleaned.split(",");

    if (
      parts.at(-1)
        ?.length === 2
    ) {
      cleaned =
        cleaned.replace(
          ",",
          "."
        );
    } else {
      cleaned =
        cleaned.replace(
          /,/g,
          ""
        );
    }
  }

  const parsed =
    Number(cleaned);

  if (
    !Number.isFinite(
      parsed
    )
  ) {
    return null;
  }

  return parsed;
}

// =========================================
// DATE
// =========================================

function detectDate(
  text: string
) {
  const normalized =
    text.replace(
      /\s+/g,
      " "
    );

  const numericDates =
    normalized.matchAll(
      /\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})\b/g
    );

  for (const match of numericDates) {
    const day =
      Number(match[1]);

    const month =
      Number(match[2]);

    let year =
      Number(match[3]);

    if (year < 100) {
      year += 2000;
    }

    const result =
      toDateInputValue(
        year,
        month,
        day
      );

    if (result) {
      return result;
    }
  }

  // yyyy-mm-dd

  const isoMatch =
    normalized.match(
      /\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/
    );

  if (isoMatch) {
    const result =
      toDateInputValue(
        Number(
          isoMatch[1]
        ),
        Number(
          isoMatch[2]
        ),
        Number(
          isoMatch[3]
        )
      );

    if (result) {
      return result;
    }
  }

  return "";
}

function toDateInputValue(
  year: number,
  month: number,
  day: number
) {
  if (
    year < 2000 ||
    year > 2100 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return "";
  }

  const date =
    new Date(
      year,
      month - 1,
      day
    );

  if (
    date.getFullYear() !==
      year ||
    date.getMonth() !==
      month - 1 ||
    date.getDate() !== day
  ) {
    return "";
  }

  return [
    year,
    String(
      month
    ).padStart(
      2,
      "0"
    ),
    String(
      day
    ).padStart(
      2,
      "0"
    ),
  ].join("-");
}

// =========================================
// CATEGORY
// =========================================

function detectCategory(
  text: string
) {
  const value =
    text.toLowerCase();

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
        "water",
      ],
    },

    {
      category:
        "wifi",
      keywords: [
        "unifi",
        "maxis fibre",
        "time internet",
        "internet",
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
      ],
    },

    {
      category:
        "groceries",
      keywords: [
        "lotus",
        "lotus's",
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

  for (const rule of rules) {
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

// =========================================
// HELPERS
// =========================================

function cleanLines(
  text: string
) {
  return text
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(
          /\s+/g,
          " "
        )
        .trim()
    )
    .filter(Boolean);
}

function titleCase(
  value: string
) {
  if (!value) {
    return "";
  }

  // Preserve names already mostly uppercase,
  // but make OCR output easier to read.

  return value
    .toLowerCase()
    .replace(
      /\b\w/g,
      (character) =>
        character.toUpperCase()
    );
}

function formatStatus(
  status: string
) {
  if (!status) {
    return "Preparing scanner...";
  }

  if (
    status.includes(
      "loading"
    )
  ) {
    return "Loading scanner...";
  }

  if (
    status.includes(
      "initializing"
    )
  ) {
    return "Preparing scanner...";
  }

  return "Reading receipt...";
}