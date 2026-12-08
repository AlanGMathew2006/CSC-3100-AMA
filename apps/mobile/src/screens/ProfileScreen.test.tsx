import { HALAL_FRIENDLY_NOTE } from "@csc-3100-ama/shared";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";
import { api } from "../lib/api";
import { PREFERENCES, PROFILE } from "../test/fixtures";
import { ThemeProvider, useTheme } from "../theme";
import { ProfileScreen } from "./ProfileScreen";

jest.mock("../lib/api", () => ({
  api: {
    fetchPreferences: jest.fn(),
    fetchProfile: jest.fn(),
    fetchGoals: jest.fn(),
    saveGoals: jest.fn(),
    updatePreferences: jest.fn(),
    updateProfile: jest.fn(),
  },
}));
const mockSignOut = jest.fn();
jest.mock("../auth/AuthProvider", () => ({
  useAuth: () => ({ user: { email: "student@example.com", user_metadata: {} }, signOut: mockSignOut }),
}));

const mocked = jest.mocked(api);

function ThemeProbe() {
  const { mode } = useTheme();
  return <Text>{`theme: ${mode}`}</Text>;
}

async function renderProfile() {
  const onProfileChanged = jest.fn();
  await render(
    <ThemeProvider>
      <ProfileScreen profile={PROFILE} onProfileChanged={onProfileChanged} />
      <ThemeProbe />
    </ThemeProvider>,
  );
  return { onProfileChanged };
}

const save = () => fireEvent.press(screen.getByRole("button", { name: "Save preferences" }));

beforeEach(() => {
  mockSignOut.mockReset().mockResolvedValue(undefined);
  mocked.fetchPreferences.mockReset().mockResolvedValue({
    ...PREFERENCES,
    nutrition_priorities: ["Balanced"],
    allergens: ["milk"],
    budget_alerts_enabled: true,
  });
  mocked.fetchProfile.mockReset().mockResolvedValue(PROFILE);
  mocked.updatePreferences.mockReset().mockResolvedValue(PREFERENCES);
  mocked.updateProfile.mockReset().mockResolvedValue(PROFILE);
  mocked.fetchGoals.mockReset().mockResolvedValue(GOALS);
  mocked.saveGoals.mockReset().mockResolvedValue(GOALS);
});

const GOALS = { calories: 2000, protein_g: 100, carbs_g: 250, fat_g: 70 };

