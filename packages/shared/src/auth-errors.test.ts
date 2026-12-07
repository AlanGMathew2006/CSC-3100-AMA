import assert from "node:assert/strict";
import { test } from "node:test";
import { authErrorMessage, emailInUseError, isInvalidCredentials } from "./auth-errors.js";

test("maps Supabase auth error codes to safe messages", () => {
  const cases: [string, string][] = [
    ["invalid_credentials", "Invalid email or password"],
    ["email_not_confirmed", "Confirm your email before logging in. Check your inbox."],
    ["user_already_exists", "We couldn't complete sign-up with these details. Try signing in or resetting your password."],
    ["email_exists", "We couldn't complete sign-up with these details. Try signing in or resetting your password."],
    ["weak_password", "That password is too weak. Try a longer passphrase."],
    ["over_request_rate_limit", "Too many attempts. Please wait a moment and try again."],
    ["over_email_send_rate_limit", "Too many attempts. Please wait a moment and try again."],
    ["signup_disabled", "Sign-ups are currently disabled."],
    ["provider_disabled", "Google sign-in isn't available right now."],
  ];
  for (const [code, message] of cases) {
    assert.equal(authErrorMessage({ code, message: "raw server text" }), message, code);
  }
});

test("treats HTTP 429 as rate limiting", () => {
  assert.equal(
    authErrorMessage({ status: 429 }),
    "Too many attempts. Please wait a moment and try again.",
  );
});

test("explains network failures", () => {
  assert.equal(
    authErrorMessage(new TypeError("Failed to fetch")),
    "Can't reach the server. Check your connection and try again.",
  );
});

test("never shows the raw message of an unknown error", () => {
  const raw = 'duplicate key value violates unique constraint "users_email_key"';
  for (const error of [new Error(raw), { code: "unexpected_failure", message: raw }, "text", null, undefined]) {
    const message = authErrorMessage(error);
    assert.equal(message, "Something went wrong. Please try again.");
    assert.ok(!message.includes("constraint"));
  }
});

test("recognizes invalid credentials by code or by Supabase's message", () => {
  assert.equal(isInvalidCredentials({ code: "invalid_credentials" }), true);
  assert.equal(isInvalidCredentials({ message: "Invalid login credentials" }), true);
  assert.equal(isInvalidCredentials({ code: "email_not_confirmed" }), false);
  assert.equal(isInvalidCredentials(new Error("Network error")), false);
  assert.equal(isInvalidCredentials(null), false);
});

test("treats Supabase's stand-in user for a registered email as 'already exists'", () => {
  const error = emailInUseError({ identities: [] });
  assert.equal(error?.code, "user_already_exists");
  assert.equal(
    authErrorMessage(error),
    "We couldn't complete sign-up with these details. Try signing in or resetting your password.",
  );
});

test("lets a new or unconfirmed sign-up through", () => {
  assert.equal(emailInUseError({ identities: [{ provider: "email" }] }), null);
  assert.equal(emailInUseError({}), null);
  assert.equal(emailInUseError(null), null);
  assert.equal(emailInUseError(undefined), null);
});
