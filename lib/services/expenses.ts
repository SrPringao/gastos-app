import { db } from "@/lib/db";
import { accounts, categories, expenses } from "@/lib/db/schema";
import { eq, desc, and, sql } from "drizzle-orm";
import { resolveAccountIdFromCardName } from "@/lib/services/card-name-mappings";
import { getAccountByName } from "@/lib/services/accounts";
import { getTotalSpentThisMonth } from "@/lib/services/dashboard";
import { notifyBudgetMilestone } from "@/lib/services/push-notifications";
import { applyExpenseToSyncedNetWorth } from "@/lib/services/net-worth";
import {
  applyRulesToExpense,
  learnCategory,
  subscriptionsCounted,
  type BrandCategoryOffer,
} from "@/lib/services/merchants";

function monthKeyFromExpenseDate(date: string | Date): string | null {
  if (typeof date === "string") {
    const key = date.slice(0, 7);
    return /^\d{4}-\d{2}$/.test(key) ? key : null;
  }
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

async function maybeNotifyBudget(
  userId: string,
  monthKey: string | null,
  previousSpentCents: number,
  newSpentCents: number
) {
  if (!monthKey) return;
  try {
    await notifyBudgetMilestone(
      userId,
      monthKey,
      previousSpentCents,
      newSpentCents
    );
  } catch (error) {
    console.error("[push] notifyBudgetMilestone:", error);
  }
}

export type CreateExpenseInput = {
  amount: number;
  accountId?: number;
  cardName?: string;
  accountName?: string;
  categoryId?: number | null;
  date: string;
  description?: string | null;
};

export type UpdateExpenseInput = {
  amount?: number;
  accountId?: number;
  categoryId?: number | null;
  date?: string;
  description?: string | null;
};

export async function createExpense(userId: string, input: CreateExpenseInput) {
  const { amount, accountId, cardName, accountName, categoryId, date, description } = input;

  const amountCents = Math.round(amount * 100);
  if (isNaN(amountCents) || amountCents <= 0) {
    return { error: "Monto invalido" };
  }

  let resolvedAccountId: number;
  let rawCardName: string | null = null;

  if (cardName && cardName.trim()) {
    rawCardName = cardName.trim();
    resolvedAccountId = await resolveAccountIdFromCardName(userId, rawCardName);
  } else if (accountName && accountName.trim()) {
    const account = await getAccountByName(userId, accountName.trim());
    if (!account) {
      return { error: `No se encontro la cuenta "${accountName.trim()}"` };
    }
    resolvedAccountId = account.id;
  } else {
    if (!accountId) {
      return { error: "Selecciona un metodo de pago" };
    }
    resolvedAccountId = accountId;
  }

  const [created] = await db
    .insert(expenses)
    .values({
      userId,
      amount: amountCents,
      accountId: resolvedAccountId,
      rawCardName,
      categoryId: categoryId ?? null,
      date: new Date(date),
      description: description || null,
    })
    .returning();

  // Lo aprendido del comercio (nombre limpio, categoria, suscripcion) se
  // aplica al instante; una categoria elegida a mano se recuerda.
  let excluded = false;
  if (created) {
    try {
      if (categoryId) await learnCategory(userId, created.description, categoryId);
      const { isSubscription } = await applyRulesToExpense(userId, created.id);
      excluded = isSubscription && !(await subscriptionsCounted(userId));
    } catch (error) {
      console.error("[merchants] aplicar reglas:", error);
    }
    await applyExpenseToSyncedNetWorth({
      userId,
      accountId: resolvedAccountId,
      amountCents,
      expenseCreatedAt: created.createdAt,
    });
  }

  const monthKey = monthKeyFromExpenseDate(date);
  // Una suscripcion que no cuenta no mueve el presupuesto
  if (monthKey && !excluded) {
    const newSpent = await getTotalSpentThisMonth(userId, monthKey);
    await maybeNotifyBudget(userId, monthKey, newSpent - amountCents, newSpent);
  }

  return { success: true, id: created?.id };
}

export async function getExpenseById(id: number) {
  const result = await db
    .select()
    .from(expenses)
    .where(eq(expenses.id, id))
    .limit(1);
  return result[0] ?? null;
}

export async function getExpenses(userId: string | null, limit = 100) {
  if (!userId) return [];
  return db
    .select()
    .from(expenses)
    .where(eq(expenses.userId, userId))
    .orderBy(desc(expenses.date))
    .limit(limit);
}

function getMonthEnd(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return `${monthKey}-${String(lastDay).padStart(2, "0")}`;
}

export async function getExpensesWithDetails(
  userId: string | null,
  limit = 100,
  monthKey?: string,
  accountId?: number,
  dateStr?: string,
  dateRange?: { from: string; to: string }
) {
  if (!userId) return [];
  const baseWhere = eq(expenses.userId, userId);

  const conditionsList = [baseWhere];

  const validDateRange =
    dateRange &&
    /^\d{4}-\d{2}-\d{2}$/.test(dateRange.from) &&
    /^\d{4}-\d{2}-\d{2}$/.test(dateRange.to)
      ? dateRange
      : undefined;

  if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    conditionsList.push(sql`DATE(${expenses.date}) = ${dateStr}::date`);
  } else if (validDateRange) {
    conditionsList.push(
      sql`DATE(${expenses.date}) >= ${validDateRange.from}::date`,
      sql`DATE(${expenses.date}) <= ${validDateRange.to}::date`
    );
  } else if (monthKey && /^\d{4}-\d{2}$/.test(monthKey)) {
    conditionsList.push(
      sql`DATE(${expenses.date}) >= ${`${monthKey}-01`}::date`,
      sql`DATE(${expenses.date}) <= ${getMonthEnd(monthKey)}::date`
    );
  }

  if (accountId !== undefined) {
    conditionsList.push(eq(expenses.accountId, accountId));
  }
  
  const conditions = conditionsList.length > 1 ? and(...conditionsList) : baseWhere;
  
  return db
    .select({
      id: expenses.id,
      amount: expenses.amount,
      date: expenses.date,
      description: expenses.description,
      displayName: expenses.displayName,
      isSubscription: expenses.isSubscription,
      accountId: expenses.accountId,
      categoryId: expenses.categoryId,
      accountName: accounts.name,
      accountColor: accounts.color,
      accountImageUrl: accounts.imageUrl,
      categoryName: categories.name,
    })
    .from(expenses)
    .innerJoin(accounts, eq(expenses.accountId, accounts.id))
    .leftJoin(categories, eq(expenses.categoryId, categories.id))
    .where(conditions)
    .orderBy(desc(expenses.date))
    .limit(limit);
}

