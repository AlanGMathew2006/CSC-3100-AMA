import assert from "node:assert/strict";
import { test } from "node:test";
import type { AddressInfo } from "node:net";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createApp } from "../backend.js";

async function withServer(
  db: SupabaseClient,
  run: (baseUrl: string) => Promise<void>,
) {
  const app = createApp({
    authenticateToken: async (token) =>
      token === "valid-test-token" ? { db, userId: "test-user" } : null,
  });
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

test("system: menu request combines API routing, menu service, and data access", async () => {
  const openLocation = {
    id: "open-location",
    name: "Open Cafe",
    campus_area: "Central",
    hours: {},
  };
  const db = {
    from(table: string) {
      const data =
        table === "meals"
          ? [
              {
                id: "pasta",
                name: "Pasta",
                restaurant: "Open Cafe",
                category: "Entrees",
                serving_windows: null,
                offerings: [
                  {
                    price: 8,
                    service_date: "2026-11-20",
                    available: true,
                    location: openLocation,
                  },
                ],
              },
            ]
          : table === "menu_combos"
            ? []
            : table === "dining_locations"
              ? [openLocation]
              : [];
      const chain = {
        select: () => chain,
        not: () => chain,
        order: () => chain,
        then: (resolve: (value: unknown) => unknown) =>
          resolve({ data, error: null }),
      };
      return chain;
    },
  } as unknown as SupabaseClient;

  await withServer(db, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/menu`, {
      headers: { Authorization: "Bearer valid-test-token" },
    });
    assert.equal(response.status, 200);
    const body = (await response.json()) as {
      items: { id: string; offerings: { price: number }[] }[];
    };
    assert.equal(body.items[0]?.id, "pasta");
    assert.equal(body.items[0]?.offerings[0]?.price, 8);
  });
});

test("system: meal-log request validates, creates through the service, and persists", async () => {
  let inserted: Record<string, unknown> | undefined;
  const db = {
    from(table: string) {
      assert.equal(table, "meal_logs");
      const chain: Record<string, unknown> = {};
      chain.insert = (row: Record<string, unknown>) => {
        inserted = row;
        return chain;
      };
      chain.select = () => chain;
      chain.single = () =>
        Promise.resolve({
          data: { id: "log-1", ...inserted },
          error: null,
        });
      return chain;
    },
  } as unknown as SupabaseClient;

  await withServer(db, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/meal-logs`, {
      method: "POST",
      headers: {
        Authorization: "Bearer valid-test-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "Test pasta",
        price: 8.25,
        calories: 620,
      }),
    });
    assert.equal(response.status, 201);
    const body = (await response.json()) as {
      id: string;
      name: string;
    };
    assert.equal(body.id, "log-1");
    assert.equal(body.name, "Test pasta");
    assert.equal(inserted?.user_id, "test-user");
  });
});

// ---------- Authentication (requireAuth) ----------

// A fake client whose queries fail with `error`, for the error-response tests.
function failingDb(error: { code?: string; message: string }): SupabaseClient {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "insert", "upsert", "update", "delete", "eq", "order"]) {
    chain[method] = () => chain;
  }
  chain.single = () => Promise.resolve({ data: null, error });
  chain.then = (resolve: (value: unknown) => unknown) => resolve({ data: null, error });
  return { from: () => chain } as unknown as SupabaseClient;
}

test("auth: a request without a token gets 401 and never reaches the data layer", async () => {
  const db = {
    from() {
      throw new Error("the data layer must not be called");
    },
  } as unknown as SupabaseClient;
  await withServer(db, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/profile`);
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: "Missing access token" });
  });
});

test("auth: an invalid or expired token gets 401", async () => {
  await withServer({} as SupabaseClient, async (baseUrl) => {
    for (const authorization of ["Bearer forged-token", "Basic dXNlcjpwYXNz"]) {
      const response = await fetch(`${baseUrl}/api/profile`, { headers: { Authorization: authorization } });
      assert.equal(response.status, 401, authorization);
      assert.deepEqual(await response.json(), { error: "Invalid or expired access token" });
    }
  });
});

test("auth: /health needs no token", async () => {
  await withServer({} as SupabaseClient, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/health`);
    assert.equal(response.status, 200);
  });
});

