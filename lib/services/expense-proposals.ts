import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/lib/db";
import { accounts, categories, expenseProposals } from "@/lib/db/schema";
import { categoryKey } from "@/lib/category-catalog";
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
  /** Nombre sugerido; puede no existir todavia */
  category: string | null;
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
      category: expenseProposals.category,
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

/** Con una terminacion ya identificada, sus cargos pendientes dejan de preguntar la tarjeta */
export async function settlePendingEndings(userId: string, accountId: number, endings: string[]) {
  if (endings.length === 0) return;
  await db
    .update(expenseProposals)
    .set({ accountId, accountMatch: "exact" })
    .where(
      and(
        eq(expenseProposals.userId, userId),
        eq(expenseProposals.status, "pending"),
        ne(expenseProposals.accountMatch, "exact"),
        inArray(expenseProposals.cardEnding, endings)
      )
    );
}

/**
 * Aprende de que tarjeta es una terminacion cuando el usuario aprueba el gasto.
 * Si estaba en otra y la corrigio, se mueve a la que eligio.
 */
async function rememberEnding(userId: string, accountId: number, ending: string) {
  const own = await db.select().from(accounts).where(eq(accounts.userId, userId));
  const account = own.find((a) => a.id === accountId);
  if (!account || account.type === "cash") return;
  if (!account.cardEndings.includes(ending)) {
    const owners = own.filter((a) => a.cardEndings.includes(ending));
    // Dos bancos pueden repetir terminacion: ahi no se adivina
    if (owners.length > 1 || account.cardEndings.length >= 20) return;
    for (const owner of owners) {
      await db
        .update(accounts)
        .set({ cardEndings: owner.cardEndings.filter((e) => e !== ending), updatedAt: new Date() })
        .where(eq(accounts.id, owner.id));
    }
    await db
      .update(accounts)
      .set({ cardEndings: [...account.cardEndings, ending], updatedAt: new Date() })
      .where(eq(accounts.id, accountId));
  }
  await settlePendingEndings(userId, accountId, [ending]);
}

export type ApproveInput = {
  id: number;
  /** Centavos */
  amount: number;
  accountId: number;
  /** Cambios del usuario; si faltan se usa lo detectado */
  merchant?: string;
  date?: string;
  /** Nombre: si el usuario no la tiene, se crea */
  category?: string | null;
};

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
  const categoryIds = new Map(
    (
      await db
        .select({ id: categories.id, name: categories.name })
        .from(categories)
        .where(eq(categories.userId, userId))
    ).map((c) => [categoryKey(c.name), c.id])
  );
  async function categoryIdFor(name: string | null | undefined): Promise<number | null> {
    if (!name?.trim()) return null;
    const key = categoryKey(name);
    let id = categoryIds.get(key);
    if (id === undefined) {
      const [created] = await db
        .insert(categories)
        .values({ userId, name: name.trim() })
        .returning({ id: categories.id });
      id = created.id;
      categoryIds.set(key, id);
    }
    return id;
  }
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
        // La propuesta conserva los datos del banco: con ellos se reconoce el cargo despues
        date: item.date ?? claimed.date,
        description: item.merchant ?? claimed.merchant,
        categoryId: await categoryIdFor(item.category),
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
