import {
  beforeAll,
  beforeEach,
  afterEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { generateKeyPair, SignJWT } from "jose";
const signing = vi.hoisted(() => ({
  publicKey: undefined as CryptoKey | undefined,
}));
vi.mock("jose", async (importOriginal) => ({
  ...(await importOriginal<typeof import("jose")>()),
  createRemoteJWKSet: () => async () => signing.publicKey,
}));
import { handle, type Bindings } from "../worker/index";
let privateKey: CryptoKey;
let sqlite: DatabaseSync;
let env: Bindings;
class Statement {
  values: (string | number | null)[] = [];
  constructor(public sql: string) {}
  bind(...values: (string | number | null)[]) {
    this.values = values;
    return this;
  }
  async first() {
    return sqlite.prepare(this.sql).get(...this.values) || null;
  }
  async all() {
    return { results: sqlite.prepare(this.sql).all(...this.values) };
  }
}
beforeAll(async () => {
  const pair = await generateKeyPair("RS256");
  privateKey = pair.privateKey;
  signing.publicKey = pair.publicKey;
});
beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  sqlite.exec(
    readFileSync(
      new URL("../migrations/0001_initial.sql", import.meta.url),
      "utf8",
    ),
  );
  const db = {
    prepare: (sql: string) => new Statement(sql),
    batch: async (statements: Statement[]) => {
      sqlite.exec("BEGIN");
      try {
        const result = [];
        for (const statement of statements) result.push(await statement.all());
        sqlite.exec("COMMIT");
        return result;
      } catch (e) {
        sqlite.exec("ROLLBACK");
        throw e;
      }
    },
  };
  env = {
    DB: db as unknown as D1Database,
    ASSETS: { fetch: async () => new Response("static") } as unknown as Fetcher,
    FIREBASE_PROJECT_ID: "pedika-test",
  };
});
afterEach(() => sqlite.close());
async function token(sub = "user-a", claims: Record<string, unknown> = {}) {
  return new SignJWT({
    email_verified: true,
    auth_time: Math.floor(Date.now() / 1000),
    ...claims,
  })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer("https://securetoken.google.com/pedika-test")
    .setAudience("pedika-test")
    .setSubject(sub)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(privateKey);
}
async function call(
  path: string,
  body?: unknown,
  sub = "user-a",
  jwt?: string,
) {
  return handle(
    new Request(`https://pedika.example/api/${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${jwt || (await token(sub))}`,
        Origin: "https://pedika.example",
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    }),
    env,
  );
}
const createClient = (
  revision = 0,
  mutationId = crypto.randomUUID(),
  name = "Carolina",
) => ({
  revision,
  mutationId,
  command: {
    type: "client",
    client: { id: crypto.randomUUID(), name, phone: "", notes: "" },
  },
});
describe("authenticated API and transactional persistence", () => {
  it("saves an entire batch once and isolates its records from other owners", async () => {
    const body = {
      revision: 0,
      mutationId: crypto.randomUUID(),
      commands: [
        createClient().command,
        createClient(0, crypto.randomUUID(), "Segunda").command,
      ],
    };
    expect((await call("commands/batch", body)).status).toBe(200);
    expect((await call("commands/batch", body)).status).toBe(200);
    const state = (await (await call("state")).json()) as {
      state: { clients: unknown[]; events: unknown[] };
      revision: number;
    };
    expect(state.revision).toBe(1);
    expect(state.state.clients).toHaveLength(2);
    expect(state.state.events).toHaveLength(2);
    const other = (await (
      await call("state", undefined, "user-b")
    ).json()) as typeof state;
    expect(other.state.clients).toHaveLength(0);
    expect(
      (
        await call("commands/batch", {
          ...body,
          mutationId: crypto.randomUUID(),
        })
      ).status,
    ).toBe(409);
  });
  it("rejects a failed batch atomically and reports the failing operation", async () => {
    const body = {
      revision: 0,
      mutationId: crypto.randomUUID(),
      commands: [
        createClient().command,
        { type: "stock", productId: "missing", quantity: 1, reason: "Conteo" },
      ],
    };
    const response = await call("commands/batch", body);
    expect(response.status).toBe(422);
    expect(
      ((await response.json()) as { operationIndex: number }).operationIndex,
    ).toBe(1);
    const state = (await (await call("state")).json()) as {
      state: { clients: unknown[] };
      revision: number;
    };
    expect(state.revision).toBe(0);
    expect(state.state.clients).toHaveLength(0);
  });
  it("bounds batch operations and streaming body size", async () => {
    expect(
      (
        await call("commands/batch", {
          revision: 0,
          mutationId: crypto.randomUUID(),
          commands: Array.from({ length: 21 }, () => createClient().command),
        })
      ).status,
    ).toBe(400);
    const response = await handle(
      new Request("https://pedika.example/api/commands/batch", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${await token()}`,
          Origin: "https://pedika.example",
          "Content-Type": "application/json",
        },
        body: "x".repeat(65537),
      }),
      env,
    );
    expect(response.status).toBe(413);
  });
  it("rejects missing, forged and unverified identities", async () => {
    expect(
      (await handle(new Request("https://pedika.example/api/state"), env))
        .status,
    ).toBe(401);
    expect((await call("state", undefined, "user-a", "forged")).status).toBe(
      401,
    );
    expect(
      (
        await call(
          "state",
          undefined,
          "user-a",
          await token("user-a", { email_verified: false }),
        )
      ).status,
    ).toBe(401);
  });
  it("rejects tokens from another project", async () => {
    const jwt = await new SignJWT({ email_verified: true, auth_time: 1 })
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer("https://securetoken.google.com/other")
      .setAudience("other")
      .setSubject("user-a")
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(privateKey);
    expect((await call("state", undefined, "user-a", jwt)).status).toBe(401);
  });
  it("persists records and isolates tenants even with a supplied owner", async () => {
    const response = await call("commands", {
      ...createClient(),
      owner: "user-b",
    });
    expect(response.status).toBe(200);
    const a = (await (await call("state")).json()) as {
      state: { clients: unknown[] };
      revision: number;
    };
    const b = (await (
      await call("state", undefined, "user-b")
    ).json()) as typeof a;
    expect(a.state.clients).toHaveLength(1);
    expect(a.revision).toBe(1);
    expect(b.state.clients).toHaveLength(0);
  });
  it("deduplicates retries and rejects stale revisions", async () => {
    const c = createClient();
    expect((await call("commands", c)).status).toBe(200);
    expect((await call("commands", c)).status).toBe(200);
    expect((await call("commands", createClient())).status).toBe(409);
    const result = (await (await call("state")).json()) as {
      state: { clients: unknown[] };
    };
    expect(result.state.clients).toHaveLength(1);
  });
  it("persists a complete batch once, isolates owners, and rejects stale batches", async () => {
    const batch = {
      revision: 0,
      mutationId: crypto.randomUUID(),
      commands: [
        createClient().command,
        createClient(0, crypto.randomUUID(), "Patricia").command,
      ],
      owner: "user-b",
    };
    expect((await call("commands/batch", batch)).status).toBe(200);
    expect((await call("commands/batch", batch)).status).toBe(200);
    const a = (await (await call("state")).json()) as {
      revision: number;
      state: { clients: unknown[]; events: unknown[] };
    };
    expect(a.revision).toBe(1);
    expect(a.state.clients).toHaveLength(2);
    expect(a.state.events).toHaveLength(2);
    const b = (await (
      await call("state", undefined, "user-b")
    ).json()) as typeof a;
    expect(b.state.clients).toHaveLength(0);
    expect(
      (
        await call("commands/batch", {
          ...batch,
          mutationId: crypto.randomUUID(),
        })
      ).status,
    ).toBe(409);
  });
  it("reports a failed operation index and leaves no partial batch data", async () => {
    const response = await call("commands/batch", {
      revision: 0,
      mutationId: crypto.randomUUID(),
      commands: [
        createClient().command,
        { type: "stock", productId: "missing", quantity: 1, reason: "Conteo" },
      ],
    });
    expect(response.status).toBe(422);
    expect(
      ((await response.json()) as { operationIndex: number }).operationIndex,
    ).toBe(1);
    const saved = (await (await call("state")).json()) as {
      revision: number;
      state: { clients: unknown[]; events: unknown[] };
    };
    expect(saved.revision).toBe(0);
    expect(saved.state.clients).toHaveLength(0);
    expect(saved.state.events).toHaveLength(0);
  });
  it("rolls back writes when a revision guard detects a race", () => {
    sqlite.exec(
      "INSERT INTO businesses(owner,revision,updated_at) VALUES('a',1,'now')",
    );
    expect(() => {
      sqlite.exec("BEGIN");
      try {
        sqlite.exec(
          "INSERT INTO mutations VALUES('a','m',0,'now'); UPDATE businesses SET name='bad' WHERE owner='a'",
        );
        sqlite.exec("COMMIT");
      } catch (e) {
        sqlite.exec("ROLLBACK");
        throw e;
      }
    }).toThrow("revision_conflict");
    expect(
      sqlite.prepare("SELECT name FROM businesses WHERE owner='a'").get()?.name,
    ).toBe("");
  });
  it("rejects cross-origin commands, invalid data and unknown routes", async () => {
    const request = new Request("https://pedika.example/api/commands", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${await token()}`,
        Origin: "https://evil.example",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(createClient()),
    });
    expect((await handle(request, env)).status).toBe(403);
    expect(
      (
        await call("commands", {
          ...createClient(),
          command: { type: "payment", amount: -1 },
        })
      ).status,
    ).toBe(400);
    expect((await call("missing")).status).toBe(404);
  });
  it("keeps private responses out of caches and does not expose internal errors", async () => {
    expect((await call("state")).headers.get("Cache-Control")).toBe("no-store");
    env.DB = undefined as unknown as D1Database;
    expect((await call("state")).status).toBe(503);
  });
});
