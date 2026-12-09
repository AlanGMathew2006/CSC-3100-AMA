import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import { PREFERENCES, PROFILE } from "../../test/fixtures";
import { enterMoney, finishOnboarding, nextStep, startOnboarding } from "../../test/onboarding";
import { openSection, renderProfile as renderList, saveSection as save } from "../../test/profile";
import { OnboardingPage } from "./OnboardingPage";

// The API layer is mocked; no network, no Supabase. Only Date is faked, to fix "today".
vi.mock("../../lib/api");
vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({ user: null, signOut: vi.fn() }),
}));
const mocked = vi.mocked(api);

const today = (y: number, m: number, d: number) => vi.setSystemTime(new Date(y, m - 1, d, 12));
const input = (label: string | RegExp) => screen.getByLabelText(label) as HTMLInputElement;
const SPRING = { budget_term_id: "spring-2027", budget_start_date: "2027-01-25", budget_end_date: "2027-05-25" };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  today(2027, 1, 10); // before Spring 2027
  mocked.fetchPreferences.mockResolvedValue(PREFERENCES);
  mocked.updatePreferences.mockResolvedValue(PREFERENCES);
  mocked.fetchGoals.mockResolvedValue(null);
  mocked.fetchMealLogs.mockResolvedValue([]);
  mocked.fetchLocations.mockResolvedValue([]);
  mocked.updateProfile.mockReset().mockResolvedValue(PROFILE);
  mocked.fetchProfile.mockResolvedValue({ ...PROFILE, dining_dollars_balance: 605, daily_spending_target: 25 });
});

afterEach(() => {
  vi.useRealTimers();
});

// Opens Profile's Dining Dollars section.
const renderProfile = async () => {
  renderList();
  await openSection("Dining Dollars");
};

