import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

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

function makeCsv(
  headers: string[],
  rows: unknown[][]
) {
  return (
    "\uFEFF" +
    [headers, ...rows]
      .map((row) =>
        row.map(escapeCsv).join(",")
      )
      .join("\r\n")
  );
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
    params: Promise<{
      id: string;
      type: string;
    }>;
  }
) {
  const {
    id: houseId,
    type,
  } = await context.params;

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
  // HOUSE
  // =========================================

  const { data: house } =
    await supabase
      .from("houses")
      .select("id, name")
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

  const {
    data: membersData,
    error: membersError,
  } = await supabase
    .from("house_members")
    .select(
      `
      id,
      user_id,
      display_name,
      role,
      created_at
      `
    )
    .eq("house_id", houseId)
    .order("created_at");

  if (membersError) {
    return NextResponse.json(
      {
        error:
          "Could not load roommates.",
      },
      {
        status: 500,
      }
    );
  }

  const members =
    membersData ?? [];

  const memberMap =
    new Map(
      members.map(
        (member) => [
          member.id,
          member.display_name,
        ]
      )
    );

  const userMap =
    new Map<string, string>();

  for (const member of members) {
    if (member.user_id) {
      userMap.set(
        member.user_id,
        member.display_name
      );
    }
  }

  let csv = "";
  let fileSuffix = "";

  // =========================================
  // PAYMENTS
  // =========================================

  if (type === "payments") {
    const {
      data: paymentsData,
      error,
    } = await supabase
      .from("settlements")
      .select(
        `
        id,
        from_member,
        to_member,
        amount,
        settlement_date,
        notes,
        created_by,
        created_at
        `
      )
      .eq("house_id", houseId)
      .order("settlement_date", {
        ascending: false,
      });

    if (error) {
      return NextResponse.json(
        {
          error:
            "Could not load payments.",
        },
        {
          status: 500,
        }
      );
    }

    const payments =
      paymentsData ?? [];

    csv = makeCsv(
      [
        "Payment ID",
        "From",
        "To",
        "Amount (RM)",
        "Payment Date",
        "Notes",
        "Recorded By",
        "Created At",
      ],
      payments.map(
        (payment) => [
          payment.id,

          memberMap.get(
            payment.from_member
          ) || "Unknown",

          memberMap.get(
            payment.to_member
          ) || "Unknown",

          Number(
            payment.amount
          ).toFixed(2),

          payment.settlement_date,
          payment.notes || "",

          userMap.get(
            payment.created_by
          ) || "House member",

          payment.created_at,
        ]
      )
    );

    fileSuffix = "payments";
  }

  // =========================================
  // EXPENSE SPLITS
  // =========================================

  else if (
    type === "expense-splits"
  ) {
    const {
      data: expensesData,
      error: expensesError,
    } = await supabase
      .from("expenses")
      .select("id, title")
      .eq("house_id", houseId);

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

    const expenseIds =
      expenses.map(
        (expense) =>
          expense.id
      );

    let splits: {
      id: string;
      expense_id: string;
      member_id: string;
      amount_owed: number;
      created_at: string;
    }[] = [];

    if (expenseIds.length > 0) {
      const {
        data,
        error,
      } = await supabase
        .from("expense_splits")
        .select(
          `
          id,
          expense_id,
          member_id,
          amount_owed,
          created_at
          `
        )
        .in(
          "expense_id",
          expenseIds
        );

      if (error) {
        return NextResponse.json(
          {
            error:
              "Could not load expense splits.",
          },
          {
            status: 500,
          }
        );
      }

      splits = data ?? [];
    }

    const titleMap =
      new Map(
        expenses.map(
          (expense) => [
            expense.id,
            expense.title,
          ]
        )
      );

    csv = makeCsv(
      [
        "Split ID",
        "Expense ID",
        "Expense",
        "Roommate",
        "Amount Owed (RM)",
        "Created At",
      ],
      splits.map(
        (split) => [
          split.id,
          split.expense_id,

          titleMap.get(
            split.expense_id
          ) || "Unknown",

          memberMap.get(
            split.member_id
          ) || "Unknown",

          Number(
            split.amount_owed
          ).toFixed(2),

          split.created_at,
        ]
      )
    );

    fileSuffix =
      "expense-splits";
  }

  // =========================================
  // RECURRING BILLS
  // =========================================

  else if (
    type === "recurring"
  ) {
    const {
      data: billsData,
      error,
    } = await supabase
      .from("recurring_bills")
      .select(
        `
        id,
        title,
        category,
        amount,
        paid_by,
        frequency,
        next_due_date,
        split_method,
        is_active,
        notes,
        created_by,
        created_at
        `
      )
      .eq("house_id", houseId)
      .order("created_at", {
        ascending: false,
      });

    if (error) {
      return NextResponse.json(
        {
          error:
            "Could not load recurring bills.",
        },
        {
          status: 500,
        }
      );
    }

    const bills =
      billsData ?? [];

    csv = makeCsv(
      [
        "Recurring Bill ID",
        "Title",
        "Category",
        "Amount (RM)",
        "Paid By",
        "Frequency",
        "Next Due Date",
        "Split Method",
        "Active",
        "Notes",
        "Created By",
        "Created At",
      ],
      bills.map(
        (bill) => [
          bill.id,
          bill.title,
          bill.category,

          Number(
            bill.amount
          ).toFixed(2),

          memberMap.get(
            bill.paid_by
          ) || "Unknown",

          bill.frequency,
          bill.next_due_date,
          bill.split_method,

          bill.is_active
            ? "Yes"
            : "No",

          bill.notes || "",

          userMap.get(
            bill.created_by
          ) || "House member",

          bill.created_at,
        ]
      )
    );

    fileSuffix =
      "recurring-bills";
  }

  // =========================================
  // RECURRING SPLITS
  // =========================================

  else if (
    type === "recurring-splits"
  ) {
    const {
      data: billsData,
      error: billsError,
    } = await supabase
      .from("recurring_bills")
      .select("id, title")
      .eq("house_id", houseId);

    if (billsError) {
      return NextResponse.json(
        {
          error:
            "Could not load recurring bills.",
        },
        {
          status: 500,
        }
      );
    }

    const bills =
      billsData ?? [];

    const billIds =
      bills.map(
        (bill) =>
          bill.id
      );

    let splits: {
      id: string;
      recurring_bill_id: string;
      member_id: string;
      split_value: number | null;
      created_at: string;
    }[] = [];

    if (billIds.length > 0) {
      const {
        data,
        error,
      } = await supabase
        .from(
          "recurring_bill_splits"
        )
        .select(
          `
          id,
          recurring_bill_id,
          member_id,
          split_value,
          created_at
          `
        )
        .in(
          "recurring_bill_id",
          billIds
        );

      if (error) {
        return NextResponse.json(
          {
            error:
              "Could not load recurring bill splits.",
          },
          {
            status: 500,
          }
        );
      }

      splits = data ?? [];
    }

    const billTitleMap =
      new Map(
        bills.map(
          (bill) => [
            bill.id,
            bill.title,
          ]
        )
      );

    csv = makeCsv(
      [
        "Split ID",
        "Recurring Bill ID",
        "Recurring Bill",
        "Roommate",
        "Split Value",
        "Created At",
      ],
      splits.map(
        (split) => [
          split.id,
          split.recurring_bill_id,

          billTitleMap.get(
            split.recurring_bill_id
          ) || "Unknown",

          memberMap.get(
            split.member_id
          ) || "Unknown",

          split.split_value ?? "",

          split.created_at,
        ]
      )
    );

    fileSuffix =
      "recurring-bill-splits";
  }

  // =========================================
  // ROOMMATES
  // =========================================

  else if (
    type === "roommates"
  ) {
    csv = makeCsv(
      [
        "Member ID",
        "Display Name",
        "Role",
        "Account Linked",
        "Created At",
      ],
      members.map(
        (member) => [
          member.id,
          member.display_name,
          member.role,

          member.user_id
            ? "Yes"
            : "No",

          member.created_at,
        ]
      )
    );

    fileSuffix = "roommates";
  }

  // =========================================
  // ACTIVITY / AUDIT LOG
  // =========================================

  else if (
    type === "activity"
  ) {
    const {
      data: logsData,
      error,
    } = await supabase
      .from("audit_logs")
      .select(
        `
        id,
        user_id,
        action,
        entity_type,
        entity_id,
        description,
        metadata,
        created_at
        `
      )
      .eq("house_id", houseId)
      .order("created_at", {
        ascending: false,
      });

    if (error) {
      return NextResponse.json(
        {
          error:
            "Could not load activity log.",
        },
        {
          status: 500,
        }
      );
    }

    const logs =
      logsData ?? [];

    csv = makeCsv(
      [
        "Log ID",
        "Date",
        "Actor",
        "Action",
        "Entity Type",
        "Entity ID",
        "Description",
        "Metadata",
      ],
      logs.map(
        (log) => [
          log.id,
          log.created_at,

          log.user_id
            ? userMap.get(
                log.user_id
              ) || "House member"
            : "Former member",

          log.action,
          log.entity_type,
          log.entity_id || "",
          log.description,

          log.metadata
            ? JSON.stringify(
                log.metadata
              )
            : "",
        ]
      )
    );

    fileSuffix =
      "activity-log";
  }

  // =========================================
  // INVALID EXPORT TYPE
  // =========================================

  else {
    return NextResponse.json(
      {
        error:
          "Invalid export type.",
      },
      {
        status: 404,
      }
    );
  }

  // =========================================
  // DOWNLOAD
  // =========================================

  const fileName =
    `${safeFileName(
      house.name
    ) || "house"}-${fileSuffix}.csv`;

  return new Response(
    csv,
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