"use server";

import { revalidatePath } from "next/cache";
import { getHouseCurrency } from "@/lib/house-currency";
import {
  convertExpenseToBase,
  parseBillCurrency,
  parseExpenseCurrency,
} from "@/lib/expense-currency";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function fail(
  houseId: string,
  runId: string,
  message: string
): never {
  redirect(
    `/house/${houseId}/groceries/${runId}?error=${encodeURIComponent(
      message
    )}`
  );
}

async function verifyRunAccess(
  houseId: string,
  runId: string
) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const {
    data: membership,
  } = await supabase
    .from("house_members")
    .select("id")
    .eq("house_id", houseId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!membership) {
    redirect("/dashboard");
  }

  const {
    data: run,
  } = await supabase
    .from("grocery_runs")
    .select(
      `
      id,
      house_id,
      status,
      expense_id
      `
    )
    .eq("id", runId)
    .eq("house_id", houseId)
    .maybeSingle();

  if (!run) {
    redirect(
      `/house/${houseId}/groceries`
    );
  }

  return {
    supabase,
    user,
    run,
  };
}

export async function addGroceryItem(
  houseId: string,
  runId: string,
  formData: FormData
) {
  const {
    supabase,
    run,
  } = await verifyRunAccess(
    houseId,
    runId
  );

  if (run.status !== "draft") {
    fail(
      houseId,
      runId,
      "Completed grocery runs cannot be changed."
    );
  }

  const name = String(
    formData.get("name") ?? ""
  ).trim();

  const quantity = Number(
    formData.get("quantity")
  );

  const amount = Number(
    formData.get("amount")
  );

  const requestedMemberIds = [
    ...new Set(
      formData
        .getAll("memberIds")
        .map((value) =>
          String(value)
        )
        .filter(Boolean)
    ),
  ];

  if (
    name.length < 1 ||
    name.length > 160
  ) {
    fail(
      houseId,
      runId,
      "Enter an item name."
    );
  }

  if (
    !Number.isFinite(quantity) ||
    quantity <= 0
  ) {
    fail(
      houseId,
      runId,
      "Quantity must be greater than 0."
    );
  }

  if (
    !Number.isFinite(amount) ||
    amount < 0
  ) {
    fail(
      houseId,
      runId,
      "Enter a valid item total."
    );
  }

  if (
    requestedMemberIds.length === 0
  ) {
    fail(
      houseId,
      runId,
      "Choose at least one roommate for this item."
    );
  }

  // Only allow people selected for this grocery run.
  const {
    data: runMemberRows,
    error: runMembersError,
  } = await supabase
    .from("grocery_run_members")
    .select("member_id")
    .eq("grocery_run_id", runId)
    .in(
      "member_id",
      requestedMemberIds
    );

  if (runMembersError) {
    fail(
      houseId,
      runId,
      "Could not verify item assignments."
    );
  }

  const validIds = new Set(
    (runMemberRows ?? []).map(
      (row) => row.member_id
    )
  );

  if (
    validIds.size !==
    requestedMemberIds.length
  ) {
    fail(
      houseId,
      runId,
      "One or more selected roommates are not part of this grocery run."
    );
  }

  const {
    data: lastItem,
  } = await supabase
    .from("grocery_items")
    .select("sort_order")
    .eq("grocery_run_id", runId)
    .order("sort_order", {
      ascending: false,
    })
    .limit(1)
    .maybeSingle();

  const sortOrder =
    (lastItem?.sort_order ?? -1) + 1;

  const {
    data: item,
    error: itemError,
  } = await supabase
    .from("grocery_items")
    .insert({
      grocery_run_id: runId,
      name,
      quantity,
      amount,
      sort_order: sortOrder,
    })
    .select("id")
    .single();

  if (
    itemError ||
    !item
  ) {
    fail(
      houseId,
      runId,
      "Could not add the grocery item."
    );
  }

  const assignmentRows =
    requestedMemberIds.map(
      (memberId) => ({
        grocery_item_id: item.id,
        member_id: memberId,
      })
    );

  const {
    error: assignmentError,
  } = await supabase
    .from(
      "grocery_item_members"
    )
    .insert(assignmentRows);

  if (assignmentError) {
    await supabase
      .from("grocery_items")
      .delete()
      .eq("id", item.id);

    fail(
      houseId,
      runId,
      "Could not save who shares this item."
    );
  }

  revalidatePath(
    `/house/${houseId}/groceries/${runId}`
  );

  revalidatePath(
    `/house/${houseId}/groceries`
  );
}

export async function deleteGroceryItem(
  houseId: string,
  runId: string,
  itemId: string
) {
  const {
    supabase,
    run,
  } = await verifyRunAccess(
    houseId,
    runId
  );

  if (run.status !== "draft") {
    fail(
      houseId,
      runId,
      "Completed grocery runs cannot be changed."
    );
  }

  const {
    error,
  } = await supabase
    .from("grocery_items")
    .delete()
    .eq("id", itemId)
    .eq("grocery_run_id", runId);

  if (error) {
    fail(
      houseId,
      runId,
      "Could not delete the grocery item."
    );
  }

  revalidatePath(
    `/house/${houseId}/groceries/${runId}`
  );

  revalidatePath(
    `/house/${houseId}/groceries`
  );
}

export async function finishGroceryRun(
  houseId: string,
  runId: string,
  formData: FormData
) {
  const {
    supabase,
    user,
    run,
  } = await verifyRunAccess(
    houseId,
    runId
  );

  if (
    run.status !== "draft"
  ) {
    fail(
      houseId,
      runId,
      "This grocery run has already been completed."
    );
  }

  if (run.expense_id) {
    redirect(
      `/house/${houseId}/expenses/${run.expense_id}`
    );
  }

  const payerId =
    String(
      formData.get("payerId") ?? ""
    ).trim();

  if (!payerId) {
    fail(
      houseId,
      runId,
      "Choose who paid for this grocery run."
    );
  }

  // =========================================
  // LOAD RUN DETAILS
  // =========================================

  const {
    data: fullRun,
    error: runLoadError,
  } = await supabase
    .from("grocery_runs")
    .select(
      `
      id,
      title,
      shopping_date,
      currency
      `
    )
    .eq("id", runId)
    .eq("house_id", houseId)
    .single();

  if (
    runLoadError ||
    !fullRun
  ) {
    fail(
      houseId,
      runId,
      "Could not load this grocery run."
    );
  }

  // =========================================
  // VERIFY PAYER BELONGS TO HOUSE
  // =========================================

  const {
    data: payer,
    error: payerError,
  } = await supabase
    .from("house_members")
    .select("id")
    .eq("id", payerId)
    .eq("house_id", houseId)
    .maybeSingle();

  if (
    payerError ||
    !payer
  ) {
    fail(
      houseId,
      runId,
      "The selected payer is not part of this house."
    );
  }

  // =========================================
  // LOAD ITEMS
  // =========================================

  const {
    data: itemsData,
    error: itemsError,
  } = await supabase
    .from("grocery_items")
    .select(
      `
      id,
      name,
      quantity,
      amount,
      sort_order
      `
    )
    .eq("grocery_run_id", runId)
    .order("sort_order")
    .order("created_at");

  if (itemsError) {
    fail(
      houseId,
      runId,
      "Could not load grocery items."
    );
  }

  const items =
    itemsData ?? [];

  if (items.length === 0) {
    fail(
      houseId,
      runId,
      "Add at least one grocery item before finishing the run."
    );
  }

  const itemIds =
    items.map(
      (item) => item.id
    );

  const {
    data: assignmentsData,
    error: assignmentsError,
  } = await supabase
    .from("grocery_item_members")
    .select(
      `
      grocery_item_id,
      member_id
      `
    )
    .in(
      "grocery_item_id",
      itemIds
    );

  if (assignmentsError) {
    fail(
      houseId,
      runId,
      "Could not load grocery item assignments."
    );
  }

  const assignments =
    assignmentsData ?? [];

  const assignmentMap =
    new Map<
      string,
      string[]
    >();

  for (const row of assignments) {
    const existing =
      assignmentMap.get(
        row.grocery_item_id
      ) ?? [];

    existing.push(
      row.member_id
    );

    assignmentMap.set(
      row.grocery_item_id,
      existing
    );
  }

  for (const item of items) {
    const assigned =
      assignmentMap.get(
        item.id
      ) ?? [];

    if (assigned.length === 0) {
      fail(
        houseId,
        runId,
        `${item.name} must be assigned to at least one roommate.`
      );
    }
  }

  // =========================================
  // CALCULATE ITEM + FINAL SPLITS IN CENTS
  // =========================================

  const aggregateCents =
    new Map<
      string,
      number
    >();

  const itemSplitRows: {
    groceryItemId: string;
    memberId: string;
    cents: number;
  }[] = [];

  let totalCents = 0;

  for (const item of items) {
    const itemCents =
      Math.round(
        Number(item.amount) *
          100
      );

    totalCents +=
      itemCents;

    const memberIds =
      assignmentMap.get(
        item.id
      ) ?? [];

    const baseShare =
      Math.floor(
        itemCents /
          memberIds.length
      );

    const remainder =
      itemCents %
      memberIds.length;

    memberIds.forEach(
      (
        memberId,
        index
      ) => {
        const cents =
          baseShare +
          (index < remainder
            ? 1
            : 0);

        itemSplitRows.push({
          groceryItemId:
            item.id,
          memberId,
          cents,
        });

        aggregateCents.set(
          memberId,
          (
            aggregateCents.get(
              memberId
            ) ?? 0
          ) + cents
        );
      }
    );
  }

  if (totalCents <= 0) {
    fail(
      houseId,
      runId,
      "The grocery run total must be greater than zero."
    );
  }

  // =========================================
  // CONVERT TO HOUSE CURRENCY
  //
  // Items are priced in the run's currency.
  // The run currency comes from the database,
  // never from the form; only the rate is read
  // from the form (auto-filled, overridable).
  // =========================================

  const baseCurrency =
    await getHouseCurrency(
      supabase,
      houseId
    );

  const runCurrency =
    fullRun.currency ||
    baseCurrency;

  const rateForm =
    new FormData();

  rateForm.set(
    "currency",
    runCurrency
  );

  rateForm.set(
    "fxRate",
    String(
      formData.get("fxRate") ?? ""
    )
  );

  const currencyInput =
    parseExpenseCurrency(
      rateForm,
      baseCurrency
    );

  if (!currencyInput.ok) {
    fail(
      houseId,
      runId,
      currencyInput.error
    );
  }

  const fxRate =
    currencyInput.fxRate;

  const memberOrder =
    Array.from(
      aggregateCents.keys()
    );

  const converted =
    convertExpenseToBase({
      foreign:
        runCurrency !==
        baseCurrency,
      fxRate,
      totalCents,
      adjustmentCents: 0,
      memberIds: memberOrder,
      splitCents:
        Object.fromEntries(
          aggregateCents
        ),
      items: items.map(
        (item) => ({
          totalCents:
            Math.round(
              Number(
                item.amount
              ) * 100
            ),
          splitCents:
            Object.fromEntries(
              itemSplitRows
                .filter(
                  (row) =>
                    row.groceryItemId ===
                    item.id
                )
                .map(
                  (row) => [
                    row.memberId,
                    row.cents,
                  ]
                )
            ),
        })
      ),
    });

  if (!converted.ok) {
    fail(
      houseId,
      runId,
      converted.error
    );
  }

  const baseTotalCents =
    converted.baseTotalCents;

  // grocery item id -> converted item
  const baseItemById =
    new Map(
      items.map(
        (item, index) => [
          item.id,
          converted.baseItems[
            index
          ],
        ]
      )
    );

  // =========================================
  // CREATE ITEMIZED EXPENSE
  // =========================================

  const {
    data: expense,
    error: expenseError,
  } = await supabase
    .from("expenses")
    .insert({
      house_id: houseId,
      title:
        fullRun.title,
      category:
        "groceries",
      amount:
        baseTotalCents / 100,
      original_currency:
        runCurrency,
      original_amount:
        totalCents / 100,
      fx_rate:
        fxRate,
      paid_by:
        payerId,
      split_method:
        "exact",
      expense_date:
        fullRun.shopping_date,
      notes:
        "Created from a Hisab Lah grocery run.",
      created_by:
        user.id,
      is_itemized:
        true,
    })
    .select("id")
    .single();

  if (
    expenseError ||
    !expense
  ) {
    fail(
      houseId,
      runId,
      "Could not create the grocery expense."
    );
  }

  const expenseId =
    expense.id;

  // =========================================
  // CREATE EXPENSE ITEMS
  // =========================================

  const {
    data: createdExpenseItems,
    error:
      expenseItemsError,
  } = await supabase
    .from("expense_items")
    .insert(
      items.map(
        (item) => ({
          expense_id:
            expenseId,
          name:
            item.name,
          quantity:
            Number(
              item.quantity
            ),
          total_amount:
            (baseItemById.get(
              item.id
            )?.totalCents ?? 0) /
            100,
          original_total_amount:
            Math.round(
              Number(
                item.amount
              ) * 100
            ) / 100,
          sort_order:
            item.sort_order,
        })
      )
    )
    .select(
      `
      id,
      name,
      sort_order
      `
    );

  if (
    expenseItemsError ||
    !createdExpenseItems ||
    createdExpenseItems.length !==
      items.length
  ) {
    await supabase
      .from("expenses")
      .delete()
      .eq("id", expenseId);

    fail(
      houseId,
      runId,
      "Could not create itemized grocery details."
    );
  }

  // Match grocery items to newly-created expense items.
  // sort_order is stable and unique in this grocery editor.
  const expenseItemIdBySort =
    new Map(
      createdExpenseItems.map(
        (item) => [
          item.sort_order,
          item.id,
        ]
      )
    );

  const groceryItemById =
    new Map(
      items.map(
        (item) => [
          item.id,
          item,
        ]
      )
    );

  const expenseItemSplitInsertRows =
    itemSplitRows.map(
      (row) => {
        const groceryItem =
          groceryItemById.get(
            row.groceryItemId
          );

        const expenseItemId =
          groceryItem
            ? expenseItemIdBySort.get(
                groceryItem.sort_order
              )
            : null;

        return {
          item_id:
            expenseItemId,
          member_id:
            row.memberId,
          amount_owed:
            ((groceryItem
              ? baseItemById.get(
                  groceryItem.id
                )?.splitCents[
                  row.memberId
                ]
              : 0) ?? 0) /
            100,
        };
      }
    );

  if (
    expenseItemSplitInsertRows.some(
      (row) =>
        !row.item_id
    )
  ) {
    await supabase
      .from("expenses")
      .delete()
      .eq("id", expenseId);

    fail(
      houseId,
      runId,
      "Could not match grocery items to the new expense."
    );
  }

  const {
    error:
      itemSplitsError,
  } = await supabase
    .from(
      "expense_item_splits"
    )
    .insert(
      expenseItemSplitInsertRows
    );

  if (itemSplitsError) {
    await supabase
      .from("expenses")
      .delete()
      .eq("id", expenseId);

    fail(
      houseId,
      runId,
      "Could not create per-item roommate splits."
    );
  }

  // =========================================
  // CREATE FINAL EXPENSE SPLITS
  // =========================================

  const finalSplitRows =
    Array.from(
      aggregateCents.entries()
    ).map(
      ([
        memberId,
        cents,
      ]) => ({
        expense_id:
          expenseId,
        member_id:
          memberId,
        amount_owed:
          (converted
            .baseSplitCents[
            memberId
          ] ?? 0) / 100,
      })
    );

  const {
    error:
      expenseSplitsError,
  } = await supabase
    .from("expense_splits")
    .insert(
      finalSplitRows
    );

  if (expenseSplitsError) {
    await supabase
      .from("expenses")
      .delete()
      .eq("id", expenseId);

    fail(
      houseId,
      runId,
      "Could not create the final grocery split."
    );
  }

  // =========================================
  // COMPLETE GROCERY RUN
  // =========================================

  const {
    error:
      completeError,
  } = await supabase
    .from("grocery_runs")
    .update({
      status:
        "completed",
      fx_rate:
        fxRate,
      expense_id:
        expenseId,
    })
    .eq("id", runId)
    .eq("house_id", houseId)
    .eq("status", "draft");

  if (completeError) {
    await supabase
      .from("expenses")
      .delete()
      .eq("id", expenseId);

    fail(
      houseId,
      runId,
      "The expense was created, but the grocery run could not be completed."
    );
  }

  // =========================================
  // ACTIVITY LOG
  // =========================================

  await supabase
    .from("audit_logs")
    .insert({
      house_id:
        houseId,
      user_id:
        user.id,
      action:
        "create",
      entity_type:
        "expense",
      entity_id:
        expenseId,
      description:
        `Created grocery expense "${fullRun.title}" from ${items.length} item${items.length === 1 ? "" : "s"}${
          runCurrency !== baseCurrency
            ? ` (${runCurrency} ${(totalCents / 100).toFixed(2)} at rate ${fxRate})`
            : ""
        }.`,
      metadata: {
        isItemized:
          true,
        source:
          "grocery_run",
        groceryRunId:
          runId,
        itemCount:
          items.length,
      },
    });

  revalidatePath(
    `/house/${houseId}`
  );

  revalidatePath(
    `/house/${houseId}/groceries`
  );

  revalidatePath(
    `/house/${houseId}/groceries/${runId}`
  );

  revalidatePath(
    `/house/${houseId}/expenses`
  );

  revalidatePath(
    `/house/${houseId}/activity`
  );

  revalidatePath(
    `/house/${houseId}/insights`
  );

  redirect(
    `/house/${houseId}/expenses/${expenseId}`
  );
}

