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
export function createOAuthClient(): SupabaseClient {
  if (!supabaseConfig) throw new Error("Supabase is not configured.");
  installWebCrypto(); // SHA-256 code challenge and a secure verifier (see webCrypto.ts)
  return createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: {
      flowType: "pkce",
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: "polyprovision-google-oauth",
    },
  });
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
