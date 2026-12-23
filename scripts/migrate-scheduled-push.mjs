import { readFile } from "node:fs/promises";
import { config } from "dotenv";
import postgres from "postgres";

config({ path: ".env.local" });
if (!process.env.DATABASE_URL) throw new Error("Falta DATABASE_URL");
const sql = postgres(process.env.DATABASE_URL, { prepare: false, max: 1 });
try {
  const migration = await readFile(new URL("./add-scheduled-push.sql", import.meta.url), "utf8");
  await sql.begin(async tx => {
    await tx`SET LOCAL lock_timeout = '5s'`;
    await tx.unsafe(migration);
    await tx`SELECT notifications FROM user_preferences LIMIT 0`;
    await tx`SELECT user_id, event, sent_on FROM scheduled_push LIMIT 0`;
  });
  console.log("Esquema de notificaciones verificado.");
} finally {
  await sql.end();
}
