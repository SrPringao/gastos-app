"use server";

import { z } from "zod";
import { auth } from "@/auth";
import { tasks, type ManualAction } from "@/lib/admin-tasks";
import { canRunTasks, sendAnnouncement } from "@/lib/services/admin-tasks";
import { runBankReview, remindPendingReviews } from "@/lib/services/bank-notifications";
import { sendCardReminders } from "@/lib/services/card-reminders";
import { resetMerchantReview, runMerchantReview } from "@/lib/services/merchants";
import { vapidConfigured, sendDailyExpenseSummaries } from "@/lib/services/push-notifications";

const schema = z.union([
  z.strictObject({ task: z.enum(Object.keys(tasks) as [keyof typeof tasks, ...(keyof typeof tasks)[]]) }),
  z.strictObject({
    task: z.literal("announcement"),
    title: z.string().trim().min(1).max(70),
    body: z.string().trim().min(1).max(240),
    recipients: z.array(z.uuid()).min(1),
  }),
]);

export async function executeManualAction(input: ManualAction) {
  const session = await auth();
  const id = session?.user?.id;
  if (!id || !(await canRunTasks(id))) return { error: "Acceso denegado." };

  const parsed = schema.safeParse(input);
  if (!parsed.success) return { error: "Revisa los datos y los destinatarios." };
  const action = parsed.data;
  const ai = action.task === "bank-review" || action.task === "bank-review-day" || action.task === "merchant-review";
  if (ai && !process.env.ANTHROPIC_API_KEY) return { error: "Falta configurar la clave de IA." };
  if (!ai && action.task !== "merchant-review-reset" && !vapidConfigured()) {
    return { error: "Falta configurar las notificaciones push." };
  }

  try {
    switch (action.task) {
      case "announcement":
        return await sendAnnouncement(action.title, action.body, action.recipients);
      case "bank-review":
      case "bank-review-day":
        return await runBankReview({ daytime: action.task === "bank-review-day" });
      case "merchant-review":
        return await runMerchantReview();
      case "merchant-review-reset":
        return await resetMerchantReview();
      case "daily-summary":
        return await sendDailyExpenseSummaries();
      case "card-payments":
        return await sendCardReminders();
      case "review-reminder-morning":
      case "review-reminder-evening":
        return await remindPendingReviews(action.task === "review-reminder-morning" ? "morning" : "evening");
    }
  } catch (error) {
    console.error("[admin]", action.task, error);
    return { error: "La ejecución no terminó. Algunos avisos pudieron haberse enviado." };
  }
}
