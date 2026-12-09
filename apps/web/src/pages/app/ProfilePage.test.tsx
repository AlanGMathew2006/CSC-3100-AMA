import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { GoalsInput, UserPreferences } from "@csc-3100-ama/shared";
import { PREFERENCES, PROFILE } from "../../test/fixtures";
import { mockProfileApi, openSection, renderProfile, saveSection } from "../../test/profile";

vi.mock("../../lib/api");
vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({ user: null, signOut: vi.fn() }),
}));

const mocked = vi.mocked(api);
const row = (title: string) => screen.findByRole("button", { name: (name) => name.startsWith(title) });

beforeEach(() => {
  mockProfileApi();
  document.documentElement.dataset.theme = "dark";
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ProfilePage theme", () => {
  it("does not replace the current theme with its default while preferences load", async () => {
    let resolvePreferences: (preferences: UserPreferences) => void = () => {};
    mocked.fetchPreferences.mockReturnValue(
      new Promise((resolve) => {
        resolvePreferences = resolve;
      }),
    );
    renderProfile();

    expect(document.documentElement.dataset.theme).toBe("dark");

    resolvePreferences({ ...PREFERENCES, theme: "dark" });
    expect(((await screen.findByRole("checkbox", { name: "Dark mode" })) as HTMLInputElement).checked).toBe(true);
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("saves Dark mode as soon as it's switched, sending only the theme", async () => {
    renderProfile();
    const dark = (await screen.findByRole("checkbox", { name: "Dark mode" })) as HTMLInputElement;
    expect(dark.checked).toBe(false);
    await userEvent.click(dark);
    expect(mocked.updatePreferences).toHaveBeenCalledWith({ theme: "dark" });
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(dark.checked).toBe(true);

    await userEvent.click(dark);
    expect(mocked.updatePreferences).toHaveBeenLastCalledWith({ theme: "light" });
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("puts the theme back and explains when saving it fails", async () => {
    mocked.updatePreferences.mockRejectedValue(new Error("Can't reach the server"));
    renderProfile();
    await userEvent.click(await screen.findByRole("checkbox", { name: "Dark mode" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Can't reach the server");
    expect((screen.getByRole("checkbox", { name: "Dark mode" }) as HTMLInputElement).checked).toBe(false);
    expect(document.documentElement.dataset.theme).toBe("light");
  });
});

describe("ProfilePage list", () => {
  it("shows the full name with initials instead of a photo, and the Dining Dollars left", async () => {
    mocked.fetchProfile.mockResolvedValue({ ...PROFILE, dining_dollars_balance: 389 });
    renderProfile();
    await row("Dining Dollars");
    const card = document.querySelector(".profile-summary-card") as HTMLElement;
    expect(within(card).getByText("$389.00 left, $25.00/day")).toBeTruthy();
    expect(within(card).getByText("Test Student")).toBeTruthy();
    const avatar = within(card).getByTestId("initials-avatar");
    expect(avatar.textContent).toBe("TS");
    expect(avatar.getAttribute("aria-hidden")).toBe("true");
    expect(card.querySelector("img")).toBeNull();
  });

  it("lists each section with what's saved in it", async () => {
    mocked.fetchPreferences.mockResolvedValue({
      ...PREFERENCES,
      allergens: ["peanut"],
      excluded_foods: ["olives"],
      preferred_location_ids: ["loc-1"],
    });
    mocked.fetchGoals.mockResolvedValue({ calories: 2000, protein_g: 100, carbs_g: null, fat_g: null });
    mocked.fetchLocations.mockResolvedValue([
      { id: "loc-1", name: "Vista Grande", campus_area: "Vista Grande" } as never,
    ]);
    renderProfile();
    expect((await row("Name")).textContent).toContain("Test Student");
    expect((await row("Nutrition targets")).textContent).toContain("2000 cal, 100 g protein");
    expect((await row("Goals & diet")).textContent).toContain("None chosen");
    expect((await row("Allergens & avoided foods")).textContent).toContain("Peanut, 1 food");
    expect((await row("Where you eat")).textContent).toContain("Vista Grande");
    expect((await row("Meal reminders")).textContent).toContain("Off");
  });

  it("explains a failed load and loads again on Retry", async () => {
    mocked.fetchPreferences.mockRejectedValueOnce(new Error("Can't reach the server"));
    renderProfile();
    expect((await screen.findByRole("alert")).textContent).toContain("Can't reach the server");
    expect(screen.queryByRole("button", { name: (name) => name.startsWith("Dining Dollars") })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await row("Dining Dollars")).toBeTruthy();
  });

  it("saves Budget alerts as soon as it's switched", async () => {
    renderProfile();
    await userEvent.click(await screen.findByRole("checkbox", { name: /Budget alerts/ }));
    expect(mocked.updatePreferences).toHaveBeenCalledWith({ budget_alerts_enabled: true });
    expect((screen.getByRole("checkbox", { name: /Budget alerts/ }) as HTMLInputElement).checked).toBe(true);
  });

  it("opens straight to a section when asked (a notification's Review budget settings)", async () => {
    renderProfile({ initialSection: "dollars" });
    const heading = await screen.findByRole("heading", { level: 1, name: "Dining Dollars" });
    expect(document.activeElement).toBe(heading);
    expect(screen.getByLabelText(/^Balance/)).toBeTruthy();
  });
});

describe("ProfilePage sections", () => {
  it("opens a section with its heading focused, and Back returns to the list", async () => {
    renderProfile();
    await openSection("Dining Dollars");
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1, name: "Dining Dollars" }));
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Back to Profile" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Preferences" })).toBeTruthy();
  });

  it("asks before Back discards edits, and keeps them if the student stays", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderProfile();
    await openSection("Dining Dollars");
    const target = screen.getByLabelText(/^Daily Target/) as HTMLInputElement;
    await userEvent.clear(target);
    await userEvent.type(target, "30");
    await userEvent.click(screen.getByRole("button", { name: "Back to Profile" }));
    expect(confirm).toHaveBeenCalledWith("Discard your changes to Dining Dollars?");
    expect(target.value).toBe("30");

    confirm.mockReturnValue(true);
    await userEvent.click(screen.getByRole("button", { name: "Back to Profile" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Preferences" })).toBeTruthy();
    expect(mocked.updateProfile).not.toHaveBeenCalled();
  });

  it("after a save: back to the list with the new value, a message, and the app told to reload", async () => {
    const { onToast, onProfileChanged } = renderProfile();
    await openSection("Dining Dollars");
    const target = screen.getByLabelText(/^Daily Target/);
    await userEvent.clear(target);
    await userEvent.type(target, "30");
    await saveSection();
    expect((await row("Dining Dollars")).textContent).toContain("$30.00/day");
    expect(onToast).toHaveBeenCalledWith("Dining Dollars saved.");
    expect(onProfileChanged).toHaveBeenCalledTimes(1);
  });

  it("shows the server's error, stays on the section and claims nothing", async () => {
    mocked.updateProfile.mockRejectedValue(new Error("Can't reach the server"));
    const { onToast, onProfileChanged } = renderProfile();
    await openSection("Dining Dollars");
    const target = screen.getByLabelText(/^Daily Target/);
    await userEvent.clear(target);
    await userEvent.type(target, "30");
    await saveSection();
    expect((await screen.findByRole("alert")).textContent).toContain("Can't reach the server");
    expect(screen.getByRole("heading", { level: 1, name: "Dining Dollars" })).toBeTruthy();
    expect(onToast).not.toHaveBeenCalled();
    expect(onProfileChanged).not.toHaveBeenCalled();
  });

  it("Goals & diet sends only its own preferences", async () => {
    renderProfile();
    await openSection("Goals & diet");
    await userEvent.click(screen.getByRole("button", { name: "Vegetarian" }));
    await saveSection();
    await waitFor(() =>
      expect(mocked.updatePreferences).toHaveBeenCalledWith({
        nutrition_priorities: [],
        dietary_restrictions: ["Vegetarian"],
      }),
    );
  });

  it("Where you eat offers the dining locations and saves the chosen ones", async () => {
    mocked.fetchLocations.mockResolvedValue([
      { id: "loc-1", name: "Vista Grande", campus_area: "Vista Grande" } as never,
    ]);
    renderProfile();
    await openSection("Where you eat");
    await userEvent.click(screen.getByRole("button", { name: "Vista Grande" }));
    await saveSection();
    await waitFor(() => expect(mocked.updatePreferences).toHaveBeenCalledWith({ preferred_location_ids: ["loc-1"] }));
  });
});

describe("ProfilePage name", () => {
  it("saves the trimmed name, then shows it in the list", async () => {
    const { onToast } = renderProfile();
    await openSection("Name");
    const name = screen.getByLabelText("Name");
    await userEvent.clear(name);
    await userEvent.type(name, "  Alex Rivera ");
    await saveSection();
    await waitFor(() => expect(mocked.updateProfile).toHaveBeenCalledWith({ display_name: "Alex Rivera" }));
    expect((await row("Name")).textContent).toContain("Alex Rivera");
    expect(screen.getByTestId("initials-avatar").textContent).toBe("AR");
    expect(onToast).toHaveBeenCalledWith("Name saved.");
  });

  it("won't save a blank name", async () => {
    renderProfile();
    await openSection("Name");
    const name = screen.getByLabelText("Name");
    await userEvent.clear(name);
    await userEvent.type(name, "   ");
    await saveSection();
    expect((await screen.findByRole("alert")).textContent).toBe("Enter your name.");
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(mocked.updateProfile).not.toHaveBeenCalled();
  });
});

describe("ProfilePage Dining Dollars", () => {
  beforeEach(() => {
    // Meals were logged after sign-in, so the server's balance is lower than the `profile` prop.
    mocked.fetchProfile.mockResolvedValue({ ...PROFILE, dining_dollars_balance: 389 });
  });

  it("shows the current balance, not the one read at sign-in", async () => {
    renderProfile();
    await openSection("Dining Dollars");
    expect((screen.getByLabelText(/^Balance/) as HTMLInputElement).value).toBe("389");
  });

  it("saves just the money field that was edited", async () => {
    renderProfile();
    await openSection("Dining Dollars");
    const target = screen.getByLabelText(/^Daily Target/);
    await userEvent.clear(target);
    await userEvent.type(target, "30");
    await saveSection();
    await waitFor(() => expect(mocked.updateProfile).toHaveBeenCalledWith({ daily_spending_target: 30 }));
    expect(mocked.updatePreferences).not.toHaveBeenCalled();
  });
});

describe("ProfilePage nutrition targets", () => {
  const GOALS = { calories: 2000, protein_g: 100, carbs_g: 250, fat_g: 70 };
  const field = (name: string) => screen.getByLabelText(`Daily ${name} target`) as HTMLInputElement;

  beforeEach(() => {
    mocked.fetchGoals.mockResolvedValue(GOALS);
    mocked.saveGoals.mockImplementation(async (fields: GoalsInput) => ({ ...GOALS, ...fields }));
  });

  it("shows the saved targets", async () => {
    renderProfile();
    await openSection("Nutrition targets");
    expect(field("calories").value).toBe("2000");
    expect(field("protein").value).toBe("100");
    expect(field("carbs").value).toBe("250");
    expect(field("fat").value).toBe("70");
  });

  it("saves only the edited targets, and nothing else", async () => {
    const { onProfileChanged } = renderProfile();
    await openSection("Nutrition targets");
    await userEvent.clear(field("protein"));
    await userEvent.type(field("protein"), "150");
    await saveSection();
    await waitFor(() => expect(mocked.saveGoals).toHaveBeenCalledWith({ protein_g: 150 }));
    expect((await row("Nutrition targets")).textContent).toContain("2000 cal, 150 g protein");
    expect(onProfileChanged).toHaveBeenCalledTimes(1);
    expect(mocked.updatePreferences).not.toHaveBeenCalled();
    expect(mocked.updateProfile).not.toHaveBeenCalled();
  });

  it("asks for whole numbers of 0 or more and saves nothing", async () => {
    renderProfile();
    await openSection("Nutrition targets");
    for (const [value, message] of [
      ["70.5", "Enter whole numbers for your nutrition goals."],
      ["-1", "Enter a number of 0 or more for each nutrition target."],
      ["", "Enter a number of 0 or more for each nutrition target."],
    ]) {
      await userEvent.clear(field("fat"));
      if (value) await userEvent.type(field("fat"), value);
      await saveSection();
      expect((await screen.findByRole("alert")).textContent).toBe(message);
    }
    expect(mocked.saveGoals).not.toHaveBeenCalled();
  });

  it("lets a user with no saved targets add one", async () => {
    mocked.fetchGoals.mockResolvedValue(null);
    renderProfile();
    expect((await row("Nutrition targets")).textContent).toContain("Not set");
    await openSection("Nutrition targets");
    expect(field("calories").value).toBe("");
    await userEvent.type(field("calories"), "1800");
    await saveSection();
    await waitFor(() => expect(mocked.saveGoals).toHaveBeenCalledWith({ calories: 1800 }));
  });
});

describe("ProfilePage Dining Dollars validation", () => {
  it("rejects a cleared daily target instead of saving $0", async () => {
    mocked.fetchProfile.mockResolvedValue({ ...PROFILE, daily_spending_target: 20 });
    renderProfile();
    await openSection("Dining Dollars");
    await userEvent.clear(screen.getByLabelText(/^Daily Target/));
    await saveSection();
    expect((await screen.findByRole("alert")).textContent).toBe("Enter a valid non-negative daily target.");
    expect(mocked.updateProfile).not.toHaveBeenCalled();
  });

  it("still saves a new balance for a profile that never had a daily target", async () => {
    mocked.fetchProfile.mockResolvedValue({ ...PROFILE, daily_spending_target: null });
    renderProfile();
    await openSection("Dining Dollars");
    expect((screen.getByLabelText(/^Daily Target/) as HTMLInputElement).value).toBe("");
    const balance = screen.getByLabelText(/^Balance/);
    await userEvent.clear(balance);
    await userEvent.type(balance, "300");
    await saveSection();
    await waitFor(() => expect(mocked.updateProfile).toHaveBeenCalledWith({ dining_dollars_balance: 300 }));
  });

  it("saves a new balance and daily target together", async () => {
    mocked.fetchProfile.mockResolvedValue({ ...PROFILE, dining_dollars_balance: 389, daily_spending_target: 20 });
    renderProfile();
    await openSection("Dining Dollars");
    const balance = screen.getByLabelText(/^Balance/);
    await userEvent.clear(balance);
    await userEvent.type(balance, "450.25");
    const target = screen.getByLabelText(/^Daily Target/);
    await userEvent.clear(target);
    await userEvent.type(target, "18");
    await saveSection();
    await waitFor(() =>
      expect(mocked.updateProfile).toHaveBeenCalledWith({ dining_dollars_balance: 450.25, daily_spending_target: 18 }),
    );
  });
});
