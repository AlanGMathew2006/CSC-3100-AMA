import { macroScoreBand, recommendationLog, type RecommendationsResponse } from "@csc-3100-ama/shared";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { api } from "../lib/api";
import {
  DASHBOARD,
  MENU,
  PREFERENCES,
  PROFILE,
  RECOMMENDATIONS,
  comboRecommendation,
  plateRecommendation,
  subRecommendation,
} from "../test/fixtures";
import { light } from "../theme/tokens";
import { DashboardScreen } from "./DashboardScreen";

// The API layer is mocked; no network, no Supabase.
jest.mock("../lib/api", () => ({
  api: {
    fetchDashboard: jest.fn(),
    fetchMenu: jest.fn(),
    fetchRecommendations: jest.fn(),
    fetchPreferences: jest.fn(),
    logMeal: jest.fn(),
    deleteMealLog: jest.fn(),
  },
}));
jest.mock("../auth/AuthProvider", () => ({
  useAuth: () => ({ user: { email: "student@example.com", user_metadata: {} } }),
}));
const mockToast = jest.fn();
jest.mock("../components/Toast", () => ({ useToast: () => mockToast }));

const mocked = jest.mocked(api);

// Mock data: 1,200 of 2,000 calories eaten today, $16 of a $20 daily target spent.
const dashboard = {
  ...DASHBOARD,
  profile: { ...PROFILE, dining_dollars_balance: 120.5, daily_spending_target: 20 },
  today: { calories: 1200.4, protein_g: 60, carbs_g: 100, fat_g: 30, spent: 16 },
  week: { calories: 9000, protein_g: 400, carbs_g: 700, fat_g: 250, spent: 90 },
  goals: { calories: 2000, protein_g: 100, carbs_g: 250, fat_g: 70 },
  recent_logs: [{ id: "log-bowl", name: "Chicken Bowl", protein_g: 40, carbs_g: 50, fat_g: 10 }],
};

async function renderDashboard() {
  const props = { onOpenRecommendation: jest.fn(), onNavigate: jest.fn() };
  const result = await render(<DashboardScreen {...props} />);
  return { ...result, props };
}

beforeEach(() => {
  mockToast.mockReset();
  mocked.fetchDashboard.mockReset().mockResolvedValue(dashboard);
  mocked.fetchMenu.mockReset().mockResolvedValue(MENU);
  mocked.fetchRecommendations.mockReset().mockResolvedValue(RECOMMENDATIONS);
  mocked.fetchPreferences.mockReset().mockResolvedValue({ ...PREFERENCES, budget_alerts_enabled: true });
  mocked.logMeal.mockReset().mockResolvedValue({ id: "log-1", name: "Logged meal" });
  mocked.deleteMealLog.mockReset();
});

// The top pick's + (its combo name is long, so only the start is matched).
const HERO_ADD = () => screen.findByRole("button", { name: /^Add Chick-fil-A Deluxe Sandwich Meal.* to today$/ });

describe("DashboardScreen greeting", () => {
  it("greets by first name next to the initials", async () => {
    await renderDashboard();
    expect(await screen.findByText("Test")).toBeTruthy();
    expect(screen.queryByText("Test Student")).toBeNull();
    expect(screen.getByText("TS", { includeHiddenElements: true })).toBeTruthy();
  });
});

describe("DashboardScreen nutrition ring", () => {
  it("lists Protein, Carbs and Fat with their kcal beside the ring, and no Fiber there", async () => {
    mocked.fetchRecommendations.mockResolvedValue(RECOMMENDATIONS);
    await renderDashboard();
    // 60 g protein, 100 g carbs, 30 g fat today.
    expect(await screen.findByText("Protein · 240 kcal")).toBeTruthy();
    expect(screen.getByText("Carbs · 400 kcal")).toBeTruthy();
    expect(screen.getByText("Fat · 270 kcal")).toBeTruthy();
    expect(screen.queryByText(/Fiber/)).toBeNull(); // fiber isn't tracked
    expect(screen.getAllByTestId(/^ring-segment-/)).toHaveLength(3);
  });
});

