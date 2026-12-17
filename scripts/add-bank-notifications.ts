import { config } from "dotenv";
config({ path: ".env.local" });

import postgres from "postgres";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("Falta DATABASE_URL en .env.local");
}

const sql = postgres(connectionString, { prepare: false });

/**
 * Cambio no destructivo: solo agrega columnas y tablas nuevas para la
 * revision de notificaciones del banco. No mueve ni modifica datos, y se
 * puede correr varias veces.
 */
async function main() {
  await sql.begin(async (tx) => {
    await tx.unsafe(`
      ALTER TABLE accounts
      ADD COLUMN IF NOT EXISTS bank_name text,
      ADD COLUMN IF NOT EXISTS card_endings text[] NOT NULL DEFAULT '{}'
    `);
    await tx.unsafe(`
      ALTER TABLE expenses
      ADD COLUMN IF NOT EXISTS original_amount integer
    `);
    await tx.unsafe(`
      CREATE TABLE IF NOT EXISTS expense_proposals (
        id serial PRIMARY KEY,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        review_date date NOT NULL,
        amount integer,
        foreign_amount text,
        merchant text NOT NULL,
        date date NOT NULL,
        time text,
        account_id integer REFERENCES accounts(id) ON DELETE SET NULL,
        account_match text NOT NULL,
        bank text,
        card_ending text,
        card_kind text,
        possible_repeat boolean NOT NULL DEFAULT false,
        status text NOT NULL DEFAULT 'pending',
        expense_id integer REFERENCES expenses(id) ON DELETE SET NULL,
        created_at timestamp NOT NULL DEFAULT now(),
        resolved_at timestamp
      )
    `);
    await tx.unsafe(`
      ALTER TABLE expense_proposals
      ADD COLUMN IF NOT EXISTS category text
    `);
    await tx.unsafe(`
      CREATE INDEX IF NOT EXISTS expense_proposals_user_status_idx
      ON expense_proposals (user_id, status)
    `);
    await tx.unsafe(`
      CREATE TABLE IF NOT EXISTS bank_notifications (
        id serial PRIMARY KEY,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        app text NOT NULL,
        title text NOT NULL,
        body text NOT NULL,
        received_at timestamp NOT NULL DEFAULT now(),
        status text NOT NULL DEFAULT 'pending',
        attempts integer NOT NULL DEFAULT 0,
        channel text,
        expense_id integer REFERENCES expenses(id) ON DELETE SET NULL,
        proposal_id integer REFERENCES expense_proposals(id) ON DELETE SET NULL
      )
    `);
    await tx.unsafe(`
      CREATE INDEX IF NOT EXISTS bank_notifications_user_status_idx
      ON bank_notifications (user_id, status)
    `);
  });
  console.log("Columnas de accounts y expenses, y tablas expense_proposals y bank_notifications listas.");
  await sql.end();
  process.exit(0);
}

main().catch(async (err) => {
  console.error(err);
  await sql.end();
  process.exit(1);
});
