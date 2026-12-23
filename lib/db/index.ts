import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error(
    "Falta la variable de entorno DATABASE_URL."
  );
}

function connect() {
  const client = postgres(connectionString!, {
    prepare: false,
    max: 1,
    // En Vercel la funcion se congela entre peticiones y la conexion puede morir
    // sin aviso: se cierra pronto si nadie la usa, y conectar no espera 30 s.
    idle_timeout: 20,
    connect_timeout: 10,
  });
  return { client, db: drizzle(client) };
}

type Db = ReturnType<typeof connect>["db"];

let current = connect();

/** Siempre apunta a la conexion vigente, aunque withDbRetry la haya cambiado */
export const db = new Proxy({} as Db, {
  get(_target, property) {
    const value = Reflect.get(current.db, property, current.db);
    return typeof value === "function" ? value.bind(current.db) : value;
  },
});

class DbTimeoutError extends Error {}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new DbTimeoutError(`La base no respondio en ${ms} ms`)), ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

/**
 * Una conexion muerta no da error: la consulta se queda esperando para siempre.
 * Si tarda mas de `ms`, abre otra conexion e intenta una vez mas. `work` tiene
 * que poder repetirse sin efectos dobles.
 */
export async function withDbRetry<T>(work: () => Promise<T>, ms = 5000): Promise<T> {
  const used = current;
  try {
    return await withTimeout(work(), ms);
  } catch (error) {
    if (!(error instanceof DbTimeoutError)) throw error;
    console.warn("[db] conexion sin respuesta, se reintenta con otra");
    // Otra peticion pudo cambiarla ya; la vieja termina lo que tenga en curso
    if (current === used) {
      current = connect();
      used.client.end({ timeout: 60 }).catch(() => {});
    }
    return withTimeout(work(), ms * 2);
  }
}
