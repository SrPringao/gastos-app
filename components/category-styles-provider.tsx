"use client";

import { createContext, useCallback, useContext, useMemo } from "react";
import { normalizeCategoryName, resolveCategoryStyle, type CategoryStyle } from "@/lib/category-style";

type Custom = { color: string | null; icon: string | null };

const CategoryStylesContext = createContext<Map<string, Custom>>(new Map());

/**
 * Color e icono que cada usuario eligio para sus categorias. Va en el layout
 * del dashboard: los tiles de gastos, graficas y selectores toman de aqui su
 * estilo, asi editar una categoria se ve igual en todas las pantallas.
 */
export function CategoryStylesProvider({
  categories,
  children,
}: {
  categories: { name: string; color: string | null; icon: string | null }[];
  children: React.ReactNode;
}) {
  const map = useMemo(
    () => new Map(categories.map((c) => [normalizeCategoryName(c.name), { color: c.color, icon: c.icon }])),
    [categories]
  );
  return <CategoryStylesContext.Provider value={map}>{children}</CategoryStylesContext.Provider>;
}

/** Estilo de una categoria por nombre: lo elegido por el usuario o el del catalogo */
export function useCategoryStyle(): (categoryName: string | null | undefined) => CategoryStyle {
  const map = useContext(CategoryStylesContext);
  return useCallback(
    (categoryName) =>
      resolveCategoryStyle(categoryName, categoryName ? map.get(normalizeCategoryName(categoryName)) : null),
    [map]
  );
}