export async function updateGroceryItem(
  houseId: string,
  runId: string,
  itemId: string,
  formData: FormData
) {
  const {
    supabase,
    run,
  } = await verifyRunAccess(
    houseId,
    runId
  );

  if (run.status !== "draft") {
    fail(
      houseId,
      runId,
      "Completed grocery runs cannot be changed."
    );
  }

  const name = String(
    formData.get("name") ?? ""
  ).trim();

  const quantity = Number(
    formData.get("quantity")
  );

  const amount = Number(
    formData.get("amount")
  );

  const requestedMemberIds = [
    ...new Set(
      formData
        .getAll("memberIds")
        .map((value) =>
          String(value)
        )
        .filter(Boolean)
    ),
  ];

  if (
    name.length < 1 ||
    name.length > 160
  ) {
    redirect(
      `/house/${houseId}/groceries/${runId}/items/${itemId}/edit?error=${encodeURIComponent(
        "Enter an item name."
      )}`
    );
  }

  if (
    !Number.isFinite(quantity) ||
    quantity <= 0
  ) {
    redirect(
      `/house/${houseId}/groceries/${runId}/items/${itemId}/edit?error=${encodeURIComponent(
        "Quantity must be greater than 0."
      )}`
    );
  }

  if (
    !Number.isFinite(amount) ||
    amount < 0
  ) {
    redirect(
      `/house/${houseId}/groceries/${runId}/items/${itemId}/edit?error=${encodeURIComponent(
        "Enter a valid item total."
      )}`
    );
  }

  if (
    requestedMemberIds.length === 0
  ) {
    redirect(
      `/house/${houseId}/groceries/${runId}/items/${itemId}/edit?error=${encodeURIComponent(
        "Choose at least one roommate for this item."
      )}`
    );
  }

  const {
    data: item,
  } = await supabase
    .from("grocery_items")
    .select("id")
    .eq("id", itemId)
    .eq("grocery_run_id", runId)
    .maybeSingle();

  if (!item) {
    redirect(
      `/house/${houseId}/groceries/${runId}`
    );
  }

  const {
    data: validParticipants,
    error: participantError,
  } = await supabase
    .from("grocery_run_members")
    .select("member_id")
    .eq("grocery_run_id", runId)
    .in(
      "member_id",
      requestedMemberIds
    );

  if (participantError) {
    redirect(
      `/house/${houseId}/groceries/${runId}/items/${itemId}/edit?error=${encodeURIComponent(
        "Could not verify item assignments."
      )}`
    );
  }

  const validIds =
    new Set(
      (validParticipants ?? []).map(
        (row) =>
          row.member_id
      )
    );

  if (
    validIds.size !==
    requestedMemberIds.length
  ) {
    redirect(
      `/house/${houseId}/groceries/${runId}/items/${itemId}/edit?error=${encodeURIComponent(
        "One or more selected roommates are not part of this grocery run."
      )}`
    );
  }

  const {
    error: updateError,
  } = await supabase
    .from("grocery_items")
    .update({
      name,
      quantity,
      amount,
    })
    .eq("id", itemId)
    .eq("grocery_run_id", runId);

  if (updateError) {
    redirect(
      `/house/${houseId}/groceries/${runId}/items/${itemId}/edit?error=${encodeURIComponent(
        "Could not update the grocery item."
      )}`
    );
  }

  const {
    error: deleteAssignmentsError,
  } = await supabase
    .from("grocery_item_members")
    .delete()
    .eq(
      "grocery_item_id",
      itemId
    );

  if (deleteAssignmentsError) {
    redirect(
      `/house/${houseId}/groceries/${runId}/items/${itemId}/edit?error=${encodeURIComponent(
        "Could not update item assignments."
      )}`
    );
  }

  const {
    error: insertAssignmentsError,
  } = await supabase
    .from("grocery_item_members")
    .insert(
      requestedMemberIds.map(
        (memberId) => ({
          grocery_item_id:
            itemId,
          member_id:
            memberId,
        })
      )
    );

  if (insertAssignmentsError) {
    redirect(
      `/house/${houseId}/groceries/${runId}/items/${itemId}/edit?error=${encodeURIComponent(
        "Could not save the new item assignments."
      )}`
    );
  }

  revalidatePath(
    `/house/${houseId}/groceries/${runId}`
  );

  redirect(
    `/house/${houseId}/groceries/${runId}`
  );
}


