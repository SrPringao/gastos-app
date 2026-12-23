import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";
import { defaultNotifications } from "@/lib/notification-preferences";
import { getUserPreferences } from "./preferences";
import { db } from "@/lib/db";
import { accounts, pushSubscriptions } from "@/lib/db/schema";
import { nextPaymentDate } from "@/lib/dashboard-metrics";
import { addDays, todayDateString } from "@/lib/utils/dates";
import { sendScheduledPush } from "./push-notifications";

const windows = [
  { days: 0, key: "today", label: "Hoy" },
  { days: 1, key: "tomorrow", label: "Mañana" },
  { days: 3, key: "threeDays", label: "En 3 días" },
] as const;

type Card = Pick<typeof accounts.$inferSelect, "name" | "paymentDay" | "paidDueDate">;

export function cardReminderBody(cards: Card[], today: string, prefs = defaultNotifications) {
  if (!prefs.cardPayments) return "";
  const due = cards.map(card => ({
    name: card.name,
    date: card.paymentDay && nextPaymentDate(card.paymentDay, today, card.paidDueDate),
  }));
  const lines: string[] = [];
  for (const { days, label, key } of windows) {
    if (!prefs[key]) continue;
    const date = addDays(today, days);
    const names = due.filter(card => card.date === date).map(card => card.name);
    if (!names.length) continue;
    const extra = names.length > 3 ? ` y ${names.length - 3} más` : "";
    lines.push(`${label}: ${names.slice(0, 3).map(name => name.slice(0, 40)).join(", ")}${extra}`);
  }
  return lines.join("\n");
}

export async function sendCardReminders(today = todayDateString()) {
  const rows = await db.selectDistinct({
    userId: pushSubscriptions.userId, id: accounts.id, name: accounts.name,
    paymentDay: accounts.paymentDay, paidDueDate: accounts.paidDueDate,
  }).from(accounts).innerJoin(pushSubscriptions, eq(accounts.userId, pushSubscriptions.userId))
    .where(and(eq(accounts.type, "credit"), isNull(accounts.archivedAt),
      eq(accounts.isPlaceholder, false), isNotNull(accounts.paymentDay)))
    .orderBy(asc(accounts.id));
  const groups = new Map<string, Card[]>();
  for (const row of rows) {
    const cards = groups.get(row.userId) ?? [];
    cards.push(row);
    groups.set(row.userId, cards);
  }
  let notified = 0;
  let failed = 0;
  for (const [userId, cards] of groups) {
    try {
      const { notifications } = await getUserPreferences(userId);
      const body = cardReminderBody(cards, today, notifications);
      if (!body) continue;
      const result = await sendScheduledPush({
        userId, title: "Fechas de pago de tus tarjetas", body,
        url: "/cuentas", tag: "card-payments",
      }, "card-payments", today);
      if (result.sent) notified++;
      else if (result.failed) failed++;
    } catch (error) {
      console.error("[card-payments]", error);
      failed++;
    }
  }
  return { notified, failed };
}
