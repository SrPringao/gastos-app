import { cache } from "react";
import { and, desc, eq, inArray, isNotNull, sql, type SQL } from "drizzle-orm";
import { db } from "@/lib/db";
import { accounts, categories, expenses, merchantRules, userPreferences } from "@/lib/db/schema";
import { MAIN_CATEGORIES, findCategory } from "@/lib/category-catalog";
import { UnusableResponseError } from "@/lib/bank-review/extract";
import { classifyWithClaude, type Classifier, type ClassifyInput } from "@/lib/merchant-review/classify";
import { isMonthlyCharge, keepDivision, merchantKey } from "@/lib/merchants";
import { cleanMerchantName } from "@/lib/dashboard-metrics";
import { addDays, todayDateString } from "@/lib/utils/dates";

/** Misma normalizacion que merchantKey(), en SQL */
const MERCHANT_KEY_SQL = sql`lower(regexp_replace(btrim(${expenses.description}), '\\s+', ' ', 'g'))`;

/** Comercios por llamada a la IA y llamadas por usuario en cada corrida */
const CHUNK = 80;
const MAX_CHUNKS = 3;
/** Ventana de gastos que se miran para clasificar y detectar cobros mensuales */
const WINDOW_DAYS = 120;
/**
 * Tope de tiempo para empezar otra llamada a la IA (Vercel corta a los 300 s
 * y una llamada puede tardar hasta 90). Lo que no alcanza queda para la
 * siguiente corrida.
 */
const TIME_BUDGET_MS = 190_000;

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
 * Marca del comercio: el nombre limpio sin lo que va entre parentesis
 * ("Anthropic (Claude)" -> "anthropic"); sin nombre limpio, la clave. Las
 * decisiones del usuario valen para todas las variantes de una marca.
 */
const BRAND_SQL = (alias: string) =>
  sql.raw(`lower(btrim(regexp_replace(coalesce(${alias}.display_name, ${alias}.key), '\\s*\\(.*\\)\\s*', '', 'g')))`);

/**
 * Copia lo aprendido a los gastos: nombre limpio, categoria y si es
 * suscripcion confirmada. La categoria solo llena gastos sin categoria, salvo
 * con `overwrite`: una decision explicita del usuario para toda la marca.
 */
async function applyRules(
  userId: string,
  where?: { keys?: string[]; expenseId?: number; overwrite?: boolean }
) {
  const keyFilter = where?.keys?.length ? sql`AND r.key IN ${where.keys}` : sql``;
  const idFilter = where?.expenseId ? sql`AND e.id = ${where.expenseId}` : sql``;
  const category = where?.overwrite
    ? sql`COALESCE(r.category_id, e.category_id)`
    : sql`COALESCE(e.category_id, r.category_id)`;
  await db.execute(sql`
    UPDATE expenses e SET
      display_name = r.display_name,
      category_id = ${category},
      is_subscription = COALESCE(r.subscription = 'yes', false)
    FROM merchant_rules r
    WHERE e.user_id = ${userId}
      AND r.user_id = e.user_id
      AND r.key = lower(regexp_replace(btrim(e.description), '\\s+', ' ', 'g'))
      ${keyFilter} ${idFilter}
  `);
}

/** Claves de todas las variantes de las marcas de `keys` (incluidas ellas) */
async function brandKeys(userId: string, keys: string[]): Promise<string[]> {
  if (!keys.length) return [];
  const rows = await db.execute<{ key: string }>(sql`
    SELECT DISTINCT r2.key FROM merchant_rules r1
    JOIN merchant_rules r2 ON r2.user_id = r1.user_id AND ${BRAND_SQL("r2")} = ${BRAND_SQL("r1")}
    WHERE r1.user_id = ${userId} AND r1.key IN ${keys}
  `);
  const found = [...rows].map((r) => r.key);
  return [...new Set([...keys, ...found])];
}

