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
  clearKeptVerifiers,
  createOAuthClient,
  requireSupabase,
  supabase,
  watchAppStateForTokenRefresh,
} from "../lib/supabase";
import {
  completeGoogleSignIn,
  googleAuthUrl,
  googleSignInErrorMessage,
  parseCallbackUrl,
  signInWithGoogle,
  type GoogleSignInResult,
} from "./googleSignIn";

// polyprovision://auth/callback in a development or store build, exp://<host>:<port>/--/auth/callback
// in Expo Go, <site>/auth/callback on the web. Each must be in the Supabase project's Redirect URLs
// (see the README).
export const GOOGLE_REDIRECT_URL = Linking.createURL("auth/callback");
if (__DEV__) {
  // Copy this exact value into Supabase Redirect URLs. If it isn't listed, Supabase sends the
  // browser to the Site URL instead (often localhost, which the phone can't open).
  console.log(`[Google sign-in] redirect URL: ${GOOGLE_REDIRECT_URL}`);
}

// The web build signs in with Google by leaving the page (see googleSignIn.ts). This is the URL
// the page came back with when it is that return, else null.
const googleReturnUrl =
  Platform.OS === "web" && parseCallbackUrl(window.location.href, GOOGLE_REDIRECT_URL)
    ? window.location.href
    : null;

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  // Resolves true when a session started, false when email confirmation is required.
  signUp: (name: string, email: string, password: string) => Promise<boolean>;
  // Resolves "signed-in" (the session change then shows the app or onboarding) or "cancelled".
  signInWithGoogle: () => Promise<GoogleSignInResult>;
  // Web only: why the Google sign-in the page just came back from failed ("" if it didn't).
  googleReturnError: string;
  // Sends the same reset email as the web app; its link opens the web reset page.
  resetPassword: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// Hands a Google session to the app's client, which then fires SIGNED_IN.
async function setAppSession(tokens: { access_token: string; refresh_token: string }) {
  const { error } = await requireSupabase().auth.setSession(tokens);
  if (error) throw error;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(supabase !== null);
  const [finishingGoogle, setFinishingGoogle] = useState(googleReturnUrl !== null);
  const [googleReturnError, setGoogleReturnError] = useState("");

  useEffect(() => {
    if (!googleReturnUrl) return;
    // Drop the one-time code from the address bar and history first.
    window.history.replaceState(null, "", "/");
    completeGoogleSignIn(createOAuthClient({ keepVerifierInTab: true }).auth, googleReturnUrl, {
      redirectUrl: GOOGLE_REDIRECT_URL,
      setSession: setAppSession,
    })
      .catch((error: unknown) => setGoogleReturnError(googleSignInErrorMessage(error)))
      .finally(() => {
        clearKeptVerifiers();
        setFinishingGoogle(false);
      });
  }, []);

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
      loading: loading || finishingGoogle,
      googleReturnError,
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
      async signInWithGoogle() {
        if (Platform.OS === "web") {
          const oauth = createOAuthClient({ keepVerifierInTab: true }).auth;
          window.location.assign(await googleAuthUrl(oauth, GOOGLE_REDIRECT_URL));
          // The page is leaving for Google; it finishes when it loads again (googleReturnUrl).
          return new Promise<GoogleSignInResult>(() => {});
        }
        return signInWithGoogle({
          redirectUrl: GOOGLE_REDIRECT_URL,
          createOAuthAuth: () => createOAuthClient().auth,
          openAuthSession: (url, redirectUrl) => WebBrowser.openAuthSessionAsync(url, redirectUrl),
          setSession: setAppSession,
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
    [session, loading, finishingGoogle, googleReturnError],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
