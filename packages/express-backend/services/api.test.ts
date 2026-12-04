// HTTP-level tests of errors, authentication, logging, CORS and ownership. The database is a fake
// that records every call; nothing here reaches Supabase.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { AddressInfo } from "node:net";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createApp, type AppDependencies } from "../backend.js";
import {
  consoleLog,
  corsOrigins,
  verifyToken,
  type LogEntry,
} from "./http.js";

const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const ID = "3f2b1c9a-7d4e-4a10-9b62-0c5d8e1f2a34";
const TOKEN = "valid-test-token";

const ROUTES: [string, string][] = [
  ["GET", "/api/profile"],
  ["PATCH", "/api/profile"],
  ["GET", "/api/goals"],
  ["PUT", "/api/goals"],
  ["POST", "/api/onboarding/complete"],
  ["GET", "/api/preferences"],
  ["PUT", "/api/preferences"],
  ["GET", "/api/locations"],
  ["GET", "/api/menu"],
  ["GET", "/api/meal-targets"],
  ["GET", "/api/recommendations"],
  ["GET", "/api/menu-offerings"],
  ["GET", "/api/dashboard"],
  ["GET", "/api/meal-logs"],
  ["POST", "/api/meal-logs"],
  ["DELETE", `/api/meal-logs/${ID}`],
  ["GET", "/api/saved-meals"],
  ["PUT", `/api/saved-meals/${ID}`],
  ["DELETE", `/api/saved-meals/${ID}`],
];

type Call = [method: string, ...args: unknown[]];

// Every query resolves to `result`; `calls` lists the builder methods used, in order.
function fakeDb(result: { data?: unknown; error?: unknown } = {}) {
  const calls: Call[] = [];
  const answer = { data: result.data ?? [], error: result.error ?? null };
  const chain: unknown = new Proxy(
    {},
    {
      get: (_target, method: string) =>
        method === "then"
          ? (resolve: (value: unknown) => unknown) => resolve(answer)
          : (...args: unknown[]) => {
              calls.push([method, ...args]);
              return chain;
            },
    },
  );
  const start =
    (method: string) =>
    (...args: unknown[]) => {
      calls.push([method, ...args]);
      return chain;
    };
  const db = { from: start("from"), rpc: start("rpc") } as unknown as SupabaseClient;
  return { db, calls };
}

interface Options extends Omit<AppDependencies, "log"> {
  db?: SupabaseClient;
}

