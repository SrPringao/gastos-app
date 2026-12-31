// Ejecutar con npx tsx scripts/test-schedules.ts. No realiza consultas ni envía avisos.
import assert from "node:assert/strict";
import { defaultNotifications, notificationSchema } from "../lib/notification-preferences";
import { existsSync } from "node:fs";
import config from "../vercel.json";

async function main() {
  process.env.DATABASE_URL = "postgres://localhost/test";
  const { cardReminderBody } = await import("../lib/services/card-reminders");
  const { reviewDateFor } = await import("../lib/services/bank-notifications");
  const cards = [
    { name: "Fin de mes", paymentDay: 31, paidDueDate: null },
    { name: "Cubierta", paymentDay: 26, paidDueDate: "2026-02-26" },
    { name: "Primera", paymentDay: 25, paidDueDate: null },
    { name: "Segunda", paymentDay: 25, paidDueDate: null },
  ];
  assert.equal(cardReminderBody(cards, "2026-02-25"), "Hoy: Primera, Segunda\nEn 3 días: Fin de mes");
  assert.equal(cardReminderBody(cards, "2026-02-25", { ...defaultNotifications, cardPayments: false }), "");
  assert.equal(cardReminderBody(cards, "2026-02-27", { ...defaultNotifications, tomorrow: false }), "");
  assert.equal(cardReminderBody(cards, "2028-02-28"), "Mañana: Fin de mes");
  assert.equal(reviewDateFor(new Date("2026-01-01T06:12Z")), "2025-12-31");
  assert.equal(reviewDateFor(new Date("2026-01-01T16:00Z")), "2026-01-01");
  assert.equal(notificationSchema.safeParse({ ...defaultNotifications, today: "false" }).success, false);
  // Las tareas las dispara Coolify (PUSH.md): Vercel no debe programar ninguna
  assert.equal("crons" in config || "schedules" in config, false);
  for (const route of ["bank-review", "bank-review-day", "card-payments", "daily-summary", "merchant-review", "review-reminder/[moment]"]) {
    assert.ok(existsSync(`app/api/cron/${route}/route.ts`), route);
  }
  console.log("Pruebas de horarios y avisos correctas.");
}
main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
