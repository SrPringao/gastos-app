import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUserId } from "@/lib/auth";
import {
  acceptCategorySuggestion,
  dismissCategorySuggestion,
  getMerchantSuggestions,
  setSubscription,
} from "@/lib/services/merchants";

const schema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create-category"), name: z.string().min(1).max(60) }),
  z.strictObject({ action: z.literal("dismiss-category"), name: z.string().min(1).max(60) }),
  z.strictObject({
    action: z.literal("subscription"),
    ruleIds: z.array(z.number().int().positive()).min(1).max(50),
    value: z.enum(["yes", "no"]),
  }),
]);

export async function GET() {
  const userId = await getCurrentUserId();
  if (!userId) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  return NextResponse.json(await getMerchantSuggestions(userId));
}

export async function POST(request: NextRequest) {
  const userId = await getCurrentUserId();
  if (!userId) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  const input = parsed.data;

  try {
    const result =
      input.action === "create-category"
        ? await acceptCategorySuggestion(userId, input.name)
        : input.action === "dismiss-category"
          ? await dismissCategorySuggestion(userId, input.name)
          : await setSubscription(userId, input.ruleIds, input.value);
    if ("error" in result) return NextResponse.json(result, { status: 400 });
    return NextResponse.json(result);
  } catch (error) {
    console.error("[API] POST /api/merchant-suggestions:", error);
    return NextResponse.json({ error: "No se pudo guardar" }, { status: 500 });
  }
}
