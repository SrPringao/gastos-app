import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error(
    "Falta la variable de entorno DATABASE_URL."
  );
}

const client = postgres(connectionString, {
  prepare: false,
  max: 1,
  // En Vercel la funcion se congela entre peticiones y la conexion puede morir
  // sin aviso: se cierra pronto si nadie la usa, y conectar no espera 30 s.
  idle_timeout: 20,
  connect_timeout: 10,
});

export const db = drizzle(client);
