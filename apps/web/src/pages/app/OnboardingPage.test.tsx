import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import { advanceTo, enterMoney, finishOnboarding, nextStep, startOnboarding } from "../../test/onboarding";
import { OnboardingPage } from "./OnboardingPage";

// The API layer is mocked; no network, no Supabase.
vi.mock("../../lib/api");

const mocked = vi.mocked(api);
const LOCATIONS = [
  { id: "loc-1", name: "Chick-fil-A (1901 Marketplace)", restaurant: "Chick-fil-A", campus_area: "1901 Marketplace" },
];

function renderOnboarding(onComplete = vi.fn()) {
  const user = userEvent.setup();
  render(<OnboardingPage onComplete={onComplete} />);
  return { user, onComplete };
}

const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  mocked.fetchLocations.mockReset().mockResolvedValue(LOCATIONS);
  mocked.completeOnboarding.mockReset().mockResolvedValue(undefined);
  mocked.updatePreferences.mockReset().mockResolvedValue({} as never);
});

describe("OnboardingPage steps", () => {
  it("opens on a welcome card, then shows one numbered step at a time with focus on its heading", async () => {
    const { user } = renderOnboarding();
    expect(screen.getByRole("heading", { name: "Welcome to PolyProvision" })).toBeTruthy();
    expect(screen.queryByLabelText(/Dining Dollar Balance/)).toBeNull();

    await startOnboarding(user);
    const heading = screen.getByRole("heading", { name: "Your Dining Dollars" });
    expect(document.activeElement).toBe(heading);
    expect(heading.getAttribute("aria-describedby")).toBeTruthy();
    expect(screen.getByText("Step 1 of 6")).toBeTruthy();
    expect(screen.getByLabelText(/Dining Dollar Balance/)).toBeTruthy();
    expect(screen.queryByLabelText(/Daily Spending Target/)).toBeNull();
    // Back and Next are arrow-only circles, named for screen readers.
    expect(button("Back").textContent).toBe("");
    expect(button("Next").textContent).toBe("");
  });

  it("won't move on without a balance, and puts focus on it", async () => {
    const { user } = renderOnboarding();
    await startOnboarding(user);
    await nextStep(user);
    expect((await screen.findByRole("alert")).textContent).toContain("Enter a number of 0 or more in every field.");
    expect(document.activeElement).toBe(screen.getByLabelText(/Dining Dollar Balance/));
    expect(screen.getByLabelText(/Dining Dollar Balance/).getAttribute("aria-invalid")).toBe("true");
    expect(mocked.completeOnboarding).not.toHaveBeenCalled();
  });

  it("moves on with Enter, and Back keeps the answers", async () => {
    const { user } = renderOnboarding();
    await startOnboarding(user);
    await user.type(screen.getByLabelText(/Dining Dollar Balance/), "400{Enter}");
    expect(screen.getByRole("heading", { name: "Daily spending" })).toBeTruthy();
    expect(screen.getByText("Step 2 of 6")).toBeTruthy();

    await user.click(button("Back"));
    expect((screen.getByLabelText(/Dining Dollar Balance/) as HTMLInputElement).value).toBe("400");
    await user.click(button("Back"));
    expect(screen.getByRole("heading", { name: "Welcome to PolyProvision" })).toBeTruthy();
    expect(mocked.completeOnboarding).not.toHaveBeenCalled();
  });

  it("shows the nutrition targets on their own step and asks for whole numbers there", async () => {
    const { user } = renderOnboarding();
    await startOnboarding(user);
    await enterMoney(user, "400", "25");
    const protein = screen.getByLabelText("Daily protein (g)") as HTMLInputElement;
    expect(protein.value).toBe("100");
    await user.clear(protein);
    await user.type(protein, "99.5");
    await nextStep(user);
    expect((await screen.findByRole("alert")).textContent).toContain("Enter whole numbers for your nutrition goals.");
    expect(screen.getByRole("heading", { name: "Nutrition" })).toBeTruthy();
    expect(document.activeElement).toBe(protein);
  });

  it("adds a food typed but not added when the student moves on", async () => {
    const { user, onComplete } = renderOnboarding();
    await startOnboarding(user);
    await enterMoney(user, "400", "25");
    await advanceTo(user, "What you avoid");
    await user.type(screen.getByLabelText("Food to avoid"), "  mushroom ");
    await nextStep(user);
    await user.click(button("Back"));
    expect(button("Remove mushroom")).toBeTruthy();
    expect((screen.getByLabelText("Food to avoid") as HTMLInputElement).value).toBe("");

    await finishOnboarding(user);
    await waitFor(() => expect(onComplete).toHaveBeenCalled());
    expect(mocked.updatePreferences).toHaveBeenCalledWith({ allergens: [], excluded_foods: ["mushroom"] });
  });

  it("reviews every answer, edits one, and sends the same request body as before", async () => {
    const { user, onComplete } = renderOnboarding();
    await startOnboarding(user);
    await enterMoney(user, "500", "25.50");
    await user.click(button("High protein"));
    await nextStep(user);
    await user.click(button("Vegetarian"));
    await nextStep(user);
    await user.click(await screen.findByRole("button", { name: "Chick-fil-A (1901 Marketplace)" }));
    await nextStep(user);

    const review = screen.getByRole("list");
    expect(within(review).getByText("Balance: $500.00")).toBeTruthy();
    expect(within(review).getByText("No term or dates chosen")).toBeTruthy();
    expect(within(review).getByText("Daily target: $25.50")).toBeTruthy();
    expect(within(review).getByText("Priorities: High protein")).toBeTruthy();
    expect(within(review).getByText("Vegetarian")).toBeTruthy();
    expect(within(review).getByText("Chick-fil-A (1901 Marketplace)")).toBeTruthy();

    await user.click(button("Edit Daily spending"));
    const target = screen.getByLabelText(/Daily Spending Target/) as HTMLInputElement;
    expect(target.value).toBe("25.50");
    await user.clear(target);
    await user.type(target, "20");
    await finishOnboarding(user);

    await waitFor(() => expect(onComplete).toHaveBeenCalled());
    expect(mocked.completeOnboarding).toHaveBeenCalledWith({
      dining_dollars_balance: 500,
      daily_spending_target: 20,
      calories: 2000,
      protein_g: 100,
      carbs_g: 250,
      fat_g: 70,
      nutrition_priorities: ["High protein"],
      dietary_restrictions: ["Vegetarian"],
      preferred_location_ids: ["loc-1"],
      budget_term_id: null,
      budget_start_date: null,
      budget_end_date: null,
    });
    expect(mocked.updatePreferences).not.toHaveBeenCalled();
  });

  it("stays on Review with the server's message when saving fails", async () => {
    mocked.completeOnboarding.mockRejectedValue(new Error("Database unavailable"));
    const { user, onComplete } = renderOnboarding();
    await startOnboarding(user);
    await enterMoney(user, "400", "25");
    await finishOnboarding(user);
    expect((await screen.findByRole("alert")).textContent).toContain("Database unavailable");
    expect(screen.getByRole("heading", { name: "Review your plan" })).toBeTruthy();
    expect(button("See my recommendations")).toBeTruthy();
    expect(onComplete).not.toHaveBeenCalled();
  });
});
