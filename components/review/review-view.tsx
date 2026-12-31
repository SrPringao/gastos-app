"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon, ChevronRightIcon, CreditCardIcon, InboxIcon, XIcon } from "lucide-react";
import { EbCard } from "@/components/ui/eb/card";
import { GroupHeader } from "@/components/ui/eb/grouped-list";
import { AccountThumb } from "@/components/ui/eb/account-card";
import { ActionSheet } from "@/components/ui/eb/sheet";
import type { PickerMethod } from "@/components/ui/eb/form-kit";
import { CardEndingsSheet, type CardWithEndings } from "./card-endings-sheet";
import { MerchantSuggestions } from "./merchant-suggestions";
import { Segmented } from "@/components/ui/eb/form-kit";
import { ProposalEditor, type ProposalDraft } from "./proposal-editor";
import { showToast } from "@/components/ui/eb/toast";
import { findCategory } from "@/lib/category-catalog";
import { formatMoney } from "@/lib/utils/money";
import { formatDayMonth, formatLongDay } from "@/lib/utils/dates";
import { cn } from "@/lib/utils";
import type { PendingProposal } from "@/lib/services/expense-proposals";
import type { CategorySuggestion, SubscriptionSuggestion, UnifySuggestion } from "@/lib/services/merchants";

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

function ProposalRow({
  proposal: p,
  draft,
  account,
  categoryName,
  selected,
  disabled,
  onToggle,
  onOpen,
  onReject,
}: {
  proposal: PendingProposal;
  draft: ProposalDraft;
  account: PickerMethod | null;
  categoryName: string | null;
  selected: boolean;
  disabled: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onReject: () => void;
}) {
  const changed = p.amount !== null && draft.amount !== p.amount;
  const guess = p.accountMatch !== "exact" && draft.accountId === p.accountId;

  return (
    <div className="eb-row eb-row--static flex gap-0.5 pr-1.5 pl-1.5 md:pr-3 md:pl-3">
      <button
        type="button"
        role="checkbox"
        aria-checked={selected}
        aria-label={`Seleccionar ${draft.merchant}`}
        disabled={disabled}
        onClick={onToggle}
        className="flex w-11 flex-none items-center justify-center"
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

      <div className="eb-row-body border-eb-separator flex min-w-0 flex-1 items-center border-b">
        <button
          type="button"
          disabled={disabled}
          aria-haspopup="dialog"
          aria-label={`Editar ${draft.merchant}`}
          onClick={onOpen}
          className="text-eb-text flex min-h-[72px] min-w-0 flex-1 cursor-pointer items-center gap-3 py-2.5 text-left active:opacity-70"
        >
          {account && (
            <AccountThumb
              color={account.color}
              isCash={account.type === "cash"}
              chip={account.id % 2 === 0 ? "silver" : "gold"}
              size="sm"
            />
          )}
          <span className="flex min-w-0 flex-1 flex-col gap-px">
            <span className="flex items-baseline justify-between gap-3">
              <span className="truncate text-[16px] font-medium md:text-[15px]">{draft.merchant}</span>
              {draft.amount === null ? (
                <span className="text-eb-orange flex-none text-[15px] font-semibold">{p.foreignAmount}</span>
              ) : (
                <span className="flex-none text-[16px] font-semibold tabular-nums">
                  {formatMoney(draft.amount)}
                </span>
              )}
            </span>
            <span className="text-eb-text-tertiary flex items-baseline justify-between gap-3 text-[13px]">
              <span className={cn("truncate", !account && "text-eb-orange")}>
                {account
                  ? guess
                    ? `¿Es ${account.name}?${p.cardEnding ? ` (${p.cardEnding})` : ""}`
                    : account.name
                  : `Elige la tarjeta${p.bank ? ` (${p.bank}${p.cardEnding ? ` ${p.cardEnding}` : ""})` : ""}`}
              </span>
              <span className="flex-none tabular-nums">
                {draft.amount === null ? "Ponlo en pesos" : changed ? `de ${formatMoney(p.amount!)}` : ""}
              </span>
            </span>
            <span className="text-eb-text-tertiary truncate text-[13px]">
              {formatDayMonth(draft.date)}
              {p.time && draft.date === p.date ? `, ${p.time}` : ""}
              {categoryName ? ` · ${categoryName}` : ""}
            </span>
            {p.possibleRepeat && (
              <span className="text-eb-orange text-[13px]">Hay otro igual. Márcalo si fueron dos compras.</span>
            )}
          </span>
        </button>
        <button
          type="button"
          disabled={disabled}
          aria-label={`Rechazar ${draft.merchant}`}
          onClick={onReject}
          className="text-eb-text-tertiary hover:text-eb-red flex size-11 flex-none items-center justify-center"
        >
          <XIcon size={18} strokeWidth={2.2} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export function ReviewView({
  proposals,
  accounts,
  categories,
  cards,
  suggestions,
}: {
  proposals: PendingProposal[];
  /** Categorias por crear y suscripciones por confirmar (revision de comercios) */
  suggestions: {
    categories: CategorySuggestion[];
    subscriptions: SubscriptionSuggestion[];
    unify: UnifySuggestion[];
  };
  accounts: PickerMethod[];
  categories: { id: number; name: string }[];
  /** Tarjetas (sin efectivo) con sus terminaciones guardadas */
  cards: CardWithEndings[];
}) {
  const router = useRouter();
  const [edits, setEdits] = useState<Record<number, ProposalDraft>>({});
  // Solo lo que el usuario cambio; el resto usa la seleccion por defecto
  const [picked, setPicked] = useState<Record<number, boolean>>({});
  const [hidden, setHidden] = useState<Set<number>>(new Set());
  // `n` cambia en cada apertura para que la hoja empiece con los datos guardados
  const [editor, setEditor] = useState<{ id: number; n: number; open: boolean } | null>(null);
  const [cardsOpen, setCardsOpen] = useState(false);
  const [confirmReject, setConfirmReject] = useState(false);
  // Gastos del banco, categorias y suscripciones van en pestanas separadas
  const categoryCount = suggestions.categories.length + suggestions.unify.length;
  const subscriptionCount = suggestions.subscriptions.length;
  const [tab, setTab] = useState<"expenses" | "categories" | "subscriptions">(() =>
    proposals.length > 0 ? "expenses" : categoryCount > 0 ? "categories" : subscriptionCount > 0 ? "subscriptions" : "expenses"
  );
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
          const draft = edits[p.id] ?? {
            merchant: p.merchant,
            amount: p.amount,
            accountId: p.accountId,
            category: p.category,
            date: p.date,
          };
          const account = accounts.find((a) => a.id === draft.accountId) ?? null;
          const ready = account !== null && draft.amount !== null;
          return { p, draft, account, ready, selected: picked[p.id] ?? (ready && !p.possibleRepeat) };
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
  const total = selected.reduce((sum, i) => sum + (i.draft.amount ?? 0), 0);
  const all = selected.length === items.length;

  const editing = items.find((i) => i.p.id === editor?.id);

  function openEditor(id: number) {
    setEditor((e) => ({ id, n: (e?.n ?? 0) + 1, open: true }));
  }
  function closeEditor() {
    setEditor((e) => e && { ...e, open: false });
  }

  function setHiddenIds(ids: number[], hide: boolean) {
    setHidden((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (hide ? next.add(id) : next.delete(id)));
      return next;
    });
  }

  function approveSelected() {
    const missing = selected.find((i) => !i.ready);
    if (missing) openEditor(missing.p.id);
    else approve(selected.map((i) => ({ id: i.p.id, draft: i.draft })));
  }

  async function approve(list: { id: number; draft: ProposalDraft }[]) {
    setBusy(true);
    const res = await post<{ approved: number[]; failed: { id: number; error: string }[] }>({
      action: "approve",
      items: list.map(({ id, draft }) => ({ id, ...draft })),
    });
    setBusy(false);
    if (!res) {
      showToast({ raised: true, message: "No se pudo confirmar. Revisa la lista antes de intentar otra vez." });
      router.refresh();
      return;
    }
    setHiddenIds(res.approved, true);
    const n = res.approved.length;
    showToast({
      raised: true,
      message:
        res.failed.length > 0
          ? `${n} de ${list.length} agregados. ${res.failed[0].error}.`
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

  const missingEndings = cards.filter((c) => c.cardEndings.length === 0).length;
  const setup = missingEndings > 0 && (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={() => setCardsOpen(true)}
      className="text-eb-text flex w-full items-center gap-3 rounded-[18px] px-4 py-3.5 text-left active:opacity-80"
      style={{ background: "var(--eb-group-solid)" }}
    >
      <CreditCardIcon size={22} strokeWidth={1.8} className="text-eb-link flex-none" aria-hidden="true" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[15px] font-medium">Reconocer mis tarjetas</span>
        <span className="text-eb-text-tertiary text-[13px]">
          {missingEndings === 1 ? "Falta 1" : `Faltan ${missingEndings}`}. Pon sus últimos 4 dígitos o deja
          que los aprendamos cuando apruebes gastos.
        </span>
      </span>
      <ChevronRightIcon size={14} strokeWidth={2.6} className="text-eb-chevron flex-none" aria-hidden="true" />
    </button>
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
        {tab === "expenses" && items.length > 1 && (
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

      {categoryCount + subscriptionCount > 0 && (
        <Segmented
          ariaLabel="Qué revisar"
          value={tab}
          onChange={setTab}
          options={[
            { value: "expenses", label: items.length ? `Gastos · ${items.length}` : "Gastos" },
            { value: "categories", label: categoryCount ? `Categorías · ${categoryCount}` : "Categorías" },
            { value: "subscriptions", label: subscriptionCount ? `Suscripciones · ${subscriptionCount}` : "Suscripciones" },
          ]}
        />
      )}

      {tab === "expenses" && setup}

      {tab !== "expenses" ? (
        <MerchantSuggestions
          only={tab}
          categories={suggestions.categories}
          subscriptions={suggestions.subscriptions}
          unify={suggestions.unify}
        />
      ) : items.length === 0 ? (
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
                    draft={i.draft}
                    account={i.account}
                    categoryName={
                      i.draft.category && !findCategory(categories, i.draft.category)
                        ? `+ ${i.draft.category}`
                        : i.draft.category
                    }
                    selected={i.selected}
                    disabled={busy}
                    onToggle={() => setPicked((s) => ({ ...s, [i.p.id]: !i.selected }))}
                    onOpen={() => openEditor(i.p.id)}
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
              onClick={approveSelected}
              className="eb-btn-primary h-[50px] min-w-0 flex-1 truncate rounded-[25px] px-4 text-[16px] disabled:opacity-60 disabled:saturate-50"
            >
              {busy
                ? "Agregando..."
                : selected.length === 0
                  ? "Elige cuáles agregar"
                  : all && items.length > 1
                    ? "Agregar todos"
                    : `Agregar ${selected.length} · ${formatMoney(total)}`}
            </button>
          </div>
        </>
      )}

      <CardEndingsSheet open={cardsOpen} onClose={() => setCardsOpen(false)} cards={cards} />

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

      {editor && editing && (
        <ProposalEditor
          key={`${editor.id}-${editor.n}`}
          proposal={editing.p}
          initial={editing.draft}
          open={editor.open}
          accounts={accounts}
          categories={categories}
          onClose={closeEditor}
          onDone={(draft, add) => {
            setEdits((e) => {
              const next = { ...e, [editor.id]: draft };
              // La misma terminacion es la misma tarjeta: no se pregunta otra vez
              const { cardEnding, accountId } = editing.p;
              if (cardEnding && draft.accountId !== null && draft.accountId !== accountId) {
                for (const i of items) {
                  const asks = i.p.accountMatch !== "exact" && i.draft.accountId === i.p.accountId;
                  if (i.p.id !== editor.id && i.p.cardEnding === cardEnding && asks) {
                    next[i.p.id] = { ...i.draft, accountId: draft.accountId };
                  }
                }
              }
              return next;
            });
            closeEditor();
            if (add) approve([{ id: editor.id, draft }]);
          }}
          onReject={() => {
            closeEditor();
            reject([editor.id]);
          }}
        />
      )}
    </div>
  );
}
