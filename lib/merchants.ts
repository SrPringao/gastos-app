/**
 * Piezas puras de la memoria de comercios (merchant_rules). La clave tiene
 * que coincidir con MERCHANT_KEY_SQL de lib/services/merchants.ts.
 */

/** "  Oxxo  San Ignacio Ii " -> "oxxo san ignacio ii"; vacio -> null */
export function merchantKey(description: string | null | undefined): string | null {
  const key = (description ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  return key || null;
}

export type Charge = { date: string; amount: number };

function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/**
 * Cobro mensual: al menos dos cargos en meses distintos, separados entre 25
 * y 35 dias, con montos a no mas de 15% de la mediana. Varios cargos del
 * mismo comercio en un mes (OXXO, DiDi) no cuentan como suscripcion.
 */
export function isMonthlyCharge(charges: Charge[]): boolean {
  const sorted = [...charges].sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length < 2) return false;
  const months = new Set(sorted.map((c) => c.date.slice(0, 7)));
  if (months.size !== sorted.length) return false;
  for (let i = 1; i < sorted.length; i++) {
    const gap = daysBetween(sorted[i - 1].date, sorted[i].date);
    if (gap < 25 || gap > 35) return false;
  }
  const amounts = sorted.map((c) => c.amount).sort((a, b) => a - b);
  const median = amounts[Math.floor(amounts.length / 2)];
  return median > 0 && amounts.every((a) => Math.abs(a - median) <= median * 0.15);
}

/** Palabras que convierten a una marca en otro giro: "Costco Gas" no es "Costco" */
const DIVISION = /(^|[^a-záéíóúñ])(gas|gasolinera|gasolina|gasol)([^a-záéíóúñ]|$)/;

/**
 * Corrige un nombre limpio que perdio la division de la marca: si la
 * descripcion original habla de gasolina y el nombre ya no, se le agrega
 * "Gas". Asi una gasolinera no se agrupa (ni se categoriza) con la tienda.
 */
export function keepDivision(key: string, displayName: string | null): string | null {
  if (!displayName) return displayName;
  if (!DIVISION.test(key) || DIVISION.test(displayName.toLowerCase())) return displayName;
  return `${displayName} Gas`;
}
