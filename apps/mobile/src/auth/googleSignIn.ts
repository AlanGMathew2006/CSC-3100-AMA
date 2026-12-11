import { authErrorMessage } from "@csc-3100-ama/shared";
import type { SupabaseClient } from "@supabase/supabase-js";

// Google sign-in on the phone, with Supabase's PKCE flow:
// 1. a fresh PKCE auth client (in memory only) builds the Google URL and keeps the code verifier,
// 2. the system auth browser (ASWebAuthenticationSession / Custom Tabs) opens it and returns
//    to redirectUrl,
// 3. the returned URL is checked and its one-time code is exchanged, with the verifier, for a session,
// 4. that session is handed to the app's own Supabase client (stored on the device), which then
//    fires SIGNED_IN; the AuthProvider and the onboarding check take it from there.
// Only the PKCE client is used for steps 1-3, so the app client keeps the flow its email links
// (confirmation, password reset on the web page) depend on. Tokens never travel in the redirect URL.
// The web build does step 2 by leaving the page for Google instead (mobile browsers block or
// orphan a popup); it runs step 1 before leaving and steps 3-4 when the page loads again at
// redirectUrl (AuthProvider), with the verifier kept in the tab's sessionStorage in between.

export type GoogleSignInResult = "signed-in" | "cancelled";

export type OAuthAuth = Pick<SupabaseClient["auth"], "signInWithOAuth" | "exchangeCodeForSession">;

export interface AuthSessionResult {
  type: string; // "success" | "cancel" | "dismiss" | "locked" | "opened" (expo-web-browser)
  url?: string;
}

export interface GoogleSignInDeps {
  // Where Google/Supabase send the user back, e.g. polyprovision://auth/callback.
  redirectUrl: string;
  // A new PKCE client for each attempt. It is dropped afterwards, never signed out: signing it
  // out would revoke the session just handed to the app.
  createOAuthAuth: () => OAuthAuth;
  openAuthSession: (url: string, redirectUrl: string) => Promise<AuthSessionResult>;
  setSession: (tokens: { access_token: string; refresh_token: string }) => Promise<void>;
}

export const GOOGLE_FAILED = "Google sign-in didn't finish. Please try again.";
export const GOOGLE_IN_PROGRESS = "Google sign-in is already open. Finish or close it first.";

// The message is safe to show to the user.
export class GoogleSignInError extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
    this.name = "GoogleSignInError";
  }
}

function withoutParams(url: string): string {
  return url.split(/[?#]/, 1)[0].replace(/\/+$/, "");
}

// The query and fragment parameters of a callback URL, or null when the URL is not our
// redirect URL (anything else is ignored rather than trusted).
export function parseCallbackUrl(url: string, redirectUrl: string): Record<string, string> | null {
  if (withoutParams(url).toLowerCase() !== withoutParams(redirectUrl).toLowerCase()) return null;
  const params: Record<string, string> = {};
  const hashAt = url.indexOf("#");
  const beforeHash = hashAt >= 0 ? url.slice(0, hashAt) : url;
  const fragment = hashAt >= 0 ? url.slice(hashAt + 1) : "";
  const queryAt = beforeHash.indexOf("?");
  const query = queryAt >= 0 ? beforeHash.slice(queryAt + 1) : "";
  // Query values win over fragment ones.
  for (const part of [fragment, query]) {
    new URLSearchParams(part).forEach((value, key) => {
      params[key] = value;
    });
  }
  return params;
}

function callbackError(params: Record<string, string>): GoogleSignInError {
  const code = params.error_code || params.error;
  const known = authErrorMessage({ code });
  const generic = authErrorMessage({});
  return new GoogleSignInError(known === generic ? GOOGLE_FAILED : known, code);
}

// Step 1: the Google URL for this attempt; `oauth` keeps its code verifier.
export async function googleAuthUrl(oauth: OAuthAuth, redirectUrl: string): Promise<string> {
  const { data, error } = await oauth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: redirectUrl, skipBrowserRedirect: true },
  });
  if (error) throw error;
  if (!data?.url) throw new GoogleSignInError(GOOGLE_FAILED);
  // Supabase falls back to a "plain" challenge (the verifier itself in the URL) when SHA-256 is
  // unavailable. Refuse that rather than weaken PKCE.
  if (!/[?&]code_challenge_method=s256(&|$)/i.test(data.url)) {
    throw new GoogleSignInError(GOOGLE_FAILED, "weak_pkce_challenge");
  }
  return data.url;
}

export async function signInWithGoogle(deps: GoogleSignInDeps): Promise<GoogleSignInResult> {
  const oauth = deps.createOAuthAuth();
  const url = await googleAuthUrl(oauth, deps.redirectUrl);

  const result = await deps.openAuthSession(url, deps.redirectUrl);
  if (result.type === "cancel" || result.type === "dismiss") return "cancelled";
  if (result.type === "locked") throw new GoogleSignInError(GOOGLE_IN_PROGRESS, "locked");
  if (result.type !== "success" || !result.url) throw new GoogleSignInError(GOOGLE_FAILED);

  return completeGoogleSignIn(oauth, result.url, deps);
}

// Steps 3-4: checks the URL Google/Supabase came back with and exchanges its code (with the
// verifier `oauth` kept since step 1) for a session, which goes to the app's client.
export async function completeGoogleSignIn(
  oauth: OAuthAuth,
  callbackUrl: string,
  deps: Pick<GoogleSignInDeps, "redirectUrl" | "setSession">,
): Promise<GoogleSignInResult> {
  const params = parseCallbackUrl(callbackUrl, deps.redirectUrl);
  if (!params) throw new GoogleSignInError(GOOGLE_FAILED, "unexpected_redirect");
  // Declining on Google's consent screen comes back as access_denied with no Supabase code.
  if (params.error === "access_denied" && !params.error_code) return "cancelled";
  if (params.error || params.error_code) throw callbackError(params);
  if (!params.code) throw new GoogleSignInError(GOOGLE_FAILED, "missing_code");

  // Fails unless this attempt's verifier matches, so a code from anywhere else is useless.
  const exchanged = await oauth.exchangeCodeForSession(params.code);
  if (exchanged.error || !exchanged.data.session) {
    throw new GoogleSignInError(GOOGLE_FAILED, exchanged.error?.code ?? "exchange_failed");
  }
  const { access_token, refresh_token } = exchanged.data.session;
  await deps.setSession({ access_token, refresh_token });
  return "signed-in";
}

export function googleSignInErrorMessage(error: unknown): string {
  return error instanceof GoogleSignInError ? error.message : authErrorMessage(error);
}