export async function updateGroceryRun(
  houseId: string,
  runId: string,
  formData: FormData
) {
  const {
    supabase,
    run,
  } = await verifyRunAccess(
    houseId,
    runId
  );

  if (run.status !== "draft") {
    fail(
      houseId,
      runId,
      "Completed grocery runs cannot be changed."
    );
  }

  const title = String(
    formData.get("title") ?? ""
  ).trim();

  const shoppingDate = String(
    formData.get("shoppingDate") ?? ""
  ).trim();

  const currencyInput =
    parseBillCurrency(
      formData,
      await getHouseCurrency(
        supabase,
        houseId
      )
    );

  if (!currencyInput.ok) {
    redirect(
      `/house/${houseId}/groceries/${runId}/edit?error=${encodeURIComponent(
        currencyInput.error
      )}`
    );
  }

  const requestedMemberIds = [
    ...new Set(
      formData
        .getAll("memberIds")
        .map((value) =>
          String(value)
        )
        .filter(Boolean)
    ),
  ];

  const editUrl =
    `/house/${houseId}/groceries/${runId}/edit`;

  if (
    title.length < 1 ||
    title.length > 120
  ) {
    redirect(
      `${editUrl}?error=${encodeURIComponent(
        "Enter a grocery run name between 1 and 120 characters."
      )}`
    );
  }

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(
      shoppingDate
    )
  ) {
    redirect(
      `${editUrl}?error=${encodeURIComponent(
        "Choose a valid shopping date."
      )}`
    );
  }

  if (
    requestedMemberIds.length === 0
  ) {
    redirect(
      `${editUrl}?error=${encodeURIComponent(
        "Select at least one roommate."
      )}`
    );
  }

  const {
    data: validMembers,
    error: membersError,
  } = await supabase
    .from("house_members")
    .select("id")
    .eq("house_id", houseId)
    .in(
      "id",
      requestedMemberIds
    );

  if (
    membersError ||
    (validMembers ?? []).length !==
      requestedMemberIds.length
  ) {
    redirect(
      `${editUrl}?error=${encodeURIComponent(
        "One or more selected roommates are not part of this house."
      )}`
    );
  }

  const {
    data: itemRows,
  } = await supabase
    .from("grocery_items")
    .select("id")
    .eq(
      "grocery_run_id",
      runId
    );

  const itemIds =
    (itemRows ?? []).map(
      (item) => item.id
    );

  if (itemIds.length > 0) {
    const {
      data: assignments,
    } = await supabase
      .from(
        "grocery_item_members"
      )
      .select(
        `
        grocery_item_id,
        member_id
        `
      )
      .in(
        "grocery_item_id",
        itemIds
      );

    const selectedSet =
      new Set(
        requestedMemberIds
      );

    const removedAssignedMember =
      (
        assignments ?? []
      ).find(
        (row) =>
          !selectedSet.has(
            row.member_id
          )
      );

    if (
      removedAssignedMember
    ) {
      redirect(
        `${editUrl}?error=${encodeURIComponent(
          "A roommate you tried to remove is still assigned to an item. Edit those item assignments first."
        )}`
      );
    }
  }

  const {
    error: runUpdateError,
  } = await supabase
    .from("grocery_runs")
    .update({
      title,
      shopping_date:
        shoppingDate,
      currency:
        currencyInput.currency,
    })
    .eq("id", runId)
    .eq("house_id", houseId);

  if (runUpdateError) {
    redirect(
      `${editUrl}?error=${encodeURIComponent(
        "Could not update this grocery run."
      )}`
    );
  }

  const {
    error:
      deleteMembersError,
  } = await supabase
    .from(
      "grocery_run_members"
    )
    .delete()
    .eq(
      "grocery_run_id",
      runId
    );

  if (deleteMembersError) {
    redirect(
      `${editUrl}?error=${encodeURIComponent(
        "Could not update grocery run participants."
      )}`
    );
  }

  const {
    error:
      addMembersError,
  } = await supabase
    .from(
      "grocery_run_members"
    )
    .insert(
      requestedMemberIds.map(
        (memberId) => ({
          grocery_run_id:
            runId,
          member_id:
            memberId,
        })
      )
    );

  if (addMembersError) {
    redirect(
      `${editUrl}?error=${encodeURIComponent(
        "Could not save the selected participants."
      )}`
    );
  }

  revalidatePath(
    `/house/${houseId}/groceries`
  );

  revalidatePath(
    `/house/${houseId}/groceries/${runId}`
  );

  redirect(
    `/house/${houseId}/groceries/${runId}`
  );
}


