// Ejecutar con node scripts/migrate-merchant-rules.mjs antes de desplegar. Se puede repetir.
import { readFile } from "node:fs/promises";
import { config } from "dotenv";
import postgres from "postgres";

config({ path: ".env.local" });
if (!process.env.DATABASE_URL) throw new Error("Falta DATABASE_URL");
const sql = postgres(process.env.DATABASE_URL, { prepare: false, max: 1 });
try {
  const migration = await readFile(new URL("./add-merchant-rules.sql", import.meta.url), "utf8");
  await sql.begin(async tx => {
    await tx`SET LOCAL lock_timeout = '5s'`;
    await tx.unsafe(migration);
    await tx`SELECT id, user_id, key, display_name, category_id, suggested_category, subscription, allow_mixed, reviewed_at FROM merchant_rules LIMIT 0`;
    await tx`SELECT display_name, is_subscription FROM expenses LIMIT 0`;
    await tx`SELECT subscriptions_in_total FROM user_preferences LIMIT 0`;
  });
  console.log("Esquema de comercios y suscripciones verificado.");
} finally {
  await sql.end();
}
