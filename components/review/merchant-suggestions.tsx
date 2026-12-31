"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { EbCard } from "@/components/ui/eb/card";
import { GroupHeader } from "@/components/ui/eb/grouped-list";
import { CategoryTile } from "@/components/ui/eb/category-tile";
import { FormSection, GroupBox } from "@/components/ui/eb/form-kit";
import { EbSheet } from "@/components/ui/eb/sheet";
import { showToast } from "@/components/ui/eb/toast";
import { useCategoryStyle } from "@/components/category-styles-provider";
import { initialOf } from "@/lib/dashboard-metrics";
import { formatMoney } from "@/lib/utils/money";
import { formatDayMonth } from "@/lib/utils/dates";
import { cn } from "@/lib/utils";
import { CheckIcon } from "lucide-react";
import type {
  CategorySuggestion,
  MoveExpense,
  SubscriptionSuggestion,
  UnifySuggestion,
} from "@/lib/services/merchants";

type Action =
  | { action: "create-category"; name: string }
  | { action: "dismiss-category"; name: string }
  | { action: "subscription"; ruleIds: number[]; value: "yes" | "no" }
  | { action: "unify"; key: string; categoryId: number }
  | { action: "allow-mixed"; key: string }
  | {
      action: "unify-selected";
      key: string;
      categoryId: number;
      expenseIds: number[];
    };

const BUTTON =
  "min-h-11 flex-none rounded-[10px] px-2.5 text-[15px] disabled:opacity-40";
// En movil los botones van debajo del texto; en escritorio, a la derecha
const ROW =
  "border-eb-separator flex items-start gap-3 border-b py-2.5 pr-2 pl-4 last:border-b-0 md:items-center";
const BODY =
  "flex min-w-0 flex-1 flex-col md:flex-row md:items-center md:gap-3";
const ACTIONS = "-ml-2.5 flex flex-none items-center md:ml-0";

function list(names: string[]) {
  const shown = names.slice(0, 3).join(", ");
  return names.length > 3 ? `${shown} y ${names.length - 3} más` : shown;
}

