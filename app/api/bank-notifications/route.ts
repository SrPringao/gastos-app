import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUserId } from "@/lib/auth";
import { saveBankNotification } from "@/lib/services/bank-notifications";

const BodySchema = z.object({
  app: z.string().nullish(),
  title: z.string().nullish(),
  body: z.string().nullish(),
});

/**
 * La llama el Atajo con cada notificacion del banco. Lo que no sirve (codigos,
 * promociones, vacias) responde 200 con stored: false para que el Atajo no
 * muestre errores.
 */
export async function POST(request: NextRequest) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }
    const parsed = BodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Manda app, title y body como texto" }, { status: 400 });
    }
    const { app, title, body } = parsed.data;
    const result = await saveBankNotification(userId, {
      app: app ?? "",
      title: title ?? "",
      body: body ?? "",
    });
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error("[API] POST /api/bank-notifications:", error);
    return NextResponse.json({ error: "Error al guardar la notificacion" }, { status: 500 });
  }
}
