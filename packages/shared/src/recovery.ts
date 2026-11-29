// Where the password reset email sends the user: the web app's reset page. The web app and the
// iOS app both build the link with this, so the email opens the same page for either.
export const PASSWORD_RESET_PATH = "/reset-password";

export function isRecoveryLink(pathname: string, hash: string): boolean {
  return pathname === PASSWORD_RESET_PATH || hash.includes("type=recovery");
}

export function getPasswordResetRedirect(origin: string): string {
  return `${origin.replace(/\/+$/, "")}${PASSWORD_RESET_PATH}`;
}