/** Por que se propone esa categoria, en palabras */
function unifyReason(u: UnifySuggestion) {
  const n =
    u.mismatched === 1 ? "1 gasto sigue" : `${u.mismatched} gastos siguen`;
  return u.reason === "decision"
    ? `Elegiste ${u.categoryName} para ${u.name}, pero ${n} en ${list(u.otherCategories)}`
    : `${u.total - u.mismatched} de ${u.total} gastos de ${u.name} están en ${u.categoryName}; ${n} en ${list(u.otherCategories)}`;
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/** "15 dic 2026" */
function fullDate(ymd: string) {
  return `${formatDayMonth(ymd)} ${ymd.slice(0, 4)}`;
}

function subscriptionSummary(s: SubscriptionSuggestion) {
  const typical = formatMoney(
    median(s.items.map((i) => i.amount)) || s.lastAmount,
  );
  const pattern = s.monthly
    ? `Cada mes · ${typical}`
    : `${s.charges} cargos sin patrón mensual`;
  return `${pattern} · último el ${formatDayMonth(s.lastDate)}`;
}

/** Hoja con todos los cargos que la revision tomo en cuenta para sugerir la suscripcion */
function SubscriptionDetail({
  suggestion: s,
  open,
  busy,
  onClose,
  onDecide,
}: {
  suggestion: SubscriptionSuggestion | null;
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onDecide: (value: "yes" | "no") => void;
}) {
  if (!s) return null;
  const typical = median(s.items.map((i) => i.amount));
  const oldest = s.items[s.items.length - 1]?.date;
  // Un monto muy distinto al tipico es senal de que no es el mismo cobro
  const differs = (amount: number) =>
    typical > 0 && Math.abs(amount - typical) > typical * 0.15;

  return (
    <EbSheet open={open} onClose={onClose} title={s.name}>
      <p className="text-eb-text-tertiary px-4 text-[14px] leading-[1.4]">
        {s.monthly
          ? "Se cobró una vez por mes con un monto parecido. Revisa los cargos y confirma si es una suscripción."
          : "La IA cree que es un servicio de cobro periódico, pero los cargos todavía no siguen un patrón mensual."}
      </p>

      <GroupBox variant="mobile">
        {[
          ["Frecuencia", s.monthly ? "Cada mes" : "Sin patrón mensual"],
          ["Monto típico", formatMoney(typical || s.lastAmount)],
          ["Cargos", String(s.charges)],
          ...(oldest ? [["Desde", fullDate(oldest)]] : []),
        ].map(([label, value]) => (
          <div
            key={label}
            className="flex min-h-12 items-center justify-between gap-3 px-4"
          >
            <span className="text-[16px]">{label}</span>
            <span className="text-eb-text-secondary text-[16px] tabular-nums">
              {value}
            </span>
          </div>
        ))}
      </GroupBox>

      <FormSection
        title="Cargos"
        variant="mobile"
        footer={
          s.charges > s.items.length
            ? `Se muestran los ${s.items.length} más recientes.`
            : undefined
        }
      >
        <GroupBox variant="mobile">
          {s.items.map((charge) => (
            <div
              key={charge.id}
              className="flex min-h-[60px] items-center justify-between gap-3 px-4 py-2"
            >
              <div className="flex min-w-0 flex-col gap-px">
                <span className="text-[16px]">{fullDate(charge.date)}</span>
                <span className="text-eb-text-tertiary truncate text-[13px]">
                  {charge.accountName}
                  {charge.description ? ` · ${charge.description}` : ""}
                </span>
              </div>
              <div className="flex flex-none flex-col items-end gap-px">
                <span className="text-[16px] font-semibold tabular-nums">
                  −{formatMoney(charge.amount)}
                </span>
                {differs(charge.amount) && (
                  <span className="text-eb-orange text-[12px]">
                    Monto distinto
                  </span>
                )}
              </div>
            </div>
          ))}
        </GroupBox>
      </FormSection>

      <div className="flex flex-col gap-1">
        <button
          type="button"
          disabled={busy}
          onClick={() => onDecide("yes")}
          className="eb-btn-primary h-[50px] rounded-[25px] px-5 text-[16px] disabled:opacity-60"
        >
          Sí, es suscripción
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onDecide("no")}
          className="eb-link min-h-11 text-[16px] disabled:opacity-40"
        >
          No es suscripción
        </button>
        <p className="text-eb-text-tertiary px-4 pt-1 text-center text-[13px] leading-[1.4]">
          Se aplica a estos cargos y a los que lleguen después de {s.name}.
        </p>
      </div>
    </EbSheet>
  );
}

type MoveTarget =
  | { kind: "unify"; suggestion: UnifySuggestion }
  | { kind: "create"; suggestion: CategorySuggestion };

/**
 * Hoja con los gastos que una sugerencia moveria, agrupados por la categoria
 * en la que estan hoy. En "Pasar todo" se pueden desmarcar los que deben
 * quedarse donde estan.
 */
