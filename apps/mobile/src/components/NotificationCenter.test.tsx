import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { NotificationsResponse } from "@csc-3100-ama/shared";
import { api } from "../lib/api";
import { ThemeProvider } from "../theme";
import { NotificationCenter } from "./NotificationCenter";

// The API layer is mocked; no network, no Supabase.
jest.mock("../lib/api", () => ({
  api: { fetchNotifications: jest.fn(), updateNotification: jest.fn() },
}));
const mocked = jest.mocked(api);

const WARNING = {
  id: "n1",
  kind: "budget_pace" as const,
  title: "Your Dining Dollars may run out early",
  body: "At about $12.00/day ... Based on the balance you track in PolyProvision, not your official Cal Poly account.",
  action: "budget" as const,
  created_at: new Date().toISOString(),
  read_at: null,
};
const REMINDER = {
  id: "n2",
  kind: "meal_reminder" as const,
  title: "Lunch reminder",
  body: "Log your meal to keep your nutrition totals and tracked Dining Dollars up to date.",
  action: "log_meal" as const,
  created_at: new Date().toISOString(),
  read_at: null,
};
const response = (
  notifications = [WARNING, REMINDER],
  budget: NotificationsResponse["budget"] = { kind: "warning", message: "", pace: 12, runsOutOn: "2027-05-10" },
): NotificationsResponse => ({ notifications, budget });

beforeEach(() => {
  mocked.fetchNotifications.mockReset().mockResolvedValue(response());
  mocked.updateNotification.mockReset().mockResolvedValue(undefined);
});

const show = (refreshKey: unknown, onNavigate = jest.fn()) => (
  <ThemeProvider>
    <NotificationCenter refreshKey={refreshKey} onNavigate={onNavigate} />
  </ThemeProvider>
);
const openSheet = async () => {
  await fireEvent.press(await screen.findByRole("button", { name: /^Notifications/ }));
  await screen.findByRole("header", { name: "Notifications" });
};

describe("NotificationCenter (mobile)", () => {
  it("checks with this device's time zone, shows the unread count, and checks again when Home's data changes", async () => {
    await render(show(1));
    expect(await screen.findByRole("button", { name: "Notifications, 2 unread" })).toBeTruthy();
    expect(mocked.fetchNotifications).toHaveBeenCalledWith(Intl.DateTimeFormat().resolvedOptions().timeZone);
    await screen.rerender(show(1));
    expect(mocked.fetchNotifications).toHaveBeenCalledTimes(1);
    await screen.rerender(show(2));
    await waitFor(() => expect(mocked.fetchNotifications).toHaveBeenCalledTimes(2));
  });

  it("marks read and dismisses, saving each change", async () => {
    await render(show(1));
    await openSheet();
    expect(await screen.findByText(/not your official Cal Poly account/)).toBeTruthy();
    expect(screen.getAllByText(/^Today, /)).toHaveLength(2);

    await fireEvent.press(screen.getAllByRole("button", { name: "Mark read" })[0]);
    expect(mocked.updateNotification).toHaveBeenCalledWith("n1", { read: true });
    expect(screen.getAllByText("New")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Notifications, 1 unread" })).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "Dismiss: Lunch reminder" }));
    expect(mocked.updateNotification).toHaveBeenCalledWith("n2", { dismissed: true });
    expect(screen.queryByText("Lunch reminder")).toBeNull();
  });

  it("opens the related tab", async () => {
    const onNavigate = jest.fn();
    await render(show(1, onNavigate));
    await openSheet();
    await fireEvent.press(await screen.findByRole("button", { name: "Log a meal" }));
    expect(onNavigate).toHaveBeenCalledWith("Explore", undefined);
    expect(mocked.updateNotification).toHaveBeenCalledWith("n2", { read: true });
  });

  it("opens the budget warning straight to Profile's Dining Dollars", async () => {
    const onNavigate = jest.fn();
    await render(show(1, onNavigate));
    await openSheet();
    await fireEvent.press(await screen.findByRole("button", { name: "Review budget settings" }));
    expect(onNavigate).toHaveBeenCalledWith("Profile", "dollars");
  });

  it("shows the empty state with the spending-pace status, and errors with Retry", async () => {
    mocked.fetchNotifications.mockResolvedValue(
      response([], { kind: "few_logs", message: "Log at least 3 Dining Dollar meals in a week to get a spending-pace estimate." }),
    );
    await render(show(1));
    await openSheet();
    expect(await screen.findByText("No notifications right now.")).toBeTruthy();
    expect(screen.getByText(/Log at least 3 Dining Dollar meals/)).toBeTruthy();

    mocked.fetchNotifications.mockRejectedValueOnce(new Error("Can't reach the PolyProvision server. Try again."));
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    await openSheet();
    expect(await screen.findByText(/Can't reach the PolyProvision server/)).toBeTruthy();
    mocked.fetchNotifications.mockResolvedValue(response());
    await fireEvent.press(screen.getByRole("link", { name: "Retry" }));
    expect(await screen.findByText("Lunch reminder")).toBeTruthy();
  });
});
