import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { AppState } from "react-native";
import { supabaseConfig } from "../config";
import { installWebCrypto } from "./webCrypto";

// Null when the env vars are missing, so we never talk to a made-up project.
// The session lives in AsyncStorage on the device and the client refreshes it.
export const supabase: SupabaseClient | null = supabaseConfig
  ? createClient(supabaseConfig.url, supabaseConfig.anonKey, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        // Google sign-in handles its own return link (src/auth/googleSignIn.ts).
        detectSessionInUrl: false,
      },
    })
  : null;

export function requireSupabase(): SupabaseClient {
  if (!supabase) throw new Error("Supabase is not configured.");
  return supabase;
}

// A short-lived PKCE client for one Google sign-in attempt. It keeps the code verifier in memory
// only and never refreshes; its session is copied into `supabase` and the client is then dropped.
// The app client above keeps its default flow, which the email confirmation and the web
// password reset page rely on.
// keepVerifierInTab: the web sign-in leaves the page for Google, so the verifier has to outlast
// the reload. Only it goes to the tab's sessionStorage (cleared when the tab closes, removed
// once the code is exchanged); this client's session still stays in memory.
export function createOAuthClient({ keepVerifierInTab = false } = {}): SupabaseClient {
  if (!supabaseConfig) throw new Error("Supabase is not configured.");
  installWebCrypto(); // SHA-256 code challenge and a secure verifier (see webCrypto.ts)
  return createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: {
      flowType: "pkce",
      // Supabase only uses the storage below when persistSession is on.
      persistSession: keepVerifierInTab,
      storage: keepVerifierInTab ? verifierInTabStorage() : undefined,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: OAUTH_STORAGE_KEY,
    },
  });
}

const OAUTH_STORAGE_KEY = "polyprovision-google-oauth";
const isVerifierKey = (key: string) => key.includes("-code-verifier");

// After a web sign-in attempt: removes every verifier it kept (Supabase leaves some behind).
export function clearKeptVerifiers() {
  const storage = globalThis.sessionStorage;
  for (const key of Object.keys(storage)) {
    if (key.startsWith(OAUTH_STORAGE_KEY) && isVerifierKey(key)) storage.removeItem(key);
  }
}

function verifierInTabStorage() {
  const memory = new Map<string, string>();
  return {
    getItem: (key: string) =>
      isVerifierKey(key) ? globalThis.sessionStorage.getItem(key) : (memory.get(key) ?? null),
    setItem: (key: string, value: string) => {
      if (isVerifierKey(key)) globalThis.sessionStorage.setItem(key, value);
      else memory.set(key, value);
    },
    removeItem: (key: string) => {
      if (isVerifierKey(key)) globalThis.sessionStorage.removeItem(key);
      else memory.delete(key);
    },
  };
}

// Refresh tokens only while the app is in the foreground, and check right away
// when the app comes back (timers don't run in the background).
export function watchAppStateForTokenRefresh(): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  if (AppState.currentState === "active") client.auth.startAutoRefresh();
  const subscription = AppState.addEventListener("change", (state) => {
    if (state === "active") client.auth.startAutoRefresh();
    else client.auth.stopAutoRefresh();
  });
  return () => {
    subscription.remove();
    client.auth.stopAutoRefresh();
  };
}
