import { NextRequest, NextResponse } from "next/server";
import { getRecentExpensesPage } from "@/lib/services/dashboard";
import { RECENT_EXPENSES_PAGE_SIZE } from "@/lib/dashboard-metrics";
import { getCurrentUserId } from "@/lib/auth";

export async function GET(request: NextRequest) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const month = searchParams.get("month") || undefined;
    const monthKey =
      month && /^\d{4}-\d{2}$/.test(month) ? month : undefined;
    const offset = Math.max(0, parseInt(searchParams.get("offset") || "0", 10) || 0);
    const limit = Math.min(
      Math.max(1, parseInt(searchParams.get("limit") || String(RECENT_EXPENSES_PAGE_SIZE), 10) || RECENT_EXPENSES_PAGE_SIZE),
      20
    );

    const page = await getRecentExpensesPage(userId, monthKey, offset, limit);
    return NextResponse.json(page);
  } catch (error) {
    console.error("[API] GET /api/dashboard/recent:", error);
    return NextResponse.json(
      { error: "Error al obtener gastos recientes" },
      { status: 500 }
    );
  }
}
