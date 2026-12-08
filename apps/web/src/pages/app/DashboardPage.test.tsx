import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RecommendationsResponse } from "@csc-3100-ama/shared";
import * as api from "../../lib/api";
import {
  DASHBOARD,
  MENU,
  PREFERENCES,
  RECOMMENDATIONS,
  comboRecommendation,
  plateRecommendation,
  subRecommendation,
} from "../../test/fixtures";
import { DashboardPage } from "./DashboardPage";

// The API layer is mocked; no network, no Supabase.
vi.mock("../../lib/api");
vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({ user: { email: "student@example.com", user_metadata: {} } }),
}));

const mocked = vi.mocked(api);

function renderDashboard() {
  const props = {
    onNavigate: vi.fn(),
    onSelectMeal: vi.fn(),
    onSelectRecommendation: vi.fn(),
    onToast: vi.fn(),
  };
  render(<DashboardPage {...props} />);
  return props;
}

beforeEach(() => {
  document.documentElement.dataset.theme = "light";
  mocked.fetchDashboard.mockResolvedValue(DASHBOARD);
  mocked.fetchMenu.mockResolvedValue(MENU);
  mocked.fetchRecommendations.mockResolvedValue(RECOMMENDATIONS);
  mocked.fetchSavedMeals.mockResolvedValue([]);
  mocked.fetchPreferences.mockResolvedValue(PREFERENCES);
  mocked.logMeal.mockResolvedValue({ id: "log-1", name: "Logged meal" });
});

describe("DashboardPage greeting", () => {
  it("greets by first name next to the initials, with no photo", async () => {
    renderDashboard();
    const header = (await screen.findByText("Test")).closest(".profile-pill") as HTMLElement;
    expect(within(header).queryByText("Test Student")).toBeNull();
    const avatar = within(header).getByTestId("initials-avatar");
    expect(avatar.textContent).toBe("TS");
    expect(avatar.getAttribute("aria-hidden")).toBe("true");
    expect(header.querySelector("img")).toBeNull();
  });
});

