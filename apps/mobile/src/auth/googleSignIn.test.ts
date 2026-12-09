import {
  completeGoogleSignIn,
  googleAuthUrl,
  GOOGLE_FAILED,
  GOOGLE_IN_PROGRESS,
  GoogleSignInError,
  googleSignInErrorMessage,
  parseCallbackUrl,
  signInWithGoogle,
  type AuthSessionResult,
  type GoogleSignInDeps,
  type OAuthAuth,
} from "./googleSignIn";

const REDIRECT = "polyprovision://auth/callback";
const GOOGLE_URL =
  "https://project.supabase.co/auth/v1/authorize?provider=google&code_challenge=x&code_challenge_method=s256";
const session = { access_token: "access-1", refresh_token: "refresh-1" };

function setup({
  browser = { type: "success", url: `${REDIRECT}?code=abc` } as AuthSessionResult,
  oauthError = null as unknown,
  exchange = { data: { session }, error: null } as unknown,
} = {}) {
  const signInWithOAuth = jest.fn(async () => ({
    data: oauthError ? { provider: "google", url: null } : { provider: "google", url: GOOGLE_URL },
    error: oauthError,
  }));
  const exchangeCodeForSession = jest.fn(async () => exchange);
  const oauth = { signInWithOAuth, exchangeCodeForSession } as unknown as OAuthAuth;
  const deps: GoogleSignInDeps = {
    redirectUrl: REDIRECT,
    createOAuthAuth: jest.fn(() => oauth),
    openAuthSession: jest.fn(async () => browser),
    setSession: jest.fn(async () => {}),
  };
  return { deps, signInWithOAuth, exchangeCodeForSession };
}