test("auth: the user id comes from the token, never from the request body", async () => {
  let inserted: Record<string, unknown> | undefined;
  const chain: Record<string, unknown> = {
    insert: (row: Record<string, unknown>) => {
      inserted = row;
      return chain;
    },
    select: () => chain,
    single: () => Promise.resolve({ data: { id: "log-1", ...inserted }, error: null }),
  };
  const db = { from: () => chain } as unknown as SupabaseClient;
  await withServer(db, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/meal-logs`, {
      method: "POST",
      headers: { Authorization: "Bearer valid-test-token", "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Bowl", user_id: "someone-else" }),
    });
    assert.equal(response.status, 201);
    assert.equal(inserted?.user_id, "test-user");
  });
});

// ---------- Error responses ----------

async function errorResponse(
  db: SupabaseClient,
  path: string,
  init: RequestInit = {},
): Promise<{ status: number; body: { error: string } }> {
  let result: { status: number; body: { error: string } } | undefined;
  await withServer(db, async (baseUrl) => {
    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: { Authorization: "Bearer valid-test-token", "Content-Type": "application/json", ...init.headers },
    });
    result = { status: response.status, body: (await response.json()) as { error: string } };
  });
  return result!;
}

async function quietly<T>(run: () => Promise<T>): Promise<T> {
  // 5xx errors are logged on purpose; keep the test output readable.
  const original = console.error;
  console.error = () => {};
  try {
    return await run();
  } finally {
    console.error = original;
  }
}

test("errors: a database failure is a generic 500 that hides the database message", async () => {
  const secret = 'relation "public.meal_logs" does not exist';
  const { status, body } = await quietly(() =>
    errorResponse(failingDb({ code: "42P01", message: secret }), "/api/meal-logs"),
  );
  assert.equal(status, 500);
  assert.deepEqual(body, { error: "Something went wrong. Please try again." });
});

test("errors: request-caused database errors become 4xx with a safe message", async () => {
  const cases: [string, string, RequestInit, number, string][] = [
    ["22P02", "/api/saved-meals/not-a-uuid", { method: "PUT" }, 404, "Meal not found"],
    ["23503", "/api/saved-meals/00000000-0000-0000-0000-000000000000", { method: "PUT" }, 404, "Meal not found"],
    ["23503", "/api/meal-logs", { method: "POST", body: JSON.stringify({ name: "Bowl", meal_id: "x" }) }, 400, "Unknown meal or location"],
    ["PGRST116", "/api/profile", { method: "PATCH", body: JSON.stringify({ daily_spending_target: 5 }) }, 404, "Profile not found"],
    ["23505", "/api/goals", { method: "PUT", body: JSON.stringify({ calories: 2000 }) }, 409, "Already exists"],
    ["42501", "/api/preferences", { method: "PUT", body: JSON.stringify({ theme: "dark" }) }, 403, "Not allowed"],
  ];
  for (const [code, path, init, expectedStatus, expectedMessage] of cases) {
    const raw = `violates constraint "internal_${code}_detail"`;
    const { status, body } = await errorResponse(failingDb({ code, message: raw }), path, init);
    assert.equal(status, expectedStatus, `${code} ${path}`);
    assert.deepEqual(body, { error: expectedMessage }, `${code} ${path}`);
  }
});

test("errors: a malformed JSON body is a 400, not a server error", async () => {
  const { status, body } = await errorResponse({} as SupabaseClient, "/api/meal-logs", {
    method: "POST",
    body: '{"name": ',
  });
  assert.equal(status, 400);
  assert.deepEqual(body, { error: "Invalid JSON body" });
});
