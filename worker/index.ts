import { createRemoteJWKSet, jwtVerify } from "jose";
import { z } from "zod";
import type { InferEnv, UnwrapConfig } from "cf/config";
import {
  collections,
  commandSchema,
  emptyState,
  execute,
  type State,
} from "../src/domain";
import { batchSchema, BatchError, executeBatch } from "../src/batch";

// Public Google signing keys only. No mutable user data is cached between requests.
const googleKeys = createRemoteJWKSet(
  new URL(
    "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
  ),
);
export type Bindings = InferEnv<
  UnwrapConfig<
    UnwrapConfig<typeof import("../cloudflare.config").default>["worker"]
  >
>;
const envelope = z.object({
  mutationId: z.uuid(),
  revision: z.number().int().nonnegative(),
  command: commandSchema,
});
const batchEnvelope = z.object({
  mutationId: z.uuid(),
  revision: z.number().int().nonnegative(),
  commands: batchSchema,
});
function json(value: unknown, status = 200) {
  return Response.json(value, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    },
  });
}
async function owner(request: Request, env: Bindings) {
  if (!env.FIREBASE_PROJECT_ID)
    throw new HttpError(503, "El acceso todavía no está configurado.");
  const bearer = request.headers.get("Authorization");
  if (!bearer?.startsWith("Bearer "))
    throw new HttpError(401, "Inicia sesión para continuar.");
  try {
    const { payload } = await jwtVerify(bearer.slice(7), googleKeys, {
      issuer: `https://securetoken.google.com/${env.FIREBASE_PROJECT_ID}`,
      audience: env.FIREBASE_PROJECT_ID,
      algorithms: ["RS256"],
      requiredClaims: ["exp", "iat", "sub", "auth_time"],
    });
    if (
      !payload.sub ||
      payload.sub.length > 128 ||
      typeof payload.auth_time !== "number" ||
      payload.auth_time > Date.now() / 1000 ||
      typeof payload.iat !== "number" ||
      payload.iat > Date.now() / 1000 ||
      payload.email_verified !== true
    )
      throw new Error("Invalid identity");
    return payload.sub;
  } catch {
    throw new HttpError(
      401,
      "Tu sesión no es válida o tu correo no está verificado. Vuelve a iniciar sesión.",
    );
  }
}
class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public operationIndex?: number,
  ) {
    super(message);
  }
}
async function readState(db: D1Database, uid: string) {
  // D1 batch reads execute in a single transaction, keeping revision and data consistent.
  const [businesses, records] = await db.batch([
    db.prepare("SELECT revision,name FROM businesses WHERE owner=?").bind(uid),
    db
      .prepare(
        "SELECT collection,body FROM records WHERE owner=? ORDER BY rowid",
      )
      .bind(uid),
  ]);
  const business = businesses.results[0] as
    { revision: number; name: string } | undefined;
  const state = emptyState();
  state.name = business?.name || "";
  for (const row of records.results as {
    collection: (typeof collections)[number];
    body: string;
  }[]) {
    if (collections.includes(row.collection))
      (state[row.collection] as unknown[]).push(JSON.parse(row.body));
  }
  return { state, revision: business?.revision || 0 };
}
export async function handle(
  request: Request,
  env: Bindings,
): Promise<Response> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
  try {
    if (url.pathname === "/api/health" && request.method === "GET")
      return json({
        status: "ok",
        configured: Boolean(env.FIREBASE_PROJECT_ID && env.DB),
      });
    if (!env.DB)
      throw new HttpError(503, "La base de datos todavía no está configurada.");
    if (!["GET", "POST"].includes(request.method))
      return json({ error: "Método no permitido." }, 405);
    const uid = await owner(request, env);
    if (url.pathname === "/api/state" && request.method === "GET")
      return json(await readState(env.DB, uid));
    const isBatch = url.pathname === "/api/commands/batch";
    if (
      (!isBatch && url.pathname !== "/api/commands") ||
      request.method !== "POST"
    )
      return json({ error: "Ruta no encontrada." }, 404);
    if (request.headers.get("Origin") !== url.origin)
      throw new HttpError(403, "Origen no permitido.");
    if (!request.headers.get("Content-Type")?.includes("application/json"))
      throw new HttpError(415, "El formato debe ser JSON.");
    // Bound streaming reads as Content-Length cannot be trusted.
    const reader = request.body?.getReader();
    if (!reader) throw new HttpError(400, "Falta el contenido.");
    const parts: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.length;
      if (size > 65536) {
        await reader.cancel();
        throw new HttpError(413, "El formulario supera el tamaño permitido.");
      }
      parts.push(chunk.value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const part of parts) {
      bytes.set(part, offset);
      offset += part.length;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      throw new HttpError(400, "El contenido no es JSON válido.");
    }
    const validation = (isBatch ? batchEnvelope : envelope).safeParse(parsed);
    if (!validation.success) {
      const path = validation.error.issues[0]?.path;
      throw new HttpError(
        400,
        "Revisa los campos del formulario, sus montos y fechas.",
        path?.[0] === "commands" && typeof path[1] === "number"
          ? path[1]
          : undefined,
      );
    }
    const { mutationId, revision } = validation.data;
    const prior = await env.DB.prepare(
      "SELECT id FROM mutations WHERE owner=? AND id=?",
    )
      .bind(uid, mutationId)
      .first();
    if (prior) return json(await readState(env.DB, uid));
    const snapshot = await readState(env.DB, uid);
    if (snapshot.revision !== revision)
      throw new HttpError(
        409,
        "Los datos cambiaron en otra ventana. Recarga antes de continuar.",
      );
    let next: State;
    try {
      next =
        "commands" in validation.data
          ? executeBatch(snapshot.state, validation.data.commands)
          : execute(snapshot.state, validation.data.command);
    } catch (e) {
      throw new HttpError(
        422,
        e instanceof Error ? e.message : "No se pudo completar la operación.",
        e instanceof BatchError ? e.operationIndex : undefined,
      );
    }
    const stamp = new Date().toISOString();
    const statements = [
      env.DB.prepare(
        "INSERT OR IGNORE INTO businesses(owner,updated_at) VALUES(?,?)",
      ).bind(uid, stamp),
      env.DB.prepare(
        "INSERT INTO mutations(owner,id,expected_revision,created_at) VALUES(?,?,?,?)",
      ).bind(uid, mutationId, revision, stamp),
    ];
    for (const collection of collections) {
      const oldRecords = new Map(
        snapshot.state[collection].map((record) => [
          record.id,
          JSON.stringify(record),
        ]),
      );
      for (const record of next[collection]) {
        const body = JSON.stringify(record);
        if (body !== oldRecords.get(record.id))
          statements.push(
            env.DB.prepare(
              "INSERT INTO records(owner,collection,id,body) VALUES(?,?,?,?) ON CONFLICT(owner,collection,id) DO UPDATE SET body=excluded.body",
            ).bind(uid, collection, record.id, body),
          );
      }
    }
    statements.push(
      env.DB.prepare(
        "UPDATE businesses SET revision=revision+1,name=?,updated_at=? WHERE owner=?",
      ).bind(next.name, stamp, uid),
    );
    // A revision trigger rejects concurrent mutations and rolls the entire batch back.
    try {
      await env.DB.batch(statements);
    } catch (e) {
      if (
        e instanceof Error &&
        /revision_conflict|UNIQUE constraint failed: mutations/.test(e.message)
      )
        throw new HttpError(
          409,
          "Los datos cambiaron. Recarga y comprueba el historial antes de repetir la operación.",
        );
      throw e;
    }
    return json({ state: next, revision: revision + 1 });
  } catch (e) {
    if (e instanceof HttpError)
      return json(
        { error: e.message, operationIndex: e.operationIndex },
        e.status,
      );
    console.error(
      JSON.stringify({
        event: "request_failed",
        path: url.pathname,
        requestId: request.headers.get("cf-ray"),
      }),
    );
    return json(
      {
        error:
          "No se pudo completar la operación. Revisa tu conexión o inténtalo más tarde.",
      },
      500,
    );
  }
}
export default { fetch: handle } satisfies ExportedHandler<Bindings>;
