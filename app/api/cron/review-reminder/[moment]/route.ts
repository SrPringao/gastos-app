import { NextRequest, NextResponse } from "next/server";
import { remindPendingReviews } from "@/lib/services/bank-notifications";

export const runtime = "nodejs";
export const maxDuration = 60;

/** morning: 9:00 de Mexico (15:00 UTC). evening: 19:00 (01:00 UTC) */
export async function GET(request: NextRequest, { params }: { params: Promise<{ moment: string }> }) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  const { moment } = await params;
  if (moment !== "morning" && moment !== "evening") {
    return NextResponse.json({ error: "Usa morning o evening" }, { status: 404 });
  }
  try {
    return NextResponse.json({ success: true, ...(await remindPendingReviews(moment)) });
  } catch (error) {
    console.error("[CRON] review-reminder:", error);
    return NextResponse.json({ error: "Error al enviar recordatorios" }, { status: 500 });
  }
}