type Send = (
  method: string,
  path: string,
  options?: { body?: unknown; token?: string | null; headers?: Record<string, string> },
) => Promise<{ status: number; headers: Headers; body: any }>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function withApp(
  { db = fakeDb().db, ...dependencies }: Options,
  run: (send: Send, logs: LogEntry[]) => Promise<void>,
) {
  const logs: LogEntry[] = [];
  const app = createApp({
    authenticateToken: async (token) => (token === TOKEN ? { db, userId: ME } : null),
    ...dependencies,
    log: (entry) => logs.push(entry),
  });
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const { port } = server.address() as AddressInfo;
  const send: Send = async (method, path, { body, token = TOKEN, headers = {} } = {}) => {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: {
        ...(token === null ? {} : { Authorization: `Bearer ${token}` }),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...headers,
      },
      body: typeof body === "string" || body === undefined ? body : JSON.stringify(body),
    });
    const text = await response.text();
    return {
      status: response.status,
      headers: response.headers,
      body: text && response.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text,
    };
  };
  try {
    await run(send, logs);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

// ---------- Authentication ----------

test("api: every route answers 401 without a token or with a bad one, before any data access", async () => {
  const { db, calls } = fakeDb();
  await withApp({ db }, async (send) => {
    for (const [method, path] of ROUTES) {
      const missing = await send(method, path, { token: null });
      assert.equal(missing.status, 401, `${method} ${path}`);
      assert.deepEqual(missing.body, {
        error: { code: "unauthorized", message: "Missing access token" },
      });
      const bad = await send(method, path, { token: "expired-token" });
      assert.equal(bad.status, 401, `${method} ${path}`);
      assert.deepEqual(bad.body, {
        error: { code: "unauthorized", message: "Invalid or expired access token" },
      });
    }
    const basic = await send("GET", "/api/profile", {
      token: null,
      headers: { Authorization: TOKEN },
    });
    assert.equal(basic.status, 401);
    // A body from a stranger is not even parsed.
    const junk = await send("POST", "/api/meal-logs", { token: null, body: "{nope" });
    assert.equal(junk.status, 401);
  });
  assert.deepEqual(calls, []);
});

test("api: only a rejected token counts as 401; an unreachable auth service is not", async () => {
  const client = (response: unknown) =>
    ({ auth: { getUser: async () => response } }) as unknown as SupabaseClient;
  const failure = (status?: number) => client({ data: { user: null }, error: { status, message: "x" } });

  const ok = client({ data: { user: { id: ME } }, error: null });
  assert.equal((await verifyToken(ok, TOKEN))?.userId, ME);
  for (const status of [400, 401, 403]) {
    assert.equal(await verifyToken(failure(status), TOKEN), null);
  }
  for (const status of [undefined, 0, 429, 500, 503]) {
    await assert.rejects(async () => verifyToken(failure(status), TOKEN));
  }

  await withApp(
    {
      authenticateToken: async () => {
        throw new Error("fetch failed: auth.internal.example");
      },
    },
    async (send) => {
      const response = await send("GET", "/api/profile");
      assert.equal(response.status, 500);
      assert.equal(response.body.error.code, "internal_error");
      assert.doesNotMatch(JSON.stringify(response.body), /fetch failed|example/);
    },
  );
});

// ---------- Error shape ----------

test("api: unknown endpoints and unreadable requests use the same error shape", async () => {
  await withApp({}, async (send) => {
    assert.equal((await send("GET", "/api/nothing", { token: null })).status, 401);
    for (const path of ["/api/nothing", "/nothing"]) {
      const response = await send("GET", path);
      assert.equal(response.status, 404);
      assert.deepEqual(response.body, { error: { code: "not_found", message: "No such endpoint" } });
    }

    const broken = await send("PUT", "/api/goals", { body: "{nope" });
    assert.equal(broken.status, 400);
    assert.equal(broken.body.error.code, "invalid_json");

    const huge = await send("PUT", "/api/goals", { body: { note: "a".repeat(40_000) } });
    assert.equal(huge.status, 413);
    assert.equal(huge.body.error.code, "payload_too_large");

    const form = await send("PUT", "/api/goals", {
      body: "calories=1",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    });
    assert.equal(form.status, 400);
    assert.match(form.body.error.message, /JSON object/);

    const escaped = await send("PUT", "/api/saved-meals/%E0%A4%A");
    assert.equal(escaped.status, 400);
    assert.equal(escaped.body.error.code, "invalid_request");
  });
});

test("api: invalid params, query and body answer 400 without touching the database", async () => {
  const { db, calls } = fakeDb();
  const cases: [string, string, unknown, RegExp][] = [
    ["PATCH", "/api/profile", { dining_dollars_balance: -1 }, /dining_dollars_balance/],
    ["PUT", "/api/goals", { calories: "lots" }, /calories/],
    ["POST", "/api/onboarding/complete", { calories: 2000 }, /is required/],
    ["PUT", "/api/preferences", { allergens: ["gravel"] }, /known allergen/],
    ["POST", "/api/meal-logs", { name: "a", price: 0 }, /price/],
    ["DELETE", "/api/meal-logs/1", undefined, /logId/],
    ["PUT", "/api/saved-meals/pasta", undefined, /mealId/],
    ["DELETE", "/api/saved-meals/pasta", undefined, /mealId/],
    ["GET", "/api/menu?open_now=maybe", undefined, /open_now/],
    ["GET", "/api/meal-targets?meals_remaining=9", undefined, /meals_remaining/],
    ["GET", "/api/recommendations?limit=0", undefined, /limit/],
    ["GET", "/api/recommendations?location_id=x", undefined, /location_id/],
    ["GET", "/api/menu-offerings?service_date=soon", undefined, /service_date/],
    ["GET", "/api/dashboard?day_start=x", undefined, /day_start/],
    ["GET", "/api/meal-logs?from=x", undefined, /from/],
  ];
  await withApp({ db }, async (send) => {
    for (const [method, path, body, message] of cases) {
      const response = await send(method, path, { body });
      assert.equal(response.status, 400, `${method} ${path}`);
      assert.deepEqual(Object.keys(response.body), ["error"]);
      assert.equal(response.body.error.code, "invalid_request");
      assert.match(response.body.error.message, message);
    }
  });
  assert.deepEqual(calls, []);
});

test("api: database errors map to status codes without leaking internals", async () => {
  const cases: [string, number, string][] = [
    ["23505", 409, "conflict"],
    ["23503", 409, "conflict"],
    ["23514", 400, "invalid_request"],
    ["42501", 403, "forbidden"],
    ["PGRST116", 404, "not_found"],
    ["PGRST301", 401, "unauthorized"],
    ["XX000", 500, "internal_error"],
  ];
  for (const [code, status, errorCode] of cases) {
    const { db } = fakeDb({
      error: {
        code,
        message: 'relation "secret_table" violates constraint "secret_check"',
        details: "Key (email)=(student@example.edu)",
        hint: "secret hint",
      },
    });
    await withApp({ db }, async (send, logs) => {
      const response = await send("GET", "/api/profile");
      assert.equal(response.status, status, code);
      assert.equal(response.body.error.code, errorCode);
      assert.deepEqual(Object.keys(response.body.error), ["code", "message"]);
      assert.doesNotMatch(JSON.stringify(response.body), /secret|example\.edu|stack/);
      // Details can quote row values, so they are not logged either.
      assert.doesNotMatch(JSON.stringify(logs), /example\.edu|secret hint/);
      const requestId = response.headers.get("x-request-id");
      const serverError = logs.find((entry) => entry.level === "error");
      assert.equal(Boolean(serverError), status === 500, code);
      if (serverError) assert.equal(serverError.request_id, requestId);
    });
  }
});

test("api: unexpected exceptions are logged with their stack but answered plainly", async () => {
  const db = {
    from() {
      throw new TypeError("cannot read secret internals");
    },
  } as unknown as SupabaseClient;
  await withApp({ db }, async (send, logs) => {
    const response = await send("GET", "/api/goals");
    assert.equal(response.status, 500);
    assert.deepEqual(response.body, {
      error: { code: "internal_error", message: "Something went wrong. Please try again." },
    });
    const logged = logs.find((entry) => entry.level === "error");
    assert.match(JSON.stringify(logged), /cannot read secret internals/);
    assert.match(JSON.stringify(logged), /"stack"/);
  });
});

test("api: missing records answer 404", async () => {
  await withApp({ db: fakeDb({ data: [] }).db }, async (send) => {
    const response = await send("DELETE", `/api/meal-logs/${ID}`);
    assert.equal(response.status, 404);
    assert.equal(response.body.error.message, "Meal log not found");
  });
  const { db } = fakeDb({
    error: { code: "23503", message: 'violates foreign key constraint "saved_meals_meal_id_fkey"' },
  });
  await withApp({ db }, async (send) => {
    const response = await send("PUT", `/api/saved-meals/${ID}`);
    assert.equal(response.status, 404);
    assert.equal(response.body.error.message, "Meal not found");
  });
});

// ---------- Request id and logging ----------

test("api: each request gets an id header and one log line without tokens or personal data", async () => {
  await withApp({ db: fakeDb({ data: [{ id: ID }] }).db }, async (send, logs) => {
    const first = await send("DELETE", `/api/meal-logs/${ID}?note=student@example.edu`);
    const second = await send("GET", "/health", { token: null });
    const third = await send("GET", "/api/profile", { token: "stolen-token" });
    assert.equal(first.status, 204);
    const ids = [first, second, third].map((r) => r.headers.get("x-request-id"));
    assert.ok(ids.every((id) => id && /^[0-9a-f-]{36}$/.test(id)));
    assert.equal(new Set(ids).size, 3);

    const lines = logs.filter((entry) => entry.msg === "request");
    assert.equal(lines.length, 3);
    assert.deepEqual(lines.map((line) => line.request_id), ids);
    const [removed] = lines;
    assert.deepEqual(Object.keys(removed as LogEntry).sort(), [
      "duration_ms", "level", "method", "msg", "request_id", "route", "status",
    ]);
    assert.equal(removed?.method, "DELETE");
    assert.equal(removed?.route, "/api/meal-logs/:logId");
    assert.equal(removed?.status, 204);
    assert.equal(typeof removed?.duration_ms, "number");
    assert.equal(lines[1]?.route, "/health");
    assert.equal(lines[2]?.route, "/api/profile");
    assert.equal(lines[2]?.status, 401);
    const everything = JSON.stringify(logs);
    for (const secret of [TOKEN, "stolen-token", "example.edu", ID, ME]) {
      assert.ok(!everything.includes(secret), secret);
    }
  });
});

test("api: the default logger writes a single JSON line", (t) => {
  const lines: string[] = [];
  t.mock.method(console, "log", (line: string) => lines.push(line));
  consoleLog({ level: "info", msg: "request", request_id: "r1", status: 200 });
  t.mock.restoreAll();
  assert.equal(lines.length, 1);
  assert.ok(!lines[0]?.includes("\n"));
  const entry = JSON.parse(lines[0] as string) as Record<string, unknown>;
  assert.equal(entry.request_id, "r1");
  assert.ok(!Number.isNaN(Date.parse(String(entry.time))));
});

// ---------- CORS ----------

test("api: CORS origins come from CORS_ORIGIN, with the dev origin as default", async () => {
  assert.deepEqual(corsOrigins(undefined), ["http://localhost:5173"]);
  assert.deepEqual(corsOrigins(" "), ["http://localhost:5173"]);
  assert.deepEqual(corsOrigins("https://a.example/, https://b.example,"), [
    "https://a.example",
    "https://b.example",
  ]);

  const previous = process.env.CORS_ORIGIN;
  process.env.CORS_ORIGIN = "https://app.example";
  try {
    await withApp({}, async (send) => {
      const preflight = await send("OPTIONS", "/api/profile", {
        token: null,
        headers: { Origin: "https://app.example", "Access-Control-Request-Method": "PATCH" },
      });
      assert.equal(preflight.status, 204);
      assert.equal(preflight.headers.get("access-control-allow-origin"), "https://app.example");
      const allowed = await send("GET", "/health", { headers: { Origin: "https://app.example" } });
      assert.equal(allowed.headers.get("access-control-expose-headers"), "X-Request-Id");
      const stranger = await send("GET", "/health", { headers: { Origin: "https://evil.example" } });
      assert.equal(stranger.headers.get("access-control-allow-origin"), null);
      assert.equal(stranger.headers.get("x-powered-by"), null);
    });
  } finally {
    if (previous === undefined) delete process.env.CORS_ORIGIN;
    else process.env.CORS_ORIGIN = previous;
  }
});

// ---------- Ownership ----------

test("api: writes use the signed-in user's id, never one from the request", async () => {
  const intruder = { id: OTHER, user_id: OTHER, userId: OTHER };
  const writes: [string, string, Record<string, unknown>, string][] = [
    ["PUT", "/api/goals", { calories: 1800 }, "upsert"],
    ["PUT", "/api/preferences", { theme: "dark", created_at: "x" }, "upsert"],
    ["POST", "/api/meal-logs", { name: "Bowl" }, "insert"],
    ["PUT", `/api/saved-meals/${ID}`, {}, "upsert"],
  ];
  for (const [method, path, body, operation] of writes) {
    const { db, calls } = fakeDb({ data: {} });
    await withApp({ db }, async (send) => {
      const response = await send(method, `${path}?user_id=${OTHER}`, {
        body: { ...body, ...intruder },
      });
      assert.ok(response.status < 300, `${method} ${path}: ${response.status}`);
    });
    const row = calls.find(([name]) => name === operation)?.[1] as Record<string, unknown>;
    assert.equal(row.user_id, ME, path);
    assert.ok(!JSON.stringify(calls).includes(OTHER), path);
  }
});

test("api: profile updates and onboarding ignore another user's id", async () => {
  const profile = fakeDb({ data: {} });
  await withApp({ db: profile.db }, async (send) => {
    const response = await send("PATCH", "/api/profile", {
      body: { dining_dollars_balance: 5, id: OTHER, user_id: OTHER },
    });
    assert.equal(response.status, 200);
  });
  assert.deepEqual(profile.calls.find(([name]) => name === "update"), [
    "update",
    { dining_dollars_balance: 5 },
  ]);
  assert.deepEqual(profile.calls.find(([name]) => name === "eq"), ["eq", "id", ME]);

  const onboarding = fakeDb();
  await withApp({ db: onboarding.db }, async (send) => {
    const response = await send("POST", "/api/onboarding/complete", {
      body: {
        dining_dollars_balance: 500,
        daily_spending_target: 20,
        calories: 2000,
        protein_g: 100,
        carbs_g: 250,
        fat_g: 70,
        user_id: OTHER,
        p_user_id: OTHER,
      },
    });
    assert.equal(response.status, 200);
  });
  assert.equal(onboarding.calls[0]?.[1], "complete_onboarding_with_preferences");
  assert.ok(!JSON.stringify(onboarding.calls).includes(OTHER));
});

test("api: reads and deletes are filtered to the signed-in user", async () => {
  const requests: [string, string, string][] = [
    ["GET", "/api/profile", "id"],
    ["GET", "/api/goals", "user_id"],
    ["GET", "/api/preferences", "user_id"],
    ["GET", "/api/meal-logs", "user_id"],
    ["DELETE", `/api/meal-logs/${ID}`, "user_id"],
    ["GET", "/api/saved-meals", "user_id"],
    ["DELETE", `/api/saved-meals/${ID}`, "user_id"],
  ];
  for (const [method, path, column] of requests) {
    const { db, calls } = fakeDb({ data: [{ id: ID }] });
    await withApp({ db }, async (send) => {
      const response = await send(method, `${path}?user_id=${OTHER}&id=${OTHER}`);
      assert.ok(response.status < 300, `${method} ${path}: ${response.status}`);
    });
    assert.ok(
      calls.some(([name, field, value]) => name === "eq" && field === column && value === ME),
      `${method} ${path}`,
    );
    assert.ok(!JSON.stringify(calls).includes(OTHER), path);
  }
});
