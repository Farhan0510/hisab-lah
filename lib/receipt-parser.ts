export type ParsedReceiptItem = {
    name: string;
    quantity: number;
    total: number | null;
    confidence: number;
};

export type ReceiptOcrWord = {
    text: string;
    x: number;
    y: number;
    width: number;
    height: number;
};

export type ReceiptOcrLine = {
    text: string;
    y: number;
    words: ReceiptOcrWord[];
};

export type ParsedReceipt = {
    merchant: string | null;
    date: string | null;
    total: number | null;
    subtotal: number | null;
    tax: number | null;
    items: ParsedReceiptItem[];
    warnings: string[];
};

/* =========================================================
   BASIC HELPERS
========================================================= */

function cleanLine(value: string) {
    return value
        .replace(/\s+/g, " ")
        .trim();
}

function parseMoney(value: string) {
    const cleaned = value
        .replace(/[^\d.,-]/g, "")
        .replace(/,/g, "");

    const amount = Number(cleaned);

    return Number.isFinite(amount)
        ? amount
        : null;
}

function isMoney(value: string) {
    return /^(?:RM\s*)?\d{1,6}(?:[.,]\d{2})$/i.test(
        value.trim()
    );
}

function extractMoneyValues(
    value: string
) {
    return [
        ...value.matchAll(
            /(?:RM\s*)?(\d{1,6}(?:[.,]\d{2}))/gi
        ),
    ]
        .map((match) =>
            parseMoney(match[1])
        )
        .filter(
            (
                amount
            ): amount is number =>
                amount !== null
        );
}

function moneyWords(
    line: ReceiptOcrLine
) {
    return line.words
        .filter((word) =>
            isMoney(word.text)
        )
        .map((word) => ({
            ...word,
            amount:
                parseMoney(
                    word.text
                )!,
        }));
}

function findAmountFromLine(
    line: ReceiptOcrLine
) {
    const amounts =
        moneyWords(line);

    if (
        amounts.length === 0
    ) {
        return null;
    }

    return amounts[
        amounts.length - 1
    ].amount;
}

function normalizeProductName(
    value: string
) {
    let cleaned = value
        .replace(/^[!#*•:\-]+\s*/, "")
        .replace(/\s+/g, " ")
        .replace(/\(\s+/g, "(")
        .replace(/\s+\)/g, ")")
        .replace(/[.,]+$/, "")
        .trim();

    // Fix common broken short brackets:
    // "( T." -> "(T)"
    // "(T"   -> "(T)"
    cleaned = cleaned.replace(
        /\(([A-Za-z0-9]{1,3})\.?$/,
        "($1)"
    );

    // Remove immediately duplicated OCR words:
    // LOTUSS LOTUSS MNR MNR -> LOTUSS MNR
    const words =
        cleaned.split(" ");

    const result: string[] =
        [];

    for (
        let i = 0;
        i < words.length;
        i++
    ) {
        const current =
            words[i];

        const next =
            words[i + 1];

        if (
            next &&
            current.toUpperCase() ===
            next.toUpperCase()
        ) {
            result.push(current);
            i++;
            continue;
        }

        result.push(current);
    }

    return result
        .join(" ")
        .trim();
}

function isJunkProduct(
    value: string
) {
    const upper =
        cleanLine(value)
            .toUpperCase();

    if (!upper) {
        return true;
    }

    if (
        /\bTOTAL\b/.test(
            upper
        )
    ) {
        return true;
    }

    const junk = [
        "SUBTOTAL",
        "SUB TOTAL",
        "TOTAL ITEMS",
        "ROUNDING",
"NO OF ITEMS",
"NO. OF ITEMS",
"NO OF ITEM",
"DUITNOW QR",
"DUIT NOW QR",
"AMOUNT(RM)",
"AMOUNT (RM)",
"ITEM AMOUNT",
"ITEM AMOUNT(RM)",
        "TOTAL QTY",
        "QRPAY",
        "QR PAY",
        "MASTERCARD",
        "BANKCARD",
        "BANKKARD",
        "CHANGE",
        "CHANGE DUE",
        "PAYMENT",
        "CASHIER",
        "TERMINAL",
        "BILL NO",
        "DATE",
        "TOKEN",
        "TABLE",
        "THANK YOU",
        "COME AGAIN",
        "NVIDIA",
        "GEFORCE",
        "RTX",
        "COUNT",
        "ECONOMIES",
        "PLANNING TOPICS",
        "SEARCH",
        "SIGNATURE",
        "CARD NO",
        "APPROVAL",
        "APPR CODE",
        "PRODUCT WITH",
        "BANDINGKAN",
    ];

    return junk.some(
        (text) =>
            upper === text ||
            upper.startsWith(
                `${text} `
            )
    );
}

/* =========================================================
   DATE
========================================================= */

function normalizeDate(
    value: string
) {
    // YYYY-MM-DD
    let match =
        value.match(
            /\b(20\d{2})[\/.-](\d{1,2})[\/.-](\d{1,2})\b/
        );

    if (match) {
        const month =
            Number(match[2]);

        const day =
            Number(match[3]);

        if (
            month >= 1 &&
            month <= 12 &&
            day >= 1 &&
            day <= 31
        ) {
            return `${match[1]}-${String(
                month
            ).padStart(
                2,
                "0"
            )}-${String(
                day
            ).padStart(
                2,
                "0"
            )}`;
        }
    }

    // DD/MM/YYYY
    match =
        value.match(
            /\b(\d{1,2})[\/.-](\d{1,2})[\/.-](20\d{2})\b/
        );

    if (match) {
        const day =
            Number(match[1]);

        const month =
            Number(match[2]);

        if (
            month >= 1 &&
            month <= 12 &&
            day >= 1 &&
            day <= 31
        ) {
            return `${match[3]}-${String(
                month
            ).padStart(
                2,
                "0"
            )}-${String(
                day
            ).padStart(
                2,
                "0"
            )}`;
        }
    }

    // DD/MM/YY
    match =
        value.match(
            /\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2})\b/
        );

    if (match) {
        const day =
            Number(match[1]);

        const month =
            Number(match[2]);

        const year =
            Number(match[3]);

        if (
            month >= 1 &&
            month <= 12 &&
            day >= 1 &&
            day <= 31
        ) {
            return `20${String(
                year
            ).padStart(
                2,
                "0"
            )}-${String(
                month
            ).padStart(
                2,
                "0"
            )}-${String(
                day
            ).padStart(
                2,
                "0"
            )}`;
        }
    }

    return null;
}

function detectDate(
    rawText: string,
    lines: ReceiptOcrLine[],
    warnings: string[]
) {
    const allText =
        [
            ...lines.map(
                (line) =>
                    line.text
            ),
            ...rawText.split(
                /\r?\n/
            ),
        ]
            .map(cleanLine)
            .filter(Boolean);

            // Handwritten Malaysian receipt OCR case:
//
// TARIKH 29/8/26
// can be OCRed as:
// TARIKH 2918 126
//
// The slash strokes are sometimes read as "1".
for (const value of allText) {
  const handwritten =
    value.match(
      /\bTARIKH\s+(\d{2})1(\d{1,2})\s+1(\d{2})\b/i
    );

  if (handwritten) {
    const day =
      Number(
        handwritten[1]
      );

    const month =
      Number(
        handwritten[2]
      );

    const year =
      Number(
        handwritten[3]
      );

    if (
      day >= 1 &&
      day <= 31 &&
      month >= 1 &&
      month <= 12
    ) {
      warnings.push(
        "Receipt date was reconstructed from handwritten OCR."
      );

      return `20${String(
        year
      ).padStart(
        2,
        "0"
      )}-${String(
        month
      ).padStart(
        2,
        "0"
      )}-${String(
        day
      ).padStart(
        2,
        "0"
      )}`;
    }
  }
}

    // =========================================
    // FULL YYYY-MM-DD OR DD/MM/YYYY
    // =========================================

    for (
        const value of allText
    ) {
        const fullIso =
            value.match(
                /\b(20\d{2})[\/.-](\d{1,2})[\/.-](\d{1,2})\b/
            );

        if (fullIso) {
            return `${fullIso[1]}-${String(
                Number(
                    fullIso[2]
                )
            ).padStart(
                2,
                "0"
            )}-${String(
                Number(
                    fullIso[3]
                )
            ).padStart(
                2,
                "0"
            )}`;
        }

        const fullDmy =
            value.match(
                /\b(\d{1,2})[\/.-](\d{1,2})[\/.-](20\d{2})\b/
            );

        if (fullDmy) {
            return `${fullDmy[3]}-${String(
                Number(
                    fullDmy[2]
                )
            ).padStart(
                2,
                "0"
            )}-${String(
                Number(
                    fullDmy[1]
                )
            ).padStart(
                2,
                "0"
            )}`;
        }
    }

    // =========================================
    // DAMAGED DD/MM/YY
    // =========================================

    for (
        const value of allText
    ) {
        const shortDate =
            value.match(
                /\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2})\b/
            );

        if (!shortDate) {
            continue;
        }

        const day =
            String(
                Number(
                    shortDate[1]
                )
            ).padStart(
                2,
                "0"
            );

        const month =
            String(
                Number(
                    shortDate[2]
                )
            ).padStart(
                2,
                "0"
            );

        let year =
            `20${shortDate[3]}`;

        /*
         * Receipt example:
         *
         * Inv No 290726
         * Date 29/07/20
         *
         * The date OCR lost "26", but invoice number strongly
         * suggests DDMMYY = 29 07 26.
         */

        const compactCandidates =
            allText.flatMap(
                (candidate) => [
                    ...candidate.matchAll(
                        /\b(\d{6})\b/g
                    ),
                ].map(
                    (match) =>
                        match[1]
                )
            );

        const matchingCompact =
            compactCandidates.find(
                (candidate) =>
                    candidate.slice(
                        0,
                        2
                    ) === day &&
                    candidate.slice(
                        2,
                        4
                    ) === month
            );

        if (
            matchingCompact
        ) {
            const recoveredYear =
                `20${matchingCompact.slice(
                    4,
                    6
                )}`;

            if (
                recoveredYear !==
                year
            ) {
                year =
                    recoveredYear;

                warnings.push(
                    "Receipt date was reconstructed from partially detected date/invoice text."
                );
            }
        }

        return `${year}-${month}-${day}`;
    }

    return null;
}

