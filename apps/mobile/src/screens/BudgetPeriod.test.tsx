import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { api } from "../lib/api";
import { PREFERENCES, PROFILE } from "../test/fixtures";
import { finishOnboarding, nextStep, startOnboarding } from "../test/onboarding";
import { openSection, renderProfile as renderList, saveSection } from "../test/profile";
import { OnboardingScreen } from "./OnboardingScreen";

// The API layer is mocked; no network, no Supabase.
jest.mock("../lib/api", () => ({
  api: {
    fetchPreferences: jest.fn(),
    fetchProfile: jest.fn(),
    fetchGoals: jest.fn(),
    fetchMealLogs: jest.fn(),
    fetchLocations: jest.fn(),
    saveGoals: jest.fn(),
    updatePreferences: jest.fn(),
    updateProfile: jest.fn(),
    completeOnboarding: jest.fn(),
  },
}));
jest.mock("../auth/AuthProvider", () => ({
  useAuth: () => ({ user: { email: "student@example.com", user_metadata: {} }, signOut: jest.fn() }),
}));

const mocked = jest.mocked(api);
const SPRING = { budget_term_id: "spring-2027", budget_start_date: "2027-01-25", budget_end_date: "2027-05-25" };

// Only Date is faked (fixing "today"); timers stay real for the testing library.
const today = (y: number, m: number, d: number) =>
  jest.useFakeTimers({
    now: new Date(y, m - 1, d, 12),
    doNotFake: [
      "hrtime",
      "nextTick",
      "performance",
      "queueMicrotask",
      "requestAnimationFrame",
      "cancelAnimationFrame",
      "requestIdleCallback",
      "cancelIdleCallback",
      "setImmediate",
      "clearImmediate",
      "setInterval",
      "clearInterval",
      "setTimeout",
      "clearTimeout",
    ],
  });

beforeEach(() => {
  today(2027, 1, 10); // before Spring 2027
  mocked.fetchPreferences.mockReset().mockResolvedValue(PREFERENCES);
  mocked.fetchProfile.mockReset().mockResolvedValue({ ...PROFILE, dining_dollars_balance: 605, daily_spending_target: 25 });
  mocked.fetchGoals.mockReset().mockResolvedValue(null);
  mocked.fetchMealLogs.mockReset().mockResolvedValue([]);
  mocked.fetchLocations.mockReset().mockResolvedValue([]);
  mocked.updatePreferences.mockReset().mockResolvedValue(PREFERENCES);
  mocked.updateProfile.mockReset().mockResolvedValue(PROFILE);
  mocked.completeOnboarding.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  jest.useRealTimers();
});

const chooseTerm = async (label: string) => {
  await fireEvent.press(screen.getByRole("button", { name: "Term" }));
  await fireEvent.press(screen.getByRole("menuitem", { name: label }));
};

// Opens Profile's Dining Dollars section.
async function renderProfile(props = {}) {
  const view = await renderList(props);
  await openSection("Dining Dollars");
  await screen.findByRole("button", { name: "Term" });
  return view;
}

