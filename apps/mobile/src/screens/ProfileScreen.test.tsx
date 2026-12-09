import { HALAL_FRIENDLY_NOTE } from "@csc-3100-ama/shared";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Alert, BackHandler, Text } from "react-native";
import { api } from "../lib/api";
import { PREFERENCES, PROFILE } from "../test/fixtures";
import { mockProfileApi, openSection, renderProfile as renderScreen, saveSection } from "../test/profile";
import { useTheme } from "../theme";

jest.mock("../lib/api", () => jest.requireActual("../test/apiMock").profileApiMock());
const mockSignOut = jest.fn();
jest.mock("../auth/AuthProvider", () => ({
  useAuth: () => ({ user: { email: "student@example.com", user_metadata: {} }, signOut: mockSignOut }),
}));

const mocked = jest.mocked(api);
const GOALS = { calories: 2000, protein_g: 100, carbs_g: 250, fat_g: 70 };

function ThemeProbe() {
  const { mode } = useTheme();
  return <Text>{`theme: ${mode}`}</Text>;
}

const renderProfile = (props = {}) => renderScreen(props, <ThemeProbe />);
const row = (title: string) => screen.findByRole("button", { name: new RegExp(`^${title},`) });
const backToList = () => fireEvent.press(screen.getByRole("button", { name: "Back to Profile" }));