/* =========================================================
   RECEIPT TYPE
========================================================= */

function isPaymentSlip(
    rawText: string
) {
    const upper =
        rawText.toUpperCase();

    const paymentSignals = [
        "CONTACTLESS ENTRY",
        "APPR CODE",
        "APPROVAL CODE",
        "RRN",
        "NO PIN REQUIRED",
        "CARD ISSUER",
        "DEBIT MASTERCARD",
        "CREDIT",
        "CUSTOMER COPY",
    ].filter(
        (signal) =>
            upper.includes(signal)
    ).length;

    const itemSignals =
        upper.includes(
            "ITEM #"
        ) ||
        upper.includes(
            "QTY PRODUCT"
        ) ||
        upper.includes(
            "DESCRIPTION"
        );

    return (
        paymentSignals >= 3 &&
        !itemSignals
    );
}

/* =========================================================
   TOTAL / SUBTOTAL / TAX
========================================================= */

function nearbyAmount(
    lines: ReceiptOcrLine[],
    index: number
) {
    const same =
        findAmountFromLine(
            lines[index]
        );

    if (
        same !== null
    ) {
        return same;
    }

    // Prefer following rows.
    for (
        let offset = 1;
        offset <= 2;
        offset++
    ) {
        const next =
            lines[
            index + offset
            ];

        if (!next) {
            break;
        }

        const amount =
            findAmountFromLine(
                next
            );

        if (
            amount !== null
        ) {
            return amount;
        }

        if (
            /TOTAL|CHANGE|PAYMENT/i.test(
                next.text
            )
        ) {
            break;
        }
    }

    // Some receipts put NET TOTAL after the amount.
    for (
        let offset = 1;
        offset <= 2;
        offset++
    ) {
        const previous =
            lines[
            index - offset
            ];

        if (!previous) {
            break;
        }

        const amount =
            findAmountFromLine(
                previous
            );

        if (
            amount !== null
        ) {
            return amount;
        }
    }

    return null;
}

