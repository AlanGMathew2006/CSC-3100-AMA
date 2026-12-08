import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AccessibilityInfo, BackHandler } from "react-native";
import { api } from "../lib/api";
import { advanceTo, enterMoney, finishOnboarding, nextStep, startOnboarding } from "../test/onboarding";
import { OnboardingScreen } from "./OnboardingScreen";

jest.mock("../lib/api", () => ({
  api: {
    fetchLocations: jest.fn(),
    completeOnboarding: jest.fn(),
    updatePreferences: jest.fn(),
  },
}));

const mockedApi = jest.mocked(api);

// Mock data only.
const locations = [
  { id: "loc-1", name: "Chick-fil-A (1901 Marketplace)", restaurant: "Chick-fil-A", campus_area: "1901 Marketplace" },
  { id: "loc-2", name: "Campus Market", restaurant: null, campus_area: null },
];

const header = (name: string) => screen.getByRole("header", { name });

beforeEach(() => {
  mockedApi.fetchLocations.mockReset().mockResolvedValue(locations);
  mockedApi.completeOnboarding.mockReset().mockResolvedValue(undefined);
  mockedApi.updatePreferences.mockReset().mockResolvedValue({} as never);
});

describe("OnboardingScreen", () => {
  it("opens on a welcome card, then shows one step at a time and announces it", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    await render(<OnboardingScreen onComplete={jest.fn()} />);
    expect(header("Welcome to PolyProvision")).toBeTruthy();
    expect(screen.queryByLabelText("Dining Dollar Balance")).toBeNull();

    await startOnboarding();
    expect(header("Set Your Plan")).toBeTruthy();
    expect(header("Your Dining Dollars")).toBeTruthy();
    expect(screen.getByText("Step 1 of 6")).toBeTruthy();
    expect(announce).toHaveBeenLastCalledWith("Step 1 of 6: Your Dining Dollars");
    expect(screen.getByLabelText("Dining Dollar Balance")).toBeTruthy();
    expect(screen.queryByLabelText("Daily Spending Target")).toBeNull();
    announce.mockRestore();
  });

  it("shows the dining locations from the API on their own step", async () => {
    await render(<OnboardingScreen onComplete={jest.fn()} />);
    await startOnboarding();
    await enterMoney("500", "25");
    await advanceTo("What you avoid");
    expect(screen.getByText("Allergens")).toBeTruthy();
    expect(screen.getByText("Foods to avoid")).toBeTruthy();
    await nextStep();
    expect(await screen.findByText("Chick-fil-A (1901 Marketplace)")).toBeTruthy();
    // Falls back to the location name when there is no campus area or restaurant.
    expect(screen.getByText("Campus Market")).toBeTruthy();
  });

  it("asks for a number before moving past each money step", async () => {
    await render(<OnboardingScreen onComplete={jest.fn()} />);
    await startOnboarding();
    await nextStep();
    expect(await screen.findByText("Enter a number of 0 or more in every field.")).toBeTruthy();
    expect(header("Your Dining Dollars")).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText("Dining Dollar Balance"), "500");
    await nextStep();
    await fireEvent.changeText(screen.getByLabelText("Daily Spending Target"), "-5");
    await nextStep();
    expect(await screen.findByText("Enter a number of 0 or more in every field.")).toBeTruthy();
    expect(header("Daily spending")).toBeTruthy();
    expect(mockedApi.completeOnboarding).not.toHaveBeenCalled();
  });

  it("asks for whole numbers for the nutrition goals on their step", async () => {
    await render(<OnboardingScreen onComplete={jest.fn()} />);
    await startOnboarding();
    await enterMoney("500", "25.50");
    await fireEvent.changeText(screen.getByLabelText("Daily protein (g)"), "99.5");
    await nextStep();
    expect(await screen.findByText("Enter whole numbers for your nutrition goals.")).toBeTruthy();
    expect(header("Nutrition")).toBeTruthy();
    expect(mockedApi.completeOnboarding).not.toHaveBeenCalled();
  });

  it("goes back with Back and Android's back button, keeping the answers", async () => {
    const listeners: (() => boolean)[] = [];
    const addListener = jest
      .spyOn(BackHandler, "addEventListener")
      .mockImplementation((_event, handler) => {
        listeners.push(handler as () => boolean);
        return { remove: () => listeners.splice(listeners.indexOf(handler as () => boolean), 1) };
      });
    const pressBack = () => listeners[listeners.length - 1]?.();

    await render(<OnboardingScreen onComplete={jest.fn()} />);
    await startOnboarding();
    await fireEvent.changeText(screen.getByLabelText("Dining Dollar Balance"), "500");
    await nextStep();
    expect(header("Daily spending")).toBeTruthy();

    let handled: boolean | undefined;
    await act(() => {
      handled = pressBack();
    });
    expect(handled).toBe(true);
    expect(await screen.findByDisplayValue("500")).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "Back" }));
    expect(header("Welcome to PolyProvision")).toBeTruthy();
    // On the welcome card Android's back button is left to the system.
    expect(pressBack()).toBe(false);
    addListener.mockRestore();
  });

  it("saves the plan with the same request body as the web app", async () => {
    const onComplete = jest.fn();
    await render(<OnboardingScreen onComplete={onComplete} />);
    await startOnboarding();
    await enterMoney("500", "25.50");
    await fireEvent.press(screen.getByRole("button", { name: "High protein" }));
    await nextStep();
    await fireEvent.press(screen.getByRole("button", { name: "Vegetarian" }));
    await nextStep();
    await fireEvent.press(await screen.findByRole("button", { name: "Chick-fil-A (1901 Marketplace)" }));
    await finishOnboarding();

    await waitFor(() => expect(onComplete).toHaveBeenCalled());
    expect(mockedApi.completeOnboarding).toHaveBeenCalledWith({
      dining_dollars_balance: 500,
      daily_spending_target: 25.5,
      calories: 2000,
      protein_g: 100,
      carbs_g: 250,
      fat_g: 70,
      nutrition_priorities: ["High protein"],
      dietary_restrictions: ["Vegetarian"],
      preferred_location_ids: ["loc-1"],
      // No Dining Dollars period chosen (it's optional).
      budget_term_id: null,
      budget_start_date: null,
      budget_end_date: null,
    });
    // Nothing to save through the preferences endpoint.
    expect(mockedApi.updatePreferences).not.toHaveBeenCalled();
  });

  it("reviews the answers and edits one before saving", async () => {
    const onComplete = jest.fn();
    await render(<OnboardingScreen onComplete={onComplete} />);
    await startOnboarding();
    await enterMoney("500", "25");
    await advanceTo("Review your plan");
    expect(screen.getByText("Balance: $500.00")).toBeTruthy();
    expect(screen.getByText("Daily target: $25.00")).toBeTruthy();
    expect(screen.getByText("Nothing to avoid")).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "Edit Daily spending" }));
    expect(screen.getByLabelText("Daily Spending Target").props.value).toBe("25");
    await fireEvent.changeText(screen.getByLabelText("Daily Spending Target"), "20");
    await finishOnboarding();
    await waitFor(() => expect(onComplete).toHaveBeenCalled());
    expect(mockedApi.completeOnboarding).toHaveBeenCalledWith(expect.objectContaining({ daily_spending_target: 20 }));
  });

  it("saves allergens and avoided foods through the preferences endpoint", async () => {
    const onComplete = jest.fn();
    await render(<OnboardingScreen onComplete={onComplete} />);
    await startOnboarding();
    await enterMoney("500", "25.50");
    await advanceTo("What you avoid");
    await fireEvent.press(screen.getByRole("button", { name: "Peanut" }));
    expect(
      screen.getByText("Meals without verified allergen information are hidden while an allergen is selected."),
    ).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Food to avoid"), "  Mushroom ");
    await fireEvent.press(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByRole("button", { name: "Remove Mushroom" })).toBeTruthy();
    await finishOnboarding();

    await waitFor(() => expect(onComplete).toHaveBeenCalled());
    expect(mockedApi.updatePreferences).toHaveBeenCalledWith({
      allergens: ["peanut"],
      excluded_foods: ["Mushroom"],
    });
  });

  it("adds a food typed but not added when the student moves on", async () => {
    await render(<OnboardingScreen onComplete={jest.fn()} />);
    await startOnboarding();
    await enterMoney("500", "25");
    await advanceTo("What you avoid");
    await fireEvent.changeText(screen.getByLabelText("Food to avoid"), "olives");
    await nextStep();
    await advanceTo("Review your plan");
    expect(screen.getByText("olives")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "See my recommendations" }));
    await waitFor(() =>
      expect(mockedApi.updatePreferences).toHaveBeenCalledWith({ allergens: [], excluded_foods: ["olives"] }),
    );
  });

  it("says so when the plan saved but the allergens did not", async () => {
    mockedApi.updatePreferences.mockRejectedValue(new Error("nope"));
    const onComplete = jest.fn();
    await render(<OnboardingScreen onComplete={onComplete} />);
    await startOnboarding();
    await enterMoney("500", "25.50");
    await advanceTo("What you avoid");
    await fireEvent.press(screen.getByRole("button", { name: "Milk" }));
    await finishOnboarding();

    expect(
      await screen.findByText("Your plan was saved, but we couldn't save your allergens and avoided foods. Try again."),
    ).toBeTruthy();
    expect(onComplete).not.toHaveBeenCalled();
  });

  it("shows the server's message when saving the plan fails", async () => {
    mockedApi.completeOnboarding.mockRejectedValue(new Error("Database unavailable"));
    await render(<OnboardingScreen onComplete={jest.fn()} />);
    await startOnboarding();
    await enterMoney("500", "25.50");
    await finishOnboarding();
    expect(await screen.findByText("Database unavailable")).toBeTruthy();
    expect(header("Review your plan")).toBeTruthy();
  });

  it("lets the user retry when the locations fail to load", async () => {
    mockedApi.fetchLocations.mockRejectedValueOnce(new Error("Can't reach the PolyProvision server. Try again."));
    await render(<OnboardingScreen onComplete={jest.fn()} />);
    await startOnboarding();
    await enterMoney("500", "25.50");
    await advanceTo("Where you eat");
    expect(await screen.findByText(/Can't reach the PolyProvision server/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("link", { name: "Retry" }));
    expect(await screen.findByText("Chick-fil-A (1901 Marketplace)")).toBeTruthy();
  });
});
