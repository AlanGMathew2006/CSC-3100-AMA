import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import { advanceTo, enterMoney, finishOnboarding, startOnboarding } from "../../test/onboarding";
import { OnboardingPage } from "./OnboardingPage";

// The API layer is mocked; no network, no Supabase.
vi.mock("../../lib/api");

const mocked = vi.mocked(api);

// Through the money steps to "What you avoid".
async function fillPlan(user: ReturnType<typeof userEvent.setup>) {
  await startOnboarding(user);
  await enterMoney(user, "400", "25");
  await advanceTo(user, "What you avoid");
}

beforeEach(() => {
  mocked.fetchLocations.mockResolvedValue([]);
  mocked.completeOnboarding.mockResolvedValue(undefined);
  mocked.updatePreferences.mockResolvedValue({} as never);
});

describe("OnboardingPage allergens and avoided foods", () => {
  it("saves allergens and avoided foods after the plan, then finishes", async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    render(<OnboardingPage onComplete={onComplete} />);

    await fillPlan(user);
    await user.click(screen.getByRole("button", { name: "Peanut" }));
    await user.click(screen.getByRole("button", { name: "Shellfish" }));
    await user.type(screen.getByLabelText("Food to avoid"), "mushroom{Enter}");
    await finishOnboarding(user);

    await vi.waitFor(() => expect(onComplete).toHaveBeenCalled());
    expect(mocked.completeOnboarding).toHaveBeenCalledTimes(1);
    expect(mocked.updatePreferences).toHaveBeenCalledWith({
      allergens: ["peanut", "shellfish"],
      excluded_foods: ["mushroom"],
    });
  });

  it("doesn't call the preferences endpoint when nothing is selected", async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    render(<OnboardingPage onComplete={onComplete} />);

    await fillPlan(user);
    await finishOnboarding(user);

    await vi.waitFor(() => expect(onComplete).toHaveBeenCalled());
    expect(mocked.updatePreferences).not.toHaveBeenCalled();
  });

  it("stays on the page with an error if the allergens can't be saved", async () => {
    const user = userEvent.setup();
    mocked.updatePreferences.mockRejectedValue(new Error("boom"));
    const onComplete = vi.fn();
    render(<OnboardingPage onComplete={onComplete} />);

    await fillPlan(user);
    await user.click(screen.getByRole("button", { name: "Milk" }));
    await finishOnboarding(user);

    expect((await screen.findByRole("alert")).textContent).toContain("couldn't save your allergens");
    expect(onComplete).not.toHaveBeenCalled();
  });
});

describe("OnboardingPage preferred locations", () => {
  it("tells apart restaurants that share a campus area", async () => {
    mocked.fetchLocations.mockResolvedValue([
      { id: "1", name: "Chick-fil-A (1901 Marketplace)", restaurant: "Chick-fil-A", campus_area: "1901 Marketplace" },
      { id: "2", name: "Panda Express (1901 Marketplace)", restaurant: "Panda Express", campus_area: "1901 Marketplace" },
    ]);
    const user = userEvent.setup();
    render(<OnboardingPage onComplete={vi.fn()} />);
    await startOnboarding(user);
    await enterMoney(user, "400", "25");
    await advanceTo(user, "Where you eat");
    expect(await screen.findByRole("button", { name: "Chick-fil-A (1901 Marketplace)" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Panda Express (1901 Marketplace)" })).toBeTruthy();
  });
});
