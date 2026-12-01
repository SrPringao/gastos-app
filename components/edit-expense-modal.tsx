"use client";

import { cloneElement, isValidElement, useState } from "react";
import { CheckIcon, PencilIcon } from "lucide-react";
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
import { FlowChip, FlowHeader, FlowTile } from "@/components/expense-flow/parts";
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

const VISIBLE_CATEGORIES = 8;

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
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [query, setQuery] = useState("");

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

  const sortedCategories = [...categories].sort((a, b) => a.name.localeCompare(b.name, "es-MX"));
  let visibleCategories = sortedCategories.slice(0, VISIBLE_CATEGORIES);
  const selectedCategory = sortedCategories.find((category) => category.id === draft.categoryId);
  if (selectedCategory && !visibleCategories.includes(selectedCategory)) {
    visibleCategories = [selectedCategory, ...visibleCategories.slice(0, VISIBLE_CATEGORIES - 1)];
  }
  const filteredCategories = query.trim()
    ? sortedCategories.filter((category) =>
        category.name.toLocaleLowerCase("es-MX").includes(query.trim().toLocaleLowerCase("es-MX"))
      )
    : sortedCategories;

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
      showToast({ message: "Gasto actualizado" });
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

        {categories.length > 0 && (
          <section className="flex flex-col gap-2">
            <FlowHeader trailing="Opcional">Categoría</FlowHeader>
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {visibleCategories.map((category) => (
                <FlowChip
                  key={category.id}
                  pressable
                  label={category.name}
                  categoryName={category.name}
                  selected={category.id === draft.categoryId}
                  onClick={() => update({ categoryId: category.id === draft.categoryId ? null : category.id })}
                />
              ))}
              <button
                type="button"
                onClick={() => setShowAllCategories(true)}
                className="text-eb-link h-9 flex-none cursor-pointer rounded-[18px] px-3.5 text-[14px] active:opacity-70"
                style={{ boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.14)" }}
              >
                Más
              </button>
            </div>
          </section>
        )}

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

      <EbSheet
        open={showAllCategories}
        onClose={() => {
          setShowAllCategories(false);
          setQuery("");
        }}
        title="Categorías"
        nested
      >
        <input
          data-autofocus=""
          type="search"
          aria-label="Buscar categoría"
          placeholder="Buscar"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="text-eb-text placeholder:text-eb-text-tertiary h-9 rounded-[10px] border-0 px-3 text-[16px] outline-none"
          style={{ background: "var(--eb-ios-fill)" }}
        />
        <GroupBox variant="mobile">
          {!query.trim() && (
            <button
              type="button"
              aria-pressed={draft.categoryId === null}
              onClick={() => {
                update({ categoryId: null });
                setShowAllCategories(false);
              }}
              className="text-eb-text flex min-h-[52px] w-full items-center gap-3 px-4 text-left"
            >
              <span className="min-w-0 flex-1 truncate text-[16px]">Sin categoría</span>
              {draft.categoryId === null && (
                <CheckIcon size={18} strokeWidth={2.6} className="text-eb-link flex-none" aria-hidden="true" />
              )}
            </button>
          )}
          {filteredCategories.length === 0 ? (
            <p className="text-eb-text-tertiary px-4 py-3.5 text-[15px]">Ninguna categoría con ese nombre.</p>
          ) : (
            filteredCategories.map((category) => (
              <button
                key={category.id}
                type="button"
                aria-pressed={category.id === draft.categoryId}
                onClick={() => {
                  update({ categoryId: category.id });
                  setShowAllCategories(false);
                  setQuery("");
                }}
                className="text-eb-text flex min-h-[52px] w-full items-center gap-3 px-4 text-left"
              >
                <FlowTile categoryName={category.name} label={category.name} />
                <span className="min-w-0 flex-1 truncate text-[16px]">{category.name}</span>
                {category.id === draft.categoryId && (
                  <CheckIcon size={18} strokeWidth={2.6} className="text-eb-link flex-none" aria-hidden="true" />
                )}
              </button>
            ))
          )}
        </GroupBox>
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