describe("ProfileScreen Dining Dollars period", () => {
  it("prefills a term's dates, suggests a budget, and saves the suggestion only when asked", async () => {
    await renderProfile();
    expect(screen.getByText("Choose your term or dates to get a suggested daily budget.")).toBeTruthy();
    await chooseTerm("Spring 2027");
    expect(screen.getByLabelText("Start date").props.value).toBe("2027-01-25");
    expect(screen.getByLabelText("End date").props.value).toBe("2027-05-25");
    expect(screen.getByText("Suggested daily budget: $5.00")).toBeTruthy();
    expect(screen.getByLabelText("Daily Target").props.value).toBe("25");

    await fireEvent.press(screen.getByRole("link", { name: "Use $5.00 as my daily target" }));
    expect(screen.getByLabelText("Daily Target").props.value).toBe("5.00");
    await saveSection();
    await waitFor(() => expect(mocked.updateProfile).toHaveBeenCalledWith({ daily_spending_target: 5, ...SPRING }));
  });

  it("sits above Balance and Daily Target, and re-suggests as soon as a date changes, before saving", async () => {
    await renderProfile();
    // Rendered order: the serialized tree lists elements top to bottom.
    const tree = JSON.stringify(screen.toJSON());
    const at = (label: string) => tree.indexOf(`"accessibilityLabel":"${label}"`);
    expect(at("Term")).toBeGreaterThan(-1);
    expect(at("Term")).toBeLessThan(at("Start date"));
    expect(at("Start date")).toBeLessThan(at("End date"));
    expect(at("End date")).toBeLessThan(at("Balance"));

    await chooseTerm("Spring 2027");
    expect(screen.getByText("Suggested daily budget: $5.00")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("End date"), "2027-04-25");
    expect(screen.getByText("Suggested daily budget: $6.64")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Use $6.64 as my daily target" })).toBeTruthy();
    expect(mocked.updateProfile).not.toHaveBeenCalled();
  });

  it("keeps edited dates: asks before another term replaces them", async () => {
    mocked.fetchProfile.mockResolvedValue({ ...PROFILE, dining_dollars_balance: 605, ...SPRING, budget_end_date: "2027-05-14" });
    await renderProfile();
    expect(await screen.findByText("Edited from the official Spring 2027 dates (Jan 25, 2027 – May 25, 2027).")).toBeTruthy();
    await chooseTerm("Fall 2027");
    expect(screen.getByText(/Replace your dates \(Jan 25, 2027 – May 14, 2027\)/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Keep my dates" }));
    expect(screen.getByLabelText("End date").props.value).toBe("2027-05-14");
    // Nothing changed, so there's nothing to save.
    expect(screen.getByRole("button", { name: "Save" }).props.accessibilityState.disabled).toBe(true);
    expect(mocked.updateProfile).not.toHaveBeenCalled();
  });

  it("blocks saving a reversed range", async () => {
    await renderProfile();
    await fireEvent.changeText(screen.getByLabelText("Start date"), "2027-05-01");
    await fireEvent.changeText(screen.getByLabelText("End date"), "2027-04-01");
    await saveSection();
    expect(await screen.findByText("The start date must be on or before the end date.")).toBeTruthy();
    expect(mocked.updateProfile).not.toHaveBeenCalled();
  });

  it("during the term adds back today's Dining Dollar charges; after it, asks for the next term", async () => {
    today(2027, 4, 26);
    mocked.fetchProfile.mockResolvedValue({ ...PROFILE, dining_dollars_balance: 290, ...SPRING });
    mocked.fetchMealLogs.mockResolvedValue([{ id: "l1", name: "Bowl", price: 10, dining_dollars_charged: 10 }]);
    await renderProfile();
    expect(await screen.findByText("$10.00/day: $300.00 over the 30 days left, today through May 25, 2027.")).toBeTruthy();
  });

  it("after a meal log is deleted on Home, refocusing Profile reloads the balance and today's charges", async () => {
    today(2027, 4, 26);
    const bowl = { id: "l1", name: "Bowl", price: 10, dining_dollars_charged: 10 };
    const show = (balance: number, logs: (typeof bowl)[]) => {
      mocked.fetchProfile.mockResolvedValue({ ...PROFILE, dining_dollars_balance: balance, ...SPRING });
      mocked.fetchMealLogs.mockResolvedValue(logs);
    };
    show(290, [bowl]);
    // The Dining Dollars section stays open, with no edits, while the tab is left and refocused.
    const { rerender } = await renderProfile({ refreshKey: 0 });
    expect(await screen.findByText("Suggested daily budget: $10.00")).toBeTruthy();

    show(290, []); // deleted without a refund (balance typed since the meal)
    await rerender({ refreshKey: 1 });
    expect(await screen.findByText("Suggested daily budget: $9.66")).toBeTruthy();

    show(300, []); // deleted and refunded: back to before the meal
    await rerender({ refreshKey: 2 });
    expect(await screen.findByText("Suggested daily budget: $10.00")).toBeTruthy();
    expect(screen.getByLabelText("Balance").props.value).toBe("300");
  });

  it("an edit made before the tab was left saves only that field, not the balance loaded before a meal was logged", async () => {
    mocked.updateProfile.mockImplementation(async (fields) => ({ ...PROFILE, ...fields }) as never);
    const { rerender } = await renderProfile({ refreshKey: 0 });
    await fireEvent.changeText(screen.getByLabelText("Daily Target"), "30");

    // A meal logged on Home took the balance from $605 to $595.
    mocked.fetchProfile.mockResolvedValue({ ...PROFILE, dining_dollars_balance: 595, daily_spending_target: 25 });
    await rerender({ refreshKey: 1 });
    await waitFor(() => expect(mocked.fetchProfile).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText("Daily Target").props.value).toBe("30");

    await saveSection();
    await waitFor(() => expect(mocked.updateProfile).toHaveBeenCalledWith({ daily_spending_target: 30 }));
  });

  it("shows the ended state after the term", async () => {
    today(2027, 6, 10);
    mocked.fetchProfile.mockResolvedValue({ ...PROFILE, dining_dollars_balance: 50, ...SPRING });
    await renderProfile();
    expect(await screen.findByText(/Your Dining Dollars period ended on May 25, 2027/)).toBeTruthy();
    expect(screen.queryByText(/Suggested daily budget/)).toBeNull();
  });
});

describe("OnboardingScreen Dining Dollars period", () => {
  it("saves the chosen term with the plan", async () => {
    const onComplete = jest.fn();
    await render(<OnboardingScreen onComplete={onComplete} />);
    await startOnboarding();
    await chooseTerm("Spring 2027");
    await fireEvent.changeText(screen.getByLabelText("Dining Dollar Balance"), "605");
    await nextStep();
    await fireEvent.changeText(screen.getByLabelText("Daily Spending Target"), "25");
    expect(screen.getByText("Suggested daily budget: $5.00")).toBeTruthy();
    await finishOnboarding();
    await waitFor(() => expect(onComplete).toHaveBeenCalled());
    expect(mocked.completeOnboarding).toHaveBeenCalledWith(expect.objectContaining(SPRING));
  });
});
