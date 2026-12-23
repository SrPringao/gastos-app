import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { pushSubscriptions, userPreferences, users } from "@/lib/db/schema";
import { sendScheduledPush } from "./push-notifications";
import { todayDateString } from "@/lib/utils/dates";

export async function canRunTasks(id: string) {
  const [owner] = await db.select({ id: users.id }).from(users).where(and(
    eq(users.id, id),
    eq(users.isSuperAdmin, true),
    eq(users.email, "franco.aldrete@gmail.com"),
  ));
  return !!owner;
}

export async function announcementRecipients() {
  const rows = await db.selectDistinct({ id: pushSubscriptions.userId }).from(pushSubscriptions)
    .leftJoin(userPreferences, eq(userPreferences.userId, pushSubscriptions.userId))
    .where(sql`coalesce(${userPreferences.notifications}->>'announcements', 'true') = 'true'`);
  return rows.map(row => row.id);
}

export async function sendAnnouncement(title: string, body: string, recipients: string[]) {
  // Una baja posterior a la confirmación debe respetarse incluso si el panel sigue abierto.
  const eligible = new Set(await announcementRecipients());
  const day = todayDateString();
  const key = createHash("sha256").update(JSON.stringify([title, body])).digest("hex");
  let notified = 0;
  let failed = 0;
  const selected = new Set(recipients);
  for (const userId of selected) {
    if (!eligible.has(userId)) continue;
    try {
      const result = await sendScheduledPush(
        { userId, title, body, url: "/", tag: `announcement-${key}` },
        `announcement-${key}`, day
      );
      if (result.sent) notified++;
      else if (result.failed) failed++;
    } catch {
      failed++;
    }
  }
  return { notified, failed, skipped: selected.size - notified - failed };
}
