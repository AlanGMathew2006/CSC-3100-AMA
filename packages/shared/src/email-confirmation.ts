// The sign-up confirmation email returns to the web app's home page with ?confirmed=1, from both
// the web and the iOS app, so the web can show "Email confirmed" (or "link expired").
const MARKER = "confirmed";

export function getConfirmationRedirect(origin: string): string {
  return `${origin.replace(/\/+$/, "")}/?${MARKER}=1`;
}

export function isEmailConfirmationLink(search: string): boolean {
  return new URLSearchParams(search).get(MARKER) === "1";
}

// Supabase reports an expired, already used or otherwise invalid email link by adding
// error / error_code / error_description to the URL fragment (or, for some errors, the query).
export function isFailedAuthLink(search: string, hash: string): boolean {
  return [search, hash.replace(/^#/, "")].some((part) => {
    const params = new URLSearchParams(part);
    return params.has("error") || params.has("error_code");
  });
}