describe("DashboardScreen recommendations", () => {
  it("shows a loading message until the recommendations arrive", async () => {
    let resolve: (value: RecommendationsResponse) => void = () => {};
    mocked.fetchRecommendations.mockReturnValue(new Promise((r) => (resolve = r)));
    await renderDashboard();
    expect(screen.getByText("Loading meal recommendations…")).toBeTruthy();
    resolve(RECOMMENDATIONS);
    expect(await screen.findByText("What should I eat next?")).toBeTruthy();
    expect(screen.queryByText("Loading meal recommendations…")).toBeNull();
  });

  it("shows the error with a Retry that loads them again", async () => {
    mocked.fetchRecommendations.mockRejectedValueOnce(new Error("Can't reach the PolyProvision server. Try again."));
    await renderDashboard();
    expect(await screen.findByText(/Can't reach the PolyProvision server/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("link", { name: "Retry" }));
    expect(await screen.findByText("What should I eat next?")).toBeTruthy();
    expect(mocked.fetchRecommendations).toHaveBeenCalledTimes(2);
  });

  it("explains an empty result and offers a next step", async () => {
    mocked.fetchRecommendations.mockResolvedValue({ ...RECOMMENDATIONS, recommendations: [], reason: "no_feasible_meals" });
    const { props } = await renderDashboard();
    expect(
      await screen.findByText(
        "No meals fit your budget and dietary filters right now. Try adjusting your filters.",
      ),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("link", { name: "Adjust your filters" }));
    expect(props.onNavigate).toHaveBeenCalledWith("Profile");
  });

  it.each([
    ["over_daily_budget", "You've reached today's Dining Dollar target, so there are no recommendations right now.", "Browse all meals"],
    ["no_eligible_locations", "None of your dining locations are open and taking Dining Dollars right now.", "Browse all meals"],
  ] as const)("shows the %s message", async (reason, message, action) => {
    mocked.fetchRecommendations.mockResolvedValue({ ...RECOMMENDATIONS, recommendations: [], reason });
    const { props } = await renderDashboard();
    expect(await screen.findByText(message)).toBeTruthy();
    await fireEvent.press(screen.getByRole("link", { name: action }));
    expect(props.onNavigate).toHaveBeenCalledWith("Explore");
  });

  it("lists the hero pick with Macro Match, then the other options", async () => {
    await renderDashboard();
    expect(await screen.findByText("What should I eat next?")).toBeTruthy();
    // The hero card: combo name with its items, price, location and numbers.
    expect(screen.getAllByText("$12.45").length).toBeGreaterThan(0);
    expect(screen.getByText(comboRecommendation.explanation)).toBeTruthy();
    expect(screen.getByText(/^Includes: Chick-fil-A Deluxe Sandwich \+ Waffle Potato Fries/)).toBeTruthy();
    // Unknown fat shows as unavailable, never 0 or a dash.
    expect(screen.getByText("unavailable")).toBeTruthy();
    // The cards' + and save replace the big Add to Today and View Meal buttons.
    expect(screen.queryByRole("button", { name: "Add to Today" })).toBeNull();
    expect(screen.queryByRole("button", { name: "View Meal" })).toBeNull();
    expect(await HERO_ADD()).toBeTruthy();
    // The other options are short cards in a row, each with its own + and no explanation.
    expect(screen.getByText(/^More options/)).toBeTruthy();
    expect(screen.getAllByText(/^Macro Match \d+$/)).toHaveLength(3);
    // Each Macro Match is a pill colored by its score.
    for (const text of screen.getAllByText(/^Macro Match \d+$/)) {
      const score = Number(String(text.props.children).replace("Macro Match ", ""));
      expect(text.parent?.props.style).toEqual(
        expect.arrayContaining([{ backgroundColor: light.macroPill[macroScoreBand(score)].bg }]),
      );
    }
    expect(screen.queryByText(plateRecommendation.explanation)).toBeNull();
    expect(screen.getAllByText("$11.30").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Add 2× Oven-Roasted Turkey to today" })).toBeTruthy();
  });

  it("opens the recommendation from its card", async () => {
    const { props } = await renderDashboard();
    await fireEvent.press(await screen.findByRole("button", { name: /^Chick-fil-A Deluxe Sandwich Meal/ }));
    expect(props.onOpenRecommendation).toHaveBeenCalledWith(comboRecommendation);
  });

  it("adds the hero pick to today from its card's +, with a toast, and reloads the recommendations", async () => {
    await renderDashboard();
    await fireEvent.press(await HERO_ADD());
    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith("Meal added to today", { label: "Undo", onPress: expect.any(Function) }),
    );
    expect(mocked.logMeal).toHaveBeenCalledWith(recommendationLog(comboRecommendation));
    expect(mocked.fetchDashboard).toHaveBeenCalledTimes(2);
    expect(mocked.fetchRecommendations).toHaveBeenCalledTimes(2);
  });

  it("adds an option from its card's +, and every + waits while it's adding", async () => {
    let finish: (value: { id: string; name: string }) => void = () => {};
    mocked.logMeal.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await renderDashboard();
    await fireEvent.press(await screen.findByRole("button", { name: "Add 2× Oven-Roasted Turkey to today" }));
    expect(mocked.logMeal).toHaveBeenCalledWith(recommendationLog(subRecommendation));
    const pluses = () => screen.getAllByRole("button", { name: /^Add .* to today$/ });
    expect(pluses()).toHaveLength(3);
    pluses().forEach((button) => expect(button.props.accessibilityState).toEqual({ disabled: true }));
    finish({ id: "log-1", name: "2× Oven-Roasted Turkey" });
    await waitFor(() => pluses().forEach((button) => expect(button.props.accessibilityState).toEqual({ disabled: false })));
  });

  it("Undo removes the meal just added, with the same refund as Remove, and reloads the picks", async () => {
    mocked.logMeal.mockResolvedValue({ id: "log-new", name: "2× Oven-Roasted Turkey", dining_dollars_charged: 16.98 });
    mocked.deleteMealLog.mockResolvedValue({ refunded: 16.98 });
    await renderDashboard();
    await fireEvent.press(await screen.findByRole("button", { name: "Add 2× Oven-Roasted Turkey to today" }));
    await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(1));
    const recommendationLoads = mocked.fetchRecommendations.mock.calls.length;

    await act(async () => mockToast.mock.calls[0][1].onPress());
    await waitFor(() =>
      expect(mockToast).toHaveBeenLastCalledWith("Removed 2× Oven-Roasted Turkey. $16.98 returned to your Dining Dollars."),
    );
    expect(mocked.deleteMealLog).toHaveBeenCalledWith("log-new");
    await waitFor(() => expect(mocked.fetchRecommendations.mock.calls.length).toBe(recommendationLoads + 1));
  });

  it("says why Undo didn't work", async () => {
    mocked.deleteMealLog.mockRejectedValue(new Error("Something went wrong. Please try again."));
    await renderDashboard();
    await fireEvent.press(await HERO_ADD());
    await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(1));
    await act(async () => mockToast.mock.calls[0][1].onPress());
    await waitFor(() => expect(mockToast).toHaveBeenLastCalledWith("Something went wrong. Please try again."));
  });

  it("sorts More options on the phone only, Best overall first", async () => {
    mocked.fetchRecommendations.mockResolvedValue({
      ...RECOMMENDATIONS,
      recommendations: [comboRecommendation, subRecommendation, plateRecommendation],
    });
    await renderDashboard();
    // The More options' + buttons, in order (the top pick's is first, and doesn't move).
    const order = () =>
      screen
        .getAllByRole("button", { name: /^Add .* to today$/ })
        .slice(1)
        .map((button) => button.props.accessibilityLabel);
    await screen.findByRole("button", { name: "Add 2× Oven-Roasted Turkey to today" });
    expect(order()[0]).toBe("Add 2× Oven-Roasted Turkey to today");

    await fireEvent.press(screen.getByRole("button", { name: "Sort more options" }));
    await fireEvent.press(screen.getByRole("menuitem", { name: "Lowest price" }));
    expect(order()[0]).toMatch(/^Add #1 Plate/);
    expect(mocked.fetchRecommendations).toHaveBeenCalledTimes(1);
  });

  it("shows the server's message and no toast when adding fails", async () => {
    mocked.logMeal.mockRejectedValue(new Error("Couldn't save the meal"));
    await renderDashboard();
    await fireEvent.press(await HERO_ADD());
    expect(await screen.findByText(/Couldn't save the meal/)).toBeTruthy();
    expect(mockToast).not.toHaveBeenCalled();
  });
});

describe("DashboardScreen nutrition and Dining Dollars", () => {
  it("greets the user by their profile name", async () => {
    mocked.fetchDashboard.mockResolvedValue({ ...dashboard, profile: { ...PROFILE, display_name: "Sam" } });
    await renderDashboard();
    expect(await screen.findByText("Sam")).toBeTruthy();
    expect(screen.getByText(/^Good (morning|afternoon|evening),$/)).toBeTruthy();
  });

  it("shows today's nutrition, the summary tiles and Dining Dollars", async () => {
    await renderDashboard();
    expect(await screen.findByText("Today's Nutrition")).toBeTruthy();
    expect(screen.getByText("800")).toBeTruthy();
    expect(screen.getByText("Calories Remaining")).toBeTruthy();
    expect(screen.getByText("1,200 / 2,000 kcal")).toBeTruthy();
    expect(screen.getByText("60 / 100g")).toBeTruthy();
    expect(screen.queryByText(/Fiber/)).toBeNull(); // fiber isn't tracked
    expect(screen.getByText("$120.50")).toBeTruthy();
    expect(screen.getByText("$16.00 of $20.00 target spent today")).toBeTruthy();
    expect(screen.getByText("Near target")).toBeTruthy();
    expect(screen.getByText("Spent this week: $90.00")).toBeTruthy();
    expect(screen.getByText("Recommended weekly budget: $140.00")).toBeTruthy();
    expect(screen.getByText("You're $50.00 under your weekly budget.")).toBeTruthy();
  });

  it("switches to the weekly view", async () => {
    await renderDashboard();
    await fireEvent.press(await screen.findByRole("button", { name: "Weekly" }));
    expect(screen.getByText("This Week's Nutrition")).toBeTruthy();
    expect(screen.getByText("Weekly average")).toBeTruthy();
    expect(screen.getByText("1,286")).toBeTruthy();
    expect(screen.getByText("9,000 / 14,000 kcal")).toBeTruthy();
  });

  it("says so when there is no calorie goal", async () => {
    mocked.fetchDashboard.mockResolvedValue({ ...dashboard, goals: null });
    await renderDashboard();
    expect(await screen.findByText("No calorie goal set")).toBeTruthy();
    expect(screen.getByText("Calories Logged")).toBeTruthy();
  });

  it("hides the budget tag when budget alerts are off", async () => {
    mocked.fetchPreferences.mockResolvedValue({ ...PREFERENCES, budget_alerts_enabled: false });
    await renderDashboard();
    await screen.findByText("$16.00 of $20.00 target spent today");
    expect(screen.queryByText("Near target")).toBeNull();
  });

  it("opens the nutrient sheet from a summary tile", async () => {
    await renderDashboard();
    await fireEvent.press(await screen.findByRole("button", { name: "Protein 60 / 100g" }));
    const sheet = await screen.findByText("Top sources today");
    expect(sheet).toBeTruthy();
    expect(screen.getByText("40g protein")).toBeTruthy();
    expect(screen.getByText("40g remaining")).toBeTruthy();
    // Once in Today's meals and once as the sheet's top source.
    expect(screen.getAllByText("Chicken Bowl")).toHaveLength(2);
  });

  it("shows a nutrient as unavailable when no logged meal lists it", async () => {
    mocked.fetchDashboard.mockResolvedValue({
      ...dashboard,
      recent_logs: [{ id: "log-bowl", name: "Chicken Bowl", protein_g: 40, carbs_g: 50 }],
    });
    await renderDashboard();
    await fireEvent.press(await screen.findByRole("button", { name: "Fat unavailable" }));
    expect(screen.getByText("Fat is unavailable for the meals you logged today.")).toBeTruthy();
    expect(screen.queryByText("0g")).toBeNull();
  });

  it("shows the dashboard error with a Retry", async () => {
    mocked.fetchDashboard.mockRejectedValueOnce(new Error("Your session expired. Please log in again."));
    await renderDashboard();
    expect(await screen.findByText(/Your session expired/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("link", { name: "Retry" }));
    await waitFor(() => expect(mocked.fetchDashboard).toHaveBeenCalledTimes(2));
  });
});

describe("DashboardScreen today's meals", () => {
  const bowl = {
    id: "log-bowl",
    name: "Burrito Bowl",
    location_name: "Chipotle",
    price: 9,
    calories: 650,
    dining_dollars_charged: 9,
  };

  beforeEach(() => {
    mocked.fetchDashboard.mockResolvedValue({ ...dashboard, recent_logs: [bowl] });
  });

  it("lists today's logs and asks before removing one; Cancel changes nothing", async () => {
    await renderDashboard();
    expect(await screen.findByText("Today's meals (1)")).toBeTruthy();
    expect(screen.getAllByText("$9.00")).toHaveLength(2); // the header total and the row
    await fireEvent.press(screen.getByRole("button", { name: "Remove Burrito Bowl" }));
    expect(screen.getByText("Remove Burrito Bowl?")).toBeTruthy();
    expect(screen.getByText(/The \$9\.00 in Dining Dollars it used goes back to your balance/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText("Remove Burrito Bowl?")).toBeNull();
    expect(mocked.deleteMealLog).not.toHaveBeenCalled();
  });

  it("removes once even when tapped twice, then reloads totals and recommendations", async () => {
    let finish: (value: { refunded: number }) => void = () => {};
    mocked.deleteMealLog.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await renderDashboard();
    await fireEvent.press(await screen.findByRole("button", { name: "Remove Burrito Bowl" }));
    const confirm = screen.getByRole("button", { name: "Remove" });
    await fireEvent.press(confirm);
    await fireEvent.press(confirm);
    expect(screen.getByRole("button", { name: "Removing…" }).props.accessibilityState).toEqual({ disabled: true });
    expect(mocked.deleteMealLog).toHaveBeenCalledTimes(1);
    expect(mocked.deleteMealLog).toHaveBeenCalledWith("log-bowl");

    const dashboardLoads = mocked.fetchDashboard.mock.calls.length;
    const recommendationLoads = mocked.fetchRecommendations.mock.calls.length;
    mocked.fetchDashboard.mockResolvedValue({ ...dashboard, recent_logs: [] });
    finish({ refunded: 9 });
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith("Removed Burrito Bowl. $9.00 returned to your Dining Dollars."));
    expect(screen.queryByText("Remove Burrito Bowl?")).toBeNull();
    expect(mocked.fetchDashboard.mock.calls.length).toBe(dashboardLoads + 1);
    expect(mocked.fetchRecommendations.mock.calls.length).toBe(recommendationLoads + 1);
    expect(await screen.findByText("Nothing logged today yet.")).toBeTruthy();
  });

  it("keeps the dialog open with the error when removing fails", async () => {
    mocked.deleteMealLog.mockRejectedValue(new Error("Something went wrong. Please try again."));
    await renderDashboard();
    await fireEvent.press(await screen.findByRole("button", { name: "Remove Burrito Bowl" }));
    await fireEvent.press(screen.getByRole("button", { name: "Remove" }));
    expect(await screen.findByText("Something went wrong. Please try again.")).toBeTruthy();
    expect(screen.getByText("Remove Burrito Bowl?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove" }).props.accessibilityState).toEqual({ disabled: false });
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("comes after the recommendations, with the newest 3 until Show all", async () => {
    const log = (n: number) => ({ id: `log-${n}`, name: `Meal ${n}`, price: 2, eaten_at: new Date(2026, 11, 8, 13 - n).toISOString() });
    mocked.fetchDashboard.mockResolvedValue({ ...dashboard, recent_logs: [1, 2, 3, 4, 5].map(log) });
    await renderDashboard();
    expect(await screen.findByText("Today's meals (5)")).toBeTruthy();
    await screen.findByText("What should I eat next?");
    const tree = JSON.stringify(screen.toJSON());
    expect(tree.indexOf("What should I eat next?")).toBeLessThan(tree.indexOf("Today's meals (5)"));
    expect(screen.getByText("$10.00")).toBeTruthy();
    expect(screen.getByText("12:00 PM")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Remove Meal/ })).toHaveLength(3);

    await fireEvent.press(screen.getByRole("link", { name: "Show all (5)" }));
    expect(screen.getAllByRole("button", { name: /^Remove Meal/ })).toHaveLength(5);
    await fireEvent.press(screen.getByRole("link", { name: "Show fewer" }));
    expect(screen.getAllByRole("button", { name: /^Remove Meal/ })).toHaveLength(3);
  });

  it("treats a log that was already removed as removed", async () => {
    mocked.deleteMealLog.mockRejectedValue(new Error("Meal log not found"));
    await renderDashboard();
    await fireEvent.press(await screen.findByRole("button", { name: "Remove Burrito Bowl" }));
    await fireEvent.press(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith("That meal was already removed."));
  });
});