beforeEach(() => {
  mockSignOut.mockReset().mockResolvedValue(undefined);
  mockProfileApi();
  mocked.fetchPreferences.mockResolvedValue({
    ...PREFERENCES,
    nutrition_priorities: ["Balanced"],
    allergens: ["milk"],
    budget_alerts_enabled: true,
  });
  mocked.fetchGoals.mockResolvedValue(GOALS);
  mocked.saveGoals.mockImplementation(async (fields) => ({ ...GOALS, ...fields }));
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("ProfileScreen list", () => {
  it("shows the summary card and each section with what's saved in it", async () => {
    await renderProfile();
    expect((await screen.findAllByText("Test Student")).length).toBe(2); // the card and the Name row
    expect(screen.getByText("Preferences")).toBeTruthy();
    // Initials in place of a photo, hidden from screen readers since the name is next to them.
    expect(screen.getByTestId("initials-avatar", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText("TS", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getAllByText("$412.50 left, $25.00/day").length).toBeGreaterThan(0);
    expect(await row("Nutrition targets")).toBeTruthy();
    expect(screen.getByText("2000 cal, 100 g protein")).toBeTruthy();
    expect(screen.getByText("Balanced")).toBeTruthy();
    expect(screen.getByText("Milk")).toBeTruthy();
    expect(screen.getByText("No preferred locations")).toBeTruthy();
    expect(screen.getByText("Off")).toBeTruthy();
    expect(screen.getByText("Budget alerts")).toBeTruthy();
    expect(screen.getByText("Privacy policy")).toBeTruthy();
  });

  it("shows a loading message until the preferences arrive", async () => {
    mocked.fetchPreferences.mockReturnValue(new Promise(() => {}));
    await renderProfile();
    expect(screen.getByText("Loading preferences…")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Dining Dollars,/ })).toBeNull();
  });

  it("explains a failed load and loads again on Retry", async () => {
    mocked.fetchPreferences.mockRejectedValueOnce(new Error("Can't reach the PolyProvision server. Try again."));
    await renderProfile();
    expect(await screen.findByText(/^Can't reach the PolyProvision server\. Try again\./)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Dining Dollars,/ })).toBeNull();
    await fireEvent.press(screen.getByRole("link", { name: "Retry" }));
    expect(await row("Dining Dollars")).toBeTruthy();
  });

  it("switches Dark mode right away and saves only the theme", async () => {
    await renderProfile();
    const dark = await screen.findByLabelText("Dark mode");
    expect(dark.props.value).toBe(false);
    await fireEvent(dark, "valueChange", true);
    expect(screen.getByText("theme: dark")).toBeTruthy();
    expect(mocked.updatePreferences).toHaveBeenCalledWith({ theme: "dark" });
    expect(screen.getByLabelText("Dark mode").props.value).toBe(true);

    await fireEvent(screen.getByLabelText("Dark mode"), "valueChange", false);
    expect(screen.getByText("theme: light")).toBeTruthy();
    expect(mocked.updatePreferences).toHaveBeenLastCalledWith({ theme: "light" });
  });

  it("puts the theme back and explains when saving it fails", async () => {
    mocked.updatePreferences.mockRejectedValue(new Error("Database unavailable"));
    await renderProfile();
    await fireEvent(await screen.findByLabelText("Dark mode"), "valueChange", true);
    expect(await screen.findByText("Database unavailable")).toBeTruthy();
    expect(screen.getByText("theme: light")).toBeTruthy();
  });

  it("saves Budget alerts as soon as it's switched", async () => {
    await renderProfile();
    await fireEvent(await screen.findByLabelText("Budget alerts"), "valueChange", false);
    expect(mocked.updatePreferences).toHaveBeenCalledWith({ budget_alerts_enabled: false });
  });

  it("opens straight to a section when asked, also when Profile is already open", async () => {
    const { rerender } = await renderProfile({ requestedSection: "dollars" });
    expect(await screen.findByRole("button", { name: "Back to Profile" })).toBeTruthy();
    expect(screen.getByLabelText("Balance")).toBeTruthy();
    await backToList();
    await rerender({ requestedSection: undefined });
    await rerender({ requestedSection: "dollars" });
    expect(await screen.findByLabelText("Balance")).toBeTruthy();
  });

  it("logs out, and shows the error when that fails", async () => {
    await renderProfile();
    await fireEvent.press(await screen.findByRole("button", { name: "Log out" }));
    expect(mockSignOut).toHaveBeenCalled();

    mockSignOut.mockRejectedValue(new Error("Couldn't sign out. Try again."));
    await fireEvent.press(screen.getByRole("button", { name: "Log out" }));
    expect(await screen.findByText("Couldn't sign out. Try again.")).toBeTruthy();
  });
});

describe("ProfileScreen sections", () => {
  it("Back returns to the list; Save stays off until something changes", async () => {
    await renderProfile();
    await openSection("Dining Dollars");
    expect(screen.getByRole("button", { name: "Save" }).props.accessibilityState.disabled).toBe(true);
    await backToList();
    expect(await row("Dining Dollars")).toBeTruthy();
  });

  it("asks before Back or Android's back discards edits", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const backPress = jest.spyOn(BackHandler, "addEventListener");
    await renderProfile();
    await openSection("Dining Dollars");
    await fireEvent.changeText(screen.getByLabelText("Daily Target"), "30");
    await backToList();
    expect(alert).toHaveBeenCalledWith("Discard your changes to Dining Dollars?", undefined, expect.any(Array));
    expect(screen.getByLabelText("Daily Target").props.value).toBe("30");

    // Android's back button asks too, and doesn't leave the app.
    const handler = backPress.mock.calls.at(-1)?.[1] as () => boolean;
    let handled = false;
    await act(async () => {
      handled = handler();
    });
    expect(handled).toBe(true);
    expect(alert).toHaveBeenCalledTimes(2);

    // Discard goes back without saving.
    const buttons = alert.mock.calls[1]?.[2] ?? [];
    await act(async () => buttons.find((button) => button.text === "Discard")?.onPress?.());
    expect(await row("Dining Dollars")).toBeTruthy();
    expect(mocked.updateProfile).not.toHaveBeenCalled();
  });

  it("after a save: back to the list with the new value, a message, and the app told to reload", async () => {
    const { onProfileChanged } = await renderProfile();
    await openSection("Dining Dollars");
    await fireEvent.changeText(screen.getByLabelText("Balance"), "300.25");
    await fireEvent.changeText(screen.getByLabelText("Daily Target"), "30");
    await saveSection();
    expect(await screen.findByText("Dining Dollars saved.")).toBeTruthy();
    expect(mocked.updateProfile).toHaveBeenCalledWith({ dining_dollars_balance: 300.25, daily_spending_target: 30 });
    expect(mocked.updatePreferences).not.toHaveBeenCalled();
    expect(screen.getAllByText("$300.25 left, $30.00/day").length).toBeGreaterThan(0);
    expect(onProfileChanged).toHaveBeenCalledTimes(1);
  });

  it("shows the server's message when saving fails and stays on the section", async () => {
    mocked.updatePreferences.mockRejectedValue(new Error("Database unavailable"));
    const { onProfileChanged } = await renderProfile();
    await openSection("Goals & diet");
    await fireEvent.press(screen.getByRole("button", { name: "Vegan" }));
    await saveSection();
    expect(await screen.findByText("Database unavailable")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Back to Profile" })).toBeTruthy();
    expect(onProfileChanged).not.toHaveBeenCalled();
  });

  it("Goals & diet sends only its own preferences", async () => {
    await renderProfile();
    await openSection("Goals & diet");
    expect(screen.getByRole("button", { name: "Balanced" }).props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByRole("button", { name: "High protein" }));
    await fireEvent.press(screen.getByRole("button", { name: "Halal-friendly" }));
    expect(screen.getByText(HALAL_FRIENDLY_NOTE)).toBeTruthy();
    await saveSection();
    await waitFor(() =>
      expect(mocked.updatePreferences).toHaveBeenCalledWith({
        nutrition_priorities: ["Balanced", "High protein"],
        dietary_restrictions: ["Halal-friendly"],
      }),
    );
  });

  it("Allergens & avoided foods sends only its own preferences", async () => {
    await renderProfile();
    await openSection("Allergens & avoided foods");
    expect(screen.getByRole("button", { name: "Milk" }).props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByRole("button", { name: "Peanut" }));
    await fireEvent.press(screen.getByRole("button", { name: "Milk" }));
    await fireEvent.changeText(screen.getByLabelText("Food to avoid"), "Mushroom");
    await fireEvent.press(screen.getByRole("button", { name: "Add" }));
    await saveSection();
    await waitFor(() =>
      expect(mocked.updatePreferences).toHaveBeenCalledWith({ allergens: ["peanut"], excluded_foods: ["Mushroom"] }),
    );
  });

  it("Where you eat offers the dining locations and saves the chosen ones", async () => {
    mocked.fetchLocations.mockResolvedValue([{ id: "loc-1", name: "Vista Grande", campus_area: "Vista Grande" } as never]);
    await renderProfile();
    await openSection("Where you eat");
    await fireEvent.press(screen.getByRole("button", { name: "Vista Grande" }));
    await saveSection();
    await waitFor(() => expect(mocked.updatePreferences).toHaveBeenCalledWith({ preferred_location_ids: ["loc-1"] }));
  });
});

describe("ProfileScreen name", () => {
  it("saves the trimmed name and shows it", async () => {
    await renderProfile();
    await openSection("Name");
    await fireEvent.changeText(screen.getByLabelText("Name"), "  Alex Rivera ");
    await saveSection();
    await waitFor(() => expect(mocked.updateProfile).toHaveBeenCalledWith({ display_name: "Alex Rivera" }));
    expect(await screen.findByText("Name saved.")).toBeTruthy();
    expect(screen.getAllByText("Alex Rivera").length).toBeGreaterThan(0);
    expect(screen.getByText("AR", { includeHiddenElements: true })).toBeTruthy();
  });

  it("won't save a blank name", async () => {
    await renderProfile();
    await openSection("Name");
    await fireEvent.changeText(screen.getByLabelText("Name"), "   ");
    await saveSection();
    expect(await screen.findByText("Enter your name.")).toBeTruthy();
    expect(mocked.updateProfile).not.toHaveBeenCalled();
  });
});

describe("ProfileScreen Dining Dollars", () => {
  it("shows the current balance, not the one read at sign-in", async () => {
    // Meals were logged after sign-in, so the server's balance is lower than the `profile` prop.
    mocked.fetchProfile.mockResolvedValue({ ...PROFILE, dining_dollars_balance: 389 });
    await renderProfile();
    await openSection("Dining Dollars");
    expect(screen.getByLabelText("Balance").props.value).toBe("389");
  });

  it("rejects a negative balance or target without calling the API", async () => {
    await renderProfile();
    await openSection("Dining Dollars");
    await fireEvent.changeText(screen.getByLabelText("Balance"), "-5");
    await saveSection();
    expect(await screen.findByText("Enter a valid non-negative Dining Dollars balance.")).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText("Balance"), "5");
    await fireEvent.changeText(screen.getByLabelText("Daily Target"), "abc");
    await saveSection();
    expect(await screen.findByText("Enter a valid non-negative daily target.")).toBeTruthy();
    expect(mocked.updateProfile).not.toHaveBeenCalled();
  });

  it("rejects a cleared daily target instead of saving $0", async () => {
    mocked.fetchProfile.mockResolvedValue({ ...PROFILE, daily_spending_target: 20 });
    await renderProfile();
    await openSection("Dining Dollars");
    await fireEvent.changeText(screen.getByLabelText("Daily Target"), "");
    await saveSection();
    expect(await screen.findByText("Enter a valid non-negative daily target.")).toBeTruthy();
    expect(mocked.updateProfile).not.toHaveBeenCalled();
  });

  it("still saves a new balance for a profile that never had a daily target", async () => {
    mocked.fetchProfile.mockResolvedValue({ ...PROFILE, daily_spending_target: null });
    await renderProfile();
    await openSection("Dining Dollars");
    expect(screen.getByLabelText("Daily Target").props.value).toBe("");
    await fireEvent.changeText(screen.getByLabelText("Balance"), "300");
    await saveSection();
    await waitFor(() => expect(mocked.updateProfile).toHaveBeenCalledWith({ dining_dollars_balance: 300 }));
  });
});

describe("ProfileScreen nutrition targets", () => {
  const field = (name: string) => screen.getByLabelText(`Daily ${name} target`);

  it("shows the saved targets", async () => {
    await renderProfile();
    await openSection("Nutrition targets");
    expect(field("calories").props.value).toBe("2000");
    expect(field("protein").props.value).toBe("100");
    expect(field("carbs").props.value).toBe("250");
    expect(field("fat").props.value).toBe("70");
  });

  it("saves only the edited targets, then tells the app", async () => {
    const { onProfileChanged } = await renderProfile();
    await openSection("Nutrition targets");
    await fireEvent.changeText(field("calories"), "1800");
    await saveSection();
    await waitFor(() => expect(mocked.saveGoals).toHaveBeenCalledWith({ calories: 1800 }));
    expect(await screen.findByText("1800 cal, 100 g protein")).toBeTruthy();
    expect(onProfileChanged).toHaveBeenCalledTimes(1);
    expect(mocked.updatePreferences).not.toHaveBeenCalled();
  });

  it("asks for whole numbers of 0 or more and saves nothing", async () => {
    await renderProfile();
    await openSection("Nutrition targets");
    await fireEvent.changeText(field("protein"), "120.5");
    await saveSection();
    expect(await screen.findByText("Enter whole numbers for your nutrition goals.")).toBeTruthy();
    await fireEvent.changeText(field("protein"), "");
    await saveSection();
    expect(await screen.findByText("Enter a number of 0 or more for each nutrition target.")).toBeTruthy();
    expect(mocked.saveGoals).not.toHaveBeenCalled();
  });
});
