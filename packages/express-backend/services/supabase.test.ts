import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { verifySupabaseToken } from "./supabase.js";

// A client whose auth.getUser answers with `result`, recording the token it was asked about.
function fakeClient(result: { data: { user: { id: string } | null }; error: unknown }) {
  const asked: string[] = [];
  const created: string[] = [];
  const makeClient = (token: string) => {
    created.push(token);
    return {
      auth: {
        getUser: async (token: string) => {
          asked.push(token);
          return result;
        },
      },
    } as unknown as SupabaseClient;
  };
  return { makeClient, asked, created };
}

test("verifySupabaseToken returns the Supabase user's id and a client acting as that user", async () => {
  const { makeClient, asked, created } = fakeClient({ data: { user: { id: "user-1" } }, error: null });
  const result = await verifySupabaseToken("token-1", makeClient);
  assert.equal(result?.userId, "user-1");
  assert.ok(result?.db);
  assert.deepEqual(created, ["token-1"]);
  assert.deepEqual(asked, ["token-1"]);
});

test("verifySupabaseToken rejects a token Supabase does not accept", async () => {
  const { makeClient } = fakeClient({
    data: { user: null },
    error: { status: 403, code: "bad_jwt", message: "invalid JWT" },
  });
  assert.equal(await verifySupabaseToken("forged", makeClient), null);
});

test("verifySupabaseToken rejects an answer without a user", async () => {
  const { makeClient } = fakeClient({ data: { user: null }, error: null });
  assert.equal(await verifySupabaseToken("token", makeClient), null);
});