describe("ProfileScreen", () => {
  it("shows the profile summary and the saved preferences", async () => {
    await renderProfile();
    expect(screen.getByText("Preferences")).toBeTruthy();
    expect(screen.getByText("Test Student")).toBeTruthy();
    expect(screen.getByText("Dining Dollars Plan · active")).toBeTruthy();
    // Initials in place of a photo, hidden from screen readers since the name is next to them.
    expect(screen.getByTestId("initials-avatar", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText("TS", { includeHiddenElements: true })).toBeTruthy();
    expect(await screen.findByDisplayValue("412.5")).toBeTruthy();
    expect(screen.getByDisplayValue("25")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Balanced" }).props.accessibilityState.selected).toBe(true);
    expect(screen.getByRole("button", { name: "Vegan" }).props.accessibilityState.selected).toBe(false);
    expect(screen.getByRole("button", { name: "Milk" }).props.accessibilityState.selected).toBe(true);
    expect(screen.getByText("Budget alerts")).toBeTruthy();
    expect(screen.getByText("Privacy policy")).toBeTruthy();
  });

  it("shows a loading message until the preferences arrive", async () => {
    mocked.fetchPreferences.mockReturnValue(new Promise(() => {}));
    await renderProfile();
    expect(screen.getByText("Loading preferences…")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save preferences" })).toBeNull();
  });

  it("saves the balance, target and preferences with the same requests as the web app", async () => {
    const { onProfileChanged } = await renderProfile();
    await screen.findByDisplayValue("412.5");
    await fireEvent.changeText(screen.getByLabelText("Balance"), "300.25");
    await fireEvent.changeText(screen.getByLabelText("Daily Target"), "30");
    await fireEvent.press(screen.getByRole("button", { name: "High protein" }));
    await fireEvent.press(screen.getByRole("button", { name: "Halal-friendly" }));
    expect(screen.getByText(HALAL_FRIENDLY_NOTE)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Peanut" }));
    await fireEvent.press(screen.getByRole("button", { name: "Milk" }));
    await fireEvent.changeText(screen.getByLabelText("Food to avoid"), "Mushroom");
    await fireEvent.press(screen.getByRole("button", { name: "Add" }));
    await save();

    expect(await screen.findByText("Preferences saved.")).toBeTruthy();
    expect(mocked.updateProfile).toHaveBeenCalledWith({
      dining_dollars_balance: 300.25,
      daily_spending_target: 30,
    });
    expect(mocked.updatePreferences).toHaveBeenCalledWith({
      ...PREFERENCES,
      nutrition_priorities: ["Balanced", "High protein"],
      dietary_restrictions: ["Halal-friendly"],
      allergens: ["peanut"],
      excluded_foods: ["Mushroom"],
      budget_alerts_enabled: true,
    });
    expect(onProfileChanged).toHaveBeenCalled();
  });

  it("rejects a negative balance or target without calling the API", async () => {
    await renderProfile();
    await fireEvent.changeText(await screen.findByLabelText("Balance"), "-5");
    await save();
    expect(await screen.findByText("Enter a valid non-negative Dining Dollars balance.")).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText("Balance"), "5");
    await fireEvent.changeText(screen.getByLabelText("Daily Target"), "abc");
    await save();
    expect(await screen.findByText("Enter a valid non-negative daily target.")).toBeTruthy();
    expect(mocked.updateProfile).not.toHaveBeenCalled();
    expect(mocked.updatePreferences).not.toHaveBeenCalled();
  });

  it("shows the server's message when saving fails", async () => {
    mocked.updatePreferences.mockRejectedValue(new Error("Database unavailable"));
    const { onProfileChanged } = await renderProfile();
    await screen.findByLabelText("Balance");
    await save();
    expect(await screen.findByText("Database unavailable")).toBeTruthy();
    expect(screen.queryByText("Preferences saved.")).toBeNull();
    expect(onProfileChanged).not.toHaveBeenCalled();
  });

  it("shows the preferences error but still lets the user edit", async () => {
    mocked.fetchPreferences.mockRejectedValue(new Error("Can't reach the PolyProvision server. Try again."));
    await renderProfile();
    expect(await screen.findByText("Can't reach the PolyProvision server. Try again.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save preferences" })).toBeTruthy();
    // Saving now would replace the stored preferences, allergens included, with blanks.
    await save();
    expect(mocked.updatePreferences).not.toHaveBeenCalled();
  });

  it("shows the current balance and doesn't write it back when only preferences change", async () => {
    // Meals were logged after sign-in, so the server's balance is lower than the `profile` prop.
    mocked.fetchProfile.mockResolvedValue({ ...PROFILE, dining_dollars_balance: 389 });
    await renderProfile();
    expect(await screen.findByDisplayValue("389")).toBeTruthy();
    await fireEvent.press(await screen.findByRole("button", { name: "Dark" }));
    await save();
    expect(await screen.findByText("Preferences saved.")).toBeTruthy();
    expect(mocked.updateProfile).not.toHaveBeenCalled();
  });

  it("switches the theme right away and saves it", async () => {
    await renderProfile();
    await screen.findByLabelText("Balance");
    expect(screen.getByText("theme: light")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Dark" }));
    expect(screen.getByText("theme: dark")).toBeTruthy();
    await save();
    await waitFor(() => expect(mocked.updatePreferences).toHaveBeenCalled());
    expect(mocked.updatePreferences.mock.calls[0]?.[0]).toMatchObject({ theme: "dark" });
  });

  it("logs out, and shows the error when that fails", async () => {
    await renderProfile();
    await screen.findByLabelText("Balance");
    await fireEvent.press(screen.getByRole("button", { name: "Log out" }));
    expect(mockSignOut).toHaveBeenCalled();

    mockSignOut.mockRejectedValue(new Error("Couldn't sign out. Try again."));
    await fireEvent.press(screen.getByRole("button", { name: "Log out" }));
    expect(await screen.findByText("Couldn't sign out. Try again.")).toBeTruthy();
  });
});

describe("ProfileScreen nutrition targets", () => {
  const field = (name: string) => screen.findByLabelText(`Daily ${name} target`);

  it("shows the saved targets", async () => {
    await renderProfile();
    expect((await field("calories")).props.value).toBe("2000");
    expect((await field("protein")).props.value).toBe("100");
    expect((await field("carbs")).props.value).toBe("250");
    expect((await field("fat")).props.value).toBe("70");
  });

  it("saves only the edited targets and reloads them, then tells the app", async () => {
    const { onProfileChanged } = await renderProfile();
    await fireEvent.changeText(await field("calories"), "1800");
    mocked.fetchGoals.mockResolvedValue({ ...GOALS, calories: 1800 });
    await save();
    await waitFor(() => expect(mocked.saveGoals).toHaveBeenCalledWith({ calories: 1800 }));
    expect(await screen.findByText("Preferences saved.")).toBeTruthy();
    expect(onProfileChanged).toHaveBeenCalledTimes(1);
    expect(mocked.fetchGoals).toHaveBeenCalledTimes(2);
    expect((await field("calories")).props.value).toBe("1800");
  });

  it("doesn't write the targets when only preferences change", async () => {
    await renderProfile();
    await field("calories");
    await save();
    await waitFor(() => expect(mocked.updatePreferences).toHaveBeenCalled());
    expect(mocked.saveGoals).not.toHaveBeenCalled();
  });

  it("asks for whole numbers of 0 or more and saves nothing", async () => {
    await renderProfile();
    await fireEvent.changeText(await field("protein"), "120.5");
    await save();
    expect(await screen.findByText("Enter whole numbers for your nutrition goals.")).toBeTruthy();
    await fireEvent.changeText(await field("protein"), "");
    await save();
    expect(await screen.findByText("Enter a number of 0 or more for each nutrition target.")).toBeTruthy();
    expect(mocked.saveGoals).not.toHaveBeenCalled();
    expect(mocked.updatePreferences).not.toHaveBeenCalled();
  });

  it("lets a user with no saved targets keep them empty", async () => {
    mocked.fetchGoals.mockResolvedValue(null);
    await renderProfile();
    expect((await field("fat")).props.value).toBe("");
    await save();
    expect(await screen.findByText("Preferences saved.")).toBeTruthy();
    expect(mocked.saveGoals).not.toHaveBeenCalled();
  });
});

describe("ProfileScreen Dining Dollars validation", () => {
  it("rejects a cleared daily target instead of saving $0", async () => {
    mocked.fetchProfile.mockResolvedValue({ ...PROFILE, daily_spending_target: 20 });
    await renderProfile();
    await waitFor(() => expect(screen.getByLabelText("Daily Target").props.value).toBe("20"));
    await fireEvent.changeText(screen.getByLabelText("Daily Target"), "");
    await save();
    expect(await screen.findByText("Enter a valid non-negative daily target.")).toBeTruthy();
    expect(mocked.updateProfile).not.toHaveBeenCalled();
  });

  it("still saves for a profile that never had a daily target", async () => {
    mocked.fetchProfile.mockResolvedValue({ ...PROFILE, daily_spending_target: null });
    await renderProfile();
    await waitFor(() => expect(screen.getByLabelText("Daily Target").props.value).toBe(""));
    await save();
    expect(await screen.findByText("Preferences saved.")).toBeTruthy();
    expect(mocked.updateProfile).not.toHaveBeenCalled();
  });
});
