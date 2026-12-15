import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  consumeRateLimit,
  exportRateLimitedResponse,
} from "@/lib/rate-limit";

function escapeCsv(value: unknown) {
  const text = String(value ?? "");

  if (
    text.includes(",") ||
    text.includes('"') ||
    text.includes("\n") ||
    text.includes("\r")
  ) {
    return `"${text.replace(/"/g, '""')}"`;
  }

  return text;
}

function safeFileName(value: string) {
  return value
    .trim()
    .replace(/[^a-zA-Z0-9-_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
}

export async function GET(
  request: Request,
  context: {
    params: Promise<{ id: string }>;
  }
) {
  const { id: houseId } =
    await context.params;

  const supabase =
    await createClient();

  // =========================================
  // USER
  // =========================================

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      {
        error: "Unauthorized",
      },
      {
        status: 401,
      }
    );
  }

  // =========================================
  // RATE LIMIT
  // =========================================

  const rateLimit =
    await consumeRateLimit(
      supabase,
      "export"
    );

  if (!rateLimit.allowed) {
    return exportRateLimitedResponse(
      request,
      houseId,
      rateLimit
    );
  }

  // =========================================
  // HOUSE
  // =========================================

  const { data: house } =
    await supabase
      .from("houses")
      .select("id, name, base_currency")
      .eq("id", houseId)
      .single();

  if (!house) {
    return NextResponse.json(
      {
        error: "House not found",
      },
      {
        status: 404,
      }
    );
  }

  // =========================================
  // VERIFY LINKED MEMBER
  // =========================================

  const { data: membership } =
    await supabase
      .from("house_members")
      .select("id")
      .eq("house_id", houseId)
      .eq("user_id", user.id)
      .maybeSingle();

  if (!membership) {
    return NextResponse.json(
      {
        error:
          "You are not a member of this house.",
      },
      {
        status: 403,
      }
    );
  }

  // =========================================
  // MEMBERS
  // =========================================

  const { data: membersData } =
    await supabase
      .from("house_members")
      .select(
        `
        id,
        display_name
        `
      )
      .eq("house_id", houseId);

  const members = membersData ?? [];

  const memberMap =
    new Map(
      members.map(
        (member) => [
          member.id,
          member.display_name,
        ]
      )
    );

  // =========================================
  // EXPENSES
  // =========================================

  const {
    data: expensesData,
    error: expensesError,
  } = await supabase
    .from("expenses")
    .select(
      `
      id,
      title,
      category,
      amount,
      original_currency,
      original_amount,
      fx_rate,
      paid_by,
      split_method,
      is_itemized,
      expense_date,
      notes,
      receipt_url,
      created_by,
      created_at
      `
    )
    .eq("house_id", houseId)
    .order("expense_date", {
      ascending: false,
    })
    .order("created_at", {
      ascending: false,
    });

  if (expensesError) {
    return NextResponse.json(
      {
        error:
          "Could not load expenses.",
      },
      {
        status: 500,
      }
    );
  }

  const expenses =
    expensesData ?? [];

  // =========================================
  // CSV
  // =========================================

  const headers = [
    "Expense ID",
    "Title",
    "Category",
    `Amount (${house.base_currency})`,
    "Original Currency",
    "Original Amount",
    "FX Rate",
    "Paid By",
    "Split Method",
    "Itemized",
    "Expense Date",
    "Notes",
    "Has Receipt",
    "Created At",
  ];

  const rows =
    expenses.map(
      (expense) => [
        expense.id,
        expense.title,
        expense.category,
        Number(
          expense.amount
        ).toFixed(2),
        expense.original_currency ||
          house.base_currency,
        Number(
          expense.original_amount ??
            expense.amount
        ).toFixed(2),
        Number(
          expense.fx_rate ?? 1
        ),
        memberMap.get(
          expense.paid_by
        ) || "Unknown",
        expense.split_method,
        expense.is_itemized
          ? "Yes"
          : "No",
        expense.expense_date,
        expense.notes || "",
        expense.receipt_url
          ? "Yes"
          : "No",
        expense.created_at,
      ]
    );

  const csv = [
    headers,
    ...rows,
  ]
    .map((row) =>
      row
        .map(escapeCsv)
        .join(",")
    )
    .join("\r\n");

  const csvWithBom =
    "\uFEFF" + csv;

  const fileName =
    `${safeFileName(
      house.name
    ) || "house"}-expenses.csv`;

  return new Response(
    csvWithBom,
    {
      status: 200,
      headers: {
        "Content-Type":
          "text/csv; charset=utf-8",

        "Content-Disposition":
          `attachment; filename="${fileName}"`,

        "Cache-Control":
          "no-store",
      },
    }
  );
}