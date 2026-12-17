import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUserId } from "@/lib/auth";
import { saveBackup } from "@/lib/services/bank-notifications";

const BodySchema = z.object({ text: z.string().max(4_000_000) });

/** Respaldo nocturno del Atajo: la nota completa con los avisos */
export async function POST(request: NextRequest) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }
    const parsed = BodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Manda text con el contenido de la nota" }, { status: 400 });
    }
    return NextResponse.json({ success: true, ...(await saveBackup(userId, parsed.data.text)) });
  } catch (error) {
    console.error("[API] POST /api/bank-notifications/backup:", error);
    return NextResponse.json({ error: "Error al guardar el respaldo" }, { status: 500 });
  }
}
