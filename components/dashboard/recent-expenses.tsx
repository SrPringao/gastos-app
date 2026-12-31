"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { EbCard } from "@/components/ui/eb/card";
import { GroupedList } from "@/components/ui/eb/grouped-list";
import {
  ExpenseRow,
  SwipeExpenseRow,
  type ExpenseItem,
} from "@/components/expenses/expense-row";
import { cleanMerchantName, RECENT_EXPENSES_PAGE_SIZE } from "@/lib/dashboard-metrics";
import { groupByDayWithTotals, shortAccountName } from "@/lib/expenses-metrics";
import { formatLongDay, formatShortWeekday } from "@/lib/utils/dates";
import { formatMoney } from "@/lib/utils/money";
import { cn } from "@/lib/utils";

export type RecentExpense = ExpenseItem;

export type DaySpend = { total: number; count: number };

type RecentExpensesProps = {
  expenses: RecentExpense[];
  hasMore?: boolean;
  monthKey: string;
  accounts: { id: number; name: string; type: string; archived?: boolean }[];
  categories: { id: number; name: string }[];
  /** Total real del dia (todo el mes), no solo las filas visibles */
  dayTotals?: Record<string, DaySpend>;
  className?: string;
};

function daySpend(group: { date: string; items: { amount: number }[]; total: number }, dayTotals?: Record<string, DaySpend>): DaySpend {
  return dayTotals?.[group.date] ?? { total: group.total, count: group.items.length };
}

function useLazyRecentExpenses({
  expenses,
  hasMore: initialHasMore = false,
  monthKey,
}: {
  expenses: RecentExpense[];
  hasMore?: boolean;
  monthKey: string;
}) {
  const [items, setItems] = useState(expenses);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadingRef = useRef(false);
  const itemsRef = useRef(items);
  const hasMoreRef = useRef(hasMore);
  itemsRef.current = items;
  hasMoreRef.current = hasMore;

  useEffect(() => {
    setItems(expenses);
    setHasMore(initialHasMore);
    setError(null);
    setLoading(false);
    loadingRef.current = false;
  }, [expenses, initialHasMore, monthKey]);

  const loadMore = useCallback(async () => {
    if (loadingRef.current || !hasMoreRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        month: monthKey,
        offset: String(itemsRef.current.length),
        limit: String(RECENT_EXPENSES_PAGE_SIZE),
      });
      const res = await fetch(`/api/dashboard/recent?${params}`);
      if (!res.ok) throw new Error("No se pudieron cargar más gastos");
      const page = (await res.json()) as { expenses: RecentExpense[]; hasMore: boolean };
      setItems((current) => {
        const seen = new Set(current.map((item) => item.id));
        return [...current, ...page.expenses.filter((item) => !seen.has(item.id))];
      });
      setHasMore(page.hasMore);
    } catch {
      setError("No se pudieron cargar más gastos");
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [monthKey]);

  return { items, hasMore, loading, error, loadMore };
}

function LoadMoreSentinel({
  rootRef,
  hasMore,
  loading,
  error,
  onLoadMore,
}: {
  rootRef: RefObject<HTMLDivElement | null>;
  hasMore: boolean;
  loading: boolean;
  error: string | null;
  onLoadMore: () => void;
}) {
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    const sentinel = sentinelRef.current;
    if (!root || !sentinel || !hasMore || error) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && root.clientHeight > 0) onLoadMore();
      },
      { root, rootMargin: "96px 0px" }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [rootRef, hasMore, error, onLoadMore, loading]);

  if (!hasMore && !loading && !error) return null;

  return (
    <div ref={sentinelRef} className="flex min-h-8 items-center justify-center px-4 py-2">
      {error ? (
        <button type="button" onClick={onLoadMore} className="eb-link text-[13px]">
          {error}. Reintentar
        </button>
      ) : loading ? (
        <p className="text-eb-text-tertiary m-0 text-[13px]" aria-live="polite">
          Cargando más gastos
        </p>
      ) : null}
    </div>
  );
}

