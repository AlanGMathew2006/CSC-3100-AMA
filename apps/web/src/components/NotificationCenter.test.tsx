import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NotificationsResponse } from "@csc-3100-ama/shared";
import * as api from "../lib/api";
import { NotificationCenter } from "./NotificationCenter";

// The API layer is mocked; no network, no Supabase.
vi.mock("../lib/api");
const mocked = vi.mocked(api);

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
const response = (notifications = [WARNING, REMINDER], budget: NotificationsResponse["budget"] = {
  kind: "warning",
  message: "",
  pace: 12,
  runsOutOn: "2027-05-10",
}): NotificationsResponse => ({ notifications, budget });

beforeEach(() => {
  mocked.fetchNotifications.mockReset().mockResolvedValue(response());
  mocked.updateNotification.mockReset().mockResolvedValue(undefined);
});

const openSheet = async () => {
  await userEvent.click(await screen.findByRole("button", { name: /^Notifications/ }));
  return screen.getByRole("dialog", { name: "Notifications" });
};

describe("NotificationCenter", () => {
  it("checks with this device's time zone and shows the unread count on the bell", async () => {
    render(<NotificationCenter refreshKey={1} onNavigate={vi.fn()} />);
    expect(await screen.findByRole("button", { name: "Notifications, 2 unread" })).toBeTruthy();
    expect(mocked.fetchNotifications).toHaveBeenCalledWith(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });

  it("checks again when Home's data changes (a meal logged or removed), not on every render", async () => {
    const { rerender } = render(<NotificationCenter refreshKey={1} onNavigate={vi.fn()} />);
    await waitFor(() => expect(mocked.fetchNotifications).toHaveBeenCalledTimes(1));
    rerender(<NotificationCenter refreshKey={1} onNavigate={vi.fn()} />);
    rerender(<NotificationCenter refreshKey={2} onNavigate={vi.fn()} />);
    await waitFor(() => expect(mocked.fetchNotifications).toHaveBeenCalledTimes(2));
  });

  it("lists notifications; Mark read and Dismiss update the list and save", async () => {
    render(<NotificationCenter refreshKey={1} onNavigate={vi.fn()} />);
    const sheet = await openSheet();
    const items = await within(sheet).findAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0] as HTMLElement).getByText(/not your official Cal Poly account/)).toBeTruthy();
    expect(within(items[0] as HTMLElement).getByText(/^Today, /)).toBeTruthy();

    await userEvent.click(within(items[0] as HTMLElement).getByRole("button", { name: "Mark read" }));
    expect(mocked.updateNotification).toHaveBeenCalledWith("n1", { read: true });
    expect(within(items[0] as HTMLElement).queryByText("New")).toBeNull();
    expect(screen.getByRole("button", { name: "Notifications, 1 unread" })).toBeTruthy();

    await userEvent.click(within(sheet).getByRole("button", { name: "Dismiss: Lunch reminder" }));
    expect(mocked.updateNotification).toHaveBeenCalledWith("n2", { dismissed: true });
    expect(within(sheet).getAllByRole("listitem")).toHaveLength(1);
  });

  it("opens the related screen from a notification: the budget warning goes straight to Dining Dollars", async () => {
    const onNavigate = vi.fn();
    render(<NotificationCenter refreshKey={1} onNavigate={onNavigate} />);
    const sheet = await openSheet();
    await userEvent.click(await within(sheet).findByRole("button", { name: "Review budget settings" }));
    expect(onNavigate).toHaveBeenCalledWith("profile", "dollars");
    expect(mocked.updateNotification).toHaveBeenCalledWith("n1", { read: true });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens Explore, with no Profile section, from a meal reminder", async () => {
    const onNavigate = vi.fn();
    render(<NotificationCenter refreshKey={1} onNavigate={onNavigate} />);
    const sheet = await openSheet();
    await userEvent.click(await within(sheet).findByRole("button", { name: "Log a meal" }));
    expect(onNavigate).toHaveBeenCalledWith("explore", undefined);
  });

  it("shows the empty state with the spending-pace status", async () => {
    mocked.fetchNotifications.mockResolvedValue(
      response([], { kind: "setup", message: "Add your tracked balance and Dining Dollars period dates in Profile to get spending-pace warnings." }),
    );
    render(<NotificationCenter refreshKey={1} onNavigate={vi.fn()} />);
    const sheet = await openSheet();
    expect(await within(sheet).findByText("No notifications right now.")).toBeTruthy();
    expect(within(sheet).getByText(/Add your tracked balance and Dining Dollars period dates/)).toBeTruthy();
  });

  it("shows loading, then an error with Retry", async () => {
    let fail: (reason: Error) => void = () => {};
    // Every check waits (opening the sheet checks again), then fails.
    mocked.fetchNotifications.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    render(<NotificationCenter refreshKey={1} onNavigate={vi.fn()} />);
    const sheet = await openSheet();
    expect(within(sheet).getByText("Loading notifications…")).toBeTruthy();
    fail(new Error("Can't reach the PolyProvision server. Try again."));
    expect((await within(sheet).findByRole("alert")).textContent).toMatch(/Can't reach the PolyProvision server/);
    mocked.fetchNotifications.mockResolvedValue(response());
    await userEvent.click(within(sheet).getByRole("button", { name: "Retry" }));
    expect(await within(sheet).findAllByRole("listitem")).toHaveLength(2);
  });
});