describe("Profile: Dining Dollars period", () => {
  it("shows a setup message until a term is chosen; choosing one prefills its dates and suggests a budget", async () => {
    await renderProfile();
    expect(screen.getByText("Choose your term or dates to get a suggested daily budget.")).toBeTruthy();

    await userEvent.selectOptions(input("Term"), "spring-2027");
    expect(input("Start date").value).toBe("2027-01-25");
    expect(input("End date").value).toBe("2027-05-25");
    expect(screen.getByText("Suggested daily budget: $5.00")).toBeTruthy();
    expect(screen.getByText("$5.00/day: $605.00 over the 121 days from Jan 25, 2027 to May 25, 2027.")).toBeTruthy();
    expect(screen.getByText(/not your official Cal Poly account/)).toBeTruthy();
  });

  it("sits above Balance and Daily Target, and re-suggests as soon as a date changes, before saving", async () => {
    await renderProfile();
    const follows = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(input("Term"), input("End date"))).toBe(true);
    expect(follows(input("End date"), input(/^Balance/))).toBe(true);
    expect(follows(input(/^Daily Target/), screen.getByRole("status"))).toBe(true);

    await userEvent.selectOptions(input("Term"), "spring-2027");
    expect(screen.getByText("Suggested daily budget: $5.00")).toBeTruthy();
    fireEvent.change(input("End date"), { target: { value: "2027-04-25" } });
    expect(screen.getByText("Suggested daily budget: $6.64")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Use $6.64 as my daily target" })).toBeTruthy();
    expect(mocked.updateProfile).not.toHaveBeenCalled();
  });

  it("copies the suggestion into the daily target only when asked, and saves the target and period", async () => {
    await renderProfile();
    await userEvent.selectOptions(input("Term"), "spring-2027");
    expect(input(/^Daily Target/).value).toBe("25"); // not changed by choosing a term
    await userEvent.click(screen.getByRole("button", { name: "Use $5.00 as my daily target" }));
    expect(input(/^Daily Target/).value).toBe("5.00");
    expect(screen.getByText("Your daily target matches the suggestion.")).toBeTruthy();
    await save();
    await waitFor(() => expect(mocked.updateProfile).toHaveBeenCalledWith({ daily_spending_target: 5, ...SPRING }));
  });

  it("keeps saved dates that differ from the term's, and doesn't resave them unchanged", async () => {
    mocked.fetchProfile.mockResolvedValue({ ...PROFILE, dining_dollars_balance: 605, ...SPRING, budget_end_date: "2027-05-14" });
    await renderProfile();
    expect(input("End date").value).toBe("2027-05-14");
    expect(screen.getByText("Edited from the official Spring 2027 dates (Jan 25, 2027 – May 25, 2027).")).toBeTruthy();
    // Nothing edited, so there's nothing to save.
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
    expect(mocked.updateProfile).not.toHaveBeenCalled();
  });

  it("asks before another term replaces edited dates; Keep my dates changes nothing", async () => {
    mocked.fetchProfile.mockResolvedValue({ ...PROFILE, dining_dollars_balance: 605, ...SPRING, budget_end_date: "2027-05-14" });
    await renderProfile();
    await userEvent.selectOptions(input("Term"), "fall-2027");
    expect(screen.getByText(/Replace your dates \(Jan 25, 2027 – May 14, 2027\) with Fall 2027's dates/)).toBeTruthy();
    expect(input("End date").value).toBe("2027-05-14");
    await userEvent.click(screen.getByRole("button", { name: "Keep my dates" }));
    expect(input("Term").value).toBe("spring-2027");
    expect(input("End date").value).toBe("2027-05-14");

    await userEvent.selectOptions(input("Term"), "fall-2027");
    await userEvent.click(screen.getByRole("button", { name: "Use Fall 2027 dates" }));
    expect([input("Start date").value, input("End date").value]).toEqual(["2027-08-23", "2027-12-21"]);
  });

  it("turns typed dates into custom dates and blocks saving a reversed range", async () => {
    await renderProfile();
    fireEvent.change(input("Start date"), { target: { value: "2027-05-01" } });
    expect(input("Term").value).toBe("custom");
    fireEvent.change(input("End date"), { target: { value: "2027-04-01" } });
    await save();
    expect((await screen.findByRole("alert")).textContent).toBe("The start date must be on or before the end date.");
    expect(input("End date").getAttribute("aria-invalid")).toBe("true");
    expect(mocked.updateProfile).not.toHaveBeenCalled();

    fireEvent.change(input("End date"), { target: { value: "2027-06-01" } });
    await save();
    await waitFor(() =>
      expect(mocked.updateProfile).toHaveBeenCalledWith({
        budget_term_id: "custom",
        budget_start_date: "2027-05-01",
        budget_end_date: "2027-06-01",
      }),
    );
  });

  it("during the term: counts today and adds back today's Dining Dollar charges", async () => {
    today(2027, 4, 26);
    mocked.fetchProfile.mockResolvedValue({ ...PROFILE, dining_dollars_balance: 290, ...SPRING });
    mocked.fetchMealLogs.mockResolvedValue([{ id: "l1", name: "Bowl", price: 10, dining_dollars_charged: 10 }]);
    await renderProfile();
    expect(await screen.findByText("$10.00/day: $300.00 over the 30 days left, today through May 25, 2027.")).toBeTruthy();
    expect(screen.getByRole("option", { name: "Spring 2027 (in progress)" })).toBeTruthy();
  });

  it("after a meal log is deleted, reopening Profile reloads the balance and today's charges", async () => {
    today(2027, 4, 26);
    const bowl = { id: "l1", name: "Bowl", price: 10, dining_dollars_charged: 10 };
    const reopen = async (balance: number, logs: (typeof bowl)[], expected: string) => {
      cleanup();
      mocked.fetchProfile.mockResolvedValue({ ...PROFILE, dining_dollars_balance: balance, ...SPRING });
      mocked.fetchMealLogs.mockResolvedValue(logs);
      await renderProfile();
      expect(await screen.findByText(`Suggested daily budget: ${expected}`)).toBeTruthy();
    };
    await reopen(290, [bowl], "$10.00"); // logged today
    await reopen(300, [], "$10.00"); // deleted and refunded: back to before the meal
    await reopen(290, [], "$9.66"); // deleted without a refund (balance typed since the meal)
  });

  it("after the term: no number, asks for the next term; a blank balance asks for the balance", async () => {
    today(2027, 6, 10);
    mocked.fetchProfile.mockResolvedValue({ ...PROFILE, dining_dollars_balance: 50, ...SPRING });
    await renderProfile();
    expect(screen.getByText(/Your Dining Dollars period ended on May 25, 2027/)).toBeTruthy();
    expect(screen.getByRole("option", { name: "Spring 2027 (ended)" })).toBeTruthy();
    expect(screen.queryByText(/Suggested daily budget/)).toBeNull();

    today(2027, 3, 1);
    await userEvent.clear(input(/^Balance/));
    expect(screen.getByText("Enter your Dining Dollars balance to get a suggested daily budget.")).toBeTruthy();
  });
});

describe("Onboarding: Dining Dollars period", () => {
  beforeEach(() => {
    mocked.fetchLocations.mockResolvedValue([]);
    mocked.completeOnboarding.mockReset().mockResolvedValue(undefined);
  });

  const renderOnboarding = async (onComplete = vi.fn()) => {
    render(<OnboardingPage onComplete={onComplete} />);
    await startOnboarding(userEvent);
  };

  it("is chosen on the first step and suggests a budget next to the daily target", async () => {
    const onComplete = vi.fn();
    await renderOnboarding(onComplete);
    await userEvent.selectOptions(input("Term"), "spring-2027");
    await userEvent.type(input(/Dining Dollar Balance/), "605");
    await nextStep(userEvent);
    await userEvent.type(input(/Daily Spending Target/), "25");
    expect(screen.getByText("Suggested daily budget: $5.00")).toBeTruthy();
    await finishOnboarding(userEvent);
    await waitFor(() => expect(onComplete).toHaveBeenCalled());
    expect(mocked.completeOnboarding).toHaveBeenCalledWith(expect.objectContaining({ daily_spending_target: 25, ...SPRING }));
  });

  it("is optional: skipping it saves no period", async () => {
    await renderOnboarding();
    await enterMoney(userEvent, "605", "25");
    await finishOnboarding(userEvent);
    await waitFor(() =>
      expect(mocked.completeOnboarding).toHaveBeenCalledWith(
        expect.objectContaining({ budget_term_id: null, budget_start_date: null, budget_end_date: null }),
      ),
    );
  });

  it("won't move past the first step with only one date, and points at the missing one", async () => {
    await renderOnboarding();
    await userEvent.type(input(/Dining Dollar Balance/), "605");
    fireEvent.change(input("Start date"), { target: { value: "2027-02-01" } });
    await nextStep(userEvent);
    expect(await screen.findByText("Enter both a start and an end date for your Dining Dollars period.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Your Dining Dollars" })).toBeTruthy();
    expect(document.activeElement).toBe(input("End date"));
    expect(mocked.completeOnboarding).not.toHaveBeenCalled();
  });
});
