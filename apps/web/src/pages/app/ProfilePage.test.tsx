import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { UserPreferences } from "@csc-3100-ama/shared";
import { PREFERENCES, PROFILE } from "../../test/fixtures";
import { ProfilePage } from "./ProfilePage";

vi.mock("../../lib/api");
vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({ user: null, signOut: vi.fn() }),
}));

const mocked = vi.mocked(api);

beforeEach(() => {
  document.documentElement.dataset.theme = "dark";
});

describe("ProfilePage theme", () => {
  it("does not replace the current theme with its default while preferences load", async () => {
    let resolvePreferences: (preferences: UserPreferences) => void = () => {};
    mocked.fetchPreferences.mockReturnValue(
      new Promise((resolve) => {
        resolvePreferences = resolve;
      }),
    );

    render(
      <ProfilePage
        profile={PROFILE}
        onNavigate={vi.fn()}
        onProfileChanged={vi.fn()}
      />,
    );

    expect(document.documentElement.dataset.theme).toBe("dark");

    resolvePreferences({ ...PREFERENCES, theme: "dark" });
    expect(await screen.findByRole("button", { name: "Dark" })).toBeTruthy();
    expect(document.documentElement.dataset.theme).toBe("dark");
  });
});

const renderProfile = () =>
  render(<ProfilePage profile={PROFILE} onNavigate={vi.fn()} onProfileChanged={vi.fn()} />);

describe("ProfilePage Dining Dollars", () => {
  beforeEach(() => {
    mocked.updateProfile.mockClear();
    mocked.updatePreferences.mockClear();
    mocked.fetchPreferences.mockResolvedValue(PREFERENCES);
    // Meals were logged after sign-in, so the server's balance is lower than the `profile` prop.
    mocked.fetchProfile.mockResolvedValue({ ...PROFILE, dining_dollars_balance: 389 });
  });

  it("shows the current balance and doesn't write it back when only preferences change", async () => {
    renderProfile();
    expect(((await screen.findByLabelText(/^Balance/)) as HTMLInputElement).value).toBe("389");
    await userEvent.click(screen.getByRole("button", { name: "Dark" }));
    await userEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    await waitFor(() => expect(mocked.updatePreferences).toHaveBeenCalled());
    expect(mocked.updateProfile).not.toHaveBeenCalled();
  });

  it("saves just the money field that was edited", async () => {
    renderProfile();
    const target = await screen.findByLabelText(/^Daily Target/);
    await userEvent.clear(target);
    await userEvent.type(target, "30");
    await userEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    await waitFor(() => expect(mocked.updateProfile).toHaveBeenCalledWith({ daily_spending_target: 30 }));
  });

  it("can't overwrite saved preferences that failed to load", async () => {
    mocked.fetchPreferences.mockRejectedValue(new Error("Can't reach the server"));
    renderProfile();
    const save = (await screen.findByRole("button", { name: "Save preferences" })) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
  });
});