/** Una categoria para toda la marca; con `overwrite` tambien en gastos ya categorizados */
async function setBrandCategory(userId: string, keys: string[], categoryId: number, overwrite: boolean) {
  const all = await brandKeys(userId, keys);
  await db
    .update(merchantRules)
    .set({ categoryId, suggestedCategory: null, allowMixed: false, updatedAt: new Date() })
    .where(and(eq(merchantRules.userId, userId), inArray(merchantRules.key, all)));
  await applyRules(userId, { keys: all, overwrite });
  return all;
}

/** Misma regla que BRAND_SQL, en JS */
function brandOf(name: string) {
  return name.toLowerCase().replace(/\s*\(.*\)\s*/g, "").trim();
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

export type BrandCategoryOffer = { name: string; count: number };

/**
 * El usuario eligio una categoria para un gasto: vale para toda la marca
 * desde ahora y llena sus gastos sin categoria. Los que ya tienen otra no se
 * tocan; se devuelve cuantos son para ofrecer aplicarla tambien a ellos.
 */
export async function learnCategory(
  userId: string,
  description: string | null,
  categoryId: number
): Promise<BrandCategoryOffer | null> {
  const key = merchantKey(description);
  if (!key) return null;
  await db
    .insert(merchantRules)
    .values({ userId, key, categoryId })
    .onConflictDoNothing({ target: [merchantRules.userId, merchantRules.key] });
  const keys = await setBrandCategory(userId, [key], categoryId, false);

  const [row] = await db
    .select({
      count: sql<number>`count(*)::int`,
      name: sql<string | null>`max(${expenses.displayName})`,
    })
    .from(expenses)
    .where(
      and(
        eq(expenses.userId, userId),
        sql`${MERCHANT_KEY_SQL} IN ${keys}`,
        isNotNull(expenses.categoryId),
        sql`${expenses.categoryId} <> ${categoryId}`
      )
    );
  if (!row?.count) return null;
  return { name: cleanMerchantName(row.name ?? description).name, count: row.count };
}

/** "Aplicar a los otros N": la categoria del gasto pasa a todos los de su marca */
export async function applyExpenseCategoryToBrand(userId: string, expenseId: number) {
  const [expense] = await db
    .select({ description: expenses.description, categoryId: expenses.categoryId })
    .from(expenses)
    .where(and(eq(expenses.id, expenseId), eq(expenses.userId, userId)));
  const key = merchantKey(expense?.description);
  if (!expense?.categoryId || !key) return { error: "El gasto no tiene categoría" };
  await setBrandCategory(userId, [key], expense.categoryId, true);
  return { success: true };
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

async function reviewUserMerchants(
  userId: string,
  merchants: MerchantRow[],
  classify: Classifier,
  deadline: number
) {
  const userCategories = await db
    .select({ id: categories.id, name: categories.name })
    .from(categories)
    .where(eq(categories.userId, userId));
  let classified = 0;
  let suggested = 0;

  // Decisiones ya tomadas por marca: una variante nueva las hereda
  const known = await db
    .select({
      displayName: merchantRules.displayName,
      key: merchantRules.key,
      categoryId: merchantRules.categoryId,
      subscription: merchantRules.subscription,
      updatedAt: merchantRules.updatedAt,
    })
    .from(merchantRules)
    .where(eq(merchantRules.userId, userId))
    .orderBy(desc(merchantRules.updatedAt));
  // Nombres que perdieron la division de la marca ("Costco Gas" -> "Costco"):
  // se corrigen sin IA y la variante deja de agruparse con la tienda
  for (const rule of known) {
    const fixed = keepDivision(rule.key, rule.displayName);
    if (!fixed || fixed === rule.displayName) continue;
    await db
      .update(merchantRules)
      .set({ displayName: fixed, allowMixed: false })
      .where(and(eq(merchantRules.userId, userId), eq(merchantRules.key, rule.key)));
    rule.displayName = fixed;
  }

  const brands = new Map<string, { categoryId: number | null; subscription: "yes" | "no" | null }>();
  for (const rule of known) {
    const brand = brandOf(rule.displayName ?? rule.key);
    const entry = brands.get(brand) ?? { categoryId: null, subscription: null };
    entry.categoryId ??= rule.categoryId;
    if (!entry.subscription && (rule.subscription === "yes" || rule.subscription === "no")) {
      entry.subscription = rule.subscription;
    }
    brands.set(brand, entry);
  }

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
  let deferred = 0;
  for (let i = 0; i < pending.length; i += CHUNK) {
    if (Date.now() > deadline) {
      deferred = pending.length - i;
      break;
    }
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
      const displayName = keepDivision(m.key, r.displayName?.trim().slice(0, 80) || null);
      const brand = brands.get(brandOf(displayName ?? m.key));
      // Lo que eligio el usuario (en este comercio o en su marca) gana a la IA
      const categoryId = m.ruleCategoryId ?? brand?.categoryId ?? m.usualCategoryId ?? own?.id ?? null;
      // La IA eligio una categoria principal que el usuario no tiene: se sugiere
      // crearla aunque el comercio ya tenga una. Mientras no acepte, sus
      // gastos siguen en la que tenian (categoryId no cambia).
      const main = own ? undefined : findCategory(MAIN_CATEGORIES.map((name) => ({ name })), r.category);
      const suggestedCategory = main && !findCategory(userCategories, main.name) ? main.name : null;
      const subscription =
        m.subscription ??
        brand?.subscription ??
        (r.subscription || isMonthlyCharge(m.charges) ? "suggested" : null);

      await db
        .insert(merchantRules)
        .values({ userId, key: m.key, displayName, categoryId, suggestedCategory, subscription, reviewedAt: new Date() })
        .onConflictDoUpdate({
          target: [merchantRules.userId, merchantRules.key],
          set: { displayName, categoryId, suggestedCategory, subscription, reviewedAt: new Date(), updatedAt: new Date() },
        });
      classified++;
      if (subscription === "suggested" && m.subscription === null) suggested++;
    }
  }

  // Todas las reglas del usuario, no solo las de hoy: repara cualquier corrida
  // anterior que haya guardado reglas sin llegar a aplicarlas
  await applyRules(userId);
  return { classified, suggested, deferred };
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

  const deadline = Date.now() + TIME_BUDGET_MS;
  let users = 0;
  let merchants = 0;
  let subscriptions = 0;
  let failed = 0;
  // Comercios que no alcanzaron por tiempo o por el tope de llamadas por usuario
  let deferred = 0;
  for (const [userId, list] of byUser) {
    if (!list.some((m) => !m.reviewed || m.subscription === null)) continue;
    if (Date.now() > deadline) {
      deferred += list.filter((m) => !m.reviewed).length;
      continue;
    }
    users++;
    try {
      const result = await reviewUserMerchants(userId, list, classify, deadline);
      merchants += result.classified;
      subscriptions += result.suggested;
      deferred += result.deferred + Math.max(0, list.filter((m) => !m.reviewed).length - CHUNK * MAX_CHUNKS);
    } catch (error) {
      // Sus comercios siguen sin revisar: se retoman en la siguiente corrida
      failed++;
      console.error("[merchant-review] usuario sin revisar:", error);
    }
  }
  return { users, merchants, subscriptions, failed, deferred };
}

/**
 * Accion de una sola vez (panel de admin): todos los comercios vuelven a
 * quedar sin revisar para que la IA los analice de nuevo en las siguientes
 * corridas. Se conservan las categorias, suscripciones y "Dejar asi" ya
 * decididos; solo se recalculan nombres limpios y sugerencias.
 */
export async function resetMerchantReview() {
  const rows = await db
    .update(merchantRules)
    .set({ reviewedAt: null })
    .where(isNotNull(merchantRules.reviewedAt))
    .returning({ userId: merchantRules.userId });
  return { merchants: rows.length, users: new Set(rows.map((r) => r.userId)).size };
}

// ---------------------------------------------------------------------------
// Sugerencias (Por revisar)
// ---------------------------------------------------------------------------

/** Un gasto que una sugerencia moveria de categoria */
export type MoveExpense = {
  id: number;
  date: string;
  /** Centavos */
  amount: number;
  /** Descripcion tal como se registro */
  description: string | null;
  accountName: string;
  /** Categoria actual; null si no tiene */
  categoryId: number | null;
  categoryName: string | null;
};

export type CategorySuggestion = {
  name: string;
  merchants: string[];
  expenses: number;
  /** Gastos de esas marcas, del mas reciente al mas antiguo (hasta 100) */
  items: MoveExpense[];
};

/** Gastos de las claves dadas, con su categoria actual */
async function expensesOfKeys(userId: string, keys: string[], limit = 100): Promise<MoveExpense[]> {
  if (!keys.length) return [];
  return db
    .select({
      id: expenses.id,
      date: sql<string>`DATE(${expenses.date})::text`,
      amount: expenses.amount,
      description: expenses.description,
      accountName: accounts.name,
      categoryId: expenses.categoryId,
      categoryName: categories.name,
    })
    .from(expenses)
    .innerJoin(accounts, eq(accounts.id, expenses.accountId))
    .leftJoin(categories, eq(categories.id, expenses.categoryId))
    .where(and(eq(expenses.userId, userId), sql`${MERCHANT_KEY_SQL} IN ${keys}`))
    .orderBy(desc(expenses.date), desc(expenses.id))
    .limit(limit);
}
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

/** `details: false` solo cuenta (aviso de Inicio): no carga los gastos de cada sugerencia */
export async function getMerchantSuggestions(userId: string, { details = true } = {}) {
  const [categoryRows, subscriptionRows] = await Promise.all([
    ruleStats(userId, isNotNull(merchantRules.suggestedCategory)),
    ruleStats(userId, eq(merchantRules.subscription, "suggested")),
  ]);
  const charges = details
    ? await chargesByRule(
        userId,
        subscriptionRows.map((row) => row.ruleId)
      )
    : new Map<number, SuggestionCharge[]>();

  const byCategory = new Map<string, CategorySuggestion>();
  for (const row of categoryRows) {
    if (!row.count) continue;
    const entry = byCategory.get(row.suggestedCategory!) ?? {
      name: row.suggestedCategory!,
      merchants: [],
      expenses: 0,
      items: [],
    };
    const name = readableName(row.name);
    // Varias sucursales del mismo comercio ("OXXO", "OXXO") se nombran una vez
    if (!entry.merchants.some((m) => m.toLowerCase() === name.toLowerCase())) entry.merchants.push(name);
    entry.expenses += row.count;
    byCategory.set(entry.name, entry);
  }

  // Que gastos moveria cada categoria sugerida: los de todas las variantes de esas marcas
  for (const entry of details ? byCategory.values() : []) {
    const rules = await db
      .select({ key: merchantRules.key })
      .from(merchantRules)
      .where(and(eq(merchantRules.userId, userId), eq(merchantRules.suggestedCategory, entry.name)));
    entry.items = await expensesOfKeys(userId, await brandKeys(userId, rules.map((r) => r.key)));
    entry.expenses = Math.max(entry.expenses, entry.items.length);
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
    unify: await getUnifySuggestions(userId, details),
  };
}

export async function countMerchantSuggestions(userId: string) {
  const { categories: c, subscriptions: s, unify: u } = await getMerchantSuggestions(userId, { details: false });
  return c.length + s.length + u.length;
}

export type UnifySuggestion = {
  /** Clave de una variante: identifica la marca en la API */
  key: string;
  name: string;
  categoryId: number;
  categoryName: string;
  /**
   * Por que esa categoria: "decision", la eligio el usuario (crear, pasar o
   * corregir un gasto); "majority", ahi esta la mayoria de los gastos.
   */
  reason: "decision" | "majority";
  /** Gastos de la marca que no estan en la categoria objetivo (hasta 100) */
  items: MoveExpense[];
  total: number;
  /** Gastos de la marca en otra categoria (o sin categoria) */
  mismatched: number;
  otherCategories: string[];
};

/**
 * Marcas con gastos repartidos en varias categorias. El objetivo es la
 * ultima decision del usuario para la marca; sin decision suya, la categoria
 * con mas gastos. Lo que la revision automatica guardo no cuenta como
 * decision: dos variantes creadas en la misma corrida no deben ganar por
 * milisegundos.
 */
async function getUnifySuggestions(userId: string, details: boolean): Promise<UnifySuggestion[]> {
  const rows = await db.execute<{
    key: string;
    brand: string;
    name: string;
    rule_category: number | null;
    updated_at: string;
    decided: boolean;
    allow_mixed: boolean;
    expense_category: number | null;
    expense_category_name: string | null;
    count: number;
  }>(sql`
    SELECT r.key, ${BRAND_SQL("r")} AS brand, coalesce(r.display_name, min(e.description)) AS name,
      r.category_id AS rule_category, r.updated_at, r.allow_mixed,
      (r.reviewed_at IS NULL OR r.updated_at > r.reviewed_at + interval '2 seconds') AS decided,
      e.category_id AS expense_category, max(c.name) AS expense_category_name, count(*)::int AS count
    FROM merchant_rules r
    JOIN expenses e ON e.user_id = r.user_id
      AND lower(regexp_replace(btrim(e.description), '\\s+', ' ', 'g')) = r.key
    LEFT JOIN categories c ON c.id = e.category_id
    WHERE r.user_id = ${userId}
    GROUP BY r.id, e.category_id
  `);

  type Brand = {
    key: string;
    keys: string[];
    name: string;
    target: number | null;
    targetAt: string;
    allowMixed: boolean;
    counts: Map<number | null, { name: string | null; count: number }>;
  };
  const byBrand = new Map<string, Brand>();
  for (const row of rows) {
    const brand: Brand = byBrand.get(row.brand) ?? {
      key: row.key,
      keys: [],
      name: cleanMerchantName(row.name).name,
      target: null,
      targetAt: "",
      allowMixed: false,
      counts: new Map(),
    };
    if (!brand.keys.includes(row.key)) brand.keys.push(row.key);
    // La decision mas reciente del usuario para la marca
    if (row.decided && row.rule_category !== null && String(row.updated_at) > brand.targetAt) {
      brand.target = Number(row.rule_category);
      brand.targetAt = String(row.updated_at);
    }
    brand.allowMixed ||= row.allow_mixed;
    const id = row.expense_category === null ? null : Number(row.expense_category);
    const entry = brand.counts.get(id) ?? { name: row.expense_category_name, count: 0 };
    entry.count += Number(row.count);
    brand.counts.set(id, entry);
    byBrand.set(row.brand, brand);
  }

  const names = new Map(
    (await db.select({ id: categories.id, name: categories.name }).from(categories).where(eq(categories.userId, userId))).map(
      (c) => [c.id, c.name]
    )
  );
  const suggestions: UnifySuggestion[] = [];
  for (const brand of byBrand.values()) {
    const reason: UnifySuggestion["reason"] = brand.target !== null ? "decision" : "majority";
    if (brand.target === null) {
      // Sin decision: la categoria (existente) con mas gastos
      let best = 0;
      for (const [id, v] of brand.counts) {
        if (id !== null && names.has(id) && v.count > best) {
          best = v.count;
          brand.target = id;
        }
      }
    }
    if (brand.target === null || brand.allowMixed || !names.has(brand.target)) continue;
    const inTarget = brand.counts.get(brand.target)?.count ?? 0;
    const others = [...brand.counts.entries()].filter(([id]) => id !== brand.target);
    const mismatched = others.reduce((sum, [, v]) => sum + v.count, 0);
    // Solo si hay gastos con otra categoria: los vacios se llenan solos
    if (!others.some(([id]) => id !== null)) continue;
    const target = brand.target;
    suggestions.push({
      key: brand.key,
      name: brand.name,
      categoryId: target,
      categoryName: names.get(target)!,
      reason,
      items: details
        ? (await expensesOfKeys(userId, brand.keys, 200)).filter((e) => e.categoryId !== target).slice(0, 100)
        : [],
      total: mismatched + inTarget,
      mismatched,
      otherCategories: others.map(([, v]) => v.name ?? "Sin categoría"),
    });
  }
  return suggestions.sort((a, b) => b.mismatched - a.mismatched);
}

/** Unificar: todos los gastos de la marca pasan a la categoria de la sugerencia */
export async function unifyBrand(userId: string, key: string, categoryId: number) {
  const [own] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.id, categoryId), eq(categories.userId, userId)));
  if (!own) return { error: "No se encontró la categoría" };
  await setBrandCategory(userId, [key], categoryId, true);
  return { success: true };
}

