"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { EbCard } from "@/components/ui/eb/card";
import { CategoryTile } from "@/components/ui/eb/category-tile";
import { GroupedList, ListRow } from "@/components/ui/eb/grouped-list";
import { IOSSwitch } from "@/components/ui/eb/form-kit";
import { Money } from "@/components/ui/eb/money";
import { showToast } from "@/components/ui/eb/toast";
import { useCategoryStyle } from "@/components/category-styles-provider";
import { initialOf } from "@/lib/dashboard-metrics";
import { formatDayMonth } from "@/lib/utils/dates";
import { formatMoney } from "@/lib/utils/money";
import { cn } from "@/lib/utils";
import type { SubscriptionsSummary } from "@/lib/services/merchants";

/**
 * Suscripciones confirmadas del mes. El interruptor decide si suman al
 * gasto del mes y al presupuesto; se guarda en la cuenta del usuario.
 */
export function SubscriptionsCard({
  summary,
  monthLabel,
  variant = "desktop",
  className,
}: {
  summary: SubscriptionsSummary;
  monthLabel: string;
  variant?: "desktop" | "mobile";
  className?: string;
}) {
  const router = useRouter();
  const resolveStyle = useCategoryStyle();
  const [counted, setCounted] = useState(summary.counted);
  const [saving, setSaving] = useState(false);
  const mobile = variant === "mobile";

  if (summary.items.length === 0) return null;

  async function toggle(next: boolean) {
    setCounted(next);
    setSaving(true);
    try {
      const res = await fetch("/api/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscriptionsInTotal: next }),
      });
      if (!res.ok) throw new Error();
      router.refresh();
    } catch {
      setCounted(!next);
      showToast({ message: "No se guardó el cambio. Inténtalo de nuevo." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <EbCard size={mobile ? "mobile" : "desktop"} className={cn("flex flex-col overflow-hidden", className)}>
      <header className={cn("flex items-start justify-between gap-4", mobile ? "px-5 pt-5 pb-2" : "px-6 pt-6 pb-2")}>
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="eb-card-title">Suscripciones</h2>
          <p className="text-eb-text-tertiary text-[13px]">
            {counted ? `Incluidas en lo gastado en ${monthLabel}` : `Aparte de lo gastado en ${monthLabel}`}
          </p>
        </div>
        <Money value={summary.monthTotal} className="eb-rounded flex-none text-[22px] font-bold tracking-[-0.02em]" />
      </header>

      <GroupedList>
        {summary.items.map((item) => {
          const style = resolveStyle(item.categoryName);
          const several = item.charges.length > 1;
          return (
            <ListRow
              key={item.ruleId}
              static
              density={mobile ? "mobile" : "desktop"}
              leading={<CategoryTile color={style.color} icon={style.icon} label={initialOf(item.name)} size={mobile ? 30 : 36} />}
              title={item.name}
              subtitle={
                several
                  ? `${item.charges.length} cargos este mes`
                  : item.monthTotal > 0
                    ? `Cobrada el ${formatDayMonth(item.lastDate)}`
                    : `Sin cargo este mes · última, ${formatDayMonth(item.lastDate)}`
              }
              trailing={
                <Money
                  value={item.monthTotal > 0 ? item.monthTotal : item.lastAmount}
                  sign={item.monthTotal > 0 ? "negative" : undefined}
                  className={cn("font-semibold", mobile ? "text-[16px]" : "text-[15px]", item.monthTotal === 0 && "text-eb-text-tertiary")}
                />
              }
            >
              {several && (
                // Dos planes o cargos del mismo servicio: cada uno por separado
                <span className="text-eb-text-tertiary mt-1 flex flex-col gap-0.5 text-[13px] tabular-nums">
                  {item.charges.map((charge) => (
                    <span key={charge.id} className="flex justify-between gap-3">
                      <span className="truncate">
                        {formatDayMonth(charge.date)} · {charge.accountName}
                      </span>
                      <span className="flex-none">−{formatMoney(charge.amount)}</span>
                    </span>
                  ))}
                </span>
              )}
            </ListRow>
          );
        })}
      </GroupedList>

      <div
        className={cn(
          "border-eb-separator mt-auto flex items-center justify-between gap-4 border-t",
          mobile ? "px-5 py-3" : "px-6 py-3.5"
        )}
      >
        <div className="flex min-w-0 flex-col gap-px">
          <span id="subscriptions-counted" className="text-[15px]">
            Contar en el gasto del mes
          </span>
          <span className="text-eb-text-tertiary text-[12px]">
            {counted ? "Suman al total y al presupuesto." : "No suman al total ni al presupuesto."}
          </span>
        </div>
        <IOSSwitch checked={counted} onChange={toggle} disabled={saving} labelledBy="subscriptions-counted" />
      </div>
    </EbCard>
  );
}