function detectTotals(
    rawText: string,
    lines: ReceiptOcrLine[]
) {
    let subtotal:
        | number
        | null = null;

    let tax:
        | number
        | null = null;

    const totalCandidates: {
        amount: number;
        score: number;
        y: number;
    }[] = [];

    for (
        let i = 0;
        i < lines.length;
        i++
    ) {
        const line =
            lines[i];

        const upper =
            line.text.toUpperCase();

            if (
  /總計/.test(
    line.text
  ) ||
  /\bJUMLAH\b/i.test(
    line.text
  )
) {
  const amount =
    nearbyAmount(
      lines,
      i
    );

  if (
    amount !== null &&
    amount > 0
  ) {
    totalCandidates.push({
      amount,
      score: 130,
      y: line.y,
    });
  }

  continue;
}

        if (
            /TOTAL ITEMS|TOTAL QTY/.test(
                upper
            )
        ) {
            continue;
        }

        if (
            /\bSUB\s*TOTAL\b/.test(
                upper
            )
        ) {
            subtotal =
                nearbyAmount(
                    lines,
                    i
                );

            continue;
        }

        if (
            /\b(?:SST|GST|SERVICE TAX|SERVICE CHARGE)\b/.test(
                upper
            )
        ) {
            tax =
                nearbyAmount(
                    lines,
                    i
                );

            continue;
        }

        if (
            !/\bTOTAL\b/.test(
                upper
            )
        ) {
            continue;
        }

        const amount =
            nearbyAmount(
                lines,
                i
            );

        if (
            amount === null ||
            amount <= 0
        ) {
            continue;
        }

        let score = 30;

        if (
            /\bGRAND TOTAL\b/.test(
                upper
            )
        ) {
            score += 100;
        }

        if (
            /\bNET TOTAL\b/.test(
                upper
            )
        ) {
            score += 90;
        }

        if (
            /\bJUMLAH\b/i.test(
                line.text
            ) ||
            /總計/.test(
                line.text
            )
        ) {
            const amount =
                nearbyAmount(
                    lines,
                    i
                );

            if (
                amount !== null &&
                amount > 0
            ) {
                totalCandidates.push({
                    amount,
                    score: 120,
                    y: line.y,
                });
            }

            continue;
        }

        if (
            /\bTOTAL RM\b/.test(
                upper
            )
        ) {
            score += 80;
        }

        if (
            /\bTOTAL T\b/.test(
                upper
            )
        ) {
            score += 75;
        }

        if (
            /^TOTAL\s*:?\s*$/i.test(
                line.text
            )
        ) {
            score += 70;
        }

        if (
            upper.includes(
                "MASTERCARD"
            )
        ) {
            score += 60;
        }

        if (
            /\bSLB TOTAL\b/.test(
                upper
            )
        ) {
            score -= 100;
        }

        totalCandidates.push({
            amount,
            score,
            y:
                line.y,
        });
    }

    let total:
        | number
        | null = null;

    if (
        totalCandidates.length >
        0
    ) {
        totalCandidates.sort(
            (a, b) =>
                b.score -
                a.score ||
                b.y - a.y
        );

        total =
            totalCandidates[0]
                .amount;
    }

    // Raw fallback.
    if (total === null) {
        const rawLines =
            rawText
                .split(/\r?\n/)
                .map(cleanLine)
                .filter(Boolean);

        for (
            let i = 0;
            i < rawLines.length;
            i++
        ) {
            const upper =
                rawLines[i]
                    .toUpperCase();

            if (
                /TOTAL ITEMS|TOTAL QTY/.test(
                    upper
                )
            ) {
                continue;
            }

            if (
                /\b(?:NET TOTAL|GRAND TOTAL|TOTAL T|TOTAL RM)\b/.test(
                    upper
                ) ||
                /^TOTAL:?$/i.test(
                    rawLines[i]
                )
            ) {
                const own =
                    extractMoneyValues(
                        rawLines[i]
                    );

                if (
                    own.length > 0
                ) {
                    total =
                        own[
                        own.length - 1
                        ];

                    break;
                }

                const next =
                    rawLines[
                    i + 1
                    ];

                if (
                    next &&
                    isMoney(next)
                ) {
                    total =
                        parseMoney(next);

                    break;
                }

                const previous =
                    rawLines[
                    i - 1
                    ];

                if (
                    previous &&
                    isMoney(previous)
                ) {
                    total =
                        parseMoney(
                            previous
                        );

                    break;
                }
            }
        }
    }

    if (
        total === null &&
        subtotal !== null
    ) {
        total =
            subtotal;
    }

    return {
        total,
        subtotal,
        tax,
    };
}

/* =========================================================
   MERCHANT
========================================================= */

function normalizeMerchant(
    value: string
) {
    let merchant =
        cleanLine(value)
            .replace(
                /^[^A-Za-z0-9]+/,
                ""
            )
            .replace(
                /[.,!]+$/,
                ""
            )
            .trim();

    merchant =
        merchant.replace(
            /\bLOTUS\s+S\b/i,
            "LOTUS'S"
        );

    return merchant;
}

