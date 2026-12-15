import {
  buildBudgetSummary,
  buildUpcomingPayments,
  groupReceivables,
  paymentScheduleByAccount,
  resolveAssetKind,
} from "@/lib/dashboard-metrics";
import { buildPace } from "@/lib/expenses-metrics";
import { merchantKey } from "@/lib/expense-suggestions";
import { getAccounts } from "@/lib/services/accounts";
import { getContacts } from "@/lib/services/contacts";
import { getSpentByDayThisMonth } from "@/lib/services/dashboard";
import { getExpensesWithDetails } from "@/lib/services/expenses";
import { getFixedExpenses, getPaymentsForMonth } from "@/lib/services/fixed-expenses";
import { getMonthlyBudget } from "@/lib/services/monthly-budgets";
import { getNetWorthEntries, getNetWorthProjections } from "@/lib/services/net-worth";
import { todayDateString } from "@/lib/utils/dates";
import { addDays, pesos, previousMonth, publicExpense } from "./support";

/**
 * Lecturas del MCP. Reutilizan los calculos del Dashboard, Gastos y
 * Patrimonio para que un widget nunca muestre un numero distinto al de la app.
 */

/** Tope de seguridad por consulta; los totales se calculan sobre todo el rango */
const MAX_ROWS = 20_000;

export type ExpenseFilter = {
  from: string;
  to: string;
  accountId?: number;
  /** null = sin categoria */
  categoryId?: number | null;
  search?: string;
};

export async function findExpenses(userId: string, filter: ExpenseFilter) {
  const rows = await getExpensesWithDetails(userId, MAX_ROWS, undefined, filter.accountId, undefined, {
    from: filter.from,
    to: filter.to,
  });
  const search = filter.search ? merchantKey(filter.search) : "";
  return rows.filter(
    (e) =>
      (filter.categoryId === undefined || e.categoryId === filter.categoryId) &&
      (!search || merchantKey(e.description ?? "").includes(search))
  );
}

type FoundExpense = Awaited<ReturnType<typeof findExpenses>>[number];
export type GroupBy = "category" | "account" | "day";

export function groupExpenses(rows: FoundExpense[], by: GroupBy) {
  const total = rows.reduce((sum, e) => sum + e.amount, 0);
  const groups = new Map<string, { id: number | null; name: string; cents: number; count: number }>();
  for (const e of rows) {
    const day = e.date.toISOString().slice(0, 10);
    const [id, name] =
      by === "category"
        ? [e.categoryId, e.categoryName ?? "Sin categoría"]
        : by === "account"
          ? [e.accountId, e.accountName]
          : [null, day];
    const key = by === "day" ? day : String(id);
    const group = groups.get(key) ?? { id, name, cents: 0, count: 0 };
    group.cents += e.amount;
    group.count += 1;
    groups.set(key, group);
  }
  return [...groups.values()]
    .sort((a, b) => (by === "day" ? a.name.localeCompare(b.name) : b.cents - a.cents))
    .map((g) => ({
      id: g.id,
      name: g.name,
      total: pesos(g.cents),
      count: g.count,
      percent: total > 0 ? Math.round((g.cents / total) * 100) : 0,
    }));
}

