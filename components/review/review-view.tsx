"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckIcon, ChevronRightIcon, InboxIcon, PencilIcon, XIcon } from "lucide-react";
import { EbCard } from "@/components/ui/eb/card";
import { GroupHeader } from "@/components/ui/eb/grouped-list";
import { AccountThumb } from "@/components/ui/eb/account-card";
import { ActionSheet, EbSheet } from "@/components/ui/eb/sheet";
import {
  centsToAmountInput,
  GroupBox,
  parseAmount,
  PickerOption,
  UpDownIcon,
  type PickerMethod,
} from "@/components/ui/eb/form-kit";
import { showToast } from "@/components/ui/eb/toast";
import { formatMoney } from "@/lib/utils/money";
import { formatDayMonth, formatLongDay } from "@/lib/utils/dates";
import { cn } from "@/lib/utils";
import type { PendingProposal } from "@/lib/services/expense-proposals";

type Edit = { amount?: number; accountId?: number };

const SPLITS = [
  { label: "Todo", parts: 1 },
  { label: "La mitad", parts: 2 },
  { label: "Un tercio", parts: 3 },
  { label: "Un cuarto", parts: 4 },
];

async function post<T>(body: unknown): Promise<T | null> {
  try {
    const res = await fetch("/api/expense-proposals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/** "¿Cuánto te toca?": se abre dentro de la misma fila */
function AmountEditor({
  total,
  value,
  onSave,
  onClose,
}: {
  total: number | null;
  value: number | null;
  onSave: (cents: number) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(centsToAmountInput(value));
  const cents = parseAmount(text);
  const valid = cents !== null && cents > 0;

  return (
    <form
      className="flex flex-col gap-2.5 pb-3.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onSave(cents);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="flex items-center gap-2">
        <label className="eb-well flex min-w-0 flex-1 items-center gap-1 focus-within:ring-2 focus-within:ring-[var(--eb-accent)]">
          <span className="text-eb-text-tertiary text-[16px]">$</span>
          <input
            autoFocus
            inputMode="decimal"
            autoComplete="off"
            aria-label={total === null ? "Monto en pesos" : "Cuánto te toca"}
            placeholder={total === null ? "Monto en pesos" : "Tu parte"}
            value={text}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setText(e.target.value.replace(/[^0-9.,]/g, ""))}
            className="text-eb-text placeholder:text-eb-text-tertiary min-w-0 flex-1 border-0 bg-transparent text-[16px] font-semibold tabular-nums outline-none"
          />
        </label>
        <button
          type="submit"
          disabled={!valid}
          className="eb-btn-primary h-11 rounded-[22px] px-[18px] text-[15px] disabled:opacity-40"
        >
          Listo
        </button>
      </div>
      {total !== null && (
        <div className="flex flex-wrap gap-1.5">
          {SPLITS.map(({ label, parts }) => {
            const share = Math.round(total / parts);
            return (
              <button
                key={parts}
                type="button"
                onClick={() => onSave(share)}
                className={cn(
                  "min-h-9 rounded-[9px] px-3 text-[13px]",
                  share === value
                    ? "text-eb-text bg-[var(--eb-segmented-active)] font-semibold"
                    : "text-eb-text-muted bg-[var(--eb-glass-strong)]"
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}
    </form>
  );
}

function ProposalRow({
  proposal: p,
  edit,
  account,
  selected,
  editing,
  disabled,
  onToggle,
  onEditAmount,
  onAmount,
  onPickAccount,
  onReject,
}: {
  proposal: PendingProposal;
  edit: Edit;
  account: PickerMethod | null;
  selected: boolean;
  editing: boolean;
  disabled: boolean;
  onToggle: () => void;
  onEditAmount: (open: boolean) => void;
  onAmount: (cents: number) => void;
  onPickAccount: () => void;
  onReject: () => void;
}) {
  const amount = edit.amount ?? p.amount;
  const changed = p.amount !== null && amount !== p.amount;
  const guess = p.accountMatch !== "exact" && edit.accountId === undefined;

  return (
    <div className="eb-row eb-row--static flex gap-1.5 pr-1.5 pl-1.5 md:pr-3 md:pl-3">
      <button
        type="button"
        role="checkbox"
        aria-checked={selected}
        aria-label={`Seleccionar ${p.merchant}`}
        disabled={disabled}
        onClick={onToggle}
        className="flex size-11 flex-none items-center justify-center self-start pt-2"
      >
        <span
          className={cn(
            "flex size-[24px] items-center justify-center rounded-full",
            !selected && "border-2 border-[var(--eb-chevron)]"
          )}
          style={selected ? { background: "var(--eb-accent)" } : undefined}
        >
          {selected && <CheckIcon size={15} strokeWidth={3.2} color="#fff" aria-hidden="true" />}
        </span>
      </button>

      <div className="eb-row-body border-eb-separator min-w-0 flex-1 border-b">
        <div className="flex items-start gap-1">
          <div className="flex min-w-0 flex-1 flex-col gap-px pt-2.5">
            <span className="truncate text-[16px] font-medium md:text-[15px]">{p.merchant}</span>
            <span className="text-eb-text-tertiary truncate text-[13px]">
              {formatDayMonth(p.date)}
              {p.time ? `, ${p.time}` : ""}
            </span>
          </div>
          <button
            type="button"
            disabled={disabled}
            aria-expanded={editing}
            aria-label={
              amount === null ? `Escribir el monto de ${p.merchant}` : `Cambiar monto, ${formatMoney(amount)}`
            }
            onClick={() => onEditAmount(!editing)}
            className="flex min-h-11 flex-none flex-col items-end justify-center pt-1.5 pl-2"
          >
            <span className="flex items-center gap-1.5">
              <PencilIcon size={12} strokeWidth={2.2} className="text-eb-text-tertiary" aria-hidden="true" />
              {amount === null ? (
                <span className="text-eb-orange text-[15px] font-semibold">{p.foreignAmount}</span>
              ) : (
                <span className="text-[16px] font-semibold tabular-nums">{formatMoney(amount)}</span>
              )}
            </span>
            {changed && (
              <span className="text-eb-text-tertiary text-[12px] tabular-nums">de {formatMoney(p.amount!)}</span>
            )}
            {amount === null && <span className="text-eb-text-tertiary text-[12px]">Ponlo en pesos</span>}
          </button>
          <button
            type="button"
            disabled={disabled}
            aria-label={`Rechazar ${p.merchant}`}
            onClick={onReject}
            className="text-eb-text-tertiary hover:text-eb-red flex size-11 flex-none items-center justify-center pt-1.5"
          >
            <XIcon size={18} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          disabled={disabled}
          aria-haspopup="dialog"
          onClick={onPickAccount}
          className="flex min-h-11 max-w-full items-center gap-2 pb-1 text-left text-[14px]"
        >
          {account ? (
            <>
              <AccountThumb
                color={account.color}
                isCash={account.type === "cash"}
                chip={account.id % 2 === 0 ? "silver" : "gold"}
                size="sm"
              />
              <span className="text-eb-text-secondary truncate">
                {guess ? `Parece ${account.name}` : account.name}
              </span>
            </>
          ) : (
            <span className="text-eb-orange truncate">
              Elige la tarjeta
              {p.bank ? ` (${p.bank}${p.cardEnding ? ` ${p.cardEnding}` : ""})` : ""}
            </span>
          )}
          <UpDownIcon />
        </button>

        {p.possibleRepeat && (
          <p className="text-eb-orange pb-2.5 text-[13px]">
            Hay otro cargo igual. Márcalo solo si fueron dos compras.
          </p>
        )}
        {editing && (
          <AmountEditor
            total={p.amount}
            value={amount}
            onSave={onAmount}
            onClose={() => onEditAmount(false)}
          />
        )}
      </div>
    </div>
  );
}

export function ReviewView({
  proposals,
  accounts,
  incompleteCards,
}: {
  proposals: PendingProposal[];
  accounts: PickerMethod[];
  /** Tarjetas sin ultimos 4 digitos */
  incompleteCards: string[];
}) {
  const router = useRouter();
  const [edits, setEdits] = useState<Record<number, Edit>>({});
  // Solo lo que el usuario cambio; el resto usa la seleccion por defecto
  const [picked, setPicked] = useState<Record<number, boolean>>({});
  const [hidden, setHidden] = useState<Set<number>>(new Set());
  const [editingId, setEditingId] = useState<number | null>(null);
  const [accountFor, setAccountFor] = useState<PendingProposal | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [confirmReject, setConfirmReject] = useState(false);
  const [busy, setBusy] = useState(false);

  // La app se queda abierta en segundo plano: al volver trae lo de anoche
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [router]);

  const items = useMemo(
    () =>
      proposals
        .filter((p) => !hidden.has(p.id))
        .map((p) => {
          const edit = edits[p.id] ?? {};
          const account = accounts.find((a) => a.id === (edit.accountId ?? p.accountId)) ?? null;
          const amount = edit.amount ?? p.amount;
          const ready = account !== null && amount !== null;
          return { p, edit, account, amount, ready, selected: picked[p.id] ?? (ready && !p.possibleRepeat) };
        }),
    [proposals, hidden, edits, accounts, picked]
  );
  const days = useMemo(() => {
    const groups = new Map<string, typeof items>();
    for (const item of items) {
      groups.set(item.p.reviewDate, [...(groups.get(item.p.reviewDate) ?? []), item]);
    }
    return [...groups];
  }, [items]);

  const selected = items.filter((i) => i.selected);
  const total = selected.reduce((sum, i) => sum + (i.amount ?? 0), 0);
  const all = selected.length === items.length;

  function patch(id: number, next: Edit) {
    setEdits((e) => ({ ...e, [id]: { ...e[id], ...next } }));
  }

  function pickAccount(p: PendingProposal) {
    setAccountFor(p);
    setAccountOpen(true);
  }

  function setHiddenIds(ids: number[], hide: boolean) {
    setHidden((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (hide ? next.add(id) : next.delete(id)));
      return next;
    });
  }

  async function approve() {
    const missing = selected.find((i) => !i.ready);
    if (missing) {
      if (missing.account === null) pickAccount(missing.p);
      else setEditingId(missing.p.id);
      return;
    }
    setBusy(true);
    const res = await post<{ approved: number[]; failed: { id: number; error: string }[] }>({
      action: "approve",
      items: selected.map((i) => ({ id: i.p.id, amount: i.amount, accountId: i.account!.id })),
    });
    setBusy(false);
    if (!res) {
      showToast({ raised: true, message: "No se pudo confirmar. Revisa la lista antes de intentar otra vez." });
      router.refresh();
      return;
    }
    setHiddenIds(res.approved, true);
    setEditingId(null);
    const n = res.approved.length;
    showToast({
      raised: true,
      message:
        res.failed.length > 0
          ? `${n} de ${selected.length} agregados. ${res.failed[0].error}.`
          : n === 1
            ? "Gasto agregado"
            : `${n} gastos agregados`,
    });
    router.refresh();
  }

  async function reject(ids: number[]) {
    setConfirmReject(false);
    setHiddenIds(ids, true);
    const res = await post<{ ids: number[] }>({ action: "reject", ids });
    if (!res) {
      setHiddenIds(ids, false);
      showToast({ raised: true, message: "No se pudo rechazar" });
      return;
    }
    router.refresh();
    showToast({
      raised: true,
      message: ids.length === 1 ? "Gasto rechazado" : `${ids.length} gastos rechazados`,
      action: {
        label: "Deshacer",
        onClick: async () => {
          if (!(await post({ action: "restore", ids: res.ids }))) {
            showToast({ raised: true, message: "No se pudo deshacer" });
            return;
          }
          setHiddenIds(ids, false);
          router.refresh();
        },
      },
    });
  }

  const setup = incompleteCards.length > 0 && (
    <Link
      href="/cuentas"
      className="text-eb-text flex items-center gap-3 rounded-[18px] px-4 py-3.5"
      style={{ background: "var(--eb-group-solid)" }}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[15px] font-medium">Agrega los últimos 4 dígitos de tus tarjetas</span>
        <span className="text-eb-text-tertiary text-[13px]">
          Así cada cargo llega a la correcta. Faltan: {incompleteCards.join(", ")}
        </span>
      </span>
      <ChevronRightIcon size={14} strokeWidth={2.6} className="text-eb-chevron flex-none" aria-hidden="true" />
    </Link>
  );

  return (
    <div className="mx-auto flex max-w-[680px] flex-col gap-6 px-4 pt-4 pb-6 md:px-6 md:pt-10 md:pb-16">
      <header className="flex items-end justify-between gap-4 px-1">
        <div className="flex flex-col gap-1">
          <h1 className="eb-title">Por revisar</h1>
          <p className="text-eb-text-tertiary text-[14px]">
            {items.length > 0
              ? "Cargos de tu banco que no estaban en la app."
              : "Aquí aparecen los cargos de tu banco que no se registraron solos."}
          </p>
        </div>
        {items.length > 1 && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setPicked(Object.fromEntries(items.map((i) => [i.p.id, !all])))}
            className="eb-link min-h-11 flex-none text-[15px]"
          >
            {all ? "Quitar selección" : "Seleccionar todo"}
          </button>
        )}
      </header>

      {setup}

      {items.length === 0 ? (
        <EbCard size="list" className="flex flex-col items-center gap-2 px-6 py-12 text-center">
          <InboxIcon size={30} strokeWidth={1.6} className="text-eb-text-tertiary" aria-hidden="true" />
          <span className="text-[17px] font-semibold">Nada por revisar</span>
          <span className="text-eb-text-tertiary max-w-[36ch] text-[14px]">
            La revisión corre cada noche. Si falta algún cargo, te avisamos.
          </span>
        </EbCard>
      ) : (
        <>
          {days.map(([day, group]) => (
            <section key={day} className="flex flex-col gap-2">
              <GroupHeader className="px-4">{formatLongDay(day)}</GroupHeader>
              <EbCard
                as="div"
                size="list"
                className="flex flex-col overflow-hidden [&>.eb-row:last-child_.eb-row-body]:border-b-0"
              >
                {group.map((i) => (
                  <ProposalRow
                    key={i.p.id}
                    proposal={i.p}
                    edit={i.edit}
                    account={i.account}
                    selected={i.selected}
                    editing={editingId === i.p.id}
                    disabled={busy}
                    onToggle={() => setPicked((s) => ({ ...s, [i.p.id]: !i.selected }))}
                    onEditAmount={(open) => setEditingId(open ? i.p.id : null)}
                    onAmount={(amount) => {
                      patch(i.p.id, { amount });
                      setEditingId(null);
                    }}
                    onPickAccount={() => pickAccount(i.p)}
                    onReject={() => reject([i.p.id])}
                  />
                ))}
              </EbCard>
            </section>
          ))}

          <div className="sticky bottom-0 z-20 flex gap-2.5 md:bottom-6">
            <button
              type="button"
              disabled={busy || selected.length === 0}
              onClick={() => setConfirmReject(true)}
              className="text-eb-red h-[50px] flex-none rounded-[25px] px-5 text-[16px] font-semibold disabled:opacity-40"
              style={{ background: "var(--eb-group-solid)", boxShadow: "var(--eb-surface-shadow-sm)" }}
            >
              {all && items.length > 1 ? "Rechazar todos" : "Rechazar"}
            </button>
            <button
              type="button"
              disabled={busy || selected.length === 0}
              onClick={approve}
              className="eb-btn-primary h-[50px] min-w-0 flex-1 truncate rounded-[25px] px-4 text-[16px] disabled:opacity-60 disabled:saturate-50"
            >
              {busy
                ? "Agregando..."
                : selected.length === 0
                  ? "Elige cuáles agregar"
                  : `${all && items.length > 1 ? "Agregar todos" : `Agregar ${selected.length}`} · ${formatMoney(total)}`}
            </button>
          </div>
        </>
      )}

      <ActionSheet
        open={confirmReject}
        message="No se agregarán a tus gastos ni volverán a aparecer."
        actions={[
          {
            label: selected.length === 1 ? "Rechazar 1 gasto" : `Rechazar ${selected.length} gastos`,
            destructive: true,
            onSelect: () => reject(selected.map((i) => i.p.id)),
          },
        ]}
        onCancel={() => setConfirmReject(false)}
      />

      <EbSheet open={accountOpen} onClose={() => setAccountOpen(false)} title="¿Con qué pagaste?">
        {accountFor && (
          <p className="text-eb-text-tertiary px-1 text-[14px]">
            {accountFor.merchant}
            {accountFor.bank ? `. El aviso llegó de ${accountFor.bank}` : ""}
            {accountFor.cardEnding
              ? `, terminación ${accountFor.cardEnding}. La recordaremos para la próxima.`
              : "."}
          </p>
        )}
        {accounts.length > 0 ? (
          <GroupBox variant="mobile">
            {accounts.map((a) => (
              <PickerOption
                key={a.id}
                selected={
                  !!accountFor && (edits[accountFor.id]?.accountId ?? accountFor.accountId) === a.id
                }
                onSelect={() => {
                  if (accountFor) {
                    patch(accountFor.id, { accountId: a.id });
                  }
                  setAccountOpen(false);
                }}
                leading={
                  <AccountThumb
                    color={a.color}
                    isCash={a.type === "cash"}
                    chip={a.id % 2 === 0 ? "silver" : "gold"}
                    size="sm"
                  />
                }
                title={a.name}
              />
            ))}
          </GroupBox>
        ) : (
          <Link href="/cuentas" className="eb-link px-1 text-[16px]">
            Agrega tu primera tarjeta
          </Link>
        )}
      </EbSheet>
    </div>
  );
}