function MoveDetail({
  target,
  open,
  busy,
  onClose,
  onAccept,
  onDecline,
}: {
  target: MoveTarget | null;
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onAccept: (expenseIds: number[]) => void;
  onDecline: () => void;
}) {
  const [unchecked, setUnchecked] = useState<Set<number>>(new Set());
  if (!target) return null;
  const unify = target.kind === "unify";
  const items = target.suggestion.items;
  const destination = unify
    ? target.suggestion.categoryName
    : target.suggestion.name;
  const selected = items.filter((i) => !unchecked.has(i.id));

  const groups = new Map<string, MoveExpense[]>();
  for (const item of items) {
    const label = item.categoryName ?? "Sin categoría";
    groups.set(label, [...(groups.get(label) ?? []), item]);
  }

  function toggle(id: number) {
    setUnchecked((u) => {
      const next = new Set(u);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <EbSheet
      open={open}
      onClose={onClose}
      title={unify ? target.suggestion.name : `Crear ${destination}`}
    >
      <p className="text-eb-text-tertiary px-4 text-[14px] leading-[1.4]">
        {unify
          ? `${unifyReason(target.suggestion)}. Estos pasarían a ${destination}; desmarca los que quieras dejar donde están.`
          : `Se crea la categoría ${destination} y estos gastos de ${list(target.suggestion.merchants)} pasan a ella.`}
      </p>

      {[...groups.entries()].map(([from, group]) => (
        <FormSection
          key={from}
          variant="mobile"
          title={
            from === destination
              ? `Ya en ${destination}`
              : `De ${from} a ${destination}`
          }
        >
          <GroupBox variant="mobile">
            {group.map((item) => {
              const checked = !unchecked.has(item.id);
              const row = (
                <>
                  {unify && (
                    <span
                      aria-hidden="true"
                      className={cn(
                        "flex size-[22px] flex-none items-center justify-center rounded-full",
                        !checked && "border-2 border-[var(--eb-chevron)]",
                      )}
                      style={
                        checked ? { background: "var(--eb-accent)" } : undefined
                      }
                    >
                      {checked && (
                        <CheckIcon size={14} strokeWidth={3.2} color="#fff" />
                      )}
                    </span>
                  )}
                  <span className="flex min-w-0 flex-1 flex-col gap-px">
                    <span className="truncate text-[16px]">
                      {item.description || "Sin descripción"}
                    </span>
                    <span className="text-eb-text-tertiary truncate text-[13px]">
                      {fullDate(item.date)} · {item.accountName}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "flex-none text-[16px] font-semibold tabular-nums",
                      !checked && "text-eb-text-tertiary",
                    )}
                  >
                    −{formatMoney(item.amount)}
                  </span>
                </>
              );
              return unify ? (
                <button
                  key={item.id}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() => toggle(item.id)}
                  className="text-eb-text flex min-h-[60px] w-full items-center gap-3 px-4 py-2 text-left"
                >
                  {row}
                </button>
              ) : (
                <div
                  key={item.id}
                  className="flex min-h-[60px] items-center gap-3 px-4 py-2"
                >
                  {row}
                </div>
              );
            })}
          </GroupBox>
        </FormSection>
      ))}

      <div className="flex flex-col gap-1">
        <button
          type="button"
          disabled={busy || (unify && selected.length === 0)}
          onClick={() => onAccept(selected.map((i) => i.id))}
          className="eb-btn-primary h-[50px] rounded-[25px] px-5 text-[16px] disabled:opacity-60"
        >
          {unify
            ? `Pasar ${selected.length === 1 ? "1 gasto" : `${selected.length} gastos`} a ${destination}`
            : `Crear ${destination} y pasar ${items.length === 1 ? "1 gasto" : `${items.length} gastos`}`}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onDecline}
          className="eb-link min-h-11 text-[16px] disabled:opacity-40"
        >
          {unify ? "Dejar todo así" : "Ahora no"}
        </button>
        <p className="text-eb-text-tertiary px-4 pt-1 text-center text-[13px] leading-[1.4]">
          {unify
            ? "Los que desmarques se quedan en su categoría, y ese comercio la conserva para los gastos que lleguen después."
            : "Con «Ahora no» todo se queda igual y los gastos nuevos siguen entrando en la categoría que ya usabas."}
        </p>
      </div>
    </EbSheet>
  );
}

/**
 * Lo que la revision de comercios no decide sola: categorias por crear y
 * suscripciones por confirmar. Cada decision vale para el comercio completo.
 */