function detectMerchant(
    rawText: string,
    lines: ReceiptOcrLine[],
    paymentSlip: boolean
) {
    const rawLines =
        rawText
            .split(/\r?\n/)
            .map(cleanLine)
            .filter(Boolean);

    // Explicit receipt footer.
    for (
        const line of rawLines
    ) {
        const match =
            line.match(
                /THANK[\s-]*YOU.*SHOPPING\s+AT\s+([A-Z0-9'& .-]+)/i
            );

        if (
            match?.[1]
        ) {
            return normalizeMerchant(
                match[1]
            );
        }
    }

    // Payment slip: bank is processor, merchant usually follows.
    if (paymentSlip) {
        for (
            const line of lines
        ) {
            if (
                /LOTUS\s*S?\s+KAJANG/i.test(
                    line.text
                )
            ) {
                return normalizeMerchant(
                    line.text
                );
            }
        }

        for (
            const line of rawLines
        ) {
            if (
                /LOTUS\s*S?\s+KAJANG/i.test(
                    line
                )
            ) {
                return normalizeMerchant(
                    line
                );
            }
        }
    }

    // Strong business name.
    for (
        const line of lines.slice(
            0,
            20
        )
    ) {
        const text =
            cleanLine(
                line.text
            );

        if (
            /\b(?:RESTAURANT|CAFE|BISTRO|MART|MARKET|SUPERMARKET|BAKERY|ECONSAVE)\b/i.test(
                text
            )
        ) {
            return normalizeMerchant(
                text
            );
        }
    }

    for (
        const line of rawLines.slice(
            0,
            20
        )
    ) {
        if (
            /\b(?:RESTAURANT|CAFE|BISTRO|MART|MARKET|SUPERMARKET|BAKERY|ECONSAVE)\b/i.test(
                line
            )
        ) {
            return normalizeMerchant(
                line
            );
        }
    }

    // Lotus word anywhere.
    for (
        const line of lines
    ) {
        if (
            line.words.some(
                (word) =>
                    /LOTUS'?S/i.test(
                        word.text
                    )
            )
        ) {
            return "LOTUS'S";
        }
    }

    // Generic short standalone heading above receipt body.
    const bodyY =
  lines.find(
    (line) =>
      /TAX INVOICE|QTY\s+PRODUCT|ITEM\s*#|JENIS\s+BARANG|KUANTITI|HARGA|JUMLAH/i.test(
        line.text
      )
  )?.y ?? Infinity;

    const ignored =
        new Set([
            "COUNT",
            "ECONOMIES",
            "PLANNING TOPICS",
            "SEARCH",
            "SIGNATURE",
            "ON",
            "CTRL",
            "SHIFT",
            "OR",
            "TOTAL",
            "BANK",
            "MB BANK",
            "CIMB BANK",
            "KAJANG",
            "THANK YOU",
            "COME AGAIN",
        ]);

    const candidates =
        lines
            .filter(
                (line) =>
                    line.y <
                    bodyY
            )
            .map(
                (line) =>
                    cleanLine(
                        line.text
                    )
            )
            .filter(
  (line) => {
    const upper =
      line.toUpperCase();

    return (
      line.length >= 3 &&
      line.length <= 35 &&
      /[A-Za-z]/.test(
        line
      ) &&
      !ignored.has(
        upper
      ) &&
      !/\d{4,}/.test(
        line
      ) &&
      !/^\d+\s+/i.test(
        line
      ) &&
      !/\b(?:ARAB|NAS|PD)\b/i.test(
        line
      ) &&
      !/JALAN|TAMAN|SEKSYEN|SELANGOR|TEL|STREET|MALL|PERSIARAN/i.test(
        line
      ) &&
      !/THANK|PLEASE|REQUEST|INVOICE|TANDATANGAN|TANOATANGAN|TERIMA OLEH|JUMLAH|總計|收貨人|經手/i.test(
        line
      ) &&
      !/\bRM\s*\d+(?:\.\d{2})?/i.test(
        line
      )
    );
  }
);

    return (
        candidates[
        candidates.length - 1
        ] ?? null
    );
}

/* =========================================================
   STRUCTURED TABLE
   Qty Product U.Price Total
========================================================= */

function parseStructuredTable(
    lines: ReceiptOcrLine[]
): ParsedReceiptItem[] {
    const headerIndex =
        lines.findIndex(
            (line) => {
                const upper =
                    line.text.toUpperCase();

                return (
                    upper.includes(
                        "QTY"
                    ) &&
                    upper.includes(
                        "PRODUCT"
                    ) &&
                    upper.includes(
                        "TOTAL"
                    )
                );
            }
        );

    if (
        headerIndex === -1
    ) {
        return [];
    }

    const header =
        lines[headerIndex];

    const productWord =
        header.words.find(
            (word) =>
                /PRODUCT/i.test(
                    word.text
                )
        );

    const priceWord =
        header.words.find(
            (word) =>
                /PRICE/i.test(
                    word.text
                )
        );

    const totalWord =
        [...header.words]
            .reverse()
            .find(
                (word) =>
                    word.text
                        .toUpperCase() ===
                    "TOTAL"
            );

    if (
        !productWord ||
        !priceWord ||
        !totalWord
    ) {
        return [];
    }

    const productStart =
        productWord.x;

    const priceStart =
        priceWord.x;

    const totalStart =
        totalWord.x;

    const items: ParsedReceiptItem[] =
        [];

    for (
        let i =
            headerIndex + 1;
        i < lines.length;
        i++
    ) {
        const line =
            lines[i];

        const upper =
            line.text.toUpperCase();

        if (
            /TOTAL ITEMS|SUB TOTAL|TOTAL RM/.test(
                upper
            )
        ) {
            break;
        }

        const quantityWord =
            line.words.find(
                (word) =>
                    word.x <
                    productStart &&
                    /^\d+(?:\.\d+)?$/.test(
                        word.text
                    )
            );

        if (!quantityWord) {
            continue;
        }

        const quantity =
            Number(
                quantityWord.text
            );

        if (
            !Number.isFinite(
                quantity
            ) ||
            quantity <= 0 ||
            quantity > 100
        ) {
            continue;
        }

        const name =
            normalizeProductName(
                line.words
                    .filter(
                        (word) =>
                            word.x >=
                            productStart -
                            20 &&
                            word.x <
                            priceStart -
                            20
                    )
                    .map(
                        (word) =>
                            word.text
                    )
                    .join(" ")
            );

        if (
            !name ||
            isJunkProduct(name)
        ) {
            continue;
        }

        const lineAmounts =
            line.words
                .filter(
                    (word) =>
                        word.x >=
                        priceStart -
                        20 &&
                        isMoney(
                            word.text
                        )
                )
                .map(
                    (word) =>
                    ({
                        x:
                            word.x,
                        amount:
                            parseMoney(
                                word.text
                            )!,
                    })
                );

        const totalSide =
            lineAmounts.filter(
                (amount) =>
                    amount.x >=
                    totalStart - 30
            );

        const total =
            totalSide[
                totalSide.length - 1
            ]?.amount ??
            lineAmounts[
                lineAmounts.length - 1
            ]?.amount ??
            null;

        items.push({
            name,
            quantity,
            total,
            confidence:
                total !== null
                    ? 0.97
                    : 0.8,
        });
    }

    return items;
}

/* =========================================================
   BARCODE RECEIPT ROWS
========================================================= */

