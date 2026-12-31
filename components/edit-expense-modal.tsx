"use client";

import { cloneElement, isValidElement, useState } from "react";
import { PencilIcon } from "lucide-react";
import { ActionSheet, EbSheet } from "@/components/ui/eb/sheet";
import {
  AmountHero,
  FormSection,
  GroupBox,
  MethodPickerRow,
  TextRow,
  centsToAmountInput,
  parseAmount,
  type PickerMethod,
} from "@/components/ui/eb/form-kit";
import { DateRow } from "@/components/ui/eb/date-row";
import { showToast } from "@/components/ui/eb/toast";
import { CategoryPicker } from "@/components/category-picker";
import { dbDateToInputValue, todayDateString } from "@/lib/utils/dates";

type ExpenseForEdit = {
  id: number;
  amount: number;
  date: string;
  description: string | null;
  accountId: number;
  categoryId: number | null;
};

type EditExpenseModalProps = {
  expense: ExpenseForEdit;
  /** `archived`: solo se lista si es el metodo actual del gasto */
  accounts: { id: number; name: string; type: string; archived?: boolean; color?: string | null }[];
  categories: { id: number; name: string }[];
  onSuccess?: () => void;
  /** Boton propio que abre la hoja (por defecto, el lapiz) */
  trigger?: React.ReactNode;
};

type Draft = {
  amount: string;
  description: string;
  accountId: number | null;
  categoryId: number | null;
  date: string;
};

function isMethodType(type: string): type is PickerMethod["type"] {
  return type === "credit" || type === "debit" || type === "cash";
}

function draftFrom(expense: ExpenseForEdit): Draft {
  return {
    amount: centsToAmountInput(expense.amount),
    description: expense.description ?? "",
    accountId: expense.accountId,
    categoryId: expense.categoryId,
    date: expense.date ? dbDateToInputValue(expense.date) : todayDateString(),
  };
}

export function EditExpenseModal({
  expense,
  accounts,
  categories,
  onSuccess,
  trigger,
}: EditExpenseModalProps) {
  const [open, setOpen] = useState(false);
  const [initial, setInitial] = useState(() => draftFrom(expense));
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cents = parseAmount(draft.amount);
  const valid = cents !== null && cents > 0 && draft.accountId !== null && draft.date !== "";
  const dirty =
    draft.amount !== initial.amount ||
    draft.description !== initial.description ||
    draft.accountId !== initial.accountId ||
    draft.categoryId !== initial.categoryId ||
    draft.date !== initial.date;

  const methods: PickerMethod[] = accounts
    .filter((account) => isMethodType(account.type) && (!account.archived || account.id === expense.accountId))
    .map((account) => ({
      id: account.id,
      name: account.name,
      type: account.type as PickerMethod["type"],
      color: account.color ?? null,
    }));

  function update(patch: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...patch }));
  }

  function openSheet() {
    const next = draftFrom(expense);
    setInitial(next);
    setDraft(next);
    setError(null);
    setOpen(true);
  }

  async function save() {
    if (!valid || cents === null || draft.accountId === null) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/expenses/${expense.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: cents / 100,
          accountId: draft.accountId,
          categoryId: draft.categoryId,
          date: draft.date,
          description: draft.description.trim() || null,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || "Error al guardar");
        return;
      }
      // Nueva categoria: ya vale para la marca; si otros gastos de la marca
      // tienen otra, se ofrece pasarlos tambien
      const offer = data?.brandOffer as { name: string; count: number } | null | undefined;
      if (offer?.count) {
        showToast({
          duration: 9000,
          message: `Gasto actualizado. ${offer.count === 1 ? "Otro gasto" : `Otros ${offer.count} gastos`} de ${offer.name} ${offer.count === 1 ? "tiene" : "tienen"} otra categoría.`,
          action: {
            label: offer.count === 1 ? "Cambiarlo" : "Cambiarlos",
            onClick: async () => {
              const applied = await fetch("/api/merchant-suggestions", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "apply-to-brand", expenseId: expense.id }),
              }).catch(() => null);
              showToast({
                message: applied?.ok ? `Listo, todos los gastos de ${offer.name} quedaron igual` : "No se pudo aplicar a los demás",
              });
              if (applied?.ok) onSuccess?.();
            },
          },
        });
      } else {
        showToast({ message: "Gasto actualizado" });
      }
      setOpen(false);
      onSuccess?.();
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    setConfirmDelete(false);
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/expenses/${expense.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || "Error al eliminar");
        return;
      }
      showToast({ message: "Gasto eliminado" });
      setOpen(false);
      onSuccess?.();
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {trigger && isValidElement<{ onClick?: (event: React.MouseEvent) => void }>(trigger) ? (
        cloneElement(trigger, {
          onClick: (event: React.MouseEvent) => {
            trigger.props.onClick?.(event);
            if (!event.defaultPrevented) openSheet();
          },
        })
      ) : trigger ? (
        <button type="button" onClick={openSheet} className="contents">
          {trigger}
        </button>
      ) : (
        <button
          type="button"
          aria-label="Editar gasto"
          onClick={openSheet}
          className="text-eb-text-muted flex size-[30px] shrink-0 cursor-pointer items-center justify-center rounded-[9px] active:opacity-70"
        >
          <PencilIcon size={16} strokeWidth={2} />
        </button>
      )}

      <EbSheet
        open={open}
        onClose={() => setOpen(false)}
        title="Editar gasto"
        dirty={dirty}
        action={{
          label: saving ? "Guardando..." : "Guardar",
          onClick: save,
          disabled: !valid || saving,
        }}
      >
        <AmountHero
          label="Monto"
          value={draft.amount}
          onChange={(amount) => update({ amount })}
          tint="red"
          autoFocus={false}
          footer={cents === null || cents <= 0 ? "Escribe un monto mayor a cero" : undefined}
        />

        <FormSection variant="mobile">
          <GroupBox variant="mobile">
            <TextRow
              label="Descripción"
              value={draft.description}
              placeholder="Opcional"
              onChange={(description) => update({ description })}
            />
            <MethodPickerRow
              methods={methods}
              value={draft.accountId}
              onChange={(accountId) => update({ accountId })}
            />
            <DateRow value={draft.date} onChange={(date) => update({ date })} max={todayDateString()} />
          </GroupBox>
        </FormSection>

        <CategoryPicker
          categories={categories}
          value={draft.categoryId}
          onChange={(categoryId) => update({ categoryId })}
        />

        {error && <p className="text-eb-red px-4 text-center text-[14px]">{error}</p>}

        <FormSection variant="mobile">
          <GroupBox variant="mobile">
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              disabled={saving}
              className="text-eb-red min-h-12 w-full px-4 text-center text-[16px] disabled:opacity-40"
            >
              Eliminar gasto
            </button>
          </GroupBox>
        </FormSection>
      </EbSheet>

      <ActionSheet
        open={confirmDelete}
        message={
          expense.description
            ? `¿Eliminar "${expense.description}"? Esta acción no se puede deshacer.`
            : "¿Eliminar este gasto? Esta acción no se puede deshacer."
        }
        actions={[{ label: "Eliminar", destructive: true, onSelect: remove }]}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}