describe("DashboardPage recommendations", () => {
  it("applies the saved theme when the dashboard loads", async () => {
    mocked.fetchPreferences.mockResolvedValue({ ...PREFERENCES, theme: "dark" });
    renderDashboard();
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe("dark"));
  });

  it("shows a loading message until the recommendations arrive", async () => {
    let resolve: (value: RecommendationsResponse) => void = () => {};
    mocked.fetchRecommendations.mockReturnValue(new Promise((r) => (resolve = r)));
    renderDashboard();
    expect(screen.getByRole("status").textContent).toBe("Loading meal recommendations…");
    resolve(RECOMMENDATIONS);
    expect(await screen.findByRole("heading", { name: "What should I eat next?" })).toBeTruthy();
    expect(screen.queryByText("Loading meal recommendations…")).toBeNull();
  });

  it("shows the error with a Retry that loads them again", async () => {
    mocked.fetchRecommendations.mockRejectedValueOnce(new Error("Can't reach the PolyProvision server. Try again."));
    renderDashboard();
    const alert = await screen.findByText(/Can't reach the PolyProvision server/);
    await userEvent.click(within(alert).getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("heading", { name: "What should I eat next?" })).toBeTruthy();
    expect(mocked.fetchRecommendations).toHaveBeenCalledTimes(2);
  });

  it("explains an empty result and offers a next step", async () => {
    mocked.fetchRecommendations.mockResolvedValue({ ...RECOMMENDATIONS, recommendations: [], reason: "no_feasible_meals" });
    const props = renderDashboard();
    expect(await screen.findByText(/No meals fit your budget and dietary filters right now/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Adjust your filters" }));
    expect(props.onNavigate).toHaveBeenCalledWith("profile");
  });

  it("offers Explore when no location is open", async () => {
    mocked.fetchRecommendations.mockResolvedValue({ ...RECOMMENDATIONS, recommendations: [], reason: "no_eligible_locations" });
    const props = renderDashboard();
    await userEvent.click(await screen.findByRole("button", { name: "Browse all meals" }));
    expect(props.onNavigate).toHaveBeenCalledWith("explore");
  });

  it("lists the hero pick and the next options with their Macro Match", async () => {
    renderDashboard();
    const hero = (await screen.findByRole("heading", { name: "What should I eat next?" })).closest("section")!;
    expect(within(hero).getByText("$12.45")).toBeTruthy();
    expect(within(hero).getByText(`Macro Match ${comboRecommendation.macro_match.score}`)).toBeTruthy();
    expect(within(hero).getByText(comboRecommendation.explanation)).toBeTruthy();
    // The card title is shortened; every item is still listed under it.
    expect(
      within(hero).getByText(
        "Includes: Chick-fil-A Deluxe Sandwich + Waffle Potato Fries (Medium) + Sweetened Iced Tea (Medium)",
      ),
    ).toBeTruthy();

    // The other picks are short cards in a row: no explanation, which their detail view shows.
    const options = screen.getByRole("region", { name: "More options 2" });
    expect(within(options).getByText(/#1 Plate: The Original Orange Chicken \+ Broccoli Beef \+2 more/)).toBeTruthy();
    expect(within(options).getByText(`Macro Match ${subRecommendation.macro_match.score}`)).toBeTruthy();
    expect(within(options).queryByText(subRecommendation.explanation)).toBeNull();
    expect(within(options).getByRole("button", { name: "Add 2× Oven-Roasted Turkey to today" })).toBeTruthy();
  });

  it("still shows recommendations when the menu fails to load", async () => {
    mocked.fetchMenu.mockRejectedValue(new Error("Menu is down"));
    const props = renderDashboard();
    expect(await screen.findByText("Menu is down")).toBeTruthy();
    const hero = (await screen.findByRole("heading", { name: "What should I eat next?" })).closest("section")!;
    expect(within(hero).getByText("$12.45")).toBeTruthy();
    // A single-item pick can't open its meal page without the menu, so it opens the recommendation.
    await userEvent.click(screen.getAllByRole("button", { name: /Oven-Roasted Turkey/ })[0]!);
    expect(props.onSelectRecommendation).toHaveBeenCalledWith(subRecommendation);
  });

  it("adds the hero pick to today from its card's +, at its total price", async () => {
    const props = renderDashboard();
    const hero = (await screen.findByRole("heading", { name: "What should I eat next?" })).closest("section")!;
    // The card's + and the Macro Match pill replace the big Add to Today and View Meal buttons.
    expect(screen.queryByRole("button", { name: "Add to Today" })).toBeNull();
    expect(screen.queryByRole("button", { name: "View Meal" })).toBeNull();
    expect(within(hero).getByText(/^Macro Match \d+$/).className).toMatch(/^macro-pill macro-pill--(high|mid|low)$/);
    await userEvent.click(await within(hero).findByRole("button", { name: /^Add Chick-fil-A Deluxe Sandwich Meal.* to today$/ }));
    await waitFor(() =>
      expect(props.onToast).toHaveBeenCalledWith("Meal added to today", { label: "Undo", onPress: expect.any(Function) }),
    );
    expect(mocked.logMeal).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Chick-fil-A Deluxe Sandwich Meal: Chick-fil-A Deluxe Sandwich + Waffle Potato Fries (Medium) + Sweetened Iced Tea (Medium)",
        price: 12.45,
        calories: 1030,
        fat_g: undefined,
      }),
    );
  });

  it("adds an option from its card's +, and every + waits while it's adding", async () => {
    let finish: (value: { id: string; name: string }) => void = () => {};
    mocked.logMeal.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    renderDashboard();
    const add = await screen.findByRole("button", { name: "Add 2× Oven-Roasted Turkey to today" });
    await userEvent.click(add);
    const pluses = screen.getAllByRole("button", { name: /^Add .* to today$/ });
    expect(pluses).toHaveLength(3);
    pluses.forEach((button) => expect(button).toHaveProperty("disabled", true));
    expect(mocked.logMeal).toHaveBeenCalledWith(expect.objectContaining({ name: "2× Oven-Roasted Turkey", price: 16.98 }));
    finish({ id: "log-1", name: "2× Oven-Roasted Turkey" });
    await waitFor(() => expect(add).toHaveProperty("disabled", false));
  });

  it("Undo removes the meal just added, with the same refund as Remove, and reloads the picks", async () => {
    mocked.logMeal.mockResolvedValue({ id: "log-new", name: "2× Oven-Roasted Turkey", dining_dollars_charged: 16.98 });
    mocked.deleteMealLog.mockResolvedValue({ refunded: 16.98 });
    const props = renderDashboard();
    await userEvent.click(await screen.findByRole("button", { name: "Add 2× Oven-Roasted Turkey to today" }));
    await waitFor(() => expect(props.onToast).toHaveBeenCalledTimes(1));
    const [message, action] = props.onToast.mock.calls[0]!;
    expect(message).toBe("Meal added to today");
    const recommendationLoads = mocked.fetchRecommendations.mock.calls.length;

    action.onPress();
    await waitFor(() =>
      expect(props.onToast).toHaveBeenLastCalledWith("Removed 2× Oven-Roasted Turkey. $16.98 returned to your Dining Dollars."),
    );
    expect(mocked.deleteMealLog).toHaveBeenCalledWith("log-new");
    await waitFor(() => expect(mocked.fetchRecommendations.mock.calls.length).toBe(recommendationLoads + 1));
  });

  it("says why Undo didn't work and keeps the meal", async () => {
    mocked.deleteMealLog.mockRejectedValue(new Error("Something went wrong. Please try again."));
    const props = renderDashboard();
    await userEvent.click(await screen.findByRole("button", { name: "Add 2× Oven-Roasted Turkey to today" }));
    await waitFor(() => expect(props.onToast).toHaveBeenCalledTimes(1));
    props.onToast.mock.calls[0]![1].onPress();
    await waitFor(() => expect(props.onToast).toHaveBeenLastCalledWith("Something went wrong. Please try again."));
  });

  it("sorts More options on the page only, Best overall first", async () => {
    mocked.fetchRecommendations.mockResolvedValue({
      ...RECOMMENDATIONS,
      recommendations: [comboRecommendation, subRecommendation, plateRecommendation],
    });
    renderDashboard();
    const options = await screen.findByRole("region", { name: "More options 2" });
    const order = () =>
      within(options)
        .getAllByRole("button", { name: /^Add .* to today$/ })
        .map((button) => button.getAttribute("aria-label"));
    const sort = within(options).getByRole("combobox", { name: "Sort more options" });
    expect((sort as HTMLSelectElement).value).toBe("best");
    expect(order()[0]).toBe("Add 2× Oven-Roasted Turkey to today");

    await userEvent.selectOptions(sort, "price");
    expect(order()[0]).toMatch(/^Add #1 Plate/);
    expect(mocked.fetchRecommendations).toHaveBeenCalledTimes(1);
  });

  it("shows 'No goal' instead of a dash for a nutrient without a goal", async () => {
    mocked.fetchDashboard.mockResolvedValue({ ...DASHBOARD, goals: { ...DASHBOARD.goals!, carbs_g: null } });
    renderDashboard();
    const carbs = (await screen.findAllByText("Carbs")).map((el) => el.closest("button")).find(Boolean)!;
    await waitFor(() => expect(within(carbs).getByText("0g · no goal")).toBeTruthy());
  });

  it("shows the macro ring legend and colors each Nutrient Summary bar by nutrient", async () => {
    renderDashboard();
    expect(await screen.findByText(/^Protein · \d+ kcal$/)).toBeTruthy();
    expect(screen.getByText(/^Carbs · \d+ kcal$/)).toBeTruthy();
    expect(screen.getByText(/^Fat · \d+ kcal$/)).toBeTruthy();
    expect(screen.queryByText("Fiber")).toBeNull(); // fiber isn't tracked
    const bars = Array.from(document.querySelectorAll<HTMLElement>(".summary-progress i")).map((bar) => bar.style.background);
    expect(bars).toEqual(["protein", "carbs", "fat"].map((color) => `var(--macro-${color})`));
  });
});

describe("DashboardPage nutrients that no logged meal lists", () => {
  it("shows a nutrient as unavailable instead of 0g, on the tile and in the sheet", async () => {
    mocked.fetchDashboard.mockResolvedValue({
      ...DASHBOARD,
      today: { ...DASHBOARD.today, protein_g: 20 },
      recent_logs: [{ id: "log-turkey", name: "Turkey", protein_g: 20 }],
    });
    renderDashboard();
    const fat = await screen.findByRole("button", { name: /^Fat ?unavailable$/ });
    expect(screen.getByRole("button", { name: /^Protein ?20 \/ 80g$/ })).toBeTruthy();
    await userEvent.click(fat);
    const sheet = screen.getByRole("dialog");
    expect(within(sheet).getByText("unavailable")).toBeTruthy();
    expect(within(sheet).getByText("Fat is unavailable for the meals you logged today.")).toBeTruthy();
    expect(within(sheet).queryByText("0g")).toBeNull();
  });
});

describe("DashboardPage today's meals", () => {
  const bowl = { id: "log-bowl", name: "Burrito Bowl", location_name: "Chipotle", price: 9, calories: 650, dining_dollars_charged: 9 };
  const withBowl = { ...DASHBOARD, recent_logs: [bowl] };

  beforeEach(() => {
    mocked.fetchDashboard.mockResolvedValue(withBowl);
  });

  it("lists today's logs and asks before removing one; Cancel changes nothing", async () => {
    renderDashboard();
    const list = await screen.findByRole("region", { name: "Today's meals (1)" });
    expect(within(list).getByText("Burrito Bowl")).toBeTruthy();
    expect(within(list).getAllByText("$9.00")).toHaveLength(2); // the header total and the row

    await userEvent.click(within(list).getByRole("button", { name: "Remove Burrito Bowl" }));
    const dialog = screen.getByRole("alertdialog", { name: "Remove Burrito Bowl?" });
    expect(within(dialog).getByText(/The \$9\.00 in Dining Dollars it used goes back to your balance/)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(mocked.deleteMealLog).not.toHaveBeenCalled();
  });

  it("removes once even when clicked twice, then reloads totals and recommendations", async () => {
    let finish: (value: { refunded: number }) => void = () => {};
    mocked.deleteMealLog.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const props = renderDashboard();
    await userEvent.click(await screen.findByRole("button", { name: "Remove Burrito Bowl" }));
    const dialog = screen.getByRole("alertdialog");
    const confirm = within(dialog).getByRole("button", { name: "Remove" });
    await userEvent.click(confirm);
    await userEvent.click(confirm);
    expect(within(dialog).getByRole("button", { name: "Removing…" })).toHaveProperty("disabled", true);
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveProperty("disabled", true);
    expect(mocked.deleteMealLog).toHaveBeenCalledTimes(1);
    expect(mocked.deleteMealLog).toHaveBeenCalledWith("log-bowl");

    const dashboardLoads = mocked.fetchDashboard.mock.calls.length;
    const recommendationLoads = mocked.fetchRecommendations.mock.calls.length;
    mocked.fetchDashboard.mockResolvedValue(DASHBOARD);
    finish({ refunded: 9 });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(props.onToast).toHaveBeenCalledWith("Removed Burrito Bowl. $9.00 returned to your Dining Dollars.");
    expect(mocked.fetchDashboard.mock.calls.length).toBe(dashboardLoads + 1);
    expect(mocked.fetchRecommendations.mock.calls.length).toBe(recommendationLoads + 1);
    expect(await screen.findByText("Nothing logged today yet.")).toBeTruthy();
  });

  it("keeps the dialog open with the error when removing fails, and lets the student retry", async () => {
    mocked.deleteMealLog
      .mockRejectedValueOnce(new Error("Something went wrong. Please try again."))
      .mockResolvedValueOnce({ refunded: 9 });
    const props = renderDashboard();
    await userEvent.click(await screen.findByRole("button", { name: "Remove Burrito Bowl" }));
    const dialog = screen.getByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    expect((await within(dialog).findByRole("alert")).textContent).toBe("Something went wrong. Please try again.");
    expect(props.onToast).not.toHaveBeenCalled();

    await userEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(mocked.deleteMealLog).toHaveBeenCalledTimes(2);
    expect(props.onToast).toHaveBeenCalledWith("Removed Burrito Bowl. $9.00 returned to your Dining Dollars.");
  });

  it("treats a log that was already removed as removed and reloads", async () => {
    mocked.deleteMealLog.mockRejectedValue(new Error("Meal log not found"));
    const props = renderDashboard();
    await userEvent.click(await screen.findByRole("button", { name: "Remove Burrito Bowl" }));
    const loads = mocked.fetchDashboard.mock.calls.length;
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(props.onToast).toHaveBeenCalledWith("That meal was already removed."));
    expect(mocked.fetchDashboard.mock.calls.length).toBe(loads + 1);
  });

  it("puts Today's meals after the recommendations, with the newest 3 until Show all", async () => {
    const log = (n: number) => ({ id: `log-${n}`, name: `Meal ${n}`, price: 2, eaten_at: new Date(2026, 11, 8, 13 - n).toISOString() });
    mocked.fetchDashboard.mockResolvedValue({ ...DASHBOARD, recent_logs: [1, 2, 3, 4, 5].map(log) });
    renderDashboard();
    const list = await screen.findByRole("region", { name: "Today's meals (5)" });
    const picks = await screen.findByRole("heading", { name: "What should I eat next?" });
    expect(picks.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(list).getByText("$10.00")).toBeTruthy();
    expect(within(list).getByText("12:00 PM")).toBeTruthy();
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);

    await userEvent.click(within(list).getByRole("button", { name: "Show all (5)" }));
    expect(within(list).getAllByRole("listitem")).toHaveLength(5);
    await userEvent.click(within(list).getByRole("button", { name: "Show fewer" }));
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
  });

  it("says the balance won't change for a log made before charges were recorded", async () => {
    mocked.fetchDashboard.mockResolvedValue({ ...DASHBOARD, recent_logs: [{ ...bowl, dining_dollars_charged: null }] });
    renderDashboard();
    await userEvent.click(await screen.findByRole("button", { name: "Remove Burrito Bowl" }));
    expect(within(screen.getByRole("alertdialog")).getByText(/balance won't change: this meal was logged before refunds were tracked/)).toBeTruthy();
  });
});
