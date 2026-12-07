import assert from "node:assert/strict";
import { test } from "node:test";
import { fromDatabaseError, HttpError, SERVER_ERROR, toErrorResponse } from "./http-error.js";

test("fromDatabaseError keeps the original error as the cause, for the server log", () => {
  const original = { code: "23505", message: "duplicate key value" };
  const error = fromDatabaseError(original);
  assert.ok(error instanceof HttpError);
  assert.equal(error.status, 409);
  assert.equal(error.cause, original);
});

test("fromDatabaseError lets a service override the message for a code it expects", () => {
  const error = fromDatabaseError({ code: "23503", message: "fk" }, { "23503": [404, "Meal not found"] });
  assert.equal(error.status, 404);
  assert.equal(error.message, "Meal not found");
});

test("an unknown or missing code is a generic 500", () => {
  for (const original of [{ code: "XX000", message: "internal" }, { message: "fetch failed" }]) {
    const error = fromDatabaseError(original);
    assert.equal(error.status, 500);
    assert.equal(error.message, SERVER_ERROR);
  }
});

test("toErrorResponse never passes on the message of an unexpected error", () => {
  assert.deepEqual(toErrorResponse(new Error("Missing SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY")), {
    status: 500,
    message: SERVER_ERROR,
  });
  assert.deepEqual(toErrorResponse("text"), { status: 500, message: SERVER_ERROR });
  assert.deepEqual(toErrorResponse(null), { status: 500, message: SERVER_ERROR });
});

test("toErrorResponse sends HttpError messages and body-parser 4xx errors", () => {
  assert.deepEqual(toErrorResponse(new HttpError(404, "Meal not found")), { status: 404, message: "Meal not found" });
  assert.deepEqual(toErrorResponse({ status: 400, type: "entity.parse.failed", message: "Unexpected token" }), {
    status: 400,
    message: "Invalid JSON body",
  });
  assert.deepEqual(toErrorResponse({ status: 413, type: "entity.too.large" }), {
    status: 413,
    message: "Request body too large",
  });
});
