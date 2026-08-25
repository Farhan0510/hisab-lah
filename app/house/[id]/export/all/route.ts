import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import JSZip from "jszip";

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

  // UTF-8 BOM for Excel compatibility
  return "\uFEFF" + csv;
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
  // HOUSE
  // =========================================

  const { data: house } =
    await supabase
      .from("houses")
      .select(
        `
        id,
        name
        `
      )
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
  // LOAD HOUSE DATA
  // =========================================

  const [
    membersResult,
    expensesResult,
    settlementsResult,
    recurringResult,
    auditResult,
  ] = await Promise.all([
    supabase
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
      .order("created_at"),

    supabase
      .from("expenses")
      .select(
        `
        id,
        title,
        category,
        amount,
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
      }),

    supabase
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
      }),

    supabase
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
        notes,
        is_active,
        split_method,
        created_by,
        created_at
        `
      )
      .eq("house_id", houseId)
      .order("created_at", {
        ascending: false,
      }),

    supabase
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
      }),
  ]);

  if (membersResult.error) {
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

  if (expensesResult.error) {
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

  if (settlementsResult.error) {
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

  if (recurringResult.error) {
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

  if (auditResult.error) {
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

  const members =
    membersResult.data || [];

  const expenses =
    expensesResult.data || [];

  const settlements =
    settlementsResult.data || [];

  const recurringBills =
    recurringResult.data || [];

  const auditLogs =
    auditResult.data || [];

  // =========================================
  // MEMBER LOOKUPS
  // =========================================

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

  // =========================================
  // LOAD EXPENSE SPLITS
  // =========================================

  const expenseIds =
    expenses.map(
      (expense) => expense.id
    );

  let expenseSplits: {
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

    expenseSplits =
      data || [];
  }

  // =========================================
  // LOAD ITEMIZED EXPENSE DATA
  // =========================================

  let expenseItems: {
    id: string;
    expense_id: string;
    name: string;
    quantity: number;
    total_amount: number;
    sort_order: number;
    created_at: string;
  }[] = [];

  if (expenseIds.length > 0) {
    const {
      data,
      error,
    } = await supabase
      .from("expense_items")
      .select(
        `
        id,
        expense_id,
        name,
        quantity,
        total_amount,
        sort_order,
        created_at
        `
      )
      .in(
        "expense_id",
        expenseIds
      )
      .order("sort_order");

    if (error) {
      return NextResponse.json(
        {
          error:
            "Could not load expense items.",
        },
        {
          status: 500,
        }
      );
    }

    expenseItems =
      data || [];
  }

  const itemIds =
    expenseItems.map(
      (item) => item.id
    );

  let expenseItemSplits: {
    id: string;
    item_id: string;
    member_id: string;
    amount_owed: number;
    created_at: string;
  }[] = [];

  if (itemIds.length > 0) {
    const {
      data,
      error,
    } = await supabase
      .from(
        "expense_item_splits"
      )
      .select(
        `
        id,
        item_id,
        member_id,
        amount_owed,
        created_at
        `
      )
      .in(
        "item_id",
        itemIds
      );

    if (error) {
      return NextResponse.json(
        {
          error:
            "Could not load expense item splits.",
        },
        {
          status: 500,
        }
      );
    }

    expenseItemSplits =
      data || [];
  }

  // =========================================
  // LOAD RECURRING SPLITS
  // =========================================

  const recurringIds =
    recurringBills.map(
      (bill) => bill.id
    );

  let recurringSplits: {
    id: string;
    recurring_bill_id: string;
    member_id: string;
    split_value: number | null;
    created_at: string;
  }[] = [];

  if (
    recurringIds.length > 0
  ) {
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
        recurringIds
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

    recurringSplits =
      data || [];
  }

  // =========================================
  // TITLE LOOKUPS
  // =========================================

  const expenseTitleMap =
    new Map(
      expenses.map(
        (expense) => [
          expense.id,
          expense.title,
        ]
      )
    );

  const itemMap =
    new Map(
      expenseItems.map(
        (item) => [
          item.id,
          item,
        ]
      )
    );

  const recurringTitleMap =
    new Map(
      recurringBills.map(
        (bill) => [
          bill.id,
          bill.title,
        ]
      )
    );

  // =========================================
  // EXPENSES CSV
  // =========================================

  const expensesCsv =
    makeCsv(
      [
        "Expense ID",
        "Title",
        "Category",
        "Amount (RM)",
        "Paid By",
        "Split Method",
        "Itemized",
        "Expense Date",
        "Notes",
        "Has Receipt",
        "Created At",
      ],
      expenses.map(
        (expense) => [
          expense.id,
          expense.title,
          expense.category,
          Number(
            expense.amount
          ).toFixed(2),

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
      )
    );

  // =========================================
  // EXPENSE SPLITS CSV
  // =========================================

  const expenseSplitsCsv =
    makeCsv(
      [
        "Split ID",
        "Expense ID",
        "Expense",
        "Roommate",
        "Amount Owed (RM)",
        "Created At",
      ],
      expenseSplits.map(
        (split) => [
          split.id,
          split.expense_id,

          expenseTitleMap.get(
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

  // =========================================
  // EXPENSE ITEMS CSV
  // =========================================

  const expenseItemsCsv =
    makeCsv(
      [
        "Item ID",
        "Expense ID",
        "Expense",
        "Item Name",
        "Quantity",
        "Item Total (RM)",
        "Sort Order",
        "Created At",
      ],
      expenseItems.map(
        (item) => [
          item.id,
          item.expense_id,

          expenseTitleMap.get(
            item.expense_id
          ) || "Unknown",

          item.name,
          item.quantity,

          Number(
            item.total_amount
          ).toFixed(2),

          item.sort_order,
          item.created_at,
        ]
      )
    );

  // =========================================
  // EXPENSE ITEM SPLITS CSV
  // =========================================

  const expenseItemSplitsCsv =
    makeCsv(
      [
        "Item Split ID",
        "Item ID",
        "Expense ID",
        "Expense",
        "Item",
        "Roommate",
        "Amount Owed (RM)",
        "Created At",
      ],
      expenseItemSplits.map(
        (split) => {
          const item =
            itemMap.get(
              split.item_id
            );

          return [
            split.id,
            split.item_id,
            item?.expense_id || "",

            item
              ? expenseTitleMap.get(
                  item.expense_id
                ) || "Unknown"
              : "Unknown",

            item?.name || "Unknown",

            memberMap.get(
              split.member_id
            ) || "Unknown",

            Number(
              split.amount_owed
            ).toFixed(2),

            split.created_at,
          ];
        }
      )
    );

  // =========================================
  // PAYMENTS CSV
  // =========================================

  const paymentsCsv =
    makeCsv(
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
      settlements.map(
        (settlement) => [
          settlement.id,

          memberMap.get(
            settlement.from_member
          ) || "Unknown",

          memberMap.get(
            settlement.to_member
          ) || "Unknown",

          Number(
            settlement.amount
          ).toFixed(2),

          settlement.settlement_date,
          settlement.notes || "",

          userMap.get(
            settlement.created_by
          ) || "House member",

          settlement.created_at,
        ]
      )
    );

  // =========================================
  // RECURRING BILLS CSV
  // =========================================

  const recurringCsv =
    makeCsv(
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
      recurringBills.map(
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

  // =========================================
  // RECURRING SPLITS CSV
  // =========================================

  const recurringSplitsCsv =
    makeCsv(
      [
        "Split ID",
        "Recurring Bill ID",
        "Recurring Bill",
        "Roommate",
        "Split Value",
        "Created At",
      ],
      recurringSplits.map(
        (split) => [
          split.id,
          split.recurring_bill_id,

          recurringTitleMap.get(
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

  // =========================================
  // ROOMMATES CSV
  // =========================================

  const roommatesCsv =
    makeCsv(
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

  // =========================================
  // ACTIVITY LOG CSV
  // =========================================

  const activityCsv =
    makeCsv(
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
      auditLogs.map(
        (log) => [
          log.id,
          log.created_at,

          log.user_id
            ? userMap.get(
                log.user_id
              ) ||
              "House member"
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

  // =========================================
  // BUILD ZIP
  // =========================================

  const zip = new JSZip();

  zip.file(
    "expenses.csv",
    expensesCsv
  );

  zip.file(
    "expense-splits.csv",
    expenseSplitsCsv
  );

  zip.file(
    "expense-items.csv",
    expenseItemsCsv
  );

  zip.file(
    "expense-item-splits.csv",
    expenseItemSplitsCsv
  );

  zip.file(
    "payments.csv",
    paymentsCsv
  );

  zip.file(
    "recurring-bills.csv",
    recurringCsv
  );

  zip.file(
    "recurring-bill-splits.csv",
    recurringSplitsCsv
  );

  zip.file(
    "roommates.csv",
    roommatesCsv
  );

  zip.file(
    "activity-log.csv",
    activityCsv
  );

  // =========================================
  // README INSIDE ZIP
  // =========================================

  zip.file(
    "README.txt",
    [
      `Hisab Lah export`,
      ``,
      `House: ${house.name}`,
      `Exported: ${new Date().toISOString()}`,
      ``,
      `Files:`,
      `- expenses.csv`,
      `- expense-splits.csv`,
      `- expense-items.csv`,
      `- expense-item-splits.csv`,
      `- payments.csv`,
      `- recurring-bills.csv`,
      `- recurring-bill-splits.csv`,
      `- roommates.csv`,
      `- activity-log.csv`,
      ``,
      `Receipt images and payment QR images are not included.`,
    ].join("\r\n")
  );

  // =========================================
  // GENERATE ZIP
  // =========================================

  const zipBuffer =
  await zip.generateAsync({
    type: "arraybuffer",
    compression:
      "DEFLATE",
    compressionOptions: {
      level: 6,
    },
  });

  const fileName =
    `${safeFileName(
      house.name
    ) || "house"}-hisab-lah-export.zip`;

  return new Response(
    zipBuffer,
    {
      status: 200,
      headers: {
        "Content-Type":
          "application/zip",

        "Content-Disposition":
          `attachment; filename="${fileName}"`,

        "Cache-Control":
          "no-store",
      },
    }
  );
}