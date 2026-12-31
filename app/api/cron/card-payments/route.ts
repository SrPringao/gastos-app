import { NextRequest, NextResponse } from "next/server";
import { sendCardReminders } from "@/lib/services/card-reminders";

export const runtime = "nodejs";
export const maxDuration = 300;

/** 8:00 de Mexico: fechas de pago de hoy, manana y dentro de tres dias */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  try {
    const result = await sendCardReminders();
    return NextResponse.json({ success: result.failed === 0, ...result }, { status: result.failed ? 500 : 200 });
  } catch (error) {
    console.error("[CRON] card-payments:", error);
    return NextResponse.json({ error: "Error al enviar los recordatorios de pago" }, { status: 500 });
  }
}
