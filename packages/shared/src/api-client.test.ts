import assert from "node:assert/strict";
import { test } from "node:test";
import { createApiClient, type ApiDeps } from "./api-client.js";

const BASE = "http://192.168.1.20:8000";

function jsonResponse(status: number, body: unknown = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function counter<A extends unknown[], R>(impl: (...args: A) => R) {
  const calls: A[] = [];
  const fn = (...args: A): R => {
    calls.push(args);
    return impl(...args);
  };
  return Object.assign(fn, { calls });
}

function setup(responses: (Response | Error)[], overrides: Partial<ApiDeps> = {}) {
  const queue = [...responses];
  const fetchImpl = counter(async (_url: RequestInfo | URL, _init?: RequestInit) => {
    const next = queue.shift();
    if (!next) throw new Error("unexpected extra fetch");
    if (next instanceof Error) throw next;
    return next;
  });
  const refreshAccessToken = counter(async (): Promise<string | null> => "token-2");
  const signOutLocal = counter(async () => {});
  const deps: ApiDeps = {
    baseUrl: BASE,
    getAccessToken: async () => "token-1",
    refreshAccessToken,
    signOutLocal,
    fetchImpl: fetchImpl as typeof fetch,
    ...overrides,
  };
  return { api: createApiClient(deps), fetchImpl, refreshAccessToken, signOutLocal };
}

function headers(init: RequestInit | undefined): Record<string, string> {
  return init?.headers as Record<string, string>;
}

test("sends the Bearer token as JSON to the right URL and returns the body", async () => {
  const profile = { id: "u1", onboarding_completed: true };
  const { api, fetchImpl } = setup([jsonResponse(200, profile)]);

  assert.deepEqual(await api.fetchProfile(), profile);
  const [url, init] = fetchImpl.calls[0];
  assert.equal(url, `${BASE}/api/profile`);
  assert.equal(headers(init).Authorization, "Bearer token-1");
  assert.equal(headers(init)["Content-Type"], "application/json");
});

test("uses the same paths, methods and bodies as before the move", async () => {
  const { api, fetchImpl } = setup(Array.from({ length: 16 }, () => jsonResponse(200, {})));
  await api.fetchSavedMeals();
  await api.saveMeal("meal 1");
  await api.unsaveMeal("meal 1");
  await api.fetchMealLogs("2026-11-01T00:00:00.000Z");
  await api.fetchMealLogs();
  await api.logMeal({ name: "Bowl", price: 9.5 });
  await api.deleteMealLog("log 1");
  await api.updateProfile({ daily_spending_target: 20 });
  await api.fetchGoals();
  await api.saveGoals({ calories: 2000 });
  await api.completeOnboarding({
    dining_dollars_balance: 500,
    daily_spending_target: 20,
    calories: 2000,
    protein_g: 150,
    carbs_g: 200,
    fat_g: 70,
  });
  await api.updatePreferences({ theme: "dark" });
  await api.fetchPreferences();
  await api.fetchLocations();
  await api.fetchMenu();
  await api.fetchMealTargets({ mealsRemaining: 2 });

  const calls = fetchImpl.calls.map(([url, init]) => [url, init?.method, init?.body]);
  assert.deepEqual(calls, [
    [`${BASE}/api/saved-meals`, undefined, undefined],
    [`${BASE}/api/saved-meals/meal%201`, "PUT", undefined],
    [`${BASE}/api/saved-meals/meal%201`, "DELETE", undefined],
    [`${BASE}/api/meal-logs?from=2026-11-01T00%3A00%3A00.000Z`, undefined, undefined],
    [`${BASE}/api/meal-logs`, undefined, undefined],
    [`${BASE}/api/meal-logs`, "POST", JSON.stringify({ name: "Bowl", price: 9.5 })],
    [`${BASE}/api/meal-logs/log%201`, "DELETE", undefined],
    [`${BASE}/api/profile`, "PATCH", JSON.stringify({ daily_spending_target: 20 })],
    [`${BASE}/api/goals`, undefined, undefined],
    [`${BASE}/api/goals`, "PUT", JSON.stringify({ calories: 2000 })],
    [
      `${BASE}/api/onboarding/complete`,
      "POST",
      JSON.stringify({
        dining_dollars_balance: 500,
        daily_spending_target: 20,
        calories: 2000,
        protein_g: 150,
        carbs_g: 200,
        fat_g: 70,
      }),
    ],
    [`${BASE}/api/preferences`, "PUT", JSON.stringify({ theme: "dark" })],
    [`${BASE}/api/preferences`, undefined, undefined],
    [`${BASE}/api/locations`, undefined, undefined],
    [`${BASE}/api/menu`, undefined, undefined],
    [`${BASE}/api/meal-targets?meals_remaining=2`, undefined, undefined],
  ]);
});

test("asks for a limited number of recommendations and today's dashboard", async () => {
  const { api, fetchImpl } = setup([jsonResponse(200, {}), jsonResponse(200, {})]);
  await api.fetchRecommendations({ limit: 3 });
  await api.fetchDashboard();
  assert.equal(fetchImpl.calls[0][0], `${BASE}/api/recommendations?limit=3`);
  assert.match(String(fetchImpl.calls[1][0]), /^http:\/\/192\.168\.1\.20:8000\/api\/dashboard\?/);
});

test("returns undefined for 204 No Content", async () => {
  const { api } = setup([new Response(null, { status: 204 })]);
  assert.equal(await api.unsaveMeal("m1"), undefined);
});

test("fails without calling the server when there is no session", async () => {
  const { api, fetchImpl } = setup([], { getAccessToken: async () => null });
  await assert.rejects(api.fetchProfile(), { message: "You are signed out. Please log in again." });
  assert.equal(fetchImpl.calls.length, 0);
});

test("refreshes the session once on a 401 and retries with the new token", async () => {
  const { api, fetchImpl, refreshAccessToken, signOutLocal } = setup([
    jsonResponse(401),
    jsonResponse(200, { id: "u1" }),
  ]);

  assert.deepEqual(await api.fetchProfile(), { id: "u1" });
  assert.equal(refreshAccessToken.calls.length, 1);
  assert.equal(headers(fetchImpl.calls[1][1]).Authorization, "Bearer token-2");
  assert.equal(signOutLocal.calls.length, 0);
});

test("retries a POST with the same body after a refresh", async () => {
  const { api, fetchImpl } = setup([jsonResponse(401), jsonResponse(200, {})]);
  await api.logMeal({ name: "Bowl" });
  assert.equal(fetchImpl.calls[1][1]?.method, "POST");
  assert.equal(fetchImpl.calls[1][1]?.body, JSON.stringify({ name: "Bowl" }));
});

test("signs out locally on a second 401", async () => {
  const { api, fetchImpl, refreshAccessToken, signOutLocal } = setup([jsonResponse(401), jsonResponse(401)]);

  await assert.rejects(api.fetchProfile(), { message: "Your session expired. Please log in again." });
  assert.equal(fetchImpl.calls.length, 2);
  assert.equal(refreshAccessToken.calls.length, 1);
  assert.equal(signOutLocal.calls.length, 1);
});

test("signs out locally when the session can't be refreshed", async () => {
  const { api, fetchImpl, signOutLocal } = setup([jsonResponse(401)], {
    refreshAccessToken: async () => null,
  });

  await assert.rejects(api.fetchProfile(), { message: "Your session expired. Please log in again." });
  assert.equal(fetchImpl.calls.length, 1);
  assert.equal(signOutLocal.calls.length, 1);
});

test("passes on a failed local sign-out instead of the expired message", async () => {
  const signOutError = new Error("storage unavailable");
  const { api } = setup([jsonResponse(401)], {
    refreshAccessToken: async () => null,
    signOutLocal: async () => {
      throw signOutError;
    },
  });
  await assert.rejects(api.fetchProfile(), signOutError);
});

test("shows the server's error message", async () => {
  const { api } = setup([jsonResponse(500, { error: "Database unavailable" })]);
  await assert.rejects(api.fetchProfile(), { message: "Database unavailable" });
});

test("falls back to a generic message when the error body isn't JSON", async () => {
  const { api } = setup([new Response("oops", { status: 502 })]);
  await assert.rejects(api.fetchProfile(), { message: "Request failed" });
});

test("does not refresh on a 403", async () => {
  const { api, refreshAccessToken } = setup([jsonResponse(403, { error: "Forbidden" })]);
  await assert.rejects(api.fetchProfile(), { message: "Forbidden" });
  assert.equal(refreshAccessToken.calls.length, 0);
});

test("explains when the server can't be reached", async () => {
  const { api } = setup([new TypeError("Network request failed")]);
  await assert.rejects(api.fetchProfile(), {
    message: "Can't reach the PolyProvision server. Try again.",
  });
});

test("uses the global fetch at call time when none is passed in", async () => {
  const original = globalThis.fetch;
  const api = createApiClient({
    baseUrl: BASE,
    getAccessToken: async () => "t",
    refreshAccessToken: async () => null,
    signOutLocal: async () => {},
  });
  const seen: string[] = [];
  globalThis.fetch = (async (url: RequestInfo | URL) => {
    seen.push(String(url));
    return jsonResponse(200, []);
  }) as typeof fetch;
  try {
    await api.fetchLocations();
  } finally {
    globalThis.fetch = original;
  }
  assert.deepEqual(seen, [`${BASE}/api/locations`]);
});
