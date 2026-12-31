"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { EbCard } from "@/components/ui/eb/card";
import { GroupHeader } from "@/components/ui/eb/grouped-list";
import { CategoryTile } from "@/components/ui/eb/category-tile";
import { showToast } from "@/components/ui/eb/toast";
import { getCategoryStyle } from "@/lib/category-style";
import { initialOf } from "@/lib/dashboard-metrics";
import { formatMoney } from "@/lib/utils/money";
import { formatDayMonth } from "@/lib/utils/dates";
import type {
  CategorySuggestion,
  SubscriptionSuggestion,
} from "@/lib/services/merchants";

type Action =
  | { action: "create-category"; name: string }
  | { action: "dismiss-category"; name: string }
  | { action: "subscription"; ruleId: number; value: "yes" | "no" };

function list(names: string[]) {
  const shown = names.slice(0, 3).join(", ");
  return names.length > 3 ? `${shown} y ${names.length - 3} más` : shown;
}

/**
 * Lo que la revision de comercios no decide sola: categorias por crear y
 * suscripciones por confirmar. Cada decision vale para el comercio completo.
 */
export function MerchantSuggestions({
  categories,
  subscriptions,
}: {
  categories: CategorySuggestion[];
  subscriptions: SubscriptionSuggestion[];
}) {
  const router = useRouter();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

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

  const visibleCategories = categories.filter(
    (c) => !hidden.has(`c-${c.name}`),
  );
  const visibleSubscriptions = subscriptions.filter(
    (s) => !hidden.has(`s-${s.ruleId}`),
  );
  if (visibleCategories.length + visibleSubscriptions.length === 0) return null;

  const button =
    "min-h-11 flex-none rounded-[10px] px-2.5 text-[15px] disabled:opacity-40";
  // En movil los botones van debajo del texto; en escritorio, a la derecha
  const row =
    "border-eb-separator flex items-start gap-3 border-b py-2.5 pr-2 pl-4 last:border-b-0 md:items-center";
  const body =
    "flex min-w-0 flex-1 flex-col md:flex-row md:items-center md:gap-3";
  const actions = "-ml-2.5 flex flex-none items-center md:ml-0";

  return (
    <section className="flex flex-col gap-2">
      <GroupHeader className="px-4">Sugerencias</GroupHeader>
      <EbCard as="div" size="list" className="flex flex-col overflow-hidden">
        {visibleCategories.map((c) => {
          const style = getCategoryStyle(c.name);
          return (
            <div key={c.name} className={row}>
              <CategoryTile
                color={style.color}
                icon={style.icon}
                label={initialOf(c.name)}
                size={36}
              />
              <div className={body}>
                <div className="flex min-w-0 flex-1 flex-col gap-px">
                  <span className="text-[16px] font-medium md:text-[15px]">
                    Crear la categoría {c.name}
                  </span>
                  <span className="text-eb-text-tertiary text-[13px] leading-[1.35]">
                    {list(c.merchants)} ·{" "}
                    {c.expenses === 1 ? "1 gasto" : `${c.expenses} gastos`}
                  </span>
                </div>
                <div className={actions}>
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
                    className={`text-eb-text-tertiary ${button}`}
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
                    className={`eb-link font-semibold ${button}`}
                  >
                    Crear
                  </button>
                </div>
              </div>
            </div>
          );
        })}
        {visibleSubscriptions.map((s) => (
          <div key={s.ruleId} className={row}>
            <CategoryTile
              color={getCategoryStyle("Suscripciones").color}
              icon={getCategoryStyle("Suscripciones").icon}
              label={initialOf(s.name)}
              size={36}
            />
            <div className={body}>
              <div className="flex min-w-0 flex-1 flex-col gap-px">
                <span className="text-[16px] font-medium md:text-[15px]">
                  ¿{s.name} es una suscripción?
                </span>
                <span className="text-eb-text-tertiary text-[13px] leading-[1.35]">
                  {formatMoney(s.lastAmount)} ·{" "}
                  {s.charges === 1 ? "1 cargo" : `${s.charges} cargos`}, el
                  último el {formatDayMonth(s.lastDate)}
                </span>
              </div>
              <div className={actions}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    run(
                      `s-${s.ruleId}`,
                      { action: "subscription", ruleId: s.ruleId, value: "no" },
                      "Listo, no es suscripción",
                    )
                  }
                  className={`text-eb-text-tertiary ${button}`}
                >
                  No
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    run(
                      `s-${s.ruleId}`,
                      {
                        action: "subscription",
                        ruleId: s.ruleId,
                        value: "yes",
                      },
                      `${s.name} quedó como suscripción`,
                    )
                  }
                  className={`eb-link font-semibold ${button}`}
                >
                  Sí
                </button>
              </div>
            </div>
          </div>
        ))}
      </EbCard>
      <p className="text-eb-text-tertiary px-4 text-[13px] leading-[1.4]">
        Lo que decidas se aplica a todos los gastos de ese comercio, también a
        los que lleguen después.
      </p>
    </section>
  );
}
