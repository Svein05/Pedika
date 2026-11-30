import { auth } from "./auth";
import { type State, type Command, execute, demoState } from "./domain";
import { executeBatch } from "./batch";
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public operationIndex?: number,
  ) {
    super(message);
  }
}
export interface Snapshot {
  state: State;
  revision: number;
}
let demo: Snapshot = { state: demoState(), revision: 0 };
export function resetDemo() {
  demo = { state: demoState(), revision: 0 };
}
async function request(path: string, body?: unknown) {
  const token = await auth?.currentUser?.getIdToken();
  if (!token) throw new Error("Inicia sesión para continuar.");
  const response = await fetch(`/api/${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const data = (await response.json()) as Snapshot & {
    error?: string;
    operationIndex?: number;
  };
  if (!response.ok)
    throw new ApiError(
      data.error ||
        "No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.",
      response.status,
      data.operationIndex,
    );
  return data as Snapshot;
}
export const load = (isDemo: boolean): Promise<Snapshot> =>
  isDemo ? Promise.resolve(structuredClone(demo)) : request("state");
export async function mutate(
  isDemo: boolean,
  snapshot: Snapshot,
  command: Command,
) {
  if (!isDemo)
    return request("commands", {
      revision: snapshot.revision,
      mutationId: crypto.randomUUID(),
      command,
    });
  demo = { state: execute(demo.state, command), revision: demo.revision + 1 };
  return structuredClone(demo);
}
export async function mutateBatch(
  isDemo: boolean,
  snapshot: Snapshot,
  commands: Command[],
  mutationId: string,
) {
  const body = { revision: snapshot.revision, mutationId, commands };
  if (new TextEncoder().encode(JSON.stringify(body)).length > 65536)
    throw new ApiError(
      "El guardado supera el tamaño permitido. Guarda menos filas.",
      413,
    );
  if (!isDemo) return request("commands/batch", body);
  demo = {
    state: executeBatch(demo.state, commands),
    revision: demo.revision + 1,
  };
  return structuredClone(demo);
}
