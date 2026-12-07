interface AuthErrorLike {
  code?: string;
  message?: string;
  status?: number;
}

function asAuthError(error: unknown): AuthErrorLike {
  return typeof error === "object" && error !== null
    ? (error as AuthErrorLike)
    : {};
}

export function isInvalidCredentials(error: unknown): boolean {
  const { code, message } = asAuthError(error);
  return (
    code === "invalid_credentials" ||
    message?.toLowerCase().includes("invalid login credentials") === true
  );
}

// With "Confirm email" on, Supabase doesn't return an error when someone signs up with an email
// that already has a confirmed account: it answers with a stand-in user that has no identities,
// so the response can't be used to find registered emails. By product decision the sign-up form
// tells the person the email is in use, so this turns that answer into the error Supabase returns
// when confirmation is off. An unconfirmed account still gets a new confirmation email instead.
export function emailInUseError(
  user: { identities?: unknown[] | null } | null | undefined
): (Error & { code: string }) | null {
  if (!Array.isArray(user?.identities) || user.identities.length > 0) return null;
  return Object.assign(new Error("An account with this email already exists"), {
    code: "user_already_exists"
  });
}

// Maps Supabase auth errors to messages that are safe to show to users.
export function authErrorMessage(error: unknown): string {
  const { code, status } = asAuthError(error);

  switch (code) {
    case "invalid_credentials":
      return "Invalid email or password";
    case "email_not_confirmed":
      return "Confirm your email before logging in. Check your inbox.";
    case "user_already_exists":
    case "email_exists":
      return "We couldn't complete sign-up with these details. Try signing in or resetting your password.";
    case "weak_password":
      return "That password is too weak. Try a longer passphrase.";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return "Too many attempts. Please wait a moment and try again.";
    case "signup_disabled":
      return "Sign-ups are currently disabled.";
    case "provider_disabled":
      return "Google sign-in isn't available right now.";
    default:
      break;
  }

  if (status === 429) return "Too many attempts. Please wait a moment and try again.";
  if (error instanceof TypeError) {
    return "Can't reach the server. Check your connection and try again.";
  }
  return "Something went wrong. Please try again.";
}
