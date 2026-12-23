"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { NotificationPreferences } from "@/lib/notification-preferences";

const options = [
  ["announcements", "Avisos de administración de ExpenseBro"],
  ["dailySummary", "Resumen diario de gastos"],
  ["daytimeReview", "Nuevos gastos detectados por IA durante el día"],
  ["closingReview", "Revisión nocturna de gastos"],
  ["pendingReviews", "Gastos pendientes de aprobar a las 9 y 19 h"],
  ["cardPayments", "Fechas de pago de tarjetas"],
] as const;

const timing = [
  ["threeDays", "Tres días antes"],
  ["tomorrow", "Un día antes"],
  ["today", "El día del pago"],
] as const;

export function NotificationPreference({ initial }: { initial: NotificationPreferences }) {
  const [prefs, setPrefs] = useState(initial);
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const router = useRouter();

  async function toggle(key: keyof NotificationPreferences) {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    setSaving(true);
    setStatus("Guardando…");
    try {
      const response = await fetch("/api/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notifications: next }),
      });
      if (!response.ok) throw new Error();
      setStatus("Cambios guardados");
      router.refresh();
    } catch {
      setPrefs(prefs);
      setStatus("No se guardó el cambio. Inténtalo de nuevo.");
    } finally {
      setSaving(false);
    }
  }

  function row([key, label]: readonly [keyof NotificationPreferences, string]) {
    return (
      <label key={key} className="flex min-h-11 cursor-pointer items-center justify-between gap-4 py-2 text-sm">
        {label}
        <input type="checkbox" role="switch" checked={prefs[key]} disabled={saving}
          onChange={() => toggle(key)}
          className="bg-muted-foreground/40 checked:bg-primary h-6 w-10 shrink-0 cursor-pointer appearance-none rounded-full p-1 transition-colors before:block before:size-4 before:rounded-full before:bg-white before:transition-transform checked:before:translate-x-4 disabled:opacity-60" />
      </label>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Notificaciones</CardTitle>
        <p className="text-muted-foreground text-sm">
          Elige qué avisos recibir en tus dispositivos. La IA seguirá revisando los movimientos aunque silencies los avisos.
        </p>
        <Link className="text-primary w-fit text-sm underline underline-offset-4" href="/configuracion/agregar-automatizacion">
          Activar o probar en este dispositivo
        </Link>
      </CardHeader>
      <CardContent>
        <div className="divide-border divide-y">{options.map(row)}</div>
        {prefs.cardPayments && (
          <fieldset className="border-border mt-2 border-l-2 pl-4">
            <legend className="text-muted-foreground text-xs">Avisarme a partir de las 8 h, hora de CDMX</legend>
            {timing.map(row)}
          </fieldset>
        )}
        <p className="text-muted-foreground mt-2 min-h-4 text-xs" role="status">{status}</p>
      </CardContent>
    </Card>
  );
}