export function monthRange(monthKey: string) {
  const [y, m] = monthKey.split("-").map(Number);
  return { from: `${monthKey}-01`, to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
}

export async function budgetReport(userId: string, monthKey: string, spentCents: number) {
  const budget = await getMonthlyBudget(userId, monthKey);
  const summary = buildBudgetSummary({ spent: spentCents, budget, monthKey, today: todayDateString() });
  if (summary.state === "unset") return null;
  return {
    amount: pesos(summary.budget),
    spent: pesos(summary.spent),
    remaining: pesos(summary.remaining),
    used_percent: summary.usedPercent,
    remaining_percent: Math.max(0, 100 - summary.usedPercent),
    over_budget: summary.remaining < 0,
    days_left: summary.daysLeft,
    per_day_left: summary.perDay === null ? null : pesos(summary.perDay),
  };
}

export async function fixedExpensesReport(userId: string, monthKey: string) {
  const [items, payments] = await Promise.all([
    getFixedExpenses(userId),
    getPaymentsForMonth(userId, monthKey),
  ]);
  const paidIds = new Set(payments.map((p) => p.fixedExpenseId));
  const paid = items.filter((i) => paidIds.has(i.id));
  const sum = (rows: typeof items) => pesos(rows.reduce((total, i) => total + i.amount, 0));
  return {
    month: monthKey,
    total: sum(items),
    paid: sum(paid),
    pending: sum(items.filter((i) => !paidIds.has(i.id))),
    paid_count: paid.length,
    pending_count: items.length - paid.length,
    items: items.map((i) => ({
      id: i.id,
      name: i.name,
      amount: pesos(i.amount),
      day_of_month: i.dayOfMonth,
      category: i.category,
      paid: paidIds.has(i.id),
    })),
  };
}

/** Deudas de Patrimonio con fecha de pago, igual que "Próximos pagos" en Inicio */
export async function upcomingDebts(userId: string) {
  const [entries, accounts] = await Promise.all([
    getNetWorthEntries(userId),
    getAccounts(userId, { includeArchived: true }),
  ]);
  return buildUpcomingPayments(
    entries.filter((e) => e.kind === "debt" && !e.archivedAt),
    todayDateString(),
    paymentScheduleByAccount(accounts)
  ).map((p) => ({
    entry_id: p.entry.id,
    name: p.entry.label,
    amount: pesos(p.entry.amount),
    due_date: p.dueDate,
    days_left: p.daysLeft,
    when: p.label,
    account_id: p.entry.accountId,
  }));
}

export async function netWorthReport(userId: string) {
  const [all, projections, contacts] = await Promise.all([
    getNetWorthEntries(userId),
    getNetWorthProjections(userId),
    getContacts(userId, { includeArchived: true }),
  ]);
  const entries = all.filter((e) => !e.archivedAt);
  const assets = entries.filter((e) => e.kind === "asset");
  const debts = entries.filter((e) => e.kind === "debt");
  const sum = (rows: { amount: number }[]) => rows.reduce((total, r) => total + r.amount, 0);
  // "Por recibir" excluido: se lista, pero no suma (misma regla que Patrimonio)
  const counted = assets.filter((e) => resolveAssetKind(e) !== "income" || e.included);
  const net = sum(counted) - sum(debts);
  const ofKind = (kind: string) => assets.filter((e) => resolveAssetKind(e) === kind);
  const line = (e: (typeof entries)[number]) => ({
    id: e.id,
    name: e.label,
    amount: pesos(e.amount),
    account_id: e.accountId,
    synced_with_expenses: e.syncEnabled,
  });
  const names = new Map(contacts.map((c) => [c.id, c.name]));
  return {
    net: pesos(net),
    assets_total: pesos(sum(counted)),
    debts_total: pesos(sum(debts)),
    planned_total: pesos(sum(projections)),
    net_after_planned: pesos(net - sum(projections)),
    accounts: ofKind("account").map(line),
    receivables: groupReceivables(ofKind("receivable"), names).map((g) => ({
      person: g.name,
      total: pesos(g.total),
      entries: g.entries.map(line),
    })),
    incoming: ofKind("income").map((e) => ({ ...line(e), included: e.included })),
    debts: debts.map(line),
    planned: projections.map((p) => ({ id: p.id, name: p.label, amount: pesos(p.amount) })),
  };
}

/** Todo lo que necesita un widget de un mes, en una sola llamada */
export async function monthSummary(userId: string, monthKey: string) {
  const today = todayDateString();
  const isCurrent = monthKey === today.slice(0, 7);
  const before = previousMonth(monthKey);

  const [rows, previousDays, fixed, debts, budgetCents] = await Promise.all([
    findExpenses(userId, monthRange(monthKey)),
    getSpentByDayThisMonth(userId, before),
    fixedExpensesReport(userId, monthKey),
    upcomingDebts(userId),
    getMonthlyBudget(userId, monthKey),
  ]);

  const spent = rows.reduce((sum, e) => sum + e.amount, 0);
  const spentOn = (day: string) =>
    rows.filter((e) => e.date.toISOString().slice(0, 10) === day).reduce((sum, e) => sum + e.amount, 0);
  const pace = buildPace({ expenses: rows, budget: budgetCents, monthKey, today });

  // Mes en curso: contra el mismo dia del mes anterior, no contra el mes completo
  const cutoff = isCurrent ? `${before}-${today.slice(8, 10)}` : monthRange(before).to;
  const previousSpent = previousDays
    .filter((d) => d.day <= cutoff)
    .reduce((sum, d) => sum + d.total, 0);

  const nextPayment = debts.find((p) => p.amount > 0) ?? null;

  return {
    month: monthKey,
    today,
    currency: "MXN",
    spent: pesos(spent),
    count: rows.length,
    spent_today: isCurrent ? pesos(spentOn(today)) : null,
    spent_yesterday: addDays(today, -1).startsWith(monthKey) ? pesos(spentOn(addDays(today, -1))) : null,
    budget: await budgetReport(userId, monthKey, spent),
    pace: {
      expected_by_now: pace.idealToday === null ? null : pesos(pace.idealToday),
      /** Positivo = vas por arriba del ritmo */
      difference: pace.difference === null ? null : pesos(pace.difference),
      cumulative: pace.cumulative.map((d) => ({ day: d.day, total: pesos(d.total) })),
    },
    previous_month: {
      month: before,
      until: cutoff,
      spent: pesos(previousSpent),
      change_percent: previousSpent > 0 ? Math.round(((spent - previousSpent) / previousSpent) * 100) : null,
    },
    by_category: groupExpenses(rows, "category"),
    by_account: groupExpenses(rows, "account"),
    by_day: groupExpenses(rows, "day").map((d) => ({ date: d.name, total: d.total, count: d.count })),
    recent_expenses: rows.slice(0, 8).map(publicExpense),
    next_payment: nextPayment,
    fixed_expenses: {
      total: fixed.total,
      paid: fixed.paid,
      pending: fixed.pending,
      paid_count: fixed.paid_count,
      pending_count: fixed.pending_count,
    },
  };
}
