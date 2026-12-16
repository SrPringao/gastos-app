import { NextRequest, NextResponse } from "next/server";
import { runBankReview } from "@/lib/services/bank-notifications";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Corre a las 23:59 de Mexico (05:59 UTC) y revisa todo lo pendiente */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "Falta ANTHROPIC_API_KEY" }, { status: 500 });
  }

  try {
    const result = await runBankReview();
    return NextResponse.json({ success: result.failed === 0, ...result });
  } catch (error) {
    console.error("[CRON] bank-review:", error);
    return NextResponse.json({ error: "Error en la revision" }, { status: 500 });
  }
}
