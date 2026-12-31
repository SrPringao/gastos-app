import { db } from "@/lib/db";
import { categories, expenses, merchantRules } from "@/lib/db/schema";
import { eq, and, inArray } from "drizzle-orm";

export async function getCategories(userId: string | null) {
  if (!userId) return [];
  return db
    .select()
    .from(categories)
    .where(eq(categories.userId, userId))
    .orderBy(categories.name);
}

export type CreateCategoryInput = {
  name: string;
  color?: string | null;
  icon?: string | null;
};

export async function createCategory(
  userId: string,
  input: CreateCategoryInput
) {
  const { name, color, icon } = input;

  if (!name?.trim()) {
    return { error: "El nombre es requerido" };
  }

  await db.insert(categories).values({
    userId,
    name: name.trim(),
    color: color || null,
    icon: icon || null,
  });

  return { success: true };
}

/** Cambia nombre, color o icono; lo que no venga se queda igual */
export async function updateCategory(
  userId: string,
  id: number,
  input: { name?: string; color?: string | null; icon?: string | null }
) {
  const name = input.name?.trim();
  if (input.name !== undefined && !name) return { error: "El nombre es requerido" };
  const [updated] = await db
    .update(categories)
    .set({
      ...(name !== undefined && { name }),
      ...(input.color !== undefined && { color: input.color }),
      ...(input.icon !== undefined && { icon: input.icon }),
    })
    .where(and(eq(categories.id, id), eq(categories.userId, userId)))
    .returning({ id: categories.id });
  if (!updated) return { error: "Categoría no encontrada" };
  return { success: true };
}

export async function deleteCategory(userId: string, id: number) {
  const result = await db
    .select()
    .from(categories)
    .where(and(eq(categories.id, id), eq(categories.userId, userId)))
    .limit(1);

  if (!result[0]) return { error: "Categoría no encontrada" };

  await db.delete(categories).where(eq(categories.id, id));
  return { success: true };
}

/**
 * Fusiona dos categorias: los gastos y lo aprendido por comercio pasan a
 * `targetId` y la categoria de origen se borra.
 */
export async function mergeCategory(userId: string, sourceId: number, targetId: number) {
  if (sourceId === targetId) return { error: "Elige otra categoría" };
  const owned = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.userId, userId), inArray(categories.id, [sourceId, targetId])));
  if (owned.length !== 2) return { error: "Categoría no encontrada" };

  const moved = await db.transaction(async (tx) => {
    const rows = await tx
      .update(expenses)
      .set({ categoryId: targetId })
      .where(and(eq(expenses.userId, userId), eq(expenses.categoryId, sourceId)))
      .returning({ id: expenses.id });
    await tx
      .update(merchantRules)
      .set({ categoryId: targetId, updatedAt: new Date() })
      .where(and(eq(merchantRules.userId, userId), eq(merchantRules.categoryId, sourceId)));
    await tx.delete(categories).where(eq(categories.id, sourceId));
    return rows.length;
  });
  return { success: true, moved };
}