export function MerchantSuggestions({
  categories,
  subscriptions,
  unify,
  only,
}: {
  /** Pestana de Por revisar: solo categorias (crear y unificar) o solo suscripciones */
  only?: "categories" | "subscriptions";
  categories: CategorySuggestion[];
  subscriptions: SubscriptionSuggestion[];
  /** Marcas con gastos en varias categorias */
  unify: UnifySuggestion[];
}) {
  const router = useRouter();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  // La sugerencia abierta se conserva al cerrar para que la hoja no se vacie durante la salida
  const [detail, setDetail] = useState<{
    suggestion: SubscriptionSuggestion;
    open: boolean;
  } | null>(null);
  const [move, setMove] = useState<{
    target: MoveTarget;
    open: boolean;
    n: number;
  } | null>(null);
  const closeMove = () => setMove((m) => (m ? { ...m, open: false } : m));

  async function run(id: string, body: Action, done: string) {
    setBusy(true);
    setHidden((h) => new Set(h).add(id));
    try {
      const res = await fetch("/api/merchant-suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error();
      showToast({ raised: true, message: done });
      router.refresh();
    } catch {
      setHidden((h) => {
        const next = new Set(h);
        next.delete(id);
        return next;
      });
      showToast({
        raised: true,
        message: "No se pudo guardar. Inténtalo de nuevo.",
      });
    } finally {
      setBusy(false);
    }
  }

  function decide(s: SubscriptionSuggestion, value: "yes" | "no") {
    setDetail((d) => (d ? { ...d, open: false } : d));
    run(
      `s-${s.ruleIds.join("-")}`,
      { action: "subscription", ruleIds: s.ruleIds, value },
      value === "yes"
        ? `${s.name} quedó como suscripción`
        : "Listo, no es suscripción",
    );
  }

  const showCategories = only !== "subscriptions";
  const showSubscriptions = only !== "categories";
  const visibleCategories = showCategories
    ? categories.filter((c) => !hidden.has(`c-${c.name}`))
    : [];
  const visibleSubscriptions = showSubscriptions
    ? subscriptions.filter((s) => !hidden.has(`s-${s.ruleIds.join("-")}`))
    : [];
  const visibleUnify = showCategories
    ? unify.filter((u) => !hidden.has(`u-${u.key}`))
    : [];
  const empty =
    visibleCategories.length +
      visibleSubscriptions.length +
      visibleUnify.length ===
    0;
  const getCategoryStyle = useCategoryStyle();
  const subscriptionStyle = getCategoryStyle("Suscripciones");

  return (
    <>
      {empty && only && (
        <EbCard
          size="list"
          className="flex flex-col items-center gap-2 px-6 py-12 text-center"
        >
          <span className="text-[17px] font-semibold">Todo en orden</span>
          <span className="text-eb-text-tertiary max-w-[36ch] text-[14px]">
            {only === "categories"
              ? "No hay categorías por crear ni comercios repartidos en varias."
              : "No hay suscripciones por confirmar."}
          </span>
        </EbCard>
      )}

      {!empty && (
        <section className="flex flex-col gap-2">
          {!only && <GroupHeader className="px-4">Sugerencias</GroupHeader>}
          <EbCard
            as="div"
            size="list"
            className="flex flex-col overflow-hidden"
          >
            {visibleCategories.map((c) => {
              const style = getCategoryStyle(c.name);
              return (
                <div key={c.name} className={ROW}>
                  <CategoryTile
                    color={style.color}
                    icon={style.icon}
                    label={initialOf(c.name)}
                    size={36}
                  />
                  <div className={BODY}>
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      onClick={() =>
                        setMove((m) => ({
                          target: { kind: "create", suggestion: c },
                          open: true,
                          n: (m?.n ?? 0) + 1,
                        }))
                      }
                      className="flex min-w-0 flex-1 flex-col gap-px text-left active:opacity-70"
                    >
                      <span className="text-[16px] font-medium md:text-[15px]">
                        Crear la categoría {c.name}
                      </span>
                      <span className="text-eb-text-tertiary text-[13px] leading-[1.35]">
                        {list(c.merchants)} ·{" "}
                        {c.expenses === 1 ? "1 gasto" : `${c.expenses} gastos`}
                      </span>
                      <span className="eb-link text-[13px]">
                        Ver qué gastos pasan
                      </span>
                    </button>
                    <div className={ACTIONS}>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          run(
                            `c-${c.name}`,
                            { action: "dismiss-category", name: c.name },
                            "Sugerencia descartada",
                          )
                        }
                        className={cn("text-eb-text-tertiary", BUTTON)}
                      >
                        Ahora no
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          run(
                            `c-${c.name}`,
                            { action: "create-category", name: c.name },
                            `${c.name} creada y asignada`,
                          )
                        }
                        className={cn("eb-link font-semibold", BUTTON)}
                      >
                        Crear
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
            {visibleUnify.map((u) => {
              const style = getCategoryStyle(u.categoryName);
              return (
                <div key={u.key} className={ROW}>
                  <CategoryTile
                    color={style.color}
                    icon={style.icon}
                    label={initialOf(u.categoryName)}
                    size={36}
                  />
                  <div className={BODY}>
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      onClick={() =>
                        setMove((m) => ({
                          target: { kind: "unify", suggestion: u },
                          open: true,
                          n: (m?.n ?? 0) + 1,
                        }))
                      }
                      className="flex min-w-0 flex-1 flex-col gap-px text-left active:opacity-70"
                    >
                      <span className="text-[16px] font-medium md:text-[15px]">
                        Pasar todo {u.name} a {u.categoryName}
                      </span>
                      <span className="text-eb-text-tertiary text-[13px] leading-[1.35]">
                        {unifyReason(u)}
                      </span>
                      <span className="eb-link text-[13px]">Ver cuáles</span>
                    </button>
                    <div className={ACTIONS}>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          run(
                            `u-${u.key}`,
                            { action: "allow-mixed", key: u.key },
                            `${u.name} se queda como está`,
                          )
                        }
                        className={cn("text-eb-text-tertiary", BUTTON)}
                      >
                        Dejar así
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          run(
                            `u-${u.key}`,
                            {
                              action: "unify",
                              key: u.key,
                              categoryId: u.categoryId,
                            },
                            `Todo ${u.name} quedó en ${u.categoryName}`,
                          )
                        }
                        className={cn("eb-link font-semibold", BUTTON)}
                      >
                        Pasar
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
            {visibleSubscriptions.map((s) => (
              <div key={s.ruleIds.join("-")} className={ROW}>
                <CategoryTile
                  color={subscriptionStyle.color}
                  icon={subscriptionStyle.icon}
                  label={initialOf(s.name)}
                  size={36}
                />
                <div className={BODY}>
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    onClick={() => setDetail({ suggestion: s, open: true })}
                    className="flex min-w-0 flex-1 flex-col gap-px text-left active:opacity-70"
                  >
                    <span className="text-[16px] font-medium md:text-[15px]">
                      ¿{s.name} es una suscripción?
                    </span>
                    <span className="text-eb-text-tertiary text-[13px] leading-[1.35]">
                      {subscriptionSummary(s)}
                    </span>
                    <span className="eb-link text-[13px]">
                      Ver los {s.charges} cargos
                    </span>
                  </button>
                  <div className={ACTIONS}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => decide(s, "no")}
                      className={cn("text-eb-text-tertiary", BUTTON)}
                    >
                      No
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => decide(s, "yes")}
                      className={cn("eb-link font-semibold", BUTTON)}
                    >
                      Sí
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </EbCard>
          <p className="text-eb-text-tertiary px-4 text-[13px] leading-[1.4]">
            {only === "subscriptions"
              ? "Lo que decidas se aplica a todos los cargos de ese servicio, también a los que lleguen después."
              : "Al crear una categoría, todos los gastos de esos comercios pasan a ella, también los que ya tenían otra. Con «Ahora no» siguen entrando en la categoría que ya usabas."}
          </p>
        </section>
      )}

      <MoveDetail
        key={move?.n ?? 0}
        target={move?.target ?? null}
        open={!!move?.open}
        busy={busy}
        onClose={closeMove}
        onAccept={(expenseIds) => {
          if (!move) return;
          closeMove();
          const t = move.target;
          if (t.kind === "create") {
            run(
              `c-${t.suggestion.name}`,
              { action: "create-category", name: t.suggestion.name },
              `${t.suggestion.name} creada y asignada`,
            );
          } else {
            const u = t.suggestion;
            run(
              `u-${u.key}`,
              {
                action: "unify-selected",
                key: u.key,
                categoryId: u.categoryId,
                expenseIds,
              },
              `${expenseIds.length === 1 ? "1 gasto pasó" : `${expenseIds.length} gastos pasaron`} a ${u.categoryName}`,
            );
          }
        }}
        onDecline={() => {
          if (!move) return;
          closeMove();
          const t = move.target;
          if (t.kind === "create") {
            run(
              `c-${t.suggestion.name}`,
              { action: "dismiss-category", name: t.suggestion.name },
              "Sugerencia descartada",
            );
          } else {
            run(
              `u-${t.suggestion.key}`,
              { action: "allow-mixed", key: t.suggestion.key },
              `${t.suggestion.name} se queda como está`,
            );
          }
        }}
      />

      <SubscriptionDetail
        suggestion={detail?.suggestion ?? null}
        open={!!detail?.open}
        busy={busy}
        onClose={() => setDetail((d) => (d ? { ...d, open: false } : d))}
        onDecide={(value) => detail && decide(detail.suggestion, value)}
      />
    </>
  );
}
