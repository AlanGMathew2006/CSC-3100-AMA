import { useRef, useState } from "react";
import { useAuth } from "../auth/AuthProvider";
import { googleSignInErrorMessage } from "../auth/googleSignIn";

// useGoogleSignIn on the web, for the phone: the Google page opens in the system auth browser
// and this resolves when it closes. Cancelling just stops the spinner.
export function useGoogleSignIn() {
  const { signInWithGoogle } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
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
