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
  return { from: () => chain, rpc: () => Promise.resolve({ data: null, error }) } as unknown as SupabaseClient;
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

// ---------- Profile targets: saving, validation and use by matching and tracking ----------

type Row = Record<string, unknown>;

// An in-memory stand-in for the user-scoped Supabase client: eq() and is() filter rows, upsert()
// merges on user_id, update() changes the filtered rows. Other filters (order, gte, not) are
// ignored. rpc("delete_meal_log") acts like the SQL function for the signed-in "test-user": it
// marks the caller's log deleted once and refunds what it charged (the full rules, such as balance
// edits after the charge, are tested in supabase/tests/meal_log_refunds.test.sql).
function memoryDb(tables: Record<string, Row[]>): SupabaseClient {
  return {
    rpc(name: string, args: { p_log_id: string }) {
      assert.equal(name, "delete_meal_log");
      const log = tables.meal_logs?.find(
        (r) => r.id === args.p_log_id && r.user_id === "test-user" && r.deleted_at == null,
      );
      if (!log) return Promise.resolve({ data: null, error: null });
      log.deleted_at = new Date().toISOString();
      const refunded = Number(log.dining_dollars_charged ?? 0);
      const profile = tables.profiles?.find((r) => r.id === "test-user");
      if (profile) profile.dining_dollars_balance = Number(profile.dining_dollars_balance) + refunded;
      return Promise.resolve({ data: refunded, error: null });
    },
    from(table: string) {
      const filters: [string, unknown][] = [];
      const nullFilters: string[] = [];
      let write: { kind: "upsert" | "update"; row: Row } | null = null;
      const rows = () => {
        const all = (tables[table] ??= []);
        if (write?.kind === "upsert") {
          const existing = all.find((r) => r.user_id === write!.row.user_id);
          if (existing) Object.assign(existing, write.row);
          else all.push({ ...write.row });
          return all.filter((r) => r.user_id === write!.row.user_id);
        }
        const matched = all.filter(
          (r) =>
            filters.every(([key, value]) => r[key] === value) && nullFilters.every((key) => r[key] == null),
        );
        if (write?.kind === "update") for (const r of matched) Object.assign(r, write.row);
        return matched;
      };
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "order", "not", "gte", "lte"]) chain[method] = () => chain;
      chain.eq = (key: string, value: unknown) => (filters.push([key, value]), chain);
      chain.is = (key: string) => (nullFilters.push(key), chain);
      chain.upsert = (row: Row) => ((write = { kind: "upsert", row }), chain);
      chain.update = (row: Row) => ((write = { kind: "update", row }), chain);
      chain.maybeSingle = () => Promise.resolve({ data: rows()[0] ?? null, error: null });
      chain.single = () => {
        const [row] = rows();
        return Promise.resolve(
          row ? { data: row, error: null } : { data: null, error: { code: "PGRST116", message: "0 rows" } },
        );
      };
      chain.then = (resolve: (value: unknown) => unknown) => resolve({ data: rows(), error: null });
      return chain;
    },
  } as unknown as SupabaseClient;
}

type UserTables = Record<
  "profiles" | "user_goals" | "user_preferences" | "meal_logs" | "dining_locations" | "meals" | "menu_combos",
  Row[]
>;

function signedInUserTables(): UserTables {
  return {
    profiles: [
      { id: "test-user", dining_dollars_balance: 100, daily_spending_target: 20, onboarding_completed: true },
      { id: "other-user", dining_dollars_balance: 999, daily_spending_target: 99, onboarding_completed: true },
    ],
    user_goals: [{ user_id: "test-user", calories: 2000, protein_g: 100, carbs_g: 250, fat_g: 70 }],
    user_preferences: [],
    // $4 already spent today, with 300 kcal and 20 g protein eaten.
    meal_logs: [
      {
        id: "log-1",
        user_id: "test-user",
        name: "Bagel",
        price: 4,
        dining_dollars_charged: 4,
        calories: 300,
        protein_g: 20,
        eaten_at: new Date().toISOString(),
      },
    ],
    dining_locations: [],
    meals: [],
    menu_combos: [],
  };
}

// The fields these tests read from /api/meal-targets, /api/goals, /api/profile and /api/dashboard.
interface ApiBody {
  error: string;
  refunded: number;
  budget: number;
  spent_today: number;
  calories: number;
  carbs_g: number;
  targets: Record<string, number | null>;
  goals: Record<string, number | null>;
  profile: Record<string, unknown>;
  today: Record<string, number>;
}

