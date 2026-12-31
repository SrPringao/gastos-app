import { NextRequest, NextResponse } from "next/server";
import { runBankReview } from "@/lib/services/bank-notifications";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Cada dos horas de 10 a 22 h de Mexico. Solo avisa a quien activo los avisos diurnos */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "Falta ANTHROPIC_API_KEY" }, { status: 500 });
  }

  try {
    const result = await runBankReview({ daytime: true });
    // Con fallos responde 500 para que el programador marque la ejecucion como fallida
    return NextResponse.json({ success: result.failed === 0, ...result }, { status: result.failed ? 500 : 200 });
  } catch (error) {
    console.error("[CRON] bank-review-day:", error);
    return NextResponse.json({ error: "Error en la revision diurna" }, { status: 500 });
  }
}
