import { NextRequest, NextResponse } from "next/server";
import { getCategories, createCategory } from "@/lib/services/categories";
import { getCurrentUserId } from "@/lib/auth";
import { CATEGORY_ICONS, tileColorFrom } from "@/lib/category-style";

export async function GET() {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }
    const categories = await getCategories(userId);
    return NextResponse.json(categories);
  } catch (error) {
    console.error("[API] GET /api/categories:", error);
    return NextResponse.json(
      { error: "Error al obtener categorias" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }
    const body = await request.json();
    const color = typeof body.color === "string" && tileColorFrom(body.color) ? body.color : null;
    const icon = typeof body.icon === "string" && body.icon in CATEGORY_ICONS ? body.icon : null;
    const result = await createCategory(userId, { name: body.name, color, icon });

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[API] POST /api/categories:", error);
    return NextResponse.json(
      { error: "Error al crear categoria" },
      { status: 500 }
    );
  }
}
