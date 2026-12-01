import { config } from "dotenv";
config({ path: ".env.local" });

import postgres from "postgres";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("Falta DATABASE_URL en .env.local");
}

const sql = postgres(connectionString, { prepare: false });

/**
 * Migracion no destructiva: included en net_worth_entries.
 * true (el default) suma al patrimonio. false se usa en "Por recibir"
 * para dejar el monto visible sin contarlo.
 */
async function main() {
  await sql.unsafe(`
    ALTER TABLE net_worth_entries
    ADD COLUMN IF NOT EXISTS included boolean NOT NULL DEFAULT true
  `);
  console.log("Columna net_worth_entries.included lista.");
  await sql.end();
}

main().catch(async (err) => {
  console.error(err);
  await sql.end();
  process.exit(1);
});