export async function deleteGroceryRun(
  houseId: string,
  runId: string
) {
  const {
    supabase,
    user,
    run,
  } = await verifyRunAccess(
    houseId,
    runId
  );

  if (run.status !== "draft") {
    fail(
      houseId,
      runId,
      "Completed grocery runs cannot be deleted here."
    );
  }

  const {
    data: fullRun,
  } = await supabase
    .from("grocery_runs")
    .select(
      `
      id,
      created_by,
      house_id
      `
    )
    .eq("id", runId)
    .eq("house_id", houseId)
    .maybeSingle();

  if (!fullRun) {
    redirect(
      `/house/${houseId}/groceries`
    );
  }

  const {
    data: house,
  } = await supabase
    .from("houses")
    .select("created_by")
    .eq("id", houseId)
    .maybeSingle();

  const canDelete =
    fullRun.created_by ===
      user.id ||
    house?.created_by ===
      user.id;

  if (!canDelete) {
    fail(
      houseId,
      runId,
      "Only the grocery run creator or house owner can delete this draft."
    );
  }

  const {
    error,
  } = await supabase
    .from("grocery_runs")
    .delete()
    .eq("id", runId)
    .eq("house_id", houseId);

  if (error) {
    fail(
      houseId,
      runId,
      "Could not delete this grocery run."
    );
  }

  revalidatePath(
    `/house/${houseId}/groceries`
  );

  redirect(
    `/house/${houseId}/groceries`
  );
}
