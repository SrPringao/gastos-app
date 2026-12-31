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
