import { merchantKey } from "@/lib/expense-suggestions";
import { toCalendarDate } from "@/lib/dashboard-metrics";
import { getAccounts } from "@/lib/services/accounts";
import { getCategories } from "@/lib/services/categories";
import { getExpenseById } from "@/lib/services/expenses";
import { todayDateString } from "@/lib/utils/dates";

/** Error esperado: su mensaje se le muestra tal cual a quien llamo la herramienta */
export class McpInputError extends Error {}

/** La DB guarda centavos; el MCP siempre habla en pesos */
export const pesos = (cents: number) => Math.round(cents) / 100;
export const toCents = (amount: number) => Math.round(amount * 100);

export function reply(text: string, data: Record<string, unknown>) {
  return {
    // El texto es para el modelo; structuredContent, para widgets y scripts.
    // El JSON va tambien como texto para clientes que no leen structuredContent.
    content: [
      { type: "text" as const, text },
      { type: "text" as const, text: JSON.stringify(data) },
    ],
    structuredContent: data,
  };
}

/** Ejecuta una herramienta: los errores esperados se explican, los demas solo se registran */
export async function run<T>(tool: string, work: () => Promise<T>) {
  try {
    return await work();
  } catch (error) {
    const expected = error instanceof McpInputError;
    if (!expected) console.error(`[MCP] ${tool}:`, error);
    const text = expected ? error.message : "No se pudo completar la operación. Intenta de nuevo.";
    return { content: [{ type: "text" as const, text }], isError: true };
  }
}

/** Los servicios regresan { error } en lugar de lanzar */
export function unwrap<T extends object>(result: T): Exclude<T, { error: string }> {
  if ("error" in result && result.error) throw new McpInputError(String(result.error));
  return result as Exclude<T, { error: string }>;
}

// ---- Fechas ----

export function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function previousMonth(monthKey: string): string {
  return addDays(`${monthKey}-01`, -1).slice(0, 7);
}

export function parseDay(input: string): string {
  const today = todayDateString();
  const value = merchantKey(input);
  if (value === "hoy") return today;
  if (value === "ayer") return addDays(today, -1);
  if (value === "antier" || value === "anteayer") return addDays(today, -2);
  // addDays(x, 0) normaliza: descarta fechas que no existen, como 2026-02-31
  if (/^\d{4}-\d{2}-\d{2}$/.test(value) && addDays(value, 0) === value) return value;
  throw new McpInputError(`No entendí la fecha "${input}". Usa AAAA-MM-DD, hoy, ayer o antier.`);
}

export function parseMonth(input: string | undefined): string {
  return input ?? todayDateString().slice(0, 7);
}

// ---- Cuentas y categorias: por id o por nombre, siempre del usuario ----

type Named = { id: number; name: string };

function pick<T extends Named>(rows: T[], ref: string | number, what: string): T {
  const key = merchantKey(String(ref));
  const exact = rows.filter((r) => (typeof ref === "number" ? r.id === ref : merchantKey(r.name) === key));
  if (exact.length === 1) return exact[0];
  if (typeof ref === "string" && key && exact.length === 0) {
    const byId = rows.find((r) => String(r.id) === key);
    if (byId) return byId;
    const partial = rows.filter((r) => merchantKey(r.name).includes(key));
    if (partial.length === 1) return partial[0];
    if (partial.length > 1) exact.push(...partial);
  }
  if (exact.length > 1) {
    const options = exact.map((r) => `${r.name} (id ${r.id})`).join(", ");
    throw new McpInputError(`"${ref}" coincide con más de una ${what}: ${options}. Usa el id.`);
  }
  const options = rows.map((r) => r.name).join(", ") || "ninguna todavía";
  throw new McpInputError(`No encontré la ${what} "${ref}". Disponibles: ${options}.`);
}

export async function pickAccount(
  userId: string,
  ref: string | number,
  options: { includeArchived?: boolean } = {}
) {
  return pick(await getAccounts(userId, options), ref, "cuenta");
}

export async function pickCategory(userId: string, ref: string | number) {
  return pick(await getCategories(userId), ref, "categoría");
}

export async function requireExpense(userId: string, id: number) {
  const expense = await getExpenseById(id);
  if (!expense || expense.userId !== userId) throw new McpInputError("No encontré ese gasto.");
  return expense;
}

// ---- Salida ----

type ExpenseRow = {
  id: number;
  amount: number;
  date: Date;
  description: string | null;
  accountId: number;
  accountName: string;
  categoryId: number | null;
  categoryName: string | null;
};

export function publicExpense(e: ExpenseRow) {
  return {
    id: e.id,
    amount: pesos(e.amount),
    date: toCalendarDate(e.date),
    description: e.description,
    account: { id: e.accountId, name: e.accountName },
    category: e.categoryId === null ? null : { id: e.categoryId, name: e.categoryName },
  };
}