function parseBarcodeRows(
    lines: ReceiptOcrLine[]
): ParsedReceiptItem[] {
    const items: ParsedReceiptItem[] =
        [];

    for (
        const line of lines
    ) {
        const upper =
            line.text.toUpperCase();

        if (
            /\bTOTAL\b|MASTERCARD|CHANGE|POINTS|THANK|CARD NO/i.test(
                upper
            )
        ) {
            continue;
        }

        const barcodeWords =
            line.words.filter(
                (word) =>
                    /^\d{10,15}$/.test(
                        word.text
                    )
            );

        if (
            barcodeWords.length ===
            0
        ) {
            continue;
        }

        const firstBarcode =
            barcodeWords[0];

        const priceWords =
            line.words.filter(
                (word) =>
                    word.x > 780 &&
                    isMoney(
                        word.text
                    )
            );

        if (
            priceWords.length ===
            0
        ) {
            continue;
        }

        const firstPrice =
            priceWords[0];

        const name =
            normalizeProductName(
                line.words
                    .filter(
                        (word) =>
                            word.x >
                            firstBarcode.x +
                            firstBarcode.width &&
                            word.x <
                            firstPrice.x -
                            8 &&
                            !/^\d{10,15}$/.test(
                                word.text
                            )
                    )
                    .map(
                        (word) =>
                            word.text
                    )
                    .join(" ")
            );

        if (
            !name ||
            isJunkProduct(name)
        ) {
            continue;
        }

        /*
         * If Google merged two physical rows, two barcodes
         * appearing on one reconstructed line is strong evidence
         * for two purchases.
         */
        const count =
            Math.max(
                1,
                barcodeWords.length
            );

        const firstAmount =
            parseMoney(
                firstPrice.text
            );

        if (
            firstAmount === null
        ) {
            continue;
        }

        for (
            let copy = 0;
            copy < count;
            copy++
        ) {
            items.push({
                name,
                quantity: 1,
                total:
                    firstAmount,
                confidence:
                    0.96,
            });
        }
    }

    return items;
}

/* =========================================================
   ITEM # BLOCK RECEIPTS
   Example: ECONSAVE
========================================================= */

function parseMergedQtyPrice(
    token: string
) {
    const normal =
        token.match(
            /^(\d{1,2})\s+(\d{1,4}\.\d{2})$/
        );

    if (normal) {
        return {
            quantity:
                Number(
                    normal[1]
                ),
            total:
                Number(
                    normal[2]
                ),
            confidence:
                0.96,
        };
    }

    /*
     * OCR example:
     * "1 40.90" became "140.90"
     *
     * Only apply this repair when the token has three digits
     * before decimal and starts with 1.
     */
    const merged =
        token.match(
            /^1(\d{2}\.\d{2})$/
        );

    if (merged) {
        return {
            quantity: 1,
            total:
                Number(
                    merged[1]
                ),
            confidence:
                0.86,
        };
    }

    return null;
}

function parseItemBlockRows(
    lines: ReceiptOcrLine[]
): ParsedReceiptItem[] {
    const markerIndexes =
        lines
            .map(
                (line, index) => ({
                    line,
                    index,
                })
            )
            .filter(
                ({ line }) =>
                    /ITEM\s*#\s*\d{10,15}/i.test(
                        line.text
                    )
            )
            .map(
                ({ index }) =>
                    index
            );

    if (
        markerIndexes.length ===
        0
    ) {
        return [];
    }

    const items: ParsedReceiptItem[] =
        [];

    for (
        let markerPosition = 0;
        markerPosition <
        markerIndexes.length;
        markerPosition++
    ) {
        const start =
            markerIndexes[
            markerPosition
            ] + 1;

        const end =
            markerIndexes[
            markerPosition + 1
            ] ??
            lines.findIndex(
                (
                    line,
                    index
                ) =>
                    index >= start &&
                    /\bTOTAL\b/i.test(
                        line.text
                    )
            );

        const safeEnd =
            end === -1
                ? lines.length
                : end;

        const block =
            lines.slice(
                start,
                safeEnd
            );

        let name:
            | string
            | null = null;

        let quantity = 1;

        let total:
            | number
            | null = null;

        let confidence =
            0.92;

        for (
            const row of block
        ) {
            let text =
                cleanLine(
                    row.text
                );

            if (
                !text ||
                isJunkProduct(text)
            ) {
                continue;
            }

            // Standard "1 12.00"
            const qtyPrice =
                text.match(
                    /^(\d{1,2})\s+(\d{1,4}\.\d{2})\s*\^?$/
                );

            if (qtyPrice) {
                quantity =
                    Number(
                        qtyPrice[1]
                    );

                total =
                    Number(
                        qtyPrice[2]
                    );

                continue;
            }

            /*
             * Description + qty + total:
             * MEN SLIPPER 1 12.00
             */
            const inline =
                text.match(
                    /^(.+?)\s+(\d{1,2})\s+(\d{1,4}\.\d{2})\s*\^?$/
                );

            if (inline) {
                const candidate =
                    normalizeProductName(
                        inline[1]
                    );

                if (
                    candidate &&
                    !isJunkProduct(
                        candidate
                    )
                ) {
                    name =
                        candidate;
                }

                quantity =
                    Number(
                        inline[2]
                    );

                total =
                    Number(
                        inline[3]
                    );

                continue;
            }

            /*
             * Description + corrupted "140.90"
             */
            const endToken =
                text.match(
                    /^(.+?)\s+(\d{3}\.\d{2})$/
                );

            if (endToken) {
                const repaired =
                    parseMergedQtyPrice(
                        endToken[2]
                    );

                if (repaired) {
                    const candidate =
                        normalizeProductName(
                            endToken[1]
                        );

                    if (
                        candidate &&
                        !isJunkProduct(
                            candidate
                        )
                    ) {
                        name =
                            candidate;
                    }

                    quantity =
                        repaired.quantity;

                    total =
                        repaired.total;

                    confidence =
                        repaired.confidence;

                    continue;
                }
            }

            // Standalone qty + price may have been OCRed as words.
            const words =
                text.split(
                    /\s+/
                );

            if (
                words.length === 2 &&
                /^\d{1,2}$/.test(
                    words[0]
                ) &&
                isMoney(
                    words[1]
                )
            ) {
                quantity =
                    Number(
                        words[0]
                    );

                total =
                    parseMoney(
                        words[1]
                    );

                continue;
            }

            /*
             * Alphabetic row is likely description.
             * Works even if it appears AFTER the qty/price row.
             */
            if (
                /[A-Za-z]/.test(
                    text
                ) &&
                !/^ITEM\b/i.test(
                    text
                ) &&
                !/PAYMENT|CARD|APPROVAL/i.test(
                    text
                )
            ) {
                const candidate =
                    normalizeProductName(
                        text
                    );

                if (
                    candidate &&
                    !isJunkProduct(
                        candidate
                    )
                ) {
                    name =
                        candidate;
                }
            }
        }

        if (
            name &&
            total !== null &&
            total >= 0
        ) {
            items.push({
                name,
                quantity,
                total,
                confidence,
            });
        }
    }

    return items;
}



