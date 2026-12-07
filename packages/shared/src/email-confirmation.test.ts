import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getConfirmationRedirect,
  isEmailConfirmationLink,
  isFailedAuthLink,
} from "./email-confirmation.js";

test("the confirmation email returns to the web app's home page with ?confirmed=1", () => {
  assert.equal(getConfirmationRedirect("https://app.example.com"), "https://app.example.com/?confirmed=1");
  assert.equal(getConfirmationRedirect("http://192.168.1.20:5173/"), "http://192.168.1.20:5173/?confirmed=1");
});

test("recognizes the confirmation link by its query", () => {
  assert.equal(isEmailConfirmationLink("?confirmed=1"), true);
  assert.equal(isEmailConfirmationLink("?confirmed=1&x=2"), true);
  assert.equal(isEmailConfirmationLink("?confirmed=0"), false);
  assert.equal(isEmailConfirmationLink(""), false);
});

test("recognizes a failed link from Supabase's error parameters", () => {
  const expired = "#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired";
  assert.equal(isFailedAuthLink("?confirmed=1", expired), true);
  assert.equal(isFailedAuthLink("?confirmed=1&error=server_error", ""), true);
  assert.equal(isFailedAuthLink("?confirmed=1", "#error_code=otp_expired"), true);
});

test("a successful link is not a failed one", () => {
  assert.equal(isFailedAuthLink("?confirmed=1", "#access_token=x&refresh_token=y&type=signup"), false);
  assert.equal(isFailedAuthLink("?confirmed=1", ""), false);
});