export async function updateExpense(
  userId: string,
  id: number,
  input: UpdateExpenseInput
) {
  const existing = await getExpenseById(id);
  if (!existing) {
    return { error: "Gasto no encontrado" };
  }
  if (existing.userId && existing.userId !== userId) {
    return { error: "No autorizado" };
  }

  const { amount, accountId, categoryId, date, description } = input;

  if (amount !== undefined) {
    const amountCents = Math.round(amount * 100);
    if (isNaN(amountCents) || amountCents <= 0) {
      return { error: "Monto invalido" };
    }
  }
  if (accountId !== undefined && !accountId) {
    return { error: "Selecciona un metodo de pago" };
  }

  await db
    .update(expenses)
    .set({
      ...(amount !== undefined && { amount: Math.round(amount * 100) }),
      ...(amount !== undefined &&
        Math.round(amount * 100) !== existing.amount &&
        existing.originalAmount === null && { originalAmount: existing.amount }),
      ...(accountId !== undefined && { accountId }),
      ...(categoryId !== undefined && { categoryId: categoryId ?? null }),
      ...(date !== undefined && { date: new Date(date) }),
      ...(description !== undefined && { description: description || null }),
      // Otra descripcion es otro comercio: el nombre limpio se recalcula
      ...(description !== undefined && description !== existing.description && { displayName: null, isSubscription: false }),
    })
    .where(eq(expenses.id, id));

  // Una categoria nueva se aprende para la marca; si otros gastos de la marca
  // tienen otra, se ofrece aplicarla tambien a ellos
  let brandOffer: BrandCategoryOffer | null = null;
  try {
    const finalDescription = description !== undefined ? description || null : existing.description;
    if (categoryId && categoryId !== existing.categoryId) {
      brandOffer = await learnCategory(userId, finalDescription, categoryId);
    }
    if (description !== undefined && description !== existing.description) await applyRulesToExpense(userId, id);
  } catch (error) {
    console.error("[merchants] aprender del gasto:", error);
  }

  const newAmountCents =
    amount !== undefined ? Math.round(amount * 100) : existing.amount;
  const newAccountId = accountId !== undefined ? accountId : existing.accountId;
  if (
    newAmountCents !== existing.amount ||
    newAccountId !== existing.accountId
  ) {
    await applyExpenseToSyncedNetWorth({
      userId,
      accountId: existing.accountId,
      amountCents: -existing.amount,
      expenseCreatedAt: existing.createdAt,
    });
    await applyExpenseToSyncedNetWorth({
      userId,
      accountId: newAccountId,
      amountCents: newAmountCents,
      expenseCreatedAt: existing.createdAt,
    });
  }
  const monthKey = monthKeyFromExpenseDate(
    date !== undefined ? date : existing.date
  );
  const oldMonthKey = monthKeyFromExpenseDate(existing.date);
  if (monthKey) {
    const newSpent = await getTotalSpentThisMonth(userId, monthKey);
    const previousSpent =
      monthKey === oldMonthKey
        ? newSpent - (newAmountCents - existing.amount)
        : newSpent - newAmountCents;
    await maybeNotifyBudget(userId, monthKey, previousSpent, newSpent);
  }

  return { success: true, brandOffer };
}

export async function deleteExpense(userId: string, id: number) {
  const existing = await getExpenseById(id);
  if (!existing) {
    return { error: "Gasto no encontrado" };
  }
  if (existing.userId && existing.userId !== userId) {
    return { error: "No autorizado" };
  }

  await applyExpenseToSyncedNetWorth({
    userId,
    accountId: existing.accountId,
    amountCents: -existing.amount,
    expenseCreatedAt: existing.createdAt,
  });
  await db.delete(expenses).where(eq(expenses.id, id));
  return { success: true };
}
