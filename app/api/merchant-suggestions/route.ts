import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUserId } from "@/lib/auth";
import {
  acceptCategorySuggestion,
  allowMixedBrand,
  applyExpenseCategoryToBrand,
  dismissCategorySuggestion,
  getMerchantSuggestions,
  setSubscription,
  unifyBrand,
  unifySelected,
} from "@/lib/services/merchants";

const schema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create-category"), name: z.string().min(1).max(60) }),
  z.strictObject({ action: z.literal("dismiss-category"), name: z.string().min(1).max(60) }),
  z.strictObject({
    action: z.literal("subscription"),
    ruleIds: z.array(z.number().int().positive()).min(1).max(50),
    value: z.enum(["yes", "no"]),
  }),
  z.strictObject({
    action: z.literal("unify"),
    key: z.string().min(1).max(300),
    categoryId: z.number().int().positive(),
  }),
  z.strictObject({
    action: z.literal("unify-selected"),
    key: z.string().min(1).max(300),
    categoryId: z.number().int().positive(),
    expenseIds: z.array(z.number().int().positive()).max(500),
  }),
  z.strictObject({ action: z.literal("allow-mixed"), key: z.string().min(1).max(300) }),
  z.strictObject({ action: z.literal("apply-to-brand"), expenseId: z.number().int().positive() }),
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
    const result = await (() => {
      switch (input.action) {
        case "create-category":
          return acceptCategorySuggestion(userId, input.name);
        case "dismiss-category":
          return dismissCategorySuggestion(userId, input.name);
        case "subscription":
          return setSubscription(userId, input.ruleIds, input.value);
        case "unify":
          return unifyBrand(userId, input.key, input.categoryId);
        case "unify-selected":
          return unifySelected(userId, input.key, input.categoryId, input.expenseIds);
        case "allow-mixed":
          return allowMixedBrand(userId, input.key);
        case "apply-to-brand":
          return applyExpenseCategoryToBrand(userId, input.expenseId);
      }
    })();
    if ("error" in result) return NextResponse.json(result, { status: 400 });
    return NextResponse.json(result);
  } catch (error) {
    console.error("[API] POST /api/merchant-suggestions:", error);
    return NextResponse.json({ error: "No se pudo guardar" }, { status: 500 });
  }
}
