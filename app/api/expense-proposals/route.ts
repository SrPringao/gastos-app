import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUserId } from "@/lib/auth";
import {
  approveProposals,
  getPendingProposals,
  rejectProposals,
  restoreProposals,
} from "@/lib/services/expense-proposals";

const Ids = z.array(z.number().int().positive()).min(1).max(500);
const BodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("approve"),
    items: z
      .array(
        z.object({
          id: z.number().int().positive(),
          /** Centavos */
          amount: z.number().int().positive().max(2_000_000_000),
          accountId: z.number().int().positive(),
          merchant: z.string().trim().min(1).max(120).optional(),
          date: z.iso.date().optional(),
          category: z.string().trim().min(1).max(60).nullish(),
        })
      )
      .min(1)
      .max(500),
  }),
  z.object({ action: z.literal("reject"), ids: Ids }),
  z.object({ action: z.literal("restore"), ids: Ids }),
]);

export async function GET() {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }
    return NextResponse.json(await getPendingProposals(userId));
  } catch (error) {
    console.error("[API] GET /api/expense-proposals:", error);
    return NextResponse.json({ error: "Error al obtener los gastos por revisar" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }
    const parsed = BodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Datos invalidos" }, { status: 400 });
    }
    const body = parsed.data;
    if (body.action === "approve") {
      return NextResponse.json(await approveProposals(userId, body.items));
    }
    const ids =
      body.action === "reject"
        ? await rejectProposals(userId, body.ids)
        : await restoreProposals(userId, body.ids);
    return NextResponse.json({ ids });
  } catch (error) {
    console.error("[API] POST /api/expense-proposals:", error);
    return NextResponse.json({ error: "Error al guardar" }, { status: 500 });
  }
}
