import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { accounts, expenseProposals } from "@/lib/db/schema";
import { createExpense } from "@/lib/services/expenses";

export type PendingProposal = {
  id: number;
  reviewDate: string;
  amount: number | null;
  foreignAmount: string | null;
  merchant: string;
  date: string;
  time: string | null;
  accountId: number | null;
  accountMatch: "exact" | "likely" | "unknown";
  bank: string | null;
  cardEnding: string | null;
  possibleRepeat: boolean;
};

export async function getPendingProposals(userId: string): Promise<PendingProposal[]> {
  return db
    .select({
      id: expenseProposals.id,
      reviewDate: expenseProposals.reviewDate,
      amount: expenseProposals.amount,
      foreignAmount: expenseProposals.foreignAmount,
      merchant: expenseProposals.merchant,
      date: expenseProposals.date,
      time: expenseProposals.time,
      accountId: expenseProposals.accountId,
      accountMatch: expenseProposals.accountMatch,
      bank: expenseProposals.bank,
      cardEnding: expenseProposals.cardEnding,
      possibleRepeat: expenseProposals.possibleRepeat,
    })
    .from(expenseProposals)
    .where(and(eq(expenseProposals.userId, userId), eq(expenseProposals.status, "pending")))
    .orderBy(
      desc(expenseProposals.reviewDate),
      asc(expenseProposals.date),
      asc(expenseProposals.time),
      asc(expenseProposals.id)
    );
}

export async function countPendingProposals(userId: string): Promise<number> {
  return db.$count(
    expenseProposals,
    and(eq(expenseProposals.userId, userId), eq(expenseProposals.status, "pending"))
  );
}

/** Si el usuario eligio la tarjeta de una terminacion nueva, se guarda para la proxima */
async function rememberEnding(userId: string, accountId: number, ending: string) {
  const own = await db.select().from(accounts).where(eq(accounts.userId, userId));
  if (own.some((a) => a.cardEndings.includes(ending))) return;
  const account = own.find((a) => a.id === accountId);
  if (!account || account.type === "cash" || account.cardEndings.length >= 20) return;
  await db
    .update(accounts)
    .set({ cardEndings: [...account.cardEndings, ending], updatedAt: new Date() })
    .where(eq(accounts.id, accountId));
}

export type ApproveInput = { id: number; amount: number; accountId: number };

/** Crea el gasto de cada propuesta. `amount` en centavos: puede ser solo la parte del usuario */
export async function approveProposals(
  userId: string,
  items: ApproveInput[]
): Promise<{ approved: number[]; failed: { id: number; error: string }[] }> {
  const own = new Set(
    (
      await db
        .select({ id: accounts.id })
        .from(accounts)
        .where(and(eq(accounts.userId, userId), eq(accounts.isPlaceholder, false)))
    ).map((a) => a.id)
  );
  const approved: number[] = [];
  const failed: { id: number; error: string }[] = [];

  for (const item of items) {
    if (!own.has(item.accountId)) {
      failed.push({ id: item.id, error: "Elige una tarjeta" });
      continue;
    }
    // Se aparta primero: dos toques seguidos no crean dos gastos
    const [claimed] = await db
      .update(expenseProposals)
      .set({ status: "approved", accountId: item.accountId, resolvedAt: new Date() })
      .where(
        and(
          eq(expenseProposals.id, item.id),
          eq(expenseProposals.userId, userId),
          eq(expenseProposals.status, "pending")
        )
      )
      .returning();
    if (!claimed) {
      failed.push({ id: item.id, error: "Ya se habia revisado" });
      continue;
    }

    let expenseId: number | undefined;
    let error = "No se pudo crear el gasto";
    try {
      const result = await createExpense(userId, {
        amount: item.amount / 100,
        accountId: item.accountId,
        date: claimed.date,
        description: claimed.merchant,
      });
      if ("id" in result) expenseId = result.id;
      else if (result.error) error = result.error;
    } catch (err) {
      console.error("[proposals] createExpense:", err);
    }
    if (expenseId === undefined) {
      await db
        .update(expenseProposals)
        .set({ status: "pending", resolvedAt: null })
        .where(eq(expenseProposals.id, item.id));
      failed.push({ id: item.id, error });
      continue;
    }
    await db.update(expenseProposals).set({ expenseId }).where(eq(expenseProposals.id, item.id));
    if (claimed.cardEnding) await rememberEnding(userId, item.accountId, claimed.cardEnding);
    approved.push(item.id);
  }
  return { approved, failed };
}

async function changeStatus(
  userId: string,
  ids: number[],
  from: "pending" | "rejected",
  to: "pending" | "rejected"
): Promise<number[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .update(expenseProposals)
    .set({ status: to, resolvedAt: to === "rejected" ? new Date() : null })
    .where(
      and(
        eq(expenseProposals.userId, userId),
        eq(expenseProposals.status, from),
        inArray(expenseProposals.id, ids)
      )
    )
    .returning({ id: expenseProposals.id });
  return rows.map((r) => r.id);
}

/** Rechazar conserva la propuesta para que el mismo cargo no vuelva a salir */
export const rejectProposals = (userId: string, ids: number[]) =>
  changeStatus(userId, ids, "pending", "rejected");

/** Deshacer un rechazo */
export const restoreProposals = (userId: string, ids: number[]) =>
  changeStatus(userId, ids, "rejected", "pending");
