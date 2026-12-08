import { recommendationLog, type RecommendationsResponse } from "@csc-3100-ama/shared";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { api } from "../lib/api";
import {
  DASHBOARD,
  MENU,
  PREFERENCES,
  PROFILE,
  RECOMMENDATIONS,
  comboRecommendation,
  plateRecommendation,
} from "../test/fixtures";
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
  mocked.logMeal.mockReset().mockResolvedValue({});
  mocked.deleteMealLog.mockReset();
});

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
    expect(screen.getByText(/^Macro Match \d+$/)).toBeTruthy();
    expect(screen.getByText(comboRecommendation.explanation)).toBeTruthy();
    expect(screen.getByText(/^Includes: Chick-fil-A Deluxe Sandwich \+ Waffle Potato Fries/)).toBeTruthy();
    // Unknown fat shows as unavailable, never 0 or a dash.
    expect(screen.getByText("unavailable")).toBeTruthy();
    // The other options, each with a Macro Match line.
    expect(screen.getByText("Best options for you today")).toBeTruthy();
    expect(screen.getByText(new RegExp(`^Macro Match \\d+ · ${plateRecommendation.explanation}$`))).toBeTruthy();
    expect(screen.getAllByText("$11.30").length).toBeGreaterThan(0);
  });

  it("opens the recommendation from the card and View Meal", async () => {
    const { props } = await renderDashboard();
    await fireEvent.press(await screen.findByRole("button", { name: "View Meal" }));
    expect(props.onOpenRecommendation).toHaveBeenCalledWith(comboRecommendation);
  });

  it("adds the hero pick to today with a toast and reloads the recommendations", async () => {
    await renderDashboard();
    await fireEvent.press(await screen.findByRole("button", { name: "Add to Today" }));
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith("Meal added to today"));
    expect(mocked.logMeal).toHaveBeenCalledWith(recommendationLog(comboRecommendation));
    expect(mocked.fetchDashboard).toHaveBeenCalledTimes(2);
    expect(mocked.fetchRecommendations).toHaveBeenCalledTimes(2);
  });

  it("shows the server's message and no toast when adding fails", async () => {
    mocked.logMeal.mockRejectedValue(new Error("Couldn't save the meal"));
    await renderDashboard();
    await fireEvent.press(await screen.findByRole("button", { name: "Add to Today" }));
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
    expect(await screen.findByText("Chipotle · $9.00 · 650 kcal")).toBeTruthy();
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

  it("treats a log that was already removed as removed", async () => {
    mocked.deleteMealLog.mockRejectedValue(new Error("Meal log not found"));
    await renderDashboard();
    await fireEvent.press(await screen.findByRole("button", { name: "Remove Burrito Bowl" }));
    await fireEvent.press(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith("That meal was already removed."));
  });
});
