"use client";

import { useState } from "react";
import { CheckIcon, TrashIcon, CalendarIcon, TagIcon, PencilIcon } from "lucide-react";
import { formatCurrency } from "@/lib/utils/dates";
import { cn } from "@/lib/utils";
import { EbCard } from "@/components/ui/eb/card";
import { Badge } from "@/components/ui/badge";
import { FixedExpenseSheet } from "@/components/fixed-expenses/add-fixed-expense-modal";

type FixedExpense = {
  id: number;
  name: string;
  amount: number;
  dayOfMonth: number | null;
  category: string | null;
};

type Payment = {
  fixedExpenseId: number;
  month: string;
  paidAt: string;
};

type FixedExpensesListProps = {
  initialItems: FixedExpense[];
  initialPayments: Payment[];
  monthKey: string;
};

export function FixedExpensesList({
  initialItems,
  initialPayments,
  monthKey,
}: FixedExpensesListProps) {
  const [items, setItems] = useState<FixedExpense[]>(initialItems);
  const [payments, setPayments] = useState<Payment[]>(initialPayments);
  const [loadingId, setLoadingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [editingItem, setEditingItem] = useState<FixedExpense | null>(null);

  function isPaid(id: number) {
    return payments.some((p) => p.fixedExpenseId === id && p.month === monthKey);
  }

  function getPaidAt(id: number) {
    return payments.find((p) => p.fixedExpenseId === id && p.month === monthKey)?.paidAt ?? null;
  }

  async function togglePayment(id: number) {
    if (loadingId !== null) return;
    setLoadingId(id);
    try {
      const paid = isPaid(id);
      if (paid) {
        await fetch(`/api/fixed-expenses/${id}/payment?month=${monthKey}`, {
          method: "DELETE",
        });
        setPayments((prev) =>
          prev.filter((p) => !(p.fixedExpenseId === id && p.month === monthKey))
        );
      } else {
        await fetch(`/api/fixed-expenses/${id}/payment`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ month: monthKey }),
        });
        setPayments((prev) => [
          ...prev,
          { fixedExpenseId: id, month: monthKey, paidAt: new Date().toISOString() },
        ]);
      }
    } finally {
      setLoadingId(null);
    }
  }

  async function handleDelete(id: number) {
    setDeletingId(id);
    try {
      await fetch(`/api/fixed-expenses/${id}`, { method: "DELETE" });
      setItems((prev) => prev.filter((i) => i.id !== id));
      setPayments((prev) => prev.filter((p) => p.fixedExpenseId !== id));
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  }

  const paidCount = items.filter((i) => isPaid(i.id)).length;
  const totalCents = items.reduce((s, i) => s + i.amount, 0);
  const paidCents = items
    .filter((i) => isPaid(i.id))
    .reduce((s, i) => s + i.amount, 0);

  if (items.length === 0) {
    return (
      <EbCard className="text-eb-text-tertiary px-6 py-12 text-center text-[14px]">
        No tienes gastos fijos registrados. Agrega uno con el botón de arriba.
      </EbCard>
    );
  }

  return (
    <div className="space-y-4">
      {/* Resumen */}
      <EbCard variant="hero" className="flex flex-col gap-4 px-6 py-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-col gap-1">
            <span className="text-eb-text-secondary text-[15px] font-medium">Pagado este mes</span>
            <span className="eb-rounded text-[34px] leading-none font-bold tracking-[-0.03em]">
              {formatCurrency(paidCents)}
            </span>
          </div>
          <span className="text-eb-text-tertiary text-[13px]">
            {paidCount} de {items.length} pagados · de {formatCurrency(totalCents)}
          </span>
        </div>
        <div
          role="img"
          aria-label={`${paidCount} de ${items.length} gastos fijos pagados`}
          className="h-2 rounded-[4px] p-0.5"
          style={{ background: "var(--eb-track)", boxShadow: "var(--eb-track-shadow)" }}
        >
          <div
            className="h-full rounded-[2px] transition-all duration-300"
            style={{
              width: totalCents > 0 ? `${(paidCents / totalCents) * 100}%` : "0%",
              background: "linear-gradient(90deg, #5FE07F, #28B44C)",
            }}
          />
        </div>
      </EbCard>

      {/* Lista */}
      <EbCard className="overflow-hidden [&>div:last-child]:border-b-0">
        {items.map((item) => {
          const paid = isPaid(item.id);
          const paidAt = getPaidAt(item.id);
          const isLoading = loadingId === item.id;
          const isDeleting = deletingId === item.id;
          const confirmingDelete = confirmDeleteId === item.id;

          return (
            <div
              key={item.id}
              className={cn(
                "eb-row border-eb-separator flex min-h-[64px] items-center gap-3 border-b px-6 py-3",
                paid && "bg-[rgba(48,209,88,0.05)]"
              )}
            >
              {/* Info */}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-[15px] font-medium">{item.name}</p>
                  {item.category && (
                    <Badge variant="secondary" className="gap-1 text-xs font-normal">
                      <TagIcon className="size-3" />
                      {item.category}
                    </Badge>
                  )}
                </div>
                <div className="text-eb-text-tertiary mt-0.5 flex flex-wrap items-center gap-2 text-[13px]">
                  <span className="text-eb-text font-semibold tabular-nums">
                    {formatCurrency(item.amount)}
                  </span>
                  {item.dayOfMonth && (
                    <span className="flex items-center gap-1">
                      <CalendarIcon className="size-3" />
                      día {item.dayOfMonth}
                    </span>
                  )}
                  {paid && paidAt && (
                    <span className="text-emerald-600 dark:text-emerald-400">
                      Pagado el{" "}
                      {new Date(paidAt).toLocaleDateString("es-MX", {
                        day: "numeric",
                        month: "short",
                      })}
                    </span>
                  )}
                </div>
              </div>

              {/* Acciones */}
              <div className="flex shrink-0 items-center gap-2">
                {confirmingDelete ? (
                  <>
                    <button
                      onClick={() => setConfirmDeleteId(null)}
                      className="text-muted-foreground hover:text-foreground rounded-full px-3 py-1.5 text-xs transition-colors"
                    >
                      Cancelar
                    </button>
                    <button
                      onClick={() => handleDelete(item.id)}
                      disabled={isDeleting}
                      className="rounded-full bg-destructive/10 px-3 py-1.5 text-xs font-medium text-destructive transition-colors hover:bg-destructive/20"
                    >
                      {isDeleting ? "Eliminando…" : "Confirmar"}
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      onClick={() => togglePayment(item.id)}
                      disabled={isLoading}
                      className={cn(
                        "flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                        paid
                          ? "bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-400"
                          : "border-border border hover:bg-muted text-muted-foreground"
                      )}
                    >
                      {isLoading ? (
                        <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                      ) : paid ? (
                        <CheckIcon className="size-3.5" />
                      ) : null}
                      {isLoading ? "" : paid ? "Pagado" : "Marcar como pagado"}
                    </button>
                    <button
                      onClick={() => setEditingItem(item)}
                      className="text-muted-foreground hover:text-foreground rounded-full p-1.5 transition-colors"
                    >
                      <PencilIcon className="size-4" />
                    </button>
                    <button
                      onClick={() => setConfirmDeleteId(item.id)}
                      className="text-muted-foreground hover:text-destructive rounded-full p-1.5 transition-colors"
                    >
                      <TrashIcon className="size-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </EbCard>

      {editingItem && (
        <FixedExpenseSheet
          key={editingItem.id}
          open
          item={editingItem}
          onClose={() => setEditingItem(null)}
          onSaved={(updated) => {
            if (!updated) return;
            setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
          }}
        />
      )}
    </div>
  );
}