/**
 * Unificar solo los gastos elegidos. Los que el usuario desmarco se quedan en
 * su categoria, y la variante del comercio que no se movio sigue con ella:
 * "Costco Gas" en Transporte aunque "Costco" pase a Super.
 */
export async function unifySelected(userId: string, key: string, categoryId: number, expenseIds: number[]) {
  const keys = await brandKeys(userId, [key]);
  const [own] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.id, categoryId), eq(categories.userId, userId)));
  if (!own) return { error: "Categoría no encontrada" };

  if (expenseIds.length) {
    await db
      .update(expenses)
      .set({ categoryId })
      .where(
        and(eq(expenses.userId, userId), inArray(expenses.id, expenseIds), sql`${MERCHANT_KEY_SQL} IN ${keys}`)
      );
  }
  // Variantes con todos sus gastos ya en la categoria: la aprenden. Si queda
  // alguna en otra, la marca puede quedar mezclada sin volver a preguntar.
  const left = await db
    .select({ key: sql<string>`${MERCHANT_KEY_SQL}`, categoryId: expenses.categoryId })
    .from(expenses)
    .where(and(eq(expenses.userId, userId), sql`${MERCHANT_KEY_SQL} IN ${keys}`, sql`${expenses.categoryId} IS DISTINCT FROM ${categoryId}`))
    .groupBy(MERCHANT_KEY_SQL, expenses.categoryId);
  const mixed = new Set(left.map((r) => r.key));
  const done = keys.filter((k) => !mixed.has(k));
  if (done.length) {
    await db
      .update(merchantRules)
      .set({ categoryId, suggestedCategory: null, updatedAt: new Date() })
      .where(and(eq(merchantRules.userId, userId), inArray(merchantRules.key, done)));
  }
  await db
    .update(merchantRules)
    .set({ allowMixed: left.length > 0 })
    .where(and(eq(merchantRules.userId, userId), inArray(merchantRules.key, keys)));
  await applyRules(userId, { keys });
  return { success: true, moved: expenseIds.length };
}