/** Escritorio: tarjeta "Recientes" con scroll y carga por tandas */
export function RecentExpensesCard({
  expenses,
  hasMore,
  monthKey,
  accounts,
  categories,
  dayTotals,
  className,
}: RecentExpensesProps) {
  const router = useRouter();
  const scrollRef = useRef<HTMLDivElement>(null);
  const lazy = useLazyRecentExpenses({ expenses, hasMore, monthKey });
  const groups = groupByDayWithTotals(lazy.items);
  const edit = { accounts, categories, onChanged: () => router.refresh() };

  return (
    <EbCard
      className={cn(
        "flex max-h-[min(68vh,520px)] flex-col overflow-hidden min-[1000px]:max-h-none",
        className
      )}
    >
      <div className="flex shrink-0 items-center justify-between px-6 pt-[22px] pb-2">
        <h2 className="eb-card-title m-0">Recientes</h2>
        <Link href="/gastos" className="eb-link py-1.5 pl-2.5 text-[14px]">
          Ver todo
        </Link>
      </div>

      {lazy.items.length === 0 ? (
        <p className="text-eb-text-tertiary flex flex-1 items-center justify-center px-6 pb-8 text-[14px]">
          No hay gastos registrados este mes.
        </p>
      ) : (
        <div
          ref={scrollRef}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-2"
          tabIndex={0}
          role="region"
          aria-label="Gastos recientes"
        >
          {groups.map((group) => (
            <div key={group.date}>
              <DayHeading date={group.date} spend={daySpend(group, dayTotals)} variant="desktop" />
              <GroupedList>
                {group.items.map((expense) => {
                  const { aggregator } = cleanMerchantName(expense.description);
                  return (
                    <ExpenseRow
                      key={expense.id}
                      expense={expense}
                      subtitle={aggregator ? `${expense.accountName} · ${aggregator}` : expense.accountName}
                      edit={edit}
                    />
                  );
                })}
              </GroupedList>
            </div>
          ))}
          <LoadMoreSentinel
            rootRef={scrollRef}
            hasMore={lazy.hasMore}
            loading={lazy.loading}
            error={lazy.error}
            onLoadMore={lazy.loadMore}
          />
        </div>
      )}
    </EbCard>
  );
}

/** Movil: lista agrupada con swipe; al topar el scroll carga la siguiente tanda */
export function RecentExpensesMobile({
  expenses,
  hasMore,
  monthKey,
  accounts,
  categories,
  dayTotals,
}: RecentExpensesProps) {
  const router = useRouter();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const lazy = useLazyRecentExpenses({ expenses, hasMore, monthKey });
  const edit = {
    accounts,
    categories,
    onChanged: () => {
      setOpenId(null);
      router.refresh();
    },
  };

  const groups = groupByDayWithTotals(lazy.items);

  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between px-1">
        <h2 className="eb-card-title m-0">Recientes</h2>
        <Link href="/gastos" className="eb-link py-2.5 pl-3 text-[15px]">
          Ver todo
        </Link>
      </div>
      <EbCard size="list" as="div" className="flex max-h-[min(62vh,480px)] flex-col overflow-hidden">
        {lazy.items.length === 0 ? (
          <p className="text-eb-text-tertiary px-4 py-6 text-center text-[14px]">
            No hay gastos registrados este mes.
          </p>
        ) : (
          <div
            ref={scrollRef}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
            tabIndex={0}
            role="region"
            aria-label="Gastos recientes"
          >
            {groups.map((group) => (
              <div key={group.date}>
                <DayHeading date={group.date} spend={daySpend(group, dayTotals)} variant="mobile" />
                <GroupedList>
                  {group.items.map((expense) => {
                    const { aggregator } = cleanMerchantName(expense.description);
                    const account = shortAccountName(expense.accountName);
                    return (
                      <SwipeExpenseRow
                        key={expense.id}
                        expense={expense}
                        subtitle={aggregator ? `${account} · ${aggregator}` : account}
                        open={openId === expense.id}
                        onOpenChange={(open) => setOpenId(open ? expense.id : null)}
                        edit={edit}
                      />
                    );
                  })}
                </GroupedList>
              </div>
            ))}
            <LoadMoreSentinel
              rootRef={scrollRef}
              hasMore={lazy.hasMore}
              loading={lazy.loading}
              error={lazy.error}
              onLoadMore={lazy.loadMore}
            />
          </div>
        )}
      </EbCard>
    </section>
  );
}

function DayHeading({
  date,
  spend,
  variant,
}: {
  date: string;
  spend: DaySpend;
  variant: "desktop" | "mobile";
}) {
  const total = (
    <span className={cn("font-medium tabular-nums", variant === "desktop" && "normal-case")}>
      {spend.count} {spend.count === 1 ? "gasto" : "gastos"} ·{" "}
      <b className="text-eb-text-muted font-semibold">{formatMoney(spend.total)}</b>
    </span>
  );
  if (variant === "mobile") {
    return (
      <div className="text-eb-text-tertiary flex items-baseline justify-between gap-3 px-4 pt-3 pb-1 text-[13px]">
        <span className="tracking-[0.02em] uppercase">{formatShortWeekday(date)}</span>
        {total}
      </div>
    );
  }
  return (
    <div className="text-eb-text-tertiary flex items-baseline justify-between gap-3 px-6 pt-1 pb-1.5 text-[12px] font-semibold">
      <span className="tracking-[0.04em] uppercase">{formatLongDay(date)}</span>
      {total}
    </div>
  );
}
