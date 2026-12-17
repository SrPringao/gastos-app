/**
 * Categorias principales que se pueden sugerir a quien no tiene las suyas.
 * Lista cerrada: evita llenar la cuenta de variantes ("Comida", "Comidas"...).
 */
export const MAIN_CATEGORIES = [
  "Restaurantes",
  "Supermercado",
  "Conveniencia",
  "Transporte",
  "Gasolina",
  "Entretenimiento",
  "Suscripciones",
  "Compras",
  "Salud",
  "Hogar",
  "Servicios",
  "Viajes",
  "Educación",
  "Mascotas",
] as const;

/** "Educación " y "educacion" son la misma */
export function categoryKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function findCategory<T extends { name: string }>(
  categories: T[],
  name: string | null | undefined
): T | undefined {
  if (!name) return undefined;
  const key = categoryKey(name);
  return categories.find((c) => categoryKey(c.name) === key);
}

/** Nombre valido para sugerir: una categoria del usuario o una principal; si no, null */
export function suggestableCategory(name: string | null, own: { name: string }[]): string | null {
  if (!name) return null;
  const main = MAIN_CATEGORIES.map((n) => ({ name: n }));
  return findCategory(own, name)?.name ?? findCategory(main, name)?.name ?? null;
}