/* =========================================================
   PRODUCT + "QTY x UNIT PRICE" RECEIPTS

   Example:

   854 CHESDALE CHEDDAR CHEESE SLICES 125G    14.40
   2 x 7.20

   Stored result:
   quantity = 2
   total    = 14.40

   The UI can derive:
   unit price = 14.40 / 2 = 7.20
========================================================= */

function parseQtyTimesPriceRows(
    rawText: string
): ParsedReceiptItem[] {
    const lines =
        rawText
            .split(/\r?\n/)
            .map(cleanLine)
            .filter(Boolean);

    const items:
        ParsedReceiptItem[] =
        [];

    for (
        let i = 0;
        i < lines.length;
        i++
    ) {
        const current =
            lines[i];

        const upper =
            current.toUpperCase();

        // Once the receipt reaches its totals/payment
        // area, product parsing must stop completely.
        if (
            /\b(?:NO\.?\s*OF\s*ITEMS?|SUB\s*TOTAL|SUBTOTAL|ROUNDING|GRAND\s+TOTAL|TOTAL|DUIT\s*NOW|DUITNOW|CHANGE|PAYMENT)\b/i.test(
                upper
            )
        ) {
            break;
        }

        /*
         * Expected quantity row:
         *
         * 1 x 16.99
         * 2 X 7.20
         * 2 × 7.20
         */
        const qtyPriceMatch =
            current.match(
                /^(\d{1,3})\s*[xX×]\s*(?:RM\s*)?(\d{1,6}(?:[.,]\d{2}))\s*$/i
            );

        if (!qtyPriceMatch) {
            continue;
        }

        const quantity =
            Number(
                qtyPriceMatch[1]
            );

        const unitPrice =
            parseMoney(
                qtyPriceMatch[2]
            );

        if (
            !Number.isFinite(
                quantity
            ) ||
            quantity <= 0 ||
            quantity > 100 ||
            unitPrice === null ||
            unitPrice < 0
        ) {
            continue;
        }

        const previous =
            lines[
                i - 1
            ];

        if (!previous) {
            continue;
        }

        const previousUpper =
            previous.toUpperCase();

        if (
            isJunkProduct(
                previous
            ) ||
            /\b(?:SUBTOTAL|ROUNDING|TOTAL|CHANGE|DUITNOW|PAYMENT)\b/.test(
                previousUpper
            )
        ) {
            continue;
        }

        /*
         * Product rows normally end in their
         * final line amount:
         *
         * 854 CHESDALE ... 125G 14.40
         */
        const amounts =
            extractMoneyValues(
                previous
            );

        const calculatedTotal =
            Math.round(
                quantity *
                    unitPrice *
                    100
            ) / 100;

        const printedTotal =
            amounts.length >
            0
                ? amounts[
                      amounts.length -
                      1
                  ]
                : null;

        /*
         * Prefer the receipt's printed line total
         * when it agrees with Qty × Unit Price.
         *
         * Otherwise use Qty × Unit Price because
         * OCR may have damaged the right-most amount.
         */
        let total =
            calculatedTotal;

        let confidence =
            0.9;

        if (
            printedTotal !==
                null &&
            Math.abs(
                printedTotal -
                    calculatedTotal
            ) <= 0.05
        ) {
            total =
                printedTotal;

            confidence =
                0.98;
        }

        /*
         * Remove the final printed amount.
         */
        let name =
            previous;

        if (
            printedTotal !==
            null
        ) {
            name =
                name.replace(
                    /\s+(?:RM\s*)?\d{1,6}(?:[.,]\d{2})\s*$/i,
                    ""
                );
        }

        /*
         * Speed Mart and similar stores often put
         * a short product code before the name:
         *
         * 854 CHESDALE ...
         * 2227 DUTCH LADY ...
         */
        name =
            name.replace(
                /^\d{2,6}\s+/,
                ""
            );

        name =
            normalizeProductName(
                name
            );

        if (
            !name ||
            !/[A-Za-z]/.test(
                name
            ) ||
            isJunkProduct(
                name
            )
        ) {
            continue;
        }

        items.push({
            name,
            quantity,
            total,
            confidence,
        });
    }

    return items;
}

/* =========================================================
   LOOSE RAW-TEXT RECEIPTS
   Example: SNAP RESTAURANT
========================================================= */

function parseAdjacentText(
    rawText: string
): ParsedReceiptItem[] {
    const lines =
        rawText
            .split(/\r?\n/)
            .map(cleanLine)
            .filter(Boolean);

    const items: ParsedReceiptItem[] =
        [];

    for (
        let i = 0;
        i < lines.length;
        i++
    ) {
        let current =
            lines[i];

        if (
            !/[A-Za-z]/.test(
                current
            ) ||
            isJunkProduct(
                current
            ) ||
            /^ITEM\s*#/i.test(
                current
            )
        ) {
            continue;
        }

        current =
            normalizeProductName(
                current
            );

        let quantity = 1;

        const previous =
            lines[
            i - 1
            ];

        if (
            previous &&
            /^\d{1,2}$/.test(
                previous
            )
        ) {
            const parsed =
                Number(previous);

            if (
                parsed > 0 &&
                parsed <= 100
            ) {
                quantity =
                    parsed;
            }
        }

        const leadingQuantity =
            current.match(
                /^(\d{1,2})\s+(.+)$/
            );

        if (
            leadingQuantity
        ) {
            quantity =
                Number(
                    leadingQuantity[1]
                );

            current =
                normalizeProductName(
                    leadingQuantity[2]
                );
        }

        /*
         * "@7.00" is unit price.
         * If qty = 2 then total = 14.
         */
        const atPrice =
            current.match(
                /^(.*?)\s*@\s*(\d+(?:\.\d{2}))$/
            );

        if (
            atPrice
        ) {
            const name =
                normalizeProductName(
                    atPrice[1]
                );

            const unitPrice =
                Number(
                    atPrice[2]
                );

            if (
                name &&
                !isJunkProduct(
                    name
                )
            ) {
                items.push({
                    name,
                    quantity,
                    total:
                        Math.round(
                            quantity *
                            unitPrice *
                            100
                        ) / 100,
                    confidence:
                        0.9,
                });
            }

            continue;
        }

        const next =
            lines[
            i + 1
            ];

        if (
            next &&
            isMoney(next)
        ) {
            const amount =
                parseMoney(next);

            if (
                amount !== null &&
                current &&
                !isJunkProduct(
                    current
                )
            ) {
                items.push({
                    name:
                        current,
                    quantity,
                    total:
                        amount,
                    confidence:
                        0.86,
                });
            }
        }
    }

    return items;
}

