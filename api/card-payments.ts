import { handleSchedule } from "@vercel/schedules";
import { sendCardReminders } from "../lib/services/card-reminders";
import { localDateTime, todayDateString } from "../lib/utils/dates";

export const POST = handleSchedule(async ({ scheduledAt }) => {
  const day = localDateTime(scheduledAt).date;
  if (day !== todayDateString()) return;
  const result = await sendCardReminders(day);
  console.info("[card-payments]", result);
  if (result.failed) throw new Error("Envío de recordatorios incompleto");
});
