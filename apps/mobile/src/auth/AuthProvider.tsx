import type { Session, User } from "@supabase/supabase-js";
import {
  emailInUseError,
  getConfirmationRedirect,
  getPasswordResetRedirect,
  normalizeEmail,
} from "@csc-3100-ama/shared";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Platform } from "react-native";
import { WEB_URL } from "../config";
import {
  createOAuthClient,
  requireSupabase,
  supabase,
  watchAppStateForTokenRefresh,
} from "../lib/supabase";
import { signInWithGoogle, type GoogleSignInResult } from "./googleSignIn";

// polyprovision://auth/callback in a development or store build, exp://<host>:<port>/--/auth/callback
// in Expo Go, <site>/auth/callback on the web. Each must be in the Supabase project's Redirect URLs
// (see the README).
export const GOOGLE_REDIRECT_URL = Linking.createURL("auth/callback");
if (__DEV__) {
  // Copy this exact value into Supabase Redirect URLs. If it isn't listed, Supabase sends the
  // browser to the Site URL instead (often localhost, which the phone can't open).
  console.log(`[Google sign-in] redirect URL: ${GOOGLE_REDIRECT_URL}`);
}
// On the web, Google sign-in opens in a popup that comes back to this app at GOOGLE_REDIRECT_URL.
// There this hands the callback URL to the waiting window and closes the popup (elsewhere it
// does nothing).
if (Platform.OS === "web") WebBrowser.maybeCompleteAuthSession();

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  // Resolves true when a session started, false when email confirmation is required.
  signUp: (name: string, email: string, password: string) => Promise<boolean>;
  // Resolves "signed-in" (the session change then shows the app or onboarding) or "cancelled".
  signInWithGoogle: () => Promise<GoogleSignInResult>;
  // Sends the same reset email as the web app; its link opens the web reset page.
  resetPassword: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(supabase !== null);

  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    let active = true;
    client.auth
      .getSession()
      .then(({ data }) => {
        if (active) setSession(data.session);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    const { data } = client.auth.onAuthStateChange((_event, next) => setSession(next));
    const stopWatching = watchAppStateForTokenRefresh();
    return () => {
      active = false;
      data.subscription.unsubscribe();
      stopWatching();
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: session?.user ?? null,
      session,
      loading,
      async signIn(email, password) {
        const { error } = await requireSupabase().auth.signInWithPassword({
          email: normalizeEmail(email),
          password,
        });
        if (error) throw error;
      },
      async signUp(name, email, password) {
        const { data, error } = await requireSupabase().auth.signUp({
          email: normalizeEmail(email),
          password,
          options: {
            // Used to fill profiles.display_name when onboarding is completed.
            data: { display_name: name.trim() },
            // The confirmation link opens the web app's "Email confirmed" page, like the reset link.
            emailRedirectTo: getConfirmationRedirect(WEB_URL),
          },
        });
        if (error) throw error;
        const inUse = emailInUseError(data.user);
        if (inUse) throw inUse;
        return data.session !== null;
      },
      signInWithGoogle() {
        return signInWithGoogle({
          redirectUrl: GOOGLE_REDIRECT_URL,
          createOAuthAuth: () => createOAuthClient().auth,
          openAuthSession: (url, redirectUrl) => WebBrowser.openAuthSessionAsync(url, redirectUrl),
          async setSession(tokens) {
            const { error } = await requireSupabase().auth.setSession(tokens);
            if (error) throw error;
          },
        });
      },
      async resetPassword(email) {
        const { error } = await requireSupabase().auth.resetPasswordForEmail(normalizeEmail(email), {
          redirectTo: getPasswordResetRedirect(WEB_URL),
        });
        if (error) throw error;
      },
      // Signs out on this device only; sessions on the web or other devices stay signed in.
      async signOut() {
        const { error } = await requireSupabase().auth.signOut({ scope: "local" });
        if (error) throw error;
      },
    }),
    [session, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