function parseRawStructuredTable(
    rawText: string
): ParsedReceiptItem[] {
    const lines =
        rawText
            .split(/\r?\n/)
            .map(cleanLine)
            .filter(Boolean);

    const qtyIndex =
        lines.findIndex(
            (line) =>
                /^QTY\s+PRODUCT$/i.test(
                    line
                )
        );

    if (qtyIndex === -1) {
        return [];
    }

    let endIndex =
        lines.findIndex(
            (line, index) =>
                index > qtyIndex &&
                /^TOTAL\s+ITEMS/i.test(
                    line
                )
        );

    if (endIndex === -1) {
        endIndex =
            lines.length;
    }

    const body =
        lines.slice(
            qtyIndex + 1,
            endIndex
        );

    const items: ParsedReceiptItem[] =
        [];

    for (
        let i = 0;
        i < body.length;
        i++
    ) {
        const line =
            body[i];

        // Ignore table headings if Vision placed
        // U.Price Total after Qty Product.
        if (
            /^(?:U\.?PRICE\s+TOTAL|PRICE\s+TOTAL)$/i.test(
                line
            )
        ) {
            continue;
        }

        const itemMatch =
            line.match(
                /^(\d{1,2})\s+(.+)$/
            );

        if (!itemMatch) {
            continue;
        }

        const quantity =
            Number(
                itemMatch[1]
            );

        if (
            !Number.isFinite(
                quantity
            ) ||
            quantity <= 0 ||
            quantity > 100
        ) {
            continue;
        }

        let remainder =
            cleanLine(
                itemMatch[2]
            );

        /*
         * Sometimes OCR puts the unit/total price
         * onto the product line:
         *
         * 1 NASI GORENG USA BIA. 13.50
         */
        const inlineAmounts =
            extractMoneyValues(
                remainder
            );

        if (
            inlineAmounts.length >
            0
        ) {
            remainder =
                remainder
                    .replace(
                        /\s+(?:RM\s*)?\d{1,6}(?:[.,]\d{2})\s*$/i,
                        ""
                    )
                    .trim();
        }

        const name =
            normalizeProductName(
                remainder
            );

        if (
            !name ||
            isJunkProduct(name)
        ) {
            continue;
        }

        const followingAmounts: number[] =
            [];

        for (
            let offset = 1;
            offset <= 3;
            offset++
        ) {
            const next =
                body[
                i + offset
                ];

            if (!next) {
                break;
            }

            // Stop when next product starts.
            if (
                /^\d{1,2}\s+[A-Za-z]/.test(
                    next
                )
            ) {
                break;
            }

            if (
                /^TOTAL\s+ITEMS/i.test(
                    next
                )
            ) {
                break;
            }

            if (isMoney(next)) {
                const amount =
                    parseMoney(
                        next
                    );

                if (
                    amount !== null
                ) {
                    followingAmounts.push(
                        amount
                    );
                }

                continue;
            }

            // Anything other than a price/header ends
            // this item's price block.
            if (
                !/^(?:U\.?PRICE\s+TOTAL|PRICE\s+TOTAL)$/i.test(
                    next
                )
            ) {
                break;
            }
        }

        /*
         * Receipt table normally contains:
         * unit price
         * line total
         *
         * so use the last detected amount.
         *
         * If there is only an inline amount, use that.
         */
        const total =
            followingAmounts[
            followingAmounts.length -
            1
            ] ??
            inlineAmounts[
            inlineAmounts.length -
            1
            ] ??
            null;

        if (
            total === null
        ) {
            continue;
        }

        items.push({
            name,
            quantity,
            total,
            confidence:
                0.95,
        });
    }

    return items;
}


function chooseBestItemCandidate(
    candidates: ParsedReceiptItem[][],
    receiptTotal: number | null
) {
    const usable =
        candidates.filter(
            (items) =>
                items.length > 0
        );

    if (
        usable.length === 0
    ) {
        return [];
    }

    if (
        receiptTotal === null
    ) {
        return usable.sort(
            (a, b) =>
                b.length -
                a.length
        )[0];
    }

    return usable
        .map((items) => {
            const sum =
                items.reduce(
                    (total, item) =>
                        total +
                        (item.total ??
                            0),
                    0
                );

            return {
                items,
                difference:
                    Math.abs(
                        receiptTotal -
                        sum
                    ),
            };
        })
        .sort(
            (a, b) =>
                a.difference -
                b.difference ||
                b.items.length -
                a.items.length
        )[0].items;
}

