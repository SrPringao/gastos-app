import { NextRequest, NextResponse } from "next/server";
import { runMerchantReview } from "@/lib/services/merchants";

export const runtime = "nodejs";
export const maxDuration = 300;

/** 3:00 de Mexico: nombres limpios, categorias y suscripciones de comercios nuevos */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "Falta ANTHROPIC_API_KEY" }, { status: 500 });
  }

  try {
    const result = await runMerchantReview();
    return NextResponse.json({ success: result.failed === 0, ...result }, { status: result.failed ? 500 : 200 });
  } catch (error) {
    console.error("[CRON] merchant-review:", error);
    return NextResponse.json({ error: "Error en la revision de comercios" }, { status: 500 });
  }
}
