import { config } from "dotenv";
config({ path: ".env.local" });

import postgres from "postgres";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("Falta DATABASE_URL en .env.local");
}

const sql = postgres(connectionString, { prepare: false });

/**
 * Migracion no destructiva: archived_at en net_worth_entries.
 * Una entrada archivada se conserva, pero Patrimonio la excluye del
 * listado principal y del neto.
 */
async function main() {
  await sql.unsafe(`
    ALTER TABLE net_worth_entries
    ADD COLUMN IF NOT EXISTS archived_at timestamp
  `);
  console.log("Columna net_worth_entries.archived_at lista.");
  await sql.end();
}

main().catch(async (err) => {
  console.error(err);
  await sql.end();
  process.exit(1);
});
