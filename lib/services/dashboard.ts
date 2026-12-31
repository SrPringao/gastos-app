import { db } from "@/lib/db";
import { accounts, categories, expenses } from "@/lib/db/schema";
import { RECENT_EXPENSES_PAGE_SIZE } from "@/lib/dashboard-metrics";
import { todayDateString } from "@/lib/utils/dates";
import { countedExpensesFilter } from "@/lib/services/merchants";
import { and, desc, eq, sql } from "drizzle-orm";

function getMonthBounds(year?: number, month?: number, monthKey?: string) {
  let y: number;
  let m: number;
  if (monthKey && /^\d{4}-\d{2}$/.test(monthKey)) {
    const [yy, mm] = monthKey.split("-").map(Number);
    y = yy;
    m = mm;
  } else if (year != null && month != null) {
    y = year;
    m = month;
  } else {
    const d = new Date();
    y = d.getFullYear();
    m = d.getMonth() + 1;
  }
  const start = `${y}-${String(m).padStart(2, "0")}-01`;
  const lastDay = new Date(y, m, 0).getDate();
  const end = `${y}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  return { start, end };
}

export async function getMonthsWithExpenses(userId: string): Promise<string[]> {
  const rows = await db
    .select({
      month: sql<string>`TO_CHAR(DATE(${expenses.date}), 'YYYY-MM')`,
    })
    .from(expenses)
    .where(eq(expenses.userId, userId))
    .groupBy(sql`TO_CHAR(DATE(${expenses.date}), 'YYYY-MM')`)
    .orderBy(sql`TO_CHAR(DATE(${expenses.date}), 'YYYY-MM') DESC`);
  return rows.map((r) => r.month);
}

export async function getTotalSpentThisMonth(
  userId: string,
  monthKey?: string
) {
  const counted = await countedExpensesFilter(userId);
  const { start, end } = getMonthBounds(undefined, undefined, monthKey);

  const result = await db
    .select({
      total: sql<number>`COALESCE(SUM(${expenses.amount}), 0)::int`,
    })
    .from(expenses)
    .where(
      and(
        eq(expenses.userId, userId),
        counted,
        sql`DATE(${expenses.date}) >= ${start}::date`,
        sql`DATE(${expenses.date}) <= ${end}::date`
      )
    );

  return result[0]?.total ?? 0;
}

export async function getSpentOnDate(userId: string, dateStr: string) {
  const counted = await countedExpensesFilter(userId);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return { total: 0, count: 0 };
  }

  const result = await db
    .select({
      total: sql<number>`COALESCE(SUM(${expenses.amount}), 0)::int`,
      count: sql<number>`COUNT(*)::int`,
    })
    .from(expenses)
    .where(
      and(
        eq(expenses.userId, userId),
        counted,
        sql`DATE(${expenses.date}) = ${dateStr}::date`
      )
    );

  return {
    total: result[0]?.total ?? 0,
    count: result[0]?.count ?? 0,
  };
}

function toYmd(value: unknown): string | null {
  if (value == null) return null;
  const str = String(value).trim();
  const datePart = str.split("T")[0]?.split(" ")[0] ?? "";
  return /^\d{4}-\d{2}-\d{2}$/.test(datePart) ? datePart : null;
}

export async function getLastRegisteredDaySpend(
  userId: string,
  monthKey?: string
) {
  const today = todayDateString();
  const currentMonthKey = today.slice(0, 7);
  const viewingCurrentMonth = !monthKey || monthKey === currentMonthKey;
  const monthBounds = viewingCurrentMonth
    ? null
    : getMonthBounds(undefined, undefined, monthKey);

  const lastDayFilter = viewingCurrentMonth
    ? and(
        eq(expenses.userId, userId),
        sql`DATE(${expenses.date}) <= ${today}::date`
      )
    : and(
        eq(expenses.userId, userId),
        sql`DATE(${expenses.date}) >= ${monthBounds!.start}::date`,
        sql`DATE(${expenses.date}) <= ${monthBounds!.end}::date`
      );

  const lastDayRow = await db
    .select({
      date: sql<string>`MAX(DATE(${expenses.date}))::text`,
    })
    .from(expenses)
    .where(lastDayFilter);

  const lastDate = toYmd(lastDayRow[0]?.date);
  if (!lastDate) {
    return { date: null, total: 0, count: 0, isToday: false };
  }

  const spent = await getSpentOnDate(userId, lastDate);
  return {
    date: lastDate,
    total: spent.total,
    count: spent.count,
    isToday: lastDate === today,
  };
}

export async function getSpentByAccountThisMonth(
  userId: string,
  monthKey?: string
) {
  const counted = await countedExpensesFilter(userId);
  const { start, end } = getMonthBounds(undefined, undefined, monthKey);

  return db
    .select({
      accountId: expenses.accountId,
      accountName: accounts.name,
      accountType: accounts.type,
      accountColor: accounts.color,
      total: sql<number>`COALESCE(SUM(${expenses.amount}), 0)::int`,
    })
    .from(expenses)
    .innerJoin(accounts, eq(expenses.accountId, accounts.id))
    .where(
      and(
        eq(expenses.userId, userId),
        counted,
        eq(accounts.isPlaceholder, false),
        sql`DATE(${expenses.date}) >= ${start}::date`,
        sql`DATE(${expenses.date}) <= ${end}::date`
      )
    )
    .groupBy(expenses.accountId, accounts.name, accounts.type, accounts.color)
    .orderBy(sql`COALESCE(SUM(${expenses.amount}), 0)::int DESC`);
}

/** Total y cantidad de gastos de cada dia del mes */
export async function getSpentByDayThisMonth(userId: string, monthKey?: string) {
  const counted = await countedExpensesFilter(userId);
  const { start, end } = getMonthBounds(undefined, undefined, monthKey);
  return db
    .select({
      day: sql<string>`TO_CHAR(DATE(${expenses.date}), 'YYYY-MM-DD')`,
      total: sql<number>`COALESCE(SUM(${expenses.amount}), 0)::int`,
      count: sql<number>`COUNT(*)::int`,
    })
    .from(expenses)
    .where(
      and(
        eq(expenses.userId, userId),
        counted,
        sql`DATE(${expenses.date}) >= ${start}::date`,
        sql`DATE(${expenses.date}) <= ${end}::date`
      )
    )
    .groupBy(sql`DATE(${expenses.date})`);
}

export async function getRecentExpenses(
  userId: string,
  limit = 5,
  monthKey?: string,
  offset = 0
) {
  const baseWhere = eq(expenses.userId, userId);
  const bounds = monthKey
    ? getMonthBounds(undefined, undefined, monthKey)
    : null;
  const conditions = bounds
    ? and(
        baseWhere,
        sql`DATE(${expenses.date}) >= ${bounds.start}::date`,
        sql`DATE(${expenses.date}) <= ${bounds.end}::date`
      )
    : baseWhere;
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
      categoryName: categories.name,
      accountName: accounts.name,
      accountType: accounts.type,
    })
    .from(expenses)
    .innerJoin(accounts, eq(expenses.accountId, accounts.id))
    .leftJoin(categories, eq(expenses.categoryId, categories.id))
    .where(conditions)
    .orderBy(
      desc(expenses.date),
      desc(expenses.createdAt),
      desc(expenses.id)
    )
    .limit(limit)
    .offset(offset);
}

/** Primera tanda (o la siguiente) y si quedan mas gastos del mes */
export async function getRecentExpensesPage(
  userId: string,
  monthKey: string | undefined,
  offset: number,
  limit = RECENT_EXPENSES_PAGE_SIZE
) {
  const rows = await getRecentExpenses(userId, limit + 1, monthKey, offset);
  return {
    expenses: rows.slice(0, limit),
    hasMore: rows.length > limit,
  };
}

export async function getSpentByCategoryThisMonth(
  userId: string,
  monthKey?: string
) {
  const counted = await countedExpensesFilter(userId);
  const { start, end } = getMonthBounds(undefined, undefined, monthKey);

  return db
    .select({
      categoryId: expenses.categoryId,
      categoryName: categories.name,
      total: sql<number>`COALESCE(SUM(${expenses.amount}), 0)::int`,
    })
    .from(expenses)
    .leftJoin(categories, eq(expenses.categoryId, categories.id))
    .where(
      and(
        eq(expenses.userId, userId),
        counted,
        sql`DATE(${expenses.date}) >= ${start}::date`,
        sql`DATE(${expenses.date}) <= ${end}::date`
      )
    )
    .groupBy(expenses.categoryId, categories.name);
}

export async function getSpentByMonthLastNMonths(
  userId: string,
  n: number,
  endMonthKey?: string
) {
  const counted = await countedExpensesFilter(userId);
  const baseDate = endMonthKey && /^\d{4}-\d{2}$/.test(endMonthKey)
    ? (() => {
        const [y, m] = endMonthKey.split("-").map(Number);
        return new Date(y, m - 1, 1);
      })()
    : new Date();
  const rows: { month: string; total: number; year: number; monthNum: number }[] = [];

  for (let i = 0; i < n; i++) {
    const d = new Date(baseDate.getFullYear(), baseDate.getMonth() - i, 1);
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    const { start, end } = getMonthBounds(y, m);
    const monthKey = `${y}-${String(m).padStart(2, "0")}`;

    const result = await db
      .select({
        total: sql<number>`COALESCE(SUM(${expenses.amount}), 0)::int`,
      })
      .from(expenses)
      .where(
        and(
          eq(expenses.userId, userId),
          counted,
          sql`DATE(${expenses.date}) >= ${start}::date`,
          sql`DATE(${expenses.date}) <= ${end}::date`
        )
      );

    rows.push({
      month: monthKey,
      total: result[0]?.total ?? 0,
      year: y,
      monthNum: m,
    });
  }

  return rows.reverse();
}

export async function getExpenseCountThisMonth(
  userId: string,
  monthKey?: string
) {
  const counted = await countedExpensesFilter(userId);
  const { start, end } = getMonthBounds(undefined, undefined, monthKey);

  const result = await db
    .select({
      count: sql<number>`COUNT(*)::int`,
    })
    .from(expenses)
    .where(
      and(
        eq(expenses.userId, userId),
        counted,
        sql`DATE(${expenses.date}) >= ${start}::date`,
        sql`DATE(${expenses.date}) <= ${end}::date`
      )
    );

  return result[0]?.count ?? 0;
}

export type DailyAccountSpend = {
  date: string;
  accountId: number;
  accountName: string;
  accountColor: string | null;
  total: number;
};

export async function getDailySpentByAccountThisMonth(
  userId: string,
  monthKey?: string
): Promise<DailyAccountSpend[]> {
  const counted = await countedExpensesFilter(userId);
  const { start, end } = getMonthBounds(undefined, undefined, monthKey);

  const rows = await db
    .select({
      date: sql<string>`DATE(${expenses.date})::text`,
      accountId: expenses.accountId,
      accountName: accounts.name,
      accountColor: accounts.color,
      total: sql<number>`COALESCE(SUM(${expenses.amount}), 0)::int`,
    })
    .from(expenses)
    .innerJoin(accounts, eq(expenses.accountId, accounts.id))
    .where(
      and(
        eq(expenses.userId, userId),
        counted,
        eq(accounts.isPlaceholder, false),
        sql`DATE(${expenses.date}) >= ${start}::date`,
        sql`DATE(${expenses.date}) <= ${end}::date`
      )
    )
    .groupBy(
      sql`DATE(${expenses.date})`,
      expenses.accountId,
      accounts.name,
      accounts.color
    )
    .orderBy(sql`DATE(${expenses.date}) ASC`);

  return rows;
}
