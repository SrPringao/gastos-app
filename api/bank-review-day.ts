import { handleSchedule } from "@vercel/schedules";
import { runBankReview } from "../lib/services/bank-notifications";

export const POST = handleSchedule(async ({ scheduledAt }) => {
  // Una corrida atrasada se cubre con la siguiente revisión.
  if (Date.now() - scheduledAt.getTime() >= 90 * 60_000) return;
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Falta ANTHROPIC_API_KEY");
  const result = await runBankReview({ daytime: true });
  console.info("[bank-review-day]", result);
  if (result.failed) throw new Error("Revisión diurna incompleta");
});