/** "Dejar así": la marca puede tener gastos en varias categorias */
export async function allowMixedBrand(userId: string, key: string) {
  const keys = await brandKeys(userId, [key]);
  await db
    .update(merchantRules)
    .set({ allowMixed: true })
    .where(and(eq(merchantRules.userId, userId), inArray(merchantRules.key, keys)));
  return { success: true };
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
    .select({ key: merchantRules.key })
    .from(merchantRules)
    .where(and(eq(merchantRules.userId, userId), eq(merchantRules.suggestedCategory, name)));
  // Decision explicita: toda la marca, tambien los gastos que ya tenian otra categoria
  if (rules.length) await setBrandCategory(userId, rules.map((r) => r.key), categoryId, true);
  return { success: true, categoryId };
}

/**
 * "Ahora no": la sugerencia desaparece y los gastos nuevos de esos comercios
 * siguen entrando con la categoria que el usuario ya usaba para su marca.
 */
export async function dismissCategorySuggestion(userId: string, name: string) {
  const rules = await db
    .select({ key: merchantRules.key, categoryId: merchantRules.categoryId })
    .from(merchantRules)
    .where(and(eq(merchantRules.userId, userId), eq(merchantRules.suggestedCategory, name)));
  await db
    .update(merchantRules)
    .set({ suggestedCategory: null, updatedAt: new Date() })
    .where(and(eq(merchantRules.userId, userId), eq(merchantRules.suggestedCategory, name)));

  for (const rule of rules.filter((r) => r.categoryId === null)) {
    // La categoria mas usada en los gastos de la marca
    const keys = await brandKeys(userId, [rule.key]);
    const [usual] = await db
      .select({ categoryId: expenses.categoryId })
      .from(expenses)
      .where(and(eq(expenses.userId, userId), sql`${MERCHANT_KEY_SQL} IN ${keys}`, isNotNull(expenses.categoryId)))
      .groupBy(expenses.categoryId)
      .orderBy(desc(sql`count(*)`))
      .limit(1);
    if (!usual?.categoryId) continue;
    await db
      .update(merchantRules)
      .set({ categoryId: usual.categoryId })
      .where(and(eq(merchantRules.userId, userId), eq(merchantRules.key, rule.key)));
    await applyRules(userId, { keys: [rule.key] });
  }
  return { success: true };
}

