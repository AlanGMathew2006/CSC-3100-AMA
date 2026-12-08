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
  mocked.fetchMealLogs.mockResolvedValue([]);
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

describe("ProfilePage summary", () => {
  it("shows the full name with initials instead of a photo", async () => {
    mocked.fetchPreferences.mockResolvedValue(PREFERENCES);
    renderProfile();
    expect(screen.getByText("Test Student")).toBeTruthy();
    const avatar = screen.getByTestId("initials-avatar");
    expect(avatar.textContent).toBe("TS");
    expect(avatar.getAttribute("aria-hidden")).toBe("true");
    expect(document.querySelector(".profile-summary-card img")).toBeNull();
    await screen.findByRole("button", { name: "Dark" });
  });
});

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

describe("ProfilePage nutrition targets", () => {
  const GOALS = { calories: 2000, protein_g: 100, carbs_g: 250, fat_g: 70 };
  const field = async (name: string) =>
    (await screen.findByLabelText(`Daily ${name} target`)) as HTMLInputElement;
  const save = () => userEvent.click(screen.getByRole("button", { name: "Save preferences" }));

  beforeEach(() => {
    vi.clearAllMocks();
    mocked.fetchPreferences.mockResolvedValue(PREFERENCES);
    mocked.fetchProfile.mockResolvedValue(PROFILE);
    mocked.fetchGoals.mockResolvedValue(GOALS);
    mocked.saveGoals.mockResolvedValue(GOALS);
  });

  it("shows the saved targets", async () => {
    renderProfile();
    expect((await field("calories")).value).toBe("2000");
    expect((await field("protein")).value).toBe("100");
    expect((await field("carbs")).value).toBe("250");
    expect((await field("fat")).value).toBe("70");
  });

  it("saves only the edited targets, then tells the app to reload", async () => {
    const onProfileChanged = vi.fn();
    render(<ProfilePage profile={PROFILE} onNavigate={vi.fn()} onProfileChanged={onProfileChanged} />);
    const protein = await field("protein");
    await userEvent.clear(protein);
    await userEvent.type(protein, "150");
    await save();
    await waitFor(() => expect(mocked.saveGoals).toHaveBeenCalledWith({ protein_g: 150 }));
    expect(await screen.findByText("Preferences saved.")).toBeTruthy();
    expect(onProfileChanged).toHaveBeenCalledTimes(1);

    // A second save sends nothing new: the saved values are now the loaded ones.
    await save();
    await waitFor(() => expect(mocked.updatePreferences).toHaveBeenCalledTimes(2));
    expect(mocked.saveGoals).toHaveBeenCalledTimes(1);
  });

  it("doesn't write the targets when only preferences change", async () => {
    renderProfile();
    await field("calories");
    await save();
    await waitFor(() => expect(mocked.updatePreferences).toHaveBeenCalled());
    expect(mocked.saveGoals).not.toHaveBeenCalled();
  });

  it("asks for whole numbers of 0 or more and saves nothing", async () => {
    renderProfile();
    for (const [value, message] of [
      ["70.5", "Enter whole numbers for your nutrition goals."],
      ["-1", "Enter a number of 0 or more for each nutrition target."],
      ["", "Enter a number of 0 or more for each nutrition target."],
    ]) {
      const fat = await field("fat");
      await userEvent.clear(fat);
      if (value) await userEvent.type(fat, value);
      await save();
      expect((await screen.findByRole("alert")).textContent).toBe(message);
    }
    expect(mocked.saveGoals).not.toHaveBeenCalled();
    expect(mocked.updatePreferences).not.toHaveBeenCalled();
  });

  it("lets a user with no saved targets keep them empty, or add one", async () => {
    mocked.fetchGoals.mockResolvedValue(null);
    renderProfile();
    expect((await field("calories")).value).toBe("");
    await save();
    await waitFor(() => expect(mocked.updatePreferences).toHaveBeenCalledTimes(1));
    expect(mocked.saveGoals).not.toHaveBeenCalled();

    await userEvent.type(await field("calories"), "1800");
    await save();
    await waitFor(() => expect(mocked.saveGoals).toHaveBeenCalledWith({ calories: 1800 }));
  });
});

describe("ProfilePage Dining Dollars validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.fetchPreferences.mockResolvedValue(PREFERENCES);
    mocked.fetchGoals.mockResolvedValue(null);
  });

  it("rejects a cleared daily target instead of saving $0", async () => {
    mocked.fetchProfile.mockResolvedValue({ ...PROFILE, daily_spending_target: 20 });
    renderProfile();
    await userEvent.clear(await screen.findByLabelText(/^Daily Target/));
    await userEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Enter a valid non-negative daily target.");
    expect(mocked.updateProfile).not.toHaveBeenCalled();
  });

  it("still saves for a profile that never had a daily target", async () => {
    mocked.fetchProfile.mockResolvedValue({ ...PROFILE, daily_spending_target: null });
    renderProfile();
    expect(((await screen.findByLabelText(/^Daily Target/)) as HTMLInputElement).value).toBe("");
    await userEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    expect(await screen.findByText("Preferences saved.")).toBeTruthy();
    expect(mocked.updateProfile).not.toHaveBeenCalled();
  });

  it("saves a new balance and daily target together", async () => {
    mocked.fetchProfile.mockResolvedValue({ ...PROFILE, dining_dollars_balance: 389, daily_spending_target: 20 });
    renderProfile();
    const balance = await screen.findByLabelText(/^Balance/);
    await userEvent.clear(balance);
    await userEvent.type(balance, "450.25");
    const target = screen.getByLabelText(/^Daily Target/);
    await userEvent.clear(target);
    await userEvent.type(target, "18");
    await userEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    await waitFor(() =>
      expect(mocked.updateProfile).toHaveBeenCalledWith({ dining_dollars_balance: 450.25, daily_spending_target: 18 }),
    );
  });
});
