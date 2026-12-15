"use client";

import { useState } from "react";
import { PlusIcon } from "lucide-react";
import { EbSheet } from "@/components/ui/eb/sheet";
import {
  AmountHero,
  FormSection,
  GroupBox,
  TextRow,
  centsToAmountInput,
  parseAmount,
} from "@/components/ui/eb/form-kit";
import { showToast } from "@/components/ui/eb/toast";

type FixedExpenseDraft = {
  id: number;
  name: string;
  amount: number;
  dayOfMonth: number | null;
  category: string | null;
};

type Draft = { amount: string; name: string; day: string; category: string };

function draftFrom(item?: FixedExpenseDraft | null): Draft {
  return {
    amount: item ? centsToAmountInput(item.amount) : "",
    name: item?.name ?? "",
    day: item?.dayOfMonth ? String(item.dayOfMonth) : "",
    category: item?.category ?? "",
  };
}

export function FixedExpenseSheet({
  open,
  onClose,
  item,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  item?: FixedExpenseDraft | null;
  onSaved: (updated?: FixedExpenseDraft) => void;
}) {
  const isEditing = !!item;
  const [initial] = useState(() => draftFrom(item));
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cents = parseAmount(draft.amount);
  const dayNumber = draft.day.trim() ? Number(draft.day) : null;
  const dayValid = dayNumber === null || (Number.isInteger(dayNumber) && dayNumber >= 1 && dayNumber <= 31);
  const valid = draft.name.trim() !== "" && cents !== null && cents > 0 && dayValid;
  const dirty =
    draft.amount !== initial.amount ||
    draft.name !== initial.name ||
    draft.day !== initial.day ||
    draft.category !== initial.category;

  function update(patch: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...patch }));
  }

  async function save() {
    if (!valid || cents === null) return;
    setSaving(true);
    setError(null);
    const payload = {
      name: draft.name.trim(),
      amount: cents / 100,
      dayOfMonth: dayNumber,
      category: draft.category.trim() || null,
    };
    try {
      const res = await fetch(isEditing ? `/api/fixed-expenses/${item.id}` : "/api/fixed-expenses", {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || "Error al guardar");
        return;
      }
      showToast({ message: isEditing ? "Gasto fijo actualizado" : "Gasto fijo agregado" });
      onSaved(
        isEditing
          ? {
              ...item,
              name: payload.name,
              amount: cents,
              dayOfMonth: payload.dayOfMonth,
              category: payload.category,
            }
          : undefined
      );
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <EbSheet
      open={open}
      onClose={onClose}
      title={isEditing ? "Editar gasto fijo" : "Nuevo gasto fijo"}
      dirty={dirty}
      action={{
        label: saving ? "Guardando..." : isEditing ? "Guardar" : "Agregar",
        onClick: save,
        disabled: !valid || saving,
      }}
    >
      <AmountHero
        label="Monto mensual"
        value={draft.amount}
        onChange={(amount) => update({ amount })}
        tint="red"
        autoFocus={!isEditing}
        footer="Se repite cada mes"
      />

      <FormSection variant="mobile">
        <GroupBox variant="mobile">
          <TextRow
            label="Nombre"
            value={draft.name}
            placeholder="Ej: Renta, Gym"
            onChange={(name) => update({ name })}
          />
          <TextRow
            label="Día de pago"
            value={draft.day}
            placeholder="1 – 31"
            onChange={(day) => update({ day: day.replace(/\D/g, "").slice(0, 2) })}
          />
          <TextRow
            label="Etiqueta"
            value={draft.category}
            placeholder="Opcional"
            onChange={(category) => update({ category })}
          />
        </GroupBox>
      </FormSection>

      {error && <p className="text-eb-red px-4 text-center text-[14px]">{error}</p>}
      {!dayValid && <p className="text-eb-red px-4 text-center text-[14px]">El día tiene que estar entre 1 y 31.</p>}
    </EbSheet>
  );
}

export function AddFixedExpenseModal({ onSuccess }: { onSuccess: () => void }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="eb-btn-primary flex h-10 cursor-pointer items-center gap-2 rounded-[20px] px-[18px] text-[14px] active:opacity-80"
      >
        <PlusIcon size={16} strokeWidth={2.4} aria-hidden="true" />
        Agregar
      </button>
      {open && (
        <FixedExpenseSheet
          key="new"
          open
          onClose={() => setOpen(false)}
          onSaved={() => onSuccess()}
        />
      )}
    </>
  );
}
