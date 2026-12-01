"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { EbCard } from "@/components/ui/eb/card";
import { GroupedList } from "@/components/ui/eb/grouped-list";
import {
  ExpenseRow,
  SwipeExpenseRow,
  type ExpenseItem,
} from "@/components/expenses/expense-row";
import { cleanMerchantName } from "@/lib/dashboard-metrics";
import { groupByDayWithTotals, shortAccountName } from "@/lib/expenses-metrics";
import { formatLongDay, formatShortWeekday } from "@/lib/utils/dates";
import { formatMoney } from "@/lib/utils/money";
import { cn } from "@/lib/utils";

export type RecentExpense = ExpenseItem;

export type DaySpend = { total: number; count: number };

type RecentExpensesProps = {
  expenses: RecentExpense[];
  accounts: { id: number; name: string; type: string; archived?: boolean }[];
  categories: { id: number; name: string }[];
  /** Total real del dia (todo el mes), no solo las filas visibles */
  dayTotals?: Record<string, DaySpend>;
  className?: string;
};

function daySpend(group: { date: string; items: { amount: number }[]; total: number }, dayTotals?: Record<string, DaySpend>): DaySpend {
  return dayTotals?.[group.date] ?? { total: group.total, count: group.items.length };
}

/** Escritorio: tarjeta "Recientes" con los ultimos 5 gastos agrupados por dia */
export function RecentExpensesCard({ expenses, accounts, categories, dayTotals, className }: RecentExpensesProps) {
  const router = useRouter();
  const groups = groupByDayWithTotals(expenses);
  const edit = { accounts, categories, onChanged: () => router.refresh() };

  return (
    <EbCard className={cn("flex flex-col overflow-hidden", className)}>
      <div className="flex items-center justify-between px-6 pt-[22px] pb-2">
        <h2 className="eb-card-title m-0">Recientes</h2>
        <Link href="/gastos" className="eb-link py-1.5 pl-2.5 text-[14px]">
          Ver todo
        </Link>
      </div>

      {expenses.length === 0 ? (
        <p className="text-eb-text-tertiary flex flex-1 items-center justify-center px-6 pb-8 text-[14px]">
          No hay gastos registrados este mes.
        </p>
      ) : (
        <div className="flex flex-1 flex-col pb-2">
          {groups.map((group) => (
            <div key={group.date} className="flex flex-1 flex-col">
              <DayHeading date={group.date} spend={daySpend(group, dayTotals)} variant="desktop" />
              <GroupedList className="flex-1">
                {group.items.map((expense) => {
                  const { aggregator } = cleanMerchantName(expense.description);
                  return (
                    <ExpenseRow
                      key={expense.id}
                      stretch
                      expense={expense}
                      subtitle={aggregator ? `${expense.accountName} · ${aggregator}` : expense.accountName}
                      edit={edit}
                    />
                  );
                })}
              </GroupedList>
            </div>
          ))}
        </div>
      )}
    </EbCard>
  );
}

/** Movil: lista agrupada con swipe a la izquierda para editar/borrar */
export function RecentExpensesMobile({ expenses, accounts, categories, dayTotals }: RecentExpensesProps) {
  const router = useRouter();
  const [openId, setOpenId] = useState<number | null>(null);
  const edit = {
    accounts,
    categories,
    onChanged: () => {
      setOpenId(null);
      router.refresh();
    },
  };

  const groups = groupByDayWithTotals(expenses);

  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between px-1">
        <h2 className="eb-card-title m-0">Recientes</h2>
        <Link href="/gastos" className="eb-link py-2.5 pl-3 text-[15px]">
          Ver todo
        </Link>
      </div>
      <EbCard size="list" as="div" className="overflow-hidden">
        {expenses.length === 0 ? (
          <p className="text-eb-text-tertiary px-4 py-6 text-center text-[14px]">
            No hay gastos registrados este mes.
          </p>
        ) : (
          groups.map((group) => (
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
          ))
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
