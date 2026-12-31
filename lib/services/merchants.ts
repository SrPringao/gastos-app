import { cache } from "react";
import { and, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import { db } from "@/lib/db";
import { accounts, categories, expenses, merchantRules, userPreferences } from "@/lib/db/schema";
import { MAIN_CATEGORIES, findCategory } from "@/lib/category-catalog";
import { UnusableResponseError } from "@/lib/bank-review/extract";
import { classifyWithClaude, type Classifier, type ClassifyInput } from "@/lib/merchant-review/classify";
import { isMonthlyCharge, merchantKey } from "@/lib/merchants";
import { cleanMerchantName } from "@/lib/dashboard-metrics";
import { addDays, todayDateString } from "@/lib/utils/dates";

/** Misma normalizacion que merchantKey(), en SQL */
const MERCHANT_KEY_SQL = sql`lower(regexp_replace(btrim(${expenses.description}), '\\s+', ' ', 'g'))`;

/** Comercios por llamada a la IA y llamadas por usuario en cada corrida */
const CHUNK = 80;
const MAX_CHUNKS = 3;
/** Ventana de gastos que se miran para clasificar y detectar cobros mensuales */
const WINDOW_DAYS = 120;

// ---------------------------------------------------------------------------
// Preferencia: contar suscripciones en el gasto del mes
// ---------------------------------------------------------------------------

/** Una sola lectura por request aunque la pidan varias consultas */
export const subscriptionsCounted = cache(async (userId: string): Promise<boolean> => {
  const [row] = await db
    .select({ value: userPreferences.subscriptionsInTotal })
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
    .limit(1);
  return row?.value ?? true;
});

/** Condicion extra para las sumas del mes: undefined si las suscripciones cuentan */
export async function countedExpensesFilter(userId: string): Promise<SQL | undefined> {
  return (await subscriptionsCounted(userId)) ? undefined : eq(expenses.isSubscription, false);
}

// ---------------------------------------------------------------------------
// Aplicar y aprender reglas
// ---------------------------------------------------------------------------

/**
 * Copia lo aprendido a los gastos: nombre limpio, categoria solo si el gasto
 * no tiene, y si es suscripcion confirmada. `where` acota a ciertos gastos.
 */
async function applyRules(userId: string, where?: { keys?: string[]; expenseId?: number }) {
  const keyFilter = where?.keys?.length ? sql`AND r.key IN ${where.keys}` : sql``;
  const idFilter = where?.expenseId ? sql`AND e.id = ${where.expenseId}` : sql``;
  await db.execute(sql`
    UPDATE expenses e SET
      display_name = r.display_name,
      category_id = COALESCE(e.category_id, r.category_id),
      is_subscription = COALESCE(r.subscription = 'yes', false)
    FROM merchant_rules r
    WHERE e.user_id = ${userId}
      AND r.user_id = e.user_id
      AND r.key = lower(regexp_replace(btrim(e.description), '\\s+', ' ', 'g'))
      ${keyFilter} ${idFilter}
  `);
}

/** Gasto nuevo: se aplica al instante lo que ya se sabe de su comercio */
export async function applyRulesToExpense(userId: string, expenseId: number) {
  await applyRules(userId, { expenseId });
  const [row] = await db
    .select({ isSubscription: expenses.isSubscription })
    .from(expenses)
    .where(eq(expenses.id, expenseId));
  return { isSubscription: row?.isSubscription ?? false };
}

/**
 * El usuario eligio una categoria para un comercio: es la que se usa desde
 * ahora para los gastos sin categoria de ese comercio.
 */
export async function learnCategory(userId: string, description: string | null, categoryId: number) {
  const key = merchantKey(description);
  if (!key) return;
  await db
    .insert(merchantRules)
    .values({ userId, key, categoryId })
    .onConflictDoUpdate({
      target: [merchantRules.userId, merchantRules.key],
      set: { categoryId, suggestedCategory: null, updatedAt: new Date() },
    });
  await applyRules(userId, { keys: [key] });
}

// ---------------------------------------------------------------------------
// Revision nocturna de comercios (IA)
// ---------------------------------------------------------------------------

type MerchantRow = {
  userId: string;
  key: string;
  sample: string;
  charges: { date: string; amount: number }[];
  /** Categoria que el usuario ya le puso a algun gasto de este comercio */
  usualCategoryId: number | null;
  ruleId: number | null;
  reviewed: boolean;
  ruleCategoryId: number | null;
  subscription: "suggested" | "yes" | "no" | null;
};

async function loadMerchants(since: string): Promise<MerchantRow[]> {
  const rows = await db
    .select({
      userId: expenses.userId,
      key: sql<string>`${MERCHANT_KEY_SQL}`,
      sample: sql<string>`min(${expenses.description})`,
      dates: sql<string[]>`array_agg(DATE(${expenses.date})::text ORDER BY ${expenses.date} DESC)`,
      amounts: sql<number[]>`array_agg(${expenses.amount} ORDER BY ${expenses.date} DESC)`,
      usualCategoryId: sql<number | null>`mode() WITHIN GROUP (ORDER BY ${expenses.categoryId})`,
      ruleId: sql<number | null>`max(${merchantRules.id})`,
      reviewed: sql<boolean>`bool_or(${merchantRules.reviewedAt} IS NOT NULL)`,
      ruleCategoryId: sql<number | null>`max(${merchantRules.categoryId})`,
      subscription: sql<MerchantRow["subscription"]>`max(${merchantRules.subscription})`,
    })
    .from(expenses)
    .leftJoin(
      merchantRules,
      and(eq(merchantRules.userId, expenses.userId), sql`${merchantRules.key} = ${MERCHANT_KEY_SQL}`)
    )
    .where(
      and(
        isNotNull(expenses.userId),
        sql`DATE(${expenses.date}) >= ${since}::date`,
        sql`btrim(coalesce(${expenses.description}, '')) <> ''`
      )
    )
    .groupBy(expenses.userId, MERCHANT_KEY_SQL);

  return rows.map((r) => ({
    userId: r.userId!,
    key: r.key,
    sample: r.sample,
    charges: r.dates.map((date, i) => ({ date, amount: Number(r.amounts[i]) })),
    usualCategoryId: r.usualCategoryId == null ? null : Number(r.usualCategoryId),
    ruleId: r.ruleId == null ? null : Number(r.ruleId),
    reviewed: !!r.reviewed,
    ruleCategoryId: r.ruleCategoryId == null ? null : Number(r.ruleCategoryId),
    subscription: r.subscription ?? null,
  }));
}

async function reviewUserMerchants(userId: string, merchants: MerchantRow[], classify: Classifier) {
  const userCategories = await db
    .select({ id: categories.id, name: categories.name })
    .from(categories)
    .where(eq(categories.userId, userId));
  const touched: string[] = [];
  let classified = 0;
  let suggested = 0;

  // Ya revisados: solo se vuelve a mirar si empezaron a cobrarse cada mes
  for (const m of merchants.filter((m) => m.reviewed && m.subscription === null)) {
    if (!isMonthlyCharge(m.charges)) continue;
    await db
      .update(merchantRules)
      .set({ subscription: "suggested", updatedAt: new Date() })
      .where(eq(merchantRules.id, m.ruleId!));
    suggested++;
  }

  const pending = merchants.filter((m) => !m.reviewed).slice(0, CHUNK * MAX_CHUNKS);
  for (let i = 0; i < pending.length; i += CHUNK) {
    const chunk = pending.slice(i, i + CHUNK);
    const input: ClassifyInput = {
      categories: userCategories.map((c) => c.name),
      newCategories: MAIN_CATEGORIES.filter((name) => !findCategory(userCategories, name)),
      merchants: chunk.map((m) => ({
        key: m.key,
        sample: m.sample.slice(0, 120),
        count: m.charges.length,
        amounts: m.charges.slice(0, 6).map((c) => c.amount / 100),
        dates: m.charges.slice(0, 6).map((c) => c.date),
        monthly: isMonthlyCharge(m.charges),
      })),
    };
    let result;
    try {
      result = await classify(input);
    } catch (error) {
      if (!(error instanceof UnusableResponseError)) throw error;
      console.error("[merchant-review] lote sin leer:", error.message);
      continue;
    }
    const byKey = new Map(result.map((r) => [r.key, r]));

    for (const m of chunk) {
      const r = byKey.get(m.key);
      if (!r) continue; // Sin respuesta: se reintenta en la siguiente corrida
      const own = findCategory(userCategories, r.category);
      // Lo que eligio el usuario gana a lo que diga la IA
      const categoryId = m.ruleCategoryId ?? m.usualCategoryId ?? own?.id ?? null;
      const main = findCategory(MAIN_CATEGORIES.map((name) => ({ name })), r.category);
      const suggestedCategory = categoryId === null && main ? main.name : null;
      const subscription = m.subscription ?? (r.subscription || isMonthlyCharge(m.charges) ? "suggested" : null);
      const displayName = r.displayName?.trim().slice(0, 80) || null;

      await db
        .insert(merchantRules)
        .values({ userId, key: m.key, displayName, categoryId, suggestedCategory, subscription, reviewedAt: new Date() })
        .onConflictDoUpdate({
          target: [merchantRules.userId, merchantRules.key],
          set: { displayName, categoryId, suggestedCategory, subscription, reviewedAt: new Date(), updatedAt: new Date() },
        });
      touched.push(m.key);
      classified++;
      if (subscription === "suggested" && m.subscription === null) suggested++;
    }
  }

  // Todas las reglas del usuario, no solo las de hoy: repara cualquier corrida
  // anterior que haya guardado reglas sin llegar a aplicarlas
  await applyRules(userId);
  return { classified, suggested };
}

/**
 * Corre de noche: limpia nombres, asigna categorias que ya existen y detecta
 * suscripciones de los comercios nuevos de los ultimos meses.
 */
export async function runMerchantReview(options: { classify?: Classifier } = {}) {
  const classify = options.classify ?? classifyWithClaude;
  const rows = await loadMerchants(addDays(todayDateString(), -WINDOW_DAYS));
  const byUser = new Map<string, MerchantRow[]>();
  for (const row of rows) {
    const list = byUser.get(row.userId) ?? [];
    list.push(row);
    byUser.set(row.userId, list);
  }

  let users = 0;
  let merchants = 0;
  let subscriptions = 0;
  let failed = 0;
  for (const [userId, list] of byUser) {
    if (!list.some((m) => !m.reviewed || m.subscription === null)) continue;
    users++;
    try {
      const result = await reviewUserMerchants(userId, list, classify);
      merchants += result.classified;
      subscriptions += result.suggested;
    } catch (error) {
      // Sus comercios siguen sin revisar: se retoman en la siguiente corrida
      failed++;
      console.error("[merchant-review] usuario sin revisar:", error);
    }
  }
  return { users, merchants, subscriptions, failed };
}

// ---------------------------------------------------------------------------
// Sugerencias (Por revisar)
// ---------------------------------------------------------------------------

export type CategorySuggestion = { name: string; merchants: string[]; expenses: number };
export type SuggestionCharge = {
  id: number;
  date: string;
  /** Centavos */
  amount: number;
  /** Descripcion tal como se registro */
  description: string | null;
  accountName: string;
  accountColor: string | null;
};

export type SubscriptionSuggestion = {
  /** Variantes del mismo servicio ("Anthropic", "Anthropic (Claude)") se agrupan */
  ruleIds: number[];
  name: string;
  lastAmount: number;
  lastDate: string;
  charges: number;
  /** Un cargo por mes con monto parecido (isMonthlyCharge) */
  monthly: boolean;
  /** Cargos del comercio, del mas reciente al mas antiguo (hasta 24) */
  items: SuggestionCharge[];
};

/** Cargos de las reglas indicadas, para revisar una sugerencia a detalle */
async function chargesByRule(userId: string, ruleIds: number[]) {
  const byRule = new Map<number, SuggestionCharge[]>();
  if (!ruleIds.length) return byRule;
  const rows = await db
    .select({
      ruleId: merchantRules.id,
      id: expenses.id,
      date: sql<string>`DATE(${expenses.date})::text`,
      amount: expenses.amount,
      description: expenses.description,
      accountName: accounts.name,
      accountColor: accounts.color,
    })
    .from(merchantRules)
    .innerJoin(
      expenses,
      and(eq(expenses.userId, merchantRules.userId), sql`${MERCHANT_KEY_SQL} = ${merchantRules.key}`)
    )
    .innerJoin(accounts, eq(accounts.id, expenses.accountId))
    .where(and(eq(merchantRules.userId, userId), inArray(merchantRules.id, ruleIds)))
    .orderBy(desc(expenses.date), desc(expenses.id));
  for (const { ruleId, ...charge } of rows) {
    const list = byRule.get(ruleId) ?? [];
    if (list.length < 24) list.push(charge);
    byRule.set(ruleId, list);
  }
  return byRule;
}

/** Estadisticas de los gastos de cada regla (todas sus fechas) */
async function ruleStats(userId: string, filter: SQL) {
  return db
    .select({
      ruleId: merchantRules.id,
      name: sql<string>`coalesce(${merchantRules.displayName}, min(${expenses.description}), ${merchantRules.key})`,
      suggestedCategory: merchantRules.suggestedCategory,
      count: sql<number>`count(${expenses.id})::int`,
      lastDate: sql<string | null>`max(DATE(${expenses.date}))::text`,
      lastAmount: sql<number | null>`(array_agg(${expenses.amount} ORDER BY ${expenses.date} DESC))[1]`,
    })
    .from(merchantRules)
    .leftJoin(
      expenses,
      and(eq(expenses.userId, merchantRules.userId), sql`${MERCHANT_KEY_SQL} = ${merchantRules.key}`)
    )
    .where(and(eq(merchantRules.userId, userId), filter))
    .groupBy(merchantRules.id);
}

/** Nombre para mostrar: el limpio de la IA o la descripcion con mayusculas normales */
function readableName(name: string) {
  return cleanMerchantName(name).name;
}

export async function getMerchantSuggestions(userId: string) {
  const [categoryRows, subscriptionRows] = await Promise.all([
    ruleStats(userId, and(isNotNull(merchantRules.suggestedCategory), isNull(merchantRules.categoryId))!),
    ruleStats(userId, eq(merchantRules.subscription, "suggested")),
  ]);
  const charges = await chargesByRule(
    userId,
    subscriptionRows.map((row) => row.ruleId)
  );

  const byCategory = new Map<string, CategorySuggestion>();
  for (const row of categoryRows) {
    if (!row.count) continue;
    const entry = byCategory.get(row.suggestedCategory!) ?? { name: row.suggestedCategory!, merchants: [], expenses: 0 };
    const name = readableName(row.name);
    // Varias sucursales del mismo comercio ("OXXO", "OXXO") se nombran una vez
    if (!entry.merchants.some((m) => m.toLowerCase() === name.toLowerCase())) entry.merchants.push(name);
    entry.expenses += row.count;
    byCategory.set(entry.name, entry);
  }

  // Mismo servicio con varias descripciones: una sola pregunta
  const bySubscription = new Map<string, SubscriptionSuggestion>();
  for (const row of subscriptionRows) {
    if (!row.count || !row.lastDate) continue;
    const name = readableName(row.name);
    const groupKey = name.toLowerCase().replace(/\s*\(.*\)\s*/g, "").trim();
    const items = charges.get(row.ruleId) ?? [];
    const entry = bySubscription.get(groupKey);
    if (!entry) {
      bySubscription.set(groupKey, {
        ruleIds: [row.ruleId],
        name,
        lastAmount: Number(row.lastAmount ?? 0),
        lastDate: row.lastDate,
        charges: row.count,
        monthly: false,
        items,
      });
      continue;
    }
    entry.ruleIds.push(row.ruleId);
    entry.charges += row.count;
    entry.items = [...entry.items, ...items];
    if (row.lastDate > entry.lastDate) {
      entry.lastDate = row.lastDate;
      entry.lastAmount = Number(row.lastAmount ?? 0);
    }
  }
  const subscriptions = [...bySubscription.values()].map((entry) => {
    const items = entry.items.sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
    return { ...entry, items: items.slice(0, 24), monthly: isMonthlyCharge(items) };
  });

  return {
    categories: [...byCategory.values()].sort((a, b) => b.expenses - a.expenses),
    subscriptions: subscriptions.sort((a, b) => b.lastDate.localeCompare(a.lastDate)),
  };
}

export async function countMerchantSuggestions(userId: string) {
  const { categories: c, subscriptions: s } = await getMerchantSuggestions(userId);
  return c.length + s.length;
}

/** Crea la categoria sugerida (o usa la que ya exista) y la asigna a sus comercios */
export async function acceptCategorySuggestion(userId: string, name: string) {
  if (!MAIN_CATEGORIES.some((n) => n === name)) return { error: "Categoría desconocida" };
  const own = await db
    .select({ id: categories.id, name: categories.name })
    .from(categories)
    .where(eq(categories.userId, userId));
  const categoryId =
    findCategory(own, name)?.id ??
    (await db.insert(categories).values({ userId, name }).returning({ id: categories.id }))[0].id;

  const rules = await db
    .update(merchantRules)
    .set({ categoryId, suggestedCategory: null, updatedAt: new Date() })
    .where(and(eq(merchantRules.userId, userId), eq(merchantRules.suggestedCategory, name)))
    .returning({ key: merchantRules.key });
  if (rules.length) await applyRules(userId, { keys: rules.map((r) => r.key) });
  return { success: true, categoryId };
}

export async function dismissCategorySuggestion(userId: string, name: string) {
  await db
    .update(merchantRules)
    .set({ suggestedCategory: null, updatedAt: new Date() })
    .where(and(eq(merchantRules.userId, userId), eq(merchantRules.suggestedCategory, name)));
  return { success: true };
}

/** Confirma o descarta una suscripcion; aplica a todos los cargos de esos comercios */
export async function setSubscription(userId: string, ruleIds: number[], value: "yes" | "no") {
  const rules = await db
    .update(merchantRules)
    .set({ subscription: value, updatedAt: new Date() })
    .where(and(eq(merchantRules.userId, userId), inArray(merchantRules.id, ruleIds)))
    .returning({ key: merchantRules.key });
  if (!rules.length) return { error: "No se encontró el comercio" };
  await applyRules(userId, { keys: rules.map((r) => r.key) });
  return { success: true };
}

// ---------------------------------------------------------------------------
// Resumen de suscripciones del mes (Inicio y Gastos)
// ---------------------------------------------------------------------------

export type SubscriptionItem = {
  ruleId: number;
  name: string;
  categoryName: string | null;
  /** Cargado este mes (centavos) */
  monthTotal: number;
  lastAmount: number;
  lastDate: string;
};

export type SubscriptionsSummary = {
  items: SubscriptionItem[];
  monthTotal: number;
  counted: boolean;
};

export async function getSubscriptionsSummary(userId: string, monthKey: string): Promise<SubscriptionsSummary> {
  const start = `${monthKey}-01`;
  const end = addDays(addDays(start, 32).slice(0, 8) + "01", -1);
  const [rows, counted] = await Promise.all([
    db
      .select({
        ruleId: merchantRules.id,
        name: sql<string>`coalesce(${merchantRules.displayName}, min(${expenses.description}), ${merchantRules.key})`,
        categoryName: sql<string | null>`max(${categories.name})`,
        monthTotal: sql<number>`coalesce(sum(${expenses.amount}) FILTER (WHERE DATE(${expenses.date}) BETWEEN ${start}::date AND ${end}::date), 0)::int`,
        lastAmount: sql<number>`(array_agg(${expenses.amount} ORDER BY ${expenses.date} DESC))[1]`,
        lastDate: sql<string>`max(DATE(${expenses.date}))::text`,
      })
      .from(merchantRules)
      .innerJoin(
        expenses,
        and(eq(expenses.userId, merchantRules.userId), sql`${MERCHANT_KEY_SQL} = ${merchantRules.key}`)
      )
      .leftJoin(categories, eq(categories.id, merchantRules.categoryId))
      .where(
        and(
          eq(merchantRules.userId, userId),
          eq(merchantRules.subscription, "yes"),
          sql`DATE(${expenses.date}) <= ${end}::date`
        )
      )
      .groupBy(merchantRules.id)
      .orderBy(desc(sql`max(DATE(${expenses.date}))`)),
    subscriptionsCounted(userId),
  ]);

  // Solo las que siguen vivas: cargo este mes o en los ultimos 45 dias
  const cutoff = addDays(end, -45);
  const items = rows
    .map((r) => ({ ...r, monthTotal: Number(r.monthTotal), lastAmount: Number(r.lastAmount) }))
    .filter((r) => r.monthTotal > 0 || r.lastDate >= cutoff);
  return { items, monthTotal: items.reduce((sum, i) => sum + i.monthTotal, 0), counted };
}
