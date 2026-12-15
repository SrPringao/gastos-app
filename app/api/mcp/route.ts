import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { validateApiToken } from "@/lib/api-tokens";
import { buildMcpServer } from "@/lib/mcp/server";

export const dynamic = "force-dynamic";

function rpcError(status: number, code: number, message: string, headers: Record<string, string>) {
  return Response.json(
    { jsonrpc: "2.0", error: { code, message }, id: null },
    { status, headers: { "cache-control": "no-store", ...headers } }
  );
}

/**
 * Servidor MCP (Streamable HTTP, sin sesion). Usa los mismos tokens que los
 * Atajos. Solo acepta Bearer, nunca la cookie: asi otra pagina abierta en el
 * navegador no puede operar a nombre del usuario.
 */
export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  const owner = token ? await validateApiToken(token) : null;
  if (!owner) {
    return rpcError(401, -32001, "Token inválido, vencido o revocado", { "www-authenticate": "Bearer" });
  }

  const server = await buildMcpServer(owner.userId);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    void server.close();
  }
}

// Sin sesion no hay stream que abrir (GET) ni que cerrar (DELETE)
function notAllowed() {
  return rpcError(405, -32000, "Usa POST", { allow: "POST" });
}

export const GET = notAllowed;
export const DELETE = notAllowed;
