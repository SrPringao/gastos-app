"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FormSection, GroupBox, SwitchRow } from "@/components/ui/eb/form-kit";
import { showToast } from "@/components/ui/eb/toast";
import type { NotificationPreferences } from "@/lib/notification-preferences";

type Key = keyof NotificationPreferences;
type Option = { key: Key; label: string; subtitle?: string };

const EXPENSES: Option[] = [
  { key: "dailySummary", label: "Resumen diario", subtitle: "El total de tus gastos, a las 22 h" },
  { key: "daytimeReview", label: "Gastos nuevos durante el día", subtitle: "Cuando la IA detecta un movimiento" },
  { key: "closingReview", label: "Revisión nocturna", subtitle: "Al cierre del día" },
  { key: "pendingReviews", label: "Gastos por aprobar", subtitle: "A las 9 y 19 h" },
];

const CARDS: Option = { key: "cardPayments", label: "Fechas de pago" };
const CARD_DAYS: Option[] = [
  { key: "threeDays", label: "Tres días antes" },
  { key: "tomorrow", label: "Un día antes" },
  { key: "today", label: "El día del pago" },
];

const ADMIN: Option[] = [{ key: "announcements", label: "Avisos de administración" }];

export function NotificationPreference({ initial }: { initial: NotificationPreferences }) {
  const router = useRouter();
  const [prefs, setPrefs] = useState(initial);
  // La API recibe el objeto completo: los cambios se guardan en fila, cada uno
  // sobre lo ultimo confirmado, para que dos toques seguidos no se pisen.
  const saved = useRef(initial);
  const queue = useRef(Promise.resolve());

  async function save(key: Key, value: boolean) {
    const next = { ...saved.current, [key]: value };
    try {
      const response = await fetch("/api/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notifications: next }),
      });
      if (!response.ok) throw new Error();
      saved.current = next;
      router.refresh();
    } catch {
      setPrefs((current) => ({ ...current, [key]: saved.current[key] }));
      showToast({ message: "No se guardó el cambio. Inténtalo de nuevo." });
    }
  }

  function toggle(key: Key, value: boolean) {
    setPrefs((current) => ({ ...current, [key]: value }));
    queue.current = queue.current.then(() => save(key, value));
  }

  function row({ key, label, subtitle }: Option) {
    return (
      <SwitchRow
        key={key}
        id={`notification-${key}`}
        label={label}
        subtitle={subtitle}
        checked={prefs[key]}
        onChange={(value) => toggle(key, value)}
      />
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Notificaciones</CardTitle>
        <p className="text-eb-text-tertiary text-[14px]">
          Elige qué avisos recibir. La IA seguirá revisando los movimientos aunque silencies los avisos.
        </p>
        <Link
          className="eb-link flex min-h-11 w-fit items-center text-[15px] font-semibold"
          href="/configuracion/agregar-automatizacion"
        >
          Activar o probar en este dispositivo
        </Link>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <FormSection title="Gastos" variant="mobile">
          <GroupBox variant="mobile">{EXPENSES.map(row)}</GroupBox>
        </FormSection>
        <FormSection
          title="Pagos de tarjetas"
          variant="mobile"
          footer={prefs.cardPayments ? "Llegan a partir de las 8 h, hora de la Ciudad de México." : undefined}
        >
          <GroupBox variant="mobile">
            {row(CARDS)}
            {prefs.cardPayments && CARD_DAYS.map(row)}
          </GroupBox>
        </FormSection>
        <FormSection title="ExpenseBro" variant="mobile">
          <GroupBox variant="mobile">{ADMIN.map(row)}</GroupBox>
        </FormSection>
      </CardContent>
    </Card>
  );
}