describe("signInWithGoogle", () => {
  it("opens Google with PKCE, exchanges the returned code and stores the session", async () => {
    const { deps, signInWithOAuth, exchangeCodeForSession } = setup();

    await expect(signInWithGoogle(deps)).resolves.toBe("signed-in");
    expect(signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: { redirectTo: REDIRECT, skipBrowserRedirect: true },
    });
    expect(deps.openAuthSession).toHaveBeenCalledWith(GOOGLE_URL, REDIRECT);
    expect(exchangeCodeForSession).toHaveBeenCalledWith("abc");
    expect(deps.setSession).toHaveBeenCalledWith(session);
  });

  it("uses a new PKCE client for every attempt", async () => {
    const { deps } = setup();
    await signInWithGoogle(deps);
    await signInWithGoogle(deps);
    expect(deps.createOAuthAuth).toHaveBeenCalledTimes(2);
  });

  it.each(["cancel", "dismiss"])("returns cancelled when the browser is closed (%s)", async (type) => {
    const { deps, exchangeCodeForSession } = setup({ browser: { type } });
    await expect(signInWithGoogle(deps)).resolves.toBe("cancelled");
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
    expect(deps.setSession).not.toHaveBeenCalled();
  });

  it("returns cancelled when the user declines on Google's consent screen", async () => {
    const { deps } = setup({
      browser: { type: "success", url: `${REDIRECT}?error=access_denied&error_description=denied` },
    });
    await expect(signInWithGoogle(deps)).resolves.toBe("cancelled");
    expect(deps.setSession).not.toHaveBeenCalled();
  });

  it("fails with a friendly message for a Supabase callback error", async () => {
    const { deps } = setup({
      browser: {
        type: "success",
        url: `${REDIRECT}#error=access_denied&error_code=signup_disabled&error_description=Signups+not+allowed`,
      },
    });
    await expect(signInWithGoogle(deps)).rejects.toMatchObject({
      message: "Sign-ups are currently disabled.",
      code: "signup_disabled",
    });
    expect(deps.setSession).not.toHaveBeenCalled();
  });

  it("fails with the generic Google message for an unknown callback error", async () => {
    const { deps } = setup({
      browser: { type: "success", url: `${REDIRECT}?error=server_error&error_code=unexpected_failure` },
    });
    await expect(signInWithGoogle(deps)).rejects.toMatchObject({ message: GOOGLE_FAILED });
  });

  it("ignores a return to any other URL", async () => {
    const { deps, exchangeCodeForSession } = setup({
      browser: { type: "success", url: "evil://auth/callback?code=abc" },
    });
    await expect(signInWithGoogle(deps)).rejects.toMatchObject({ code: "unexpected_redirect" });
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it("fails when the callback has no code", async () => {
    const { deps } = setup({ browser: { type: "success", url: REDIRECT } });
    await expect(signInWithGoogle(deps)).rejects.toMatchObject({ code: "missing_code" });
  });

  it("fails, without storing anything, when the code can't be exchanged", async () => {
    const { deps } = setup({
      exchange: { data: { session: null }, error: { code: "flow_state_not_found" } },
    });
    await expect(signInWithGoogle(deps)).rejects.toMatchObject({
      message: GOOGLE_FAILED,
      code: "flow_state_not_found",
    });
    expect(deps.setSession).not.toHaveBeenCalled();
  });

  it("passes on an error from building the Google URL", async () => {
    const error = { code: "provider_disabled", message: "Provider is not enabled" };
    const { deps } = setup({ oauthError: error });
    await expect(signInWithGoogle(deps)).rejects.toBe(error);
    expect(deps.openAuthSession).not.toHaveBeenCalled();
    expect(googleSignInErrorMessage(error)).toBe("Google sign-in isn't available right now.");
  });

  it("refuses to open Google with a plain (non-SHA-256) PKCE challenge", async () => {
    const { deps, signInWithOAuth } = setup();
    signInWithOAuth.mockResolvedValue({
      data: { provider: "google", url: GOOGLE_URL.replace("s256", "plain") },
      error: null,
    });
    await expect(signInWithGoogle(deps)).rejects.toMatchObject({ code: "weak_pkce_challenge" });
    expect(deps.openAuthSession).not.toHaveBeenCalled();
  });

  it("says so when another sign-in window is already open", async () => {
    const { deps } = setup({ browser: { type: "locked" } });
    await expect(signInWithGoogle(deps)).rejects.toMatchObject({ message: GOOGLE_IN_PROGRESS });
  });

  it("passes on a failure to store the session", async () => {
    const { deps } = setup();
    (deps.setSession as jest.Mock).mockRejectedValue(new TypeError("Network request failed"));
    const promise = signInWithGoogle(deps);
    await expect(promise).rejects.toBeInstanceOf(TypeError);
    expect(googleSignInErrorMessage(new TypeError("x"))).toBe(
      "Can't reach the server. Check your connection and try again.",
    );
  });
});

describe("parseCallbackUrl", () => {
  it("reads query and fragment parameters of the redirect URL", () => {
    expect(parseCallbackUrl(`${REDIRECT}?code=a%2Bb#state=x`, REDIRECT)).toEqual({ code: "a+b", state: "x" });
  });

  it("accepts the Expo Go form of the redirect URL", () => {
    const expoGo = "exp://192.168.1.20:8081/--/auth/callback";
    expect(parseCallbackUrl(`${expoGo}?code=abc`, expoGo)).toEqual({ code: "abc" });
  });

  it("rejects other paths, hosts and schemes", () => {
    expect(parseCallbackUrl("polyprovision://auth/other?code=a", REDIRECT)).toBeNull();
    expect(parseCallbackUrl("polyprovision://auth/callback/extra?code=a", REDIRECT)).toBeNull();
    expect(parseCallbackUrl("https://auth/callback?code=a", REDIRECT)).toBeNull();
  });
});

describe("googleSignInErrorMessage", () => {
  it("shows a GoogleSignInError's message as-is", () => {
    expect(googleSignInErrorMessage(new GoogleSignInError("Shown"))).toBe("Shown");
  });
});

// The web build runs these two steps on either side of leaving the page for Google.
describe("web sign-in steps", () => {
  const WEB_REDIRECT = "https://app.example.net/auth/callback";

  it("googleAuthUrl returns the PKCE Google URL without opening anything", async () => {
    const { deps, signInWithOAuth } = setup();
    const oauth = deps.createOAuthAuth();
    await expect(googleAuthUrl(oauth, WEB_REDIRECT)).resolves.toBe(GOOGLE_URL);
    expect(signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: { redirectTo: WEB_REDIRECT, skipBrowserRedirect: true },
    });
    expect(deps.openAuthSession).not.toHaveBeenCalled();
  });

  it("completeGoogleSignIn exchanges the code the page came back with", async () => {
    const { deps, exchangeCodeForSession } = setup();
    const result = await completeGoogleSignIn(deps.createOAuthAuth(), `${WEB_REDIRECT}?code=web-code`, {
      redirectUrl: WEB_REDIRECT,
      setSession: deps.setSession,
    });
    expect(result).toBe("signed-in");
    expect(exchangeCodeForSession).toHaveBeenCalledWith("web-code");
    expect(deps.setSession).toHaveBeenCalledWith(session);
  });

  it("completeGoogleSignIn refuses a URL that isn't the redirect URL", async () => {
    const { deps, exchangeCodeForSession } = setup();
    await expect(
      completeGoogleSignIn(deps.createOAuthAuth(), "https://evil.example/auth/callback?code=x", {
        redirectUrl: WEB_REDIRECT,
        setSession: deps.setSession,
      }),
    ).rejects.toMatchObject({ code: "unexpected_redirect" });
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
  });
});