async function call(baseUrl: string, path: string, init: RequestInit = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: { Authorization: "Bearer valid-test-token", "Content-Type": "application/json" },
  });
  return { status: response.status, body: (await response.json()) as ApiBody };
}

test("targets: saved nutrition goals are used by the next meal-targets request and the dashboard", async () => {
  const tables = signedInUserTables();
  await withServer(memoryDb(tables), async (baseUrl) => {
    const before = await call(baseUrl, "/api/meal-targets?meals_remaining=2");
    assert.equal(before.status, 200);
    assert.equal(before.body.targets.calories, 850); // (2000 - 300) / 2
    assert.equal(before.body.targets.protein_g, 40); // (100 - 20) / 2

    const saved = await call(baseUrl, "/api/goals", {
      method: "PUT",
      body: JSON.stringify({ calories: 1500, protein_g: 160 }),
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.calories, 1500);
    assert.equal(saved.body.carbs_g, 250); // goals not sent are kept

    const after = await call(baseUrl, "/api/meal-targets?meals_remaining=2");
    assert.equal(after.body.targets.calories, 600); // (1500 - 300) / 2
    assert.equal(after.body.targets.protein_g, 70); // (160 - 20) / 2
    assert.equal(after.body.targets.carbs_g, 125);

    const dashboard = await call(baseUrl, "/api/dashboard");
    assert.equal(dashboard.body.goals.calories, 1500);
    assert.equal(dashboard.body.goals.protein_g, 160);
  });
});

test("targets: a missing goal stays out of matching instead of becoming 0", async () => {
  const tables = signedInUserTables();
  tables.user_goals = [{ user_id: "test-user", calories: 2000, protein_g: null, carbs_g: null, fat_g: null }];
  await withServer(memoryDb(tables), async (baseUrl) => {
    const { body } = await call(baseUrl, "/api/meal-targets?meals_remaining=1");
    assert.equal(body.targets.calories, 1700);
    assert.equal(body.targets.protein_g, null);
  });
});

test("targets: goals must be whole numbers of 0 or more, and fiber is no longer stored", async () => {
  const tables = signedInUserTables();
  await withServer(memoryDb(tables), async (baseUrl) => {
    for (const [body, error] of [
      [{ calories: 1800.5 }, "calories must be a whole number"],
      [{ protein_g: -1 }, "protein_g must be a non-negative number"],
      [{ fat_g: "70" }, "fat_g must be a non-negative number"],
    ] as const) {
      const response = await call(baseUrl, "/api/goals", { method: "PUT", body: JSON.stringify(body) });
      assert.equal(response.status, 400, JSON.stringify(body));
      assert.deepEqual(response.body, { error });
    }
    await call(baseUrl, "/api/goals", { method: "PUT", body: JSON.stringify({ calories: 1900, fiber_g: 30 }) });
    assert.equal(tables.user_goals[0]?.calories, 1900);
    assert.equal("fiber_g" in tables.user_goals[0]!, false);
  });
});

test("spending: a new daily target and balance change the next meal budget and the dashboard", async () => {
  const tables = signedInUserTables();
  await withServer(memoryDb(tables), async (baseUrl) => {
    // budget = min(balance, daily target - spent today) = min(100, 20 - 4)
    assert.equal((await call(baseUrl, "/api/meal-targets")).body.budget, 16);

    const target = await call(baseUrl, "/api/profile", {
      method: "PATCH",
      body: JSON.stringify({ daily_spending_target: 12.5 }),
    });
    assert.equal(target.status, 200);
    const afterTarget = await call(baseUrl, "/api/meal-targets");
    assert.equal(afterTarget.body.budget, 8.5);
    assert.equal(afterTarget.body.spent_today, 4);

    await call(baseUrl, "/api/profile", { method: "PATCH", body: JSON.stringify({ dining_dollars_balance: 6 }) });
    assert.equal((await call(baseUrl, "/api/meal-targets")).body.budget, 6);

    const dashboard = await call(baseUrl, "/api/dashboard");
    assert.equal(dashboard.body.profile.dining_dollars_balance, 6);
    assert.equal(dashboard.body.profile.daily_spending_target, 12.5);
    assert.equal(dashboard.body.today.spent, 4);
  });
});

test("spending: invalid money values are rejected before reaching the database", async () => {
  const tables = signedInUserTables();
  await withServer(memoryDb(tables), async (baseUrl) => {
    for (const body of [{ daily_spending_target: -1 }, { dining_dollars_balance: "50" }, { dining_dollars_balance: -0.01 }]) {
      const response = await call(baseUrl, "/api/profile", { method: "PATCH", body: JSON.stringify(body) });
      assert.equal(response.status, 400, JSON.stringify(body));
    }
    assert.equal(tables.profiles[0]?.dining_dollars_balance, 100);
    assert.equal(tables.profiles[0]?.daily_spending_target, 20);
  });
});

test("name: a new display name is saved trimmed, for the signed-in user only", async () => {
  const tables = signedInUserTables();
  await withServer(memoryDb(tables), async (baseUrl) => {
    const response = await call(baseUrl, "/api/profile", {
      method: "PATCH",
      body: JSON.stringify({ display_name: "  Alan Mathew  " }),
    });
    assert.equal(response.status, 200);
    assert.equal(tables.profiles[0]?.display_name, "Alan Mathew");
    assert.equal(tables.profiles[1]?.display_name, undefined);
    // Money fields sent with it are unchanged.
    assert.equal(tables.profiles[0]?.dining_dollars_balance, 100);
  });
});

test("name: blank, non-text, overlong and control-character names are rejected before the database", async () => {
  const tables = signedInUserTables();
  await withServer(memoryDb(tables), async (baseUrl) => {
    for (const [display_name, error] of [
      ["   ", "Enter your name."],
      [42, "Enter your name."],
      [null, "Enter your name."],
      ["x".repeat(61), "Keep your name to 60 characters or fewer."],
      ["Alan\nMathew", "Use letters, numbers, spaces and punctuation in your name."],
    ] as const) {
      const response = await call(baseUrl, "/api/profile", {
        method: "PATCH",
        body: JSON.stringify({ display_name, daily_spending_target: 5 }),
      });
      assert.equal(response.status, 400, JSON.stringify(display_name));
      assert.deepEqual(response.body, { error });
    }
    assert.equal(tables.profiles[0]?.display_name, undefined);
    assert.equal(tables.profiles[0]?.daily_spending_target, 20);
  });
});

test("authorization: profile and goal updates only touch the signed-in user's rows", async () => {
  const tables = signedInUserTables();
  await withServer(memoryDb(tables), async (baseUrl) => {
    await call(baseUrl, "/api/profile", {
      method: "PATCH",
      body: JSON.stringify({ id: "other-user", daily_spending_target: 5 }),
    });
    await call(baseUrl, "/api/goals", {
      method: "PUT",
      body: JSON.stringify({ user_id: "other-user", calories: 1200 }),
    });
    assert.deepEqual(tables.profiles.find((p) => p.id === "other-user"), {
      id: "other-user",
      dining_dollars_balance: 999,
      daily_spending_target: 99,
      onboarding_completed: true,
    });
    assert.equal(tables.profiles.find((p) => p.id === "test-user")?.daily_spending_target, 5);
    assert.deepEqual(
      tables.user_goals.map((g) => [g.user_id, g.calories]),
      [["test-user", 1200]],
    );
  });
});

// ---------- Removing a meal log added by mistake ----------

const otherUsersLog = (): Row => ({
  id: "log-other",
  user_id: "other-user",
  name: "Not yours",
  price: 7,
  dining_dollars_charged: 7,
  calories: 900,
  eaten_at: new Date().toISOString(),
});

test("delete log: the owner removes a log, gets its charge back, and totals and matching drop it", async () => {
  const tables = signedInUserTables();
  await withServer(memoryDb(tables), async (baseUrl) => {
    const before = await call(baseUrl, "/api/meal-targets?meals_remaining=2");
    assert.equal(before.body.spent_today, 4);
    assert.equal(before.body.budget, 16); // min(100, 20 - 4)
    assert.equal(before.body.targets.calories, 850); // (2000 - 300) / 2

    const removed = await call(baseUrl, "/api/meal-logs/log-1", { method: "DELETE" });
    assert.equal(removed.status, 200);
    assert.deepEqual(removed.body, { refunded: 4 });
    assert.ok(tables.meal_logs[0]?.deleted_at, "kept as a record, marked deleted");
    assert.equal(tables.profiles[0]?.dining_dollars_balance, 104);

    const after = await call(baseUrl, "/api/meal-targets?meals_remaining=2");
    assert.equal(after.body.spent_today, 0);
    assert.equal(after.body.budget, 20); // min(104, 20 - 0)
    assert.equal(after.body.targets.calories, 1000); // 2000 / 2
    assert.equal(after.body.targets.protein_g, 50);

    const dashboard = await call(baseUrl, "/api/dashboard");
    assert.equal(dashboard.body.today.spent, 0);
    assert.equal(dashboard.body.today.calories, 0);
    assert.deepEqual((dashboard.body as unknown as { recent_logs: Row[] }).recent_logs, []);

    const logs = await fetch(`${baseUrl}/api/meal-logs`, { headers: { Authorization: "Bearer valid-test-token" } });
    assert.deepEqual(await logs.json(), []);
  });
});

test("delete log: retrying or double-clicking refunds once; the repeat gets 404", async () => {
  const tables = signedInUserTables();
  await withServer(memoryDb(tables), async (baseUrl) => {
    const [first, second] = await Promise.all([
      call(baseUrl, "/api/meal-logs/log-1", { method: "DELETE" }),
      call(baseUrl, "/api/meal-logs/log-1", { method: "DELETE" }),
    ]);
    assert.deepEqual([first.status, second.status].sort(), [200, 404]);
    const retry = await call(baseUrl, "/api/meal-logs/log-1", { method: "DELETE" });
    assert.equal(retry.status, 404);
    assert.deepEqual(retry.body, { error: "Meal log not found" });
    assert.equal(tables.profiles[0]?.dining_dollars_balance, 104);
  });
});

test("delete log: another user's log is not found and stays untouched", async () => {
  const tables = signedInUserTables();
  tables.meal_logs.push(otherUsersLog());
  await withServer(memoryDb(tables), async (baseUrl) => {
    const response = await call(baseUrl, "/api/meal-logs/log-other", { method: "DELETE" });
    assert.equal(response.status, 404);
    assert.deepEqual(response.body, { error: "Meal log not found" }); // same as a log that never existed
    assert.equal(tables.meal_logs[1]?.deleted_at, undefined);
    assert.equal(tables.profiles[0]?.dining_dollars_balance, 100);
    assert.equal(tables.profiles[1]?.dining_dollars_balance, 999);
  });
});

test("delete log: a log that charged nothing (other payment, or logged before charges were recorded) refunds 0", async () => {
  const tables = signedInUserTables();
  tables.meal_logs[0]!.dining_dollars_charged = 0;
  tables.meal_logs.push({ id: "log-old", user_id: "test-user", name: "Old", price: 5, dining_dollars_charged: null });
  await withServer(memoryDb(tables), async (baseUrl) => {
    assert.deepEqual((await call(baseUrl, "/api/meal-logs/log-1", { method: "DELETE" })).body, { refunded: 0 });
    assert.deepEqual((await call(baseUrl, "/api/meal-logs/log-old", { method: "DELETE" })).body, { refunded: 0 });
    assert.equal(tables.profiles[0]?.dining_dollars_balance, 100);
  });
});

test("delete log: an id that isn't a UUID is 404, and a database failure is a generic 500", async () => {
  const notUuid = await errorResponse(
    failingDb({ code: "22P02", message: 'invalid input syntax for type uuid: "abc"' }),
    "/api/meal-logs/abc",
    { method: "DELETE" },
  );
  assert.deepEqual(notUuid, { status: 404, body: { error: "Meal log not found" } });

  const failed = await errorResponse(
    failingDb({ code: "40001", message: "could not serialize access" }),
    "/api/meal-logs/log-1",
    { method: "DELETE" },
  );
  assert.equal(failed.status, 500);
  assert.deepEqual(failed.body, { error: "Something went wrong. Please try again." });
});

// ---------- Dining Dollars period (term and dates) ----------

const SPRING_PERIOD = {
  budget_term_id: "spring-2027",
  budget_start_date: "2027-01-25",
  budget_end_date: "2027-05-14", // edited from the official May 25
};

test("period: a profile save stores the term and the student's own dates on their row only", async () => {
  const tables = signedInUserTables();
  await withServer(memoryDb(tables), async (baseUrl) => {
    const saved = await call(baseUrl, "/api/profile", {
      method: "PATCH",
      body: JSON.stringify({ id: "other-user", ...SPRING_PERIOD }),
    });
    assert.equal(saved.status, 200);
    const mine = tables.profiles.find((p) => p.id === "test-user")!;
    assert.deepEqual(
      [mine.budget_term_id, mine.budget_start_date, mine.budget_end_date],
      ["spring-2027", "2027-01-25", "2027-05-14"],
    );
    assert.equal(tables.profiles.find((p) => p.id === "other-user")?.budget_term_id, undefined);
    // The suggestion is never written over the student's daily target.
    assert.equal(mine.daily_spending_target, 20);

    const cleared = await call(baseUrl, "/api/profile", {
      method: "PATCH",
      body: JSON.stringify({ budget_term_id: null, budget_start_date: null, budget_end_date: null }),
    });
    assert.equal(cleared.status, 200);
    assert.equal(mine.budget_term_id, null);
  });
});

test("period: missing, partial, invalid, reversed and out-of-range dates are rejected before the database", async () => {
  const tables = signedInUserTables();
  await withServer(memoryDb(tables), async (baseUrl) => {
    for (const [body, error] of [
      [{ budget_start_date: "2027-01-25" }, "budget_term_id, budget_start_date and budget_end_date go together"],
      [{ ...SPRING_PERIOD, budget_end_date: "" }, "Enter both a start and an end date for your Dining Dollars period."],
      [{ ...SPRING_PERIOD, budget_start_date: "2027-02-30" }, "Enter real dates as YYYY-MM-DD."],
      [{ ...SPRING_PERIOD, budget_start_date: "2027-06-01" }, "The start date must be on or before the end date."],
      [{ ...SPRING_PERIOD, budget_start_date: "2024-06-01" }, "Dates must be between 2025 and 2035."],
      [{ ...SPRING_PERIOD, budget_term_id: "Spring 2027!" }, "Choose a term from the list."],
      [{ ...SPRING_PERIOD, budget_end_date: 20270514 }, "budget_term_id, budget_start_date and budget_end_date must be strings or all null"],
    ] as const) {
      const response = await call(baseUrl, "/api/profile", { method: "PATCH", body: JSON.stringify(body) });
      assert.equal(response.status, 400, JSON.stringify(body));
      assert.deepEqual(response.body, { error });
    }
    assert.equal(tables.profiles[0]?.budget_term_id, undefined);
  });
});

test("period: onboarding sends the period to the onboarding function, and validates it first", async () => {
  const calls: Record<string, unknown>[] = [];
  const db = {
    rpc(name: string, args: Record<string, unknown>) {
      assert.equal(name, "complete_onboarding_with_preferences");
      calls.push(args);
      return Promise.resolve({ data: null, error: null });
    },
  } as unknown as SupabaseClient;
  const plan = { dining_dollars_balance: 500, daily_spending_target: 20, calories: 2000, protein_g: 100, carbs_g: 250, fat_g: 70 };
  await withServer(db, async (baseUrl) => {
    const ok = await fetch(`${baseUrl}/api/onboarding/complete`, {
      method: "POST",
      headers: { Authorization: "Bearer valid-test-token", "Content-Type": "application/json" },
      body: JSON.stringify({ ...plan, ...SPRING_PERIOD }),
    });
    assert.ok(ok.status < 300, String(ok.status));
    assert.equal(calls[0]?.p_budget_term_id, "spring-2027");
    assert.equal(calls[0]?.p_budget_end_date, "2027-05-14");

    const skipped = await fetch(`${baseUrl}/api/onboarding/complete`, {
      method: "POST",
      headers: { Authorization: "Bearer valid-test-token", "Content-Type": "application/json" },
      body: JSON.stringify(plan),
    });
    assert.ok(skipped.status < 300);
    assert.equal(calls[1]?.p_budget_term_id, null);

    const reversed = await fetch(`${baseUrl}/api/onboarding/complete`, {
      method: "POST",
      headers: { Authorization: "Bearer valid-test-token", "Content-Type": "application/json" },
      body: JSON.stringify({ ...plan, ...SPRING_PERIOD, budget_start_date: "2027-06-01" }),
    });
    assert.equal(reversed.status, 400);
    assert.equal(calls.length, 2);
  });
});
