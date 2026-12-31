// Ejecutar con npx tsx scripts/test-merchants.ts. No consulta la base ni la IA.
import assert from "node:assert/strict";
import { isMonthlyCharge, keepDivision, merchantKey } from "../lib/merchants";

assert.equal(merchantKey("  Oxxo   San Ignacio Ii "), "oxxo san ignacio ii");
assert.equal(merchantKey("OXXO Santo Tomas"), "oxxo santo tomas");
assert.equal(merchantKey("   "), null);
assert.equal(merchantKey(null), null);

// Telcel: un cargo por mes, monto igual
assert.equal(isMonthlyCharge([
  { date: "2026-10-29", amount: 60700 },
  { date: "2026-11-29", amount: 60700 },
  { date: "2026-12-29", amount: 60700 },
]), true);
// Variacion menor al 15%
assert.equal(isMonthlyCharge([{ date: "2026-11-02", amount: 19900 }, { date: "2026-12-01", amount: 21900 }]), true);
// Un solo cargo no alcanza
assert.equal(isMonthlyCharge([{ date: "2026-12-28", amount: 3600 }]), false);
// OXXO: varios en el mismo mes
assert.equal(isMonthlyCharge([
  { date: "2026-12-25", amount: 10000 },
  { date: "2026-12-26", amount: 64050 },
  { date: "2026-12-28", amount: 34600 },
]), false);
// Montos muy distintos
assert.equal(isMonthlyCharge([{ date: "2026-11-05", amount: 10000 }, { date: "2026-12-05", amount: 50000 }]), false);
// Separados dos meses
assert.equal(isMonthlyCharge([{ date: "2026-10-05", amount: 10000 }, { date: "2026-12-05", amount: 10000 }]), false);

// La division de la marca no se pierde al limpiar el nombre
assert.equal(keepDivision("costco gas gdl san isi", "Costco"), "Costco Gas");
assert.equal(keepDivision("costco gas", "Costco Gas"), "Costco Gas");
assert.equal(keepDivision("costco wholesale", "Costco"), "Costco");
assert.equal(keepDivision("gas estaci d serv olim", "Gasolinera Olim"), "Gasolinera Olim");
assert.equal(keepDivision("gasolinera chapalita", "Chapalita"), "Chapalita Gas");
assert.equal(keepDivision("gasol combustibles gdl", "Combustibles GDL"), "Combustibles GDL Gas");
assert.equal(keepDivision("vegas cafe", "Vegas Café"), "Vegas Café");
assert.equal(keepDivision("oxxo gas", null), null);

console.log("Pruebas de comercios correctas.");
