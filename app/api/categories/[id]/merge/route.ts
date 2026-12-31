import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUserId } from "@/lib/auth";
import { mergeCategory } from "@/lib/services/categories";

const schema = z.strictObject({ targetId: z.number().int().positive() });

/** Pasa los gastos de la categoria [id] a targetId y borra [id] */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "ID inválido" }, { status: 400 });
  const userId = await getCurrentUserId();
  if (!userId) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Elige una categoría" }, { status: 400 });

  try {
    const result = await mergeCategory(userId, id, parsed.data.targetId);
    if ("error" in result) return NextResponse.json(result, { status: 400 });
    return NextResponse.json(result);
  } catch (error) {
    console.error("[API] POST /api/categories/[id]/merge:", error);
    return NextResponse.json({ error: "No se pudo fusionar" }, { status: 500 });
  }
}
