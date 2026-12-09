import { useRef, useState } from "react";
import { useAuth } from "../auth/AuthProvider";
import { googleSignInErrorMessage } from "../auth/googleSignIn";

// useGoogleSignIn on the web, for the phone: the Google page opens in the system auth browser
// and this resolves when it closes. Cancelling just stops the spinner. In the web build the
// page leaves for Google instead, and a failure shows here when it comes back.
export function useGoogleSignIn() {
  const { signInWithGoogle, googleReturnError } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(googleReturnError ?? "");
  const running = useRef(false);

  async function start() {
    if (running.current) return;
    running.current = true;
    setError("");
    setLoading(true);
    try {
      // On success the auth state change replaces this screen (app or onboarding).
      await signInWithGoogle();
    } catch (err) {
      setError(googleSignInErrorMessage(err));
    } finally {
      running.current = false;
      setLoading(false);
    }
  }

  return { start, loading, error };
}
