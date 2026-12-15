"use client";

import { useState, useEffect } from "react";
import { EbSheet } from "@/components/ui/eb/sheet";
import { GroupBox } from "@/components/ui/eb/form-kit";
import { Money } from "@/components/ui/eb/money";
import { formatDate } from "@/lib/utils/dates";

type ExpenseDetail = {
  id: number;
  amount: number;
  date: Date;
  description: string | null;
  categoryName: string | null;
};

type AccountExpensesModalProps = {
  accountId: number | null;
  accountName: string;
  monthKey?: string;
  onOpenChange: (open: boolean) => void;
};

export function AccountExpensesModal({
  accountId,
  accountName,
  monthKey,
  onOpenChange,
}: AccountExpensesModalProps) {
  const [expenses, setExpenses] = useState<ExpenseDetail[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!accountId) {
      setExpenses([]);
      return;
    }

    async function fetchExpenses() {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (monthKey) params.set("month", monthKey);
        params.set("accountId", String(accountId));

        const res = await fetch(`/api/expenses/list?${params}`);
        if (res.ok) {
          const data = await res.json();
          setExpenses(data);
        }
      } catch (error) {
        console.error("Error al cargar gastos:", error);
      } finally {
        setLoading(false);
      }
    }

    fetchExpenses();
  }, [accountId, monthKey]);

  const total = expenses.reduce((acc, exp) => acc + exp.amount, 0);

  return (
    <EbSheet open={!!accountId} onClose={() => onOpenChange(false)} title={`Gastos de ${accountName}`}>
      {loading ? (
        <p className="text-eb-text-tertiary px-4 py-8 text-center text-[14px]">Cargando gastos...</p>
      ) : expenses.length === 0 ? (
        <p className="text-eb-text-tertiary px-4 py-8 text-center text-[14px]">No hay gastos registrados.</p>
      ) : (
        <>
          <div className="flex items-baseline justify-between px-1">
            <Money value={total} sign="negative" className="text-[28px] font-semibold" />
            <span className="text-eb-text-tertiary text-[13px]">
              {expenses.length} {expenses.length === 1 ? "gasto" : "gastos"}
            </span>
          </div>
          <GroupBox variant="mobile">
            {expenses.map((expense) => (
              <div key={expense.id} className="flex min-h-[52px] items-center gap-3 px-4">
                <div className="flex min-w-0 flex-1 flex-col py-2">
                  <span className="truncate text-[16px]">{expense.description || "Sin descripción"}</span>
                  <span className="text-eb-text-tertiary truncate text-[12px]">
                    {formatDate(expense.date)}
                    {expense.categoryName ? ` · ${expense.categoryName}` : ""}
                  </span>
                </div>
                <Money value={expense.amount} sign="negative" className="text-[15px] font-medium" />
              </div>
            ))}
          </GroupBox>
        </>
      )}
    </EbSheet>
  );
}
