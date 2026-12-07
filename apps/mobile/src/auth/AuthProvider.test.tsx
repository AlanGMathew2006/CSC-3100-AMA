import type { ReactNode } from "react";
import {
  renderHook,
  waitFor
} from "@testing-library/react-native";
import { AuthProvider, useAuth } from "./AuthProvider";

const mockAuth = {
  getSession: jest.fn(),
  onAuthStateChange: jest.fn(),
  signUp: jest.fn(),
  signOut: jest.fn(),
  resetPasswordForEmail: jest.fn()
};

jest.mock("../config", () => ({
  WEB_URL: "https://web.example.com"
}));
jest.mock("expo-linking", () => ({
  createURL: (path: string) => `polyprovision://${path}`
}));
jest.mock("expo-web-browser", () => ({
  openAuthSessionAsync: jest.fn()
}));
jest.mock("../lib/supabase", () => {
  // Read lazily: jest runs this factory before mockAuth is initialized.
  const client = {
    get auth() {
      return mockAuth;
    }
  };
  return {
    supabase: client,
    requireSupabase: () => client,
    createOAuthClient: jest.fn(),
    watchAppStateForTokenRefresh: () => () => {}
  };
});

const wrapper = ({ children }: { children: ReactNode }) => (
  <AuthProvider>{children}</AuthProvider>
);

async function renderProvider() {
  const { result } = await renderHook(() => useAuth(), {
    wrapper
  });
  await waitFor(() =>
    expect(result.current.loading).toBe(false)
  );
  return result.current;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.getSession.mockResolvedValue({
    data: { session: null }
  });
  mockAuth.onAuthStateChange.mockReturnValue({
    data: { subscription: { unsubscribe: jest.fn() } }
  });
  mockAuth.signUp.mockResolvedValue({
    data: { session: null },
    error: null
  });
  mockAuth.signOut.mockResolvedValue({ error: null });
  mockAuth.resetPasswordForEmail.mockResolvedValue({
    error: null
  });
});

describe("mobile AuthProvider", () => {
  it("sends the confirmation email back to the web app's confirmation page", async () => {
    const { signUp } = await renderProvider();
    await expect(
      signUp(
        " Sam ",
        "Sam@Example.com",
        "correct horse battery"
      )
    ).resolves.toBe(false);
    expect(mockAuth.signUp).toHaveBeenCalledWith({
      email: "sam@example.com",
      password: "correct horse battery",
      options: {
        data: { display_name: "Sam" },
        emailRedirectTo: "https://web.example.com/?confirmed=1"
      }
    });
  });

  it("resolves true when sign-up starts a session (email confirmation off)", async () => {
    mockAuth.signUp.mockResolvedValue({
      data: { session: { access_token: "t" } },
      error: null
    });
    const { signUp } = await renderProvider();
    await expect(
      signUp("Sam", "sam@example.com", "correct horse battery")
    ).resolves.toBe(true);
  });

  it("throws the Supabase sign-up error", async () => {
    const error = { code: "weak_password", message: "weak" };
    mockAuth.signUp.mockResolvedValue({
      data: { session: null },
      error
    });
    const { signUp } = await renderProvider();
    await expect(
      signUp("Sam", "sam@example.com", "x")
    ).rejects.toBe(error);
  });

  it("rejects an email that already has a confirmed account", async () => {
    mockAuth.signUp.mockResolvedValue({
      data: { user: { identities: [] }, session: null },
      error: null
    });
    const { signUp } = await renderProvider();
    await expect(
      signUp("Sam", "sam@example.com", "correct horse battery")
    ).rejects.toMatchObject({
      code: "user_already_exists"
    });
  });

  it("sends the password reset email to the web reset page", async () => {
    const { resetPassword } = await renderProvider();
    await resetPassword("Sam@Example.com");
    expect(mockAuth.resetPasswordForEmail).toHaveBeenCalledWith(
      "sam@example.com",
      {
        redirectTo: "https://web.example.com/reset-password"
      }
    );
  });

  it("signs out on this device only", async () => {
    const { signOut } = await renderProvider();
    await signOut();
    expect(mockAuth.signOut).toHaveBeenCalledWith({
      scope: "local"
    });
  });
});
