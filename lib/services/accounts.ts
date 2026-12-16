import { db } from "@/lib/db";
import { accounts } from "@/lib/db/schema";
import { and, eq, isNull, sql } from "drizzle-orm";

/** Solo terminaciones de 4 digitos, sin repetir; null si el formato es invalido */
function parseCardEndings(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > 20) return null;
  if (!value.every((v) => typeof v === "string" && /^\d{4}$/.test(v))) return null;
  return [...new Set(value as string[])];
}

function cleanBankName(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 60) : null;
}

const UNASSIGNED_ACCOUNT_NAME = "Sin asignar";

/**
 * Metodos de pago del usuario. Por defecto sin los archivados (asi no
 * aparecen en "Agregar gasto"); el catalogo y la edicion de gastos piden
 * `includeArchived` para poder mostrarlos.
 */
export async function getAccounts(
  userId: string | null,
  options: { includeArchived?: boolean } = {}
) {
  if (!userId) return [];
  const filters = [eq(accounts.userId, userId), eq(accounts.isPlaceholder, false)];
  if (!options.includeArchived) filters.push(isNull(accounts.archivedAt));
  return db
    .select()
    .from(accounts)
    .where(and(...filters))
    .orderBy(accounts.name);
}

export async function getOrCreateUnassignedAccount(userId: string) {
  const existing = await db
    .select()
    .from(accounts)
    .where(and(eq(accounts.userId, userId), eq(accounts.isPlaceholder, true)))
    .limit(1);
  if (existing[0]) return existing[0];

  const [created] = await db
    .insert(accounts)
    .values({
      userId,
      name: UNASSIGNED_ACCOUNT_NAME,
      type: "cash",
      isPlaceholder: true,
    })
    .returning();
  return created;
}

export async function getAccountByName(userId: string, name: string) {
  const result = await db
    .select()
    .from(accounts)
    .where(
      and(
        eq(accounts.userId, userId),
        eq(accounts.isPlaceholder, false),
        sql`LOWER(TRIM(${accounts.name})) = LOWER(TRIM(${name}))`
      )
    )
    .limit(1);
  return result[0] ?? null;
}

export async function getAccountById(id: number) {
  const result = await db
    .select()
    .from(accounts)
    .where(eq(accounts.id, id))
    .limit(1);
  return result[0] ?? null;
}

export type CreateAccountInput = {
  name: string;
  type: "credit" | "debit" | "cash";
  color?: string | null;
  imageUrl?: string | null;
  cutoffDay?: number | null;
  paymentDay?: number | null;
  creditLimit?: string | null;
  bankName?: string | null;
  cardEndings?: string[];
};

export type UpdateAccountInput = {
  /** true archiva (oculta sin borrar gastos), false lo restaura */
  archived?: boolean;
  name?: string;
  type?: "credit" | "debit" | "cash";
  color?: string | null;
  imageUrl?: string | null;
  cutoffDay?: number | null;
  paymentDay?: number | null;
  /** YYYY-MM-DD de la fecha de pago ya cubierta; null la desmarca */
  paidDueDate?: string | null;
  creditLimit?: string | null;
  bankName?: string | null;
  cardEndings?: string[];
};

function isValidDay(day: number) {
  return Number.isInteger(day) && day >= 1 && day <= 31;
}

export async function createAccount(
  userId: string,
  input: CreateAccountInput
) {
  const { name, type, color, imageUrl, cutoffDay, paymentDay, creditLimit } =
    input;

  if (!name?.trim()) {
    return { error: "El nombre es requerido" };
  }
  if (!type || !["credit", "debit", "cash"].includes(type)) {
    return { error: "Tipo invalido" };
  }

  if (paymentDay != null && !isValidDay(paymentDay)) {
    return { error: "Dia de pago invalido" };
  }

  const cardEndings = parseCardEndings(input.cardEndings ?? []);
  if (!cardEndings) {
    return { error: "Las terminaciones deben tener 4 digitos" };
  }

  const [created] = await db
    .insert(accounts)
    .values({
      userId,
      bankName: type === "cash" ? null : cleanBankName(input.bankName),
      cardEndings: type === "cash" ? [] : cardEndings,
      name: name.trim(),
      type,
      color: color ?? null,
      imageUrl: imageUrl ?? null,
      cutoffDay: type === "credit" ? cutoffDay ?? null : null,
      paymentDay: type === "credit" ? paymentDay ?? null : null,
      creditLimit: type === "credit" && creditLimit ? creditLimit : null,
    })
    .returning();

  return { success: true as const, account: created };
}

export async function updateAccount(
  userId: string,
  id: number,
  input: UpdateAccountInput
) {
  const existing = await getAccountById(id);
  if (!existing) {
    return { error: "Cuenta no encontrada" };
  }
  if (existing.userId && existing.userId !== userId) {
    return { error: "No autorizado" };
  }

  const { name, type, color, imageUrl, cutoffDay, paymentDay, paidDueDate, creditLimit, archived } =
    input;

  if (paymentDay != null && !isValidDay(paymentDay)) {
    return { error: "Dia de pago invalido" };
  }
  if (paidDueDate != null && !/^\d{4}-\d{2}-\d{2}$/.test(paidDueDate)) {
    return { error: "Fecha de pago invalida" };
  }

  if (name !== undefined && !name?.trim()) {
    return { error: "El nombre es requerido" };
  }
  if (type && !["credit", "debit", "cash"].includes(type)) {
    return { error: "Tipo invalido" };
  }

  const cardEndings =
    input.cardEndings === undefined ? undefined : parseCardEndings(input.cardEndings);
  if (cardEndings === null) {
    return { error: "Las terminaciones deben tener 4 digitos" };
  }

  await db
    .update(accounts)
    .set({
      ...(input.bankName !== undefined && { bankName: cleanBankName(input.bankName) }),
      ...(cardEndings !== undefined && { cardEndings }),
      ...(name !== undefined && { name: name.trim() }),
      ...(type !== undefined && { type }),
      ...(color !== undefined && { color }),
      ...(imageUrl !== undefined && { imageUrl }),
      ...(cutoffDay !== undefined && {
        cutoffDay: type === "credit" || existing.type === "credit" ? cutoffDay : null,
      }),
      ...(paymentDay !== undefined && {
        paymentDay: (type ?? existing.type) === "credit" ? paymentDay : null,
      }),
      ...(paidDueDate !== undefined && {
        paidDueDate: (type ?? existing.type) === "credit" ? paidDueDate : null,
      }),
      // Al dejar de ser credito, el dia de pago ya no aplica
      ...(type !== undefined && type !== "credit" && { paymentDay: null, paidDueDate: null }),
      ...(type === "cash" && { bankName: null, cardEndings: [] }),
      ...(archived !== undefined && { archivedAt: archived ? new Date() : null }),
      ...(creditLimit !== undefined && {
        creditLimit:
          (type === "credit" || existing.type === "credit") && creditLimit
            ? creditLimit
            : null,
      }),
      updatedAt: new Date(),
    })
    .where(eq(accounts.id, id));

  return { success: true };
}