function parseGenericInvoiceTable(
    lines: ReceiptOcrLine[]
): ParsedReceiptItem[] {
    const headerIndex =
        lines.findIndex((line) => {
            const upper =
                line.text.toUpperCase();

            return (
                upper.includes("JENIS") &&
                upper.includes("BARANG") &&
                upper.includes("KUANTITI") &&
                upper.includes("HARGA") &&
                upper.includes("JUMLAH")
            );
        });

    if (headerIndex === -1) {
        return [];
    }

    const header =
        lines[headerIndex];

    const quantityHeader =
        header.words.find(
            (word) =>
                /KUANTITI/i.test(
                    word.text
                )
        );

    const priceHeader =
        header.words.find(
            (word) =>
                /HARGA/i.test(
                    word.text
                )
        );

    const totalHeader =
        header.words.find(
            (word) =>
                /JUMLAH/i.test(
                    word.text
                )
        );

    if (
        !quantityHeader ||
        !priceHeader ||
        !totalHeader
    ) {
        return [];
    }

    const quantityX =
        quantityHeader.x;

    const priceX =
        priceHeader.x;

    const totalX =
        totalHeader.x;

    const items: ParsedReceiptItem[] =
        [];

    for (
        let i = headerIndex + 1;
        i < lines.length;
        i++
    ) {
        const line =
            lines[i];

        const upper =
            line.text.toUpperCase();

        if (
            upper.includes("JUMLAH") ||
            upper.includes("TANDATANGAN") ||
            upper.includes("TERIMA OLEH") ||
            upper.includes("總計")
        ) {
            break;
        }

        const productWords =
            line.words.filter(
                (word) =>
                    word.x <
                    quantityX - 15
            );

        const quantityWords =
            line.words.filter(
                (word) =>
                    word.x >=
                    quantityX - 25 &&
                    word.x <
                    priceX - 20
            );

        const priceWords =
            line.words.filter(
                (word) =>
                    word.x >=
                    priceX - 25 &&
                    word.x <
                    totalX - 20
            );

        const totalWords =
  line.words.filter(
    (word) =>
      word.x >=
      totalX - 90
  );

        const name =
            normalizeProductName(
                productWords
                    .map(
                        (word) =>
                            word.text
                    )
                    .join(" ")
            );

        if (
            !name ||
            isJunkProduct(name)
        ) {
            continue;
        }

        const quantityText =
            quantityWords
                .map(
                    (word) =>
                        word.text
                )
                .join("");

        const quantityMatch =
            quantityText.match(
                /\d+/
            );

        const quantity =
            quantityMatch
                ? Number(
                    quantityMatch[0]
                )
                : 1;

        const totalText =
            totalWords
                .map(
                    (word) =>
                        word.text
                )
                .join(" ");

        const totalAmounts =
            extractMoneyValues(
                totalText
            );

        let total =
            totalAmounts[
            totalAmounts.length - 1
            ] ?? null;

        /*
         * Handwritten OCR sometimes separates:
         *
         * 18. 00
         * 6 00
         *
         * so recover those too.
         */
        if (total === null) {
  const joined =
    totalWords
      .map(
        (word) =>
          word.text
      )
      .join("")
      .replace(
        /\s+/g,
        ""
      );

  const repaired =
    joined.match(
      /0*(\d+)[.,](\d{2})/
    ) ??
    joined.match(
      /0*(\d+)(\d{2})$/
    );

  if (repaired) {
    total =
      Number(
        `${Number(
          repaired[1]
        )}.${repaired[2]}`
      );
  }
}

        /*
         * If no usable amount exists in total column,
         * try unit price × quantity.
         */
        if (total === null) {
            const priceText =
                priceWords
                    .map(
                        (word) =>
                            word.text
                    )
                    .join("");

            const repairedPrice =
                priceText.match(
                    /(\d+)[.,]?(\d{2})/
                );

            if (repairedPrice) {
                const unitPrice =
                    Number(
                        `${repairedPrice[1]}.${repairedPrice[2]}`
                    );

                total =
                    Math.round(
                        unitPrice *
                        quantity *
                        100
                    ) / 100;
            }
        }

        if (
            total === null
        ) {
            continue;
        }

        items.push({
            name,
            quantity:
                Number.isFinite(
                    quantity
                ) &&
                    quantity > 0
                    ? quantity
                    : 1,
            total,
            confidence:
                0.78,
        });
    }

    return items;
}

/* =========================================================
   MAIN PARSER
========================================================= */

export function parseReceiptText(
    rawText: string,
    spatialLines: ReceiptOcrLine[] = []
): ParsedReceipt {
    const warnings: string[] =
        [];

    const paymentSlip =
        isPaymentSlip(
            rawText
        );

    const date =
        detectDate(
            rawText,
            spatialLines,
            warnings
        );

    const {
        total,
        subtotal,
        tax,
    } =
        detectTotals(
            rawText,
            spatialLines
        );

    const merchant =
        detectMerchant(
            rawText,
            spatialLines,
            paymentSlip
        );

    let items: ParsedReceiptItem[] =
        [];

    if (paymentSlip) {
        warnings.push(
            "Payment slip detected. No purchase items were imported from this image."
        );
    } else {
        const structuredItems =
            parseStructuredTable(
                spatialLines
            );

        const rawStructuredItems =
            parseRawStructuredTable(
                rawText
            );

        const barcodeItems =
            parseBarcodeRows(
                spatialLines
            );

        const itemBlockItems =
            parseItemBlockRows(
                spatialLines
            );

        const adjacentItems =
            parseAdjacentText(
                rawText
            );

            const qtyTimesPriceItems =
    parseQtyTimesPriceRows(
        rawText
    );

        const genericInvoiceItems =
            parseGenericInvoiceTable(
                spatialLines
            );

        items =
    chooseBestItemCandidate(
        [
            structuredItems,
            rawStructuredItems,
            qtyTimesPriceItems,
            genericInvoiceItems,
            barcodeItems,
            itemBlockItems,
            adjacentItems,
        ],
        subtotal ??
            total
    );
    }

    if (!merchant) {
        warnings.push(
            "Merchant could not be detected confidently."
        );
    }

    if (!date) {
        warnings.push(
            "Receipt date could not be detected."
        );
    }

    if (
        total === null
    ) {
        warnings.push(
            "Receipt total could not be detected."
        );
    }

    if (
        !paymentSlip &&
        items.length === 0
    ) {
        warnings.push(
            "No item lines could be detected confidently."
        );
    }

    const itemSum =
    items.reduce(
        (sum, item) =>
            sum +
            (item.total ?? 0),
        0
    );

const expectedItemTotal =
    subtotal ??
    total;

if (
    expectedItemTotal !==
        null &&
    itemSum > 0 &&
    Math.abs(
        expectedItemTotal -
            itemSum
    ) > 0.05
) {
    warnings.push(
        `Detected items total RM ${itemSum.toFixed(
            2
        )}, which does not match receipt ${
            subtotal !== null
                ? "subtotal"
                : "total"
        } RM ${expectedItemTotal.toFixed(
            2
        )}. Review the items before saving.`
    );
}

return {
    merchant,
    date,
    total,
    subtotal,
    tax,
    items,
    warnings,
};
}