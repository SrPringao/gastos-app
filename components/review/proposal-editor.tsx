"use client";

import { useState } from "react";
import { EbSheet } from "@/components/ui/eb/sheet";
import {
  AmountHero,
  centsToAmountInput,
  FormSection,
  GroupBox,
  MethodPickerRow,
  parseAmount,
  TextRow,
  type PickerMethod,
} from "@/components/ui/eb/form-kit";
import { DateRow } from "@/components/ui/eb/date-row";
import { CategoryPicker } from "@/components/category-picker";
import { findCategory, MAIN_CATEGORIES } from "@/lib/category-catalog";
import { formatMoney } from "@/lib/utils/money";
import { todayDateString } from "@/lib/utils/dates";
import { cn } from "@/lib/utils";
import type { PendingProposal } from "@/lib/services/expense-proposals";

/** Datos con los que se va a crear el gasto */
export type ProposalDraft = {
  merchant: string;
  amount: number | null;
  accountId: number | null;
  /** Nombre; si no existe se crea al agregar el gasto */
  category: string | null;
  date: string;
};

const SPLITS = [
  { label: "Todo", parts: 1 },
  { label: "Mitad", parts: 2 },
  { label: "1/3", parts: 3 },
  { label: "1/4", parts: 4 },
];

/** "Todo / Mitad / 1/3 / 1/4 / Otro": Otro lleva al monto para escribirlo */
function SplitChips({
  total,
  cents,
  onPick,
}: {
  total: number;
  cents: number | null;
  onPick: (cents: number | null) => void;
}) {
  const current = SPLITS.find((s) => Math.round(total / s.parts) === cents);
  const chip = (active: boolean) =>
    cn(
      "h-9 min-w-0 rounded-[9px] text-[14px] transition-colors",
      active ? "text-eb-text font-semibold" : "text-eb-text-muted"
    );
  const style = (active: boolean): React.CSSProperties =>
    active
      ? { background: "var(--eb-segmented-active)", boxShadow: "var(--eb-segmented-active-shadow)" }
      : { background: "var(--eb-glass-strong)" };

  return (
    <div className="mt-1.5 grid w-full grid-cols-5 gap-1.5">
      {SPLITS.map((s) => (
        <button
          key={s.parts}
          type="button"
          aria-pressed={current === s}
          onClick={() => onPick(Math.round(total / s.parts))}
          className={chip(current === s)}
          style={style(current === s)}
        >
          {s.label}
        </button>
      ))}
      <button
        type="button"
        aria-pressed={!current}
        onClick={(e) => {
          onPick(null);
          e.currentTarget.closest("label")?.querySelector("input")?.focus();
        }}
        className={chip(!current)}
        style={style(!current)}
      >
        Otro
      </button>
    </div>
  );
}

/** Explica por que se sugiere esa tarjeta y que va a pasar al agregar */
function cardHint(p: PendingProposal, accountId: number | null, name?: string): string | undefined {
  const bank = p.bank ?? "tu banco";
  if (accountId === null) {
    return p.cardEnding
      ? `El aviso de ${bank} dice terminación ${p.cardEnding}. Elige qué tarjeta es y la recordaremos.`
      : `El aviso de ${bank} no dice con qué tarjeta fue. Elige cuál usaste.`;
  }
  if (accountId !== p.accountId) {
    return p.cardEnding ? `Recordaremos que la terminación ${p.cardEnding} es ${name}.` : undefined;
  }
  if (p.accountMatch === "exact") return undefined;
  return p.cardEnding
    ? `No tenías guardada la terminación ${p.cardEnding}, pero parece ser ${name}. Si es correcta, agrega el gasto y la recordaremos.`
    : `El aviso de ${bank} no dice con qué tarjeta fue. Parece ser ${name}; cámbiala si no.`;
}

/** Hoja para editar un cargo antes de agregarlo. Montala con `key={proposal.id}` */
export function ProposalEditor({
  proposal: p,
  initial,
  open,
  accounts,
  categories,
  onClose,
  onDone,
  onReject,
}: {
  proposal: PendingProposal;
  initial: ProposalDraft;
  open: boolean;
  accounts: PickerMethod[];
  categories: { id: number; name: string }[];
  onClose: () => void;
  /** `add`: ademas de guardar los cambios, crea el gasto */
  onDone: (draft: ProposalDraft, add: boolean) => void;
  onReject: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [amount, setAmount] = useState(centsToAmountInput(initial.amount));
  const cents = parseAmount(amount);
  const validAmount = cents !== null && cents > 0;
  const valid = validAmount && draft.merchant.trim() !== "" && draft.date !== "";
  const dirty =
    amount !== centsToAmountInput(initial.amount) ||
    (Object.keys(initial) as (keyof ProposalDraft)[]).some((k) => k !== "amount" && draft[k] !== initial[k]);
  const result: ProposalDraft = { ...draft, merchant: draft.merchant.trim(), amount: cents };

  function update(patch: Partial<ProposalDraft>) {
    setDraft((d) => ({ ...d, ...patch }));
  }

  // Las principales que no tiene llevan id negativo: todavia no existen
  const newCategories = MAIN_CATEGORIES.map((name, i) => ({ id: -(i + 1), name })).filter(
    (c) => !findCategory(categories, c.name)
  );
  const options = [...categories, ...newCategories];
  const category = findCategory(options, draft.category);

  const hint = cardHint(p, draft.accountId, accounts.find((a) => a.id === draft.accountId)?.name);

  return (
    <EbSheet
      open={open}
      onClose={onClose}
      title="Revisar gasto"
      dirty={dirty}
      action={{ label: "Listo", onClick: () => onDone(result, false), disabled: !valid }}
    >
      <AmountHero
        label={p.amount === null ? `Llegó como ${p.foreignAmount}` : "¿Cuánto te toca?"}
        ariaLabel={p.amount === null ? "Monto en pesos" : "Cuánto te toca"}
        value={amount}
        onChange={setAmount}
        tint="red"
        autoFocus={false}
        footer={
          !validAmount
            ? p.amount === null
              ? "Escribe el monto en pesos"
              : "Escribe un monto mayor a cero"
            : p.amount !== null && cents !== p.amount
              ? `El cargo fue de ${formatMoney(p.amount)}`
              : undefined
        }
      >
        {p.amount !== null && (
          <SplitChips
            total={p.amount}
            cents={cents}
            onPick={(next) => setAmount(centsToAmountInput(next))}
          />
        )}
      </AmountHero>

      <FormSection variant="mobile" footer={hint}>
        <GroupBox variant="mobile">
          <TextRow
            label="Nombre"
            value={draft.merchant}
            placeholder="Ej: Tacos"
            onChange={(merchant) => update({ merchant })}
          />
          <MethodPickerRow
            methods={accounts}
            value={draft.accountId}
            onChange={(accountId) => update({ accountId })}
          />
          <DateRow value={draft.date} onChange={(date) => update({ date })} max={todayDateString()} />
        </GroupBox>
      </FormSection>

      <CategoryPicker
        categories={categories}
        extra={newCategories}
        value={category?.id ?? null}
        onChange={(id) => update({ category: options.find((c) => c.id === id)?.name ?? null })}
        footer={
          category && category.id < 0
            ? `Es nueva: se creará ${category.name} al agregar el gasto.`
            : undefined
        }
      />

      <div className="flex flex-col gap-2.5">
        <button
          type="button"
          disabled={!valid || draft.accountId === null}
          onClick={() => onDone(result, true)}
          className="eb-btn-primary h-[50px] w-full rounded-[25px] text-[16px] disabled:opacity-40"
        >
          Agregar gasto
        </button>
        <button type="button" onClick={onReject} className="text-eb-red min-h-11 w-full text-[16px]">
          Rechazar
        </button>
      </div>
    </EbSheet>
  );
}