/** Confirma o descarta una suscripcion; aplica a todos los cargos de esos comercios */
export async function setSubscription(userId: string, ruleIds: number[], value: "yes" | "no") {
  const rules = await db
    .select({ key: merchantRules.key })
    .from(merchantRules)
    .where(and(eq(merchantRules.userId, userId), inArray(merchantRules.id, ruleIds)));
  if (!rules.length) return { error: "No se encontró el comercio" };
  // Todas las variantes de la marca
  const keys = await brandKeys(userId, rules.map((r) => r.key));
  await db
    .update(merchantRules)
    .set({ subscription: value, updatedAt: new Date() })
    .where(and(eq(merchantRules.userId, userId), inArray(merchantRules.key, keys)));
  await applyRules(userId, { keys });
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
  /** Cargos del mes, del mas reciente al mas antiguo: un servicio puede cobrar dos planes */
  charges: { id: number; date: string; amount: number; description: string | null; accountName: string }[];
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
  const alive = rows
    .map((r) => ({ ...r, monthTotal: Number(r.monthTotal), lastAmount: Number(r.lastAmount) }))
    .filter((r) => r.monthTotal > 0 || r.lastDate >= cutoff);

  const monthCharges = alive.length
    ? await db
        .select({
          ruleId: merchantRules.id,
          id: expenses.id,
          date: sql<string>`DATE(${expenses.date})::text`,
          amount: expenses.amount,
          description: expenses.description,
          accountName: accounts.name,
        })
        .from(merchantRules)
        .innerJoin(
          expenses,
          and(eq(expenses.userId, merchantRules.userId), sql`${MERCHANT_KEY_SQL} = ${merchantRules.key}`)
        )
        .innerJoin(accounts, eq(accounts.id, expenses.accountId))
        .where(
          and(
            eq(merchantRules.userId, userId),
            inArray(merchantRules.id, alive.map((r) => r.ruleId)),
            sql`DATE(${expenses.date}) BETWEEN ${start}::date AND ${end}::date`
          )
        )
        .orderBy(desc(expenses.date), desc(expenses.id))
    : [];
  const items: SubscriptionItem[] = alive.map((r) => ({
    ...r,
    charges: monthCharges
      .filter((c) => c.ruleId === r.ruleId)
      .map((c) => ({ id: c.id, date: c.date, amount: c.amount, description: c.description, accountName: c.accountName })),
  }));
  return { items, monthTotal: items.reduce((sum, i) => sum + i.monthTotal, 0), counted };
}
