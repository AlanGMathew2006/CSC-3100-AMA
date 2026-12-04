import assert from "node:assert/strict";
import { test } from "node:test";
import { getPasswordResetRedirect, isRecoveryLink } from "./recovery.js";

test("the reset email links to the web app's reset page", () => {
  assert.equal(getPasswordResetRedirect("https://app.example.com"), "https://app.example.com/reset-password");
  assert.equal(getPasswordResetRedirect("http://192.168.1.20:5173/"), "http://192.168.1.20:5173/reset-password");
});

test("recognizes a recovery link by path or by hash", () => {
  assert.equal(isRecoveryLink("/reset-password", ""), true);
  assert.equal(isRecoveryLink("/", "#access_token=x&type=recovery"), true);
  assert.equal(isRecoveryLink("/", ""), false);
});
