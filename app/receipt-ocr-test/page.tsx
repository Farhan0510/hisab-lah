"use client";

import { useState } from "react";
import {
    prepareReceiptImage,
    type PreparedReceiptImage,
} from "@/lib/receipt-image";
import {
    parseReceiptText,
    type ParsedReceipt,
} from "@/lib/receipt-parser";

type OcrWord = {
    text: string;
    x: number;
    y: number;
    width: number;
    height: number;
};

type OcrLine = {
    text: string;
    y: number;
    words: OcrWord[];
};

type OcrResult = {
    ok: boolean;
    text?: string;
    lines?: OcrLine[];
    characters?: number;
    error?: string;
};

function size(bytes: number) {
    return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function money(value: number | null) {
    if (value === null) {
        return "—";
    }

    return `RM ${value.toFixed(2)}`;
}

export default function ReceiptOcrTestPage() {
    const [file, setFile] =
        useState<File | null>(null);

    const [prepared, setPrepared] =
        useState<PreparedReceiptImage | null>(null);

    const [result, setResult] =
        useState<OcrResult | null>(null);

    const [parsed, setParsed] =
        useState<ParsedReceipt | null>(null);

    const [loading, setLoading] =
        useState(false);

    const [stage, setStage] =
        useState("");

    async function handleScan() {
        if (!file) {
            alert("Choose a receipt first.");
            return;
        }

        try {
            setLoading(true);
            setResult(null);
            setParsed(null);
            setPrepared(null);

            setStage("Converting & compressing...");

            const processed =
                await prepareReceiptImage(file);

            setPrepared(processed);

            setStage("Scanning with Google Vision...");

            const formData =
                new FormData();

            formData.append(
                "file",
                processed.file
            );

            const response =
                await fetch(
                    "/api/receipt-ocr",
                    {
                        method: "POST",
                        body: formData,
                    }
                );

            const data =
                (await response.json()) as OcrResult;

            setResult(data);

            if (
                data.ok &&
                data.text
            ) {
                setStage(
                    "Parsing receipt..."
                );

                const parsedReceipt =
                    parseReceiptText(
                        data.text,
                        data.lines ?? []
                    );
                setParsed(
                    parsedReceipt
                );
            }
        } catch (error) {
            console.error(error);

            setResult({
                ok: false,
                error:
                    error instanceof Error
                        ? error.message
                        : "Receipt processing failed.",
            });
        } finally {
            setLoading(false);
            setStage("");
        }
    }

    return (
        <main className="min-h-screen bg-[#0b0c0e] px-6 py-8 text-white">
            <div className="mx-auto max-w-xl">
                <h1 className="text-3xl font-semibold">
                    Google Vision OCR Test
                </h1>

                <p className="mt-3 text-[#b8bdc3]">
                    HEIC → JPEG → compressed → Google Vision → receipt parser
                </p>

                <div className="mt-8 rounded-2xl border border-[#303438] bg-[#151719] p-5">
                    <input
                        type="file"
                        accept="image/*,.heic,.heif"
                        onChange={(e) => {
                            const selected =
                                e.target.files?.[0] ??
                                null;

                            setFile(selected);
                            setPrepared(null);
                            setResult(null);
                            setParsed(null);
                        }}
                    />

                    {file && (
                        <div className="mt-5">
                            <p className="font-semibold">
                                {file.name}
                            </p>

                            <p className="mt-1 text-sm text-[#b8bdc3]">
                                Original: {size(file.size)}
                            </p>
                        </div>
                    )}

                    <button
                        type="button"
                        onClick={handleScan}
                        disabled={!file || loading}
                        style={{
                            display: "block",
                            width: "100%",
                            marginTop: "24px",
                            padding: "14px",
                            borderRadius: "14px",
                            background:
                                !file || loading
                                    ? "#41464c"
                                    : "#72d391",
                            color: "#0b0c0e",
                            fontWeight: 700,
                            cursor:
                                !file || loading
                                    ? "not-allowed"
                                    : "pointer",
                        }}
                    >
                        {loading
                            ? stage || "Processing..."
                            : "Scan receipt"}
                    </button>
                </div>

                {prepared && (
                    <div className="mt-5 rounded-2xl border border-[#303438] bg-[#151719] p-5">
                        <p className="font-semibold text-[#72d391]">
                            Image prepared successfully
                        </p>

                        <p className="mt-3 text-sm">
                            Original:{" "}
                            {size(
                                prepared.originalBytes
                            )}
                        </p>

                        <p className="mt-1 text-sm">
                            Compressed:{" "}
                            {size(
                                prepared.finalBytes
                            )}
                        </p>

                        <p className="mt-1 text-sm">
                            Resolution:{" "}
                            {prepared.width} ×{" "}
                            {prepared.height}
                        </p>

                        <p className="mt-1 text-sm">
                            Reduction:{" "}
                            {Math.round(
                                (1 -
                                    prepared.compressionRatio) *
                                100
                            )}
                            %
                        </p>
                    </div>
                )}

                {parsed && (
                    <section className="mt-5 rounded-2xl border border-[#303438] bg-[#151719] p-5">
                        <div className="flex items-center justify-between gap-3">
                            <h2 className="text-xl font-semibold">
                                Receipt Preview
                            </h2>

                            <span className="rounded-full bg-[#72d391]/10 px-2.5 py-1 text-xs font-medium text-[#72d391]">
                                Parsed
                            </span>
                        </div>

                        <div className="mt-5 grid grid-cols-2 gap-3">
                            <div className="rounded-xl bg-[#1d2023] p-3">
                                <p className="text-xs text-[#7e858d]">
                                    Merchant
                                </p>

                                <p className="mt-1 text-sm font-semibold">
                                    {parsed.merchant ||
                                        "Not detected"}
                                </p>
                            </div>

                            <div className="rounded-xl bg-[#1d2023] p-3">
                                <p className="text-xs text-[#7e858d]">
                                    Date
                                </p>

                                <p className="mt-1 text-sm font-semibold">
                                    {parsed.date ||
                                        "Not detected"}
                                </p>
                            </div>

                            <div className="rounded-xl bg-[#1d2023] p-3">
                                <p className="text-xs text-[#7e858d]">
                                    Total
                                </p>

                                <p className="mt-1 text-sm font-semibold">
                                    {money(
                                        parsed.total
                                    )}
                                </p>
                            </div>

                            <div className="rounded-xl bg-[#1d2023] p-3">
                                <p className="text-xs text-[#7e858d]">
                                    Subtotal
                                </p>

                                <p className="mt-1 text-sm font-semibold">
                                    {money(
                                        parsed.subtotal
                                    )}
                                </p>
                            </div>

                            <div className="rounded-xl bg-[#1d2023] p-3">
                                <p className="text-xs text-[#7e858d]">
                                    Tax
                                </p>

                                <p className="mt-1 text-sm font-semibold">
                                    {money(
                                        parsed.tax
                                    )}
                                </p>
                            </div>

                            <div className="rounded-xl bg-[#1d2023] p-3">
                                <p className="text-xs text-[#7e858d]">
                                    Items detected
                                </p>

                                <p className="mt-1 text-sm font-semibold">
                                    {parsed.items.length}
                                </p>
                            </div>
                        </div>

                        <div className="mt-6">
                            <h3 className="text-sm font-semibold">
                                Detected items
                            </h3>

                            {parsed.items.length ===
                                0 ? (
                                <p className="mt-2 text-sm text-[#7e858d]">
                                    No confident items detected.
                                </p>
                            ) : (
                                <div className="mt-3 overflow-hidden rounded-xl border border-[#303438]">
                                    {parsed.items.map(
                                        (
                                            item,
                                            index
                                        ) => (
                                            <div
                                                key={`${item.name}-${index}`}
                                                className={`flex items-start gap-3 px-4 py-3 ${index > 0
                                                        ? "border-t border-[#303438]"
                                                        : ""
                                                    }`}
                                            >
                                                <div className="min-w-0 flex-1">
                                                    <p className="text-sm font-medium">
                                                        {item.name}
                                                    </p>

                                                    <p className="mt-1 text-xs text-[#7e858d]">
                                                        Qty{" "}
                                                        {item.quantity}
                                                        {" · "}
                                                        Confidence{" "}
                                                        {Math.round(
                                                            item.confidence *
                                                            100
                                                        )}
                                                        %
                                                    </p>
                                                </div>

                                                <p className="shrink-0 text-sm font-semibold">
                                                    {money(
                                                        item.total
                                                    )}
                                                </p>
                                            </div>
                                        )
                                    )}
                                </div>
                            )}
                        </div>

                        {parsed.warnings.length >
                            0 && (
                                <div className="mt-5 rounded-xl border border-[#e8bd6d]/25 bg-[#e8bd6d]/5 p-4">
                                    <p className="text-sm font-semibold text-[#e8bd6d]">
                                        Review needed
                                    </p>

                                    <div className="mt-2 space-y-1.5">
                                        {parsed.warnings.map(
                                            (
                                                warning,
                                                index
                                            ) => (
                                                <p
                                                    key={
                                                        index
                                                    }
                                                    className="text-xs leading-5 text-[#b8bdc3]"
                                                >
                                                    • {warning}
                                                </p>
                                            )
                                        )}
                                    </div>
                                </div>
                            )}
                    </section>
                )}

                {result && (
                    <section className="mt-5 rounded-2xl border border-[#303438] bg-[#151719] p-5">
                        {result.ok ? (
                            <>
                                <div className="flex items-center justify-between gap-3">
                                    <h2 className="text-lg font-semibold">
                                        Raw OCR
                                    </h2>

                                    <span className="text-xs text-[#7e858d]">
                                        {result.characters ??
                                            0}{" "}
                                        characters
                                    </span>
                                </div>

                                <pre className="mt-4 max-h-[500px] overflow-auto whitespace-pre-wrap text-sm leading-6 text-[#d8dadd]">
                                    {result.text ||
                                        "No text detected"}
                                </pre>
                            </>
                        ) : (
                            <>
                                <p className="font-semibold text-[#f17979]">
                                    OCR failed
                                </p>

                                <p className="mt-2 text-sm">
                                    {result.error}
                                </p>
                            </>
                        )}
                    </section>
                )}

                {result?.ok &&
                    result.lines &&
                    result.lines.length > 0 && (
                        <section className="mt-5 rounded-2xl border border-[#303438] bg-[#151719] p-5">
                            <div className="flex items-center justify-between gap-3">
                                <h2 className="text-lg font-semibold">
                                    Spatial OCR rows
                                </h2>

                                <span className="text-xs text-[#7e858d]">
                                    {result.lines.length} rows
                                </span>
                            </div>

                            <div className="mt-4 max-h-[650px] overflow-auto">
                                {result.lines.map(
                                    (line, index) => (
                                        <div
                                            key={index}
                                            className={`py-2 ${index > 0
                                                    ? "border-t border-[#303438]"
                                                    : ""
                                                }`}
                                        >
                                            <p className="text-sm text-white">
                                                {line.text}
                                            </p>

                                            <p className="mt-1 text-[10px] text-[#7e858d]">
                                                y={Math.round(line.y)}
                                                {" · "}
                                                {line.words
                                                    .map(
                                                        (word) =>
                                                            `${word.text}[x:${Math.round(
                                                                word.x
                                                            )}]`
                                                    )
                                                    .join("  ")}
                                            </p>
                                        </div>
                                    )
                                )}
                            </div>
                        </section>
                    )}
            </div>
        </main>
    );
}