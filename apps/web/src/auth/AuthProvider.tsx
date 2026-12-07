import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import {
  isSupabaseConfigured,
  requireSupabase
} from "../lib/supabase";
import {
  emailInUseError,
  getConfirmationRedirect,
  getPasswordResetRedirect,
  isEmailConfirmationLink,
  isFailedAuthLink,
  normalizeEmail
} from "@csc-3100-ama/shared";
import { unwrap } from "../lib/supabaseResult";

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  // Resolves true when a session started, false when email confirmation is required.
  signUp: (
    name: string,
    email: string,
    password: string
  ) => Promise<boolean>;
  signInWithGoogle: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  emailConfirmationPending: boolean;
  // True when the confirmation link was expired, already used or invalid.
  emailConfirmationFailed: boolean;
  // Sends a new confirmation email. Supabase answers the same whether or not the address has an
  // unconfirmed account, so callers must not tell the user which it was.
  resendConfirmation: (email: string) => Promise<void>;
  clearEmailConfirmation: () => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(
  null
);

export function AuthProvider({
  children
}: {
  children: ReactNode;
}) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [emailConfirmationPending, setEmailConfirmationPending] =
    useState(() => isEmailConfirmationLink(window.location.search));
  // Read before anything changes the URL; Supabase leaves a failed link's #error=... in place.
  const [emailConfirmationFailed, setEmailConfirmationFailed] = useState(
    () =>
      isEmailConfirmationLink(window.location.search) &&
      isFailedAuthLink(window.location.search, window.location.hash)
  );

  // The Supabase client restores and refreshes the session itself; we never
  // store tokens manually.
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const client = requireSupabase();
    let active = true;

    client.auth
      .getSession()
      .then(async ({ data }) => {
        if (!active) return;
        if (emailConfirmationPending && data.session) {
          // The confirmation link signs the user in; drop that so they log in themselves.
          await client.auth.signOut({ scope: "local" });
          return;
        }
        setSession(data.session);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const { data } = client.auth.onAuthStateChange(
      (_event, next) => {
        if (emailConfirmationPending) return;
        setSession(next);
      }
    );
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [emailConfirmationPending]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: session?.user ?? null,
      session,
      loading,
      async signIn(email, password) {
        unwrap(
          await requireSupabase().auth.signInWithPassword({
            email: normalizeEmail(email),
            password
          })
        );
      },
      async signUp(name, email, password) {
        const data = unwrap(
          await requireSupabase().auth.signUp({
            email: normalizeEmail(email),
            password,
            options: {
              // Used to fill profiles.display_name when onboarding is completed.
              data: { display_name: name.trim() },
              emailRedirectTo: getConfirmationRedirect(
                window.location.origin
              )
            }
          })
        );
        const inUse = emailInUseError(data.user);
        if (inUse) throw inUse;
        return data.session !== null;
      },
      async signInWithGoogle() {
        unwrap(
          await requireSupabase().auth.signInWithOAuth({
            provider: "google",
            options: { redirectTo: window.location.origin }
          })
        );
      },
      async resetPassword(email) {
        unwrap(
          await requireSupabase().auth.resetPasswordForEmail(
            normalizeEmail(email),
            {
              redirectTo: getPasswordResetRedirect(
                window.location.origin
              )
            }
          )
        );
      },
      emailConfirmationPending,
      emailConfirmationFailed,
      async resendConfirmation(email) {
        unwrap(
          await requireSupabase().auth.resend({
            type: "signup",
            email: normalizeEmail(email),
            options: {
              emailRedirectTo: getConfirmationRedirect(
                window.location.origin
              )
            }
          })
        );
      },
      clearEmailConfirmation() {
        setEmailConfirmationPending(false);
        setEmailConfirmationFailed(false);
      },
      // Signs out on this device only; sessions on the phone or other browsers stay signed in.
      async signOut() {
        unwrap(await requireSupabase().auth.signOut({ scope: "local" }));
      }
    }),
    [session, loading, emailConfirmationPending, emailConfirmationFailed]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context)
    throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
