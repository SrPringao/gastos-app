import { NextRequest, NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/auth";
import { z } from "zod";
import { deleteCategory, updateCategory } from "@/lib/services/categories";
import { CATEGORY_ICONS, isCategoryColor } from "@/lib/category-style";

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const id = Number((await params).id);
    if (isNaN(id))
      return NextResponse.json({ error: "ID inválido" }, { status: 400 });

    const userId = await getCurrentUserId();
    if (!userId)
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });

    const result = await deleteCategory(userId, id);
    if (result.error)
      return NextResponse.json({ error: result.error }, { status: 400 });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[API] DELETE /api/categories/[id]:", error);
    return NextResponse.json({ error: "Error al eliminar categoría" }, { status: 500 });
  }
}

const patchSchema = z.strictObject({
  name: z.string().trim().min(1).max(40).optional(),
  color: z.string().refine(isCategoryColor, "Color inválido").nullable().optional(),
  icon: z
    .string()
    .refine((key) => key in CATEGORY_ICONS, "Icono desconocido")
    .nullable()
    .optional(),
});

/** Editar nombre, color o icono */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "ID inválido" }, { status: 400 });
  const userId = await getCurrentUserId();
  if (!userId) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Revisa el nombre, el color o el ícono" }, { status: 400 });

  try {
    const result = await updateCategory(userId, id, parsed.data);
    if ("error" in result) return NextResponse.json(result, { status: 400 });
    return NextResponse.json(result);
  } catch (error) {
    console.error("[API] PATCH /api/categories/[id]:", error);
    return NextResponse.json({ error: "No se pudo guardar la categoría" }, { status: 500 });
  }
}
