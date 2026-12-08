import * as Notifications from "expo-notifications";
import { PREFERENCES } from "../test/fixtures";
import { api } from "./api";
import {
  cancelReminderNotifications,
  requestReminderPermission,
  syncReminderNotifications,
} from "./reminderNotifications";

// expo-notifications is the in-memory stand-in from jest.setup.js; the API is mocked.
jest.mock("./api", () => ({ api: { fetchPreferences: jest.fn() } }));
const mocked = jest.mocked(api);
const notifications = jest.mocked(Notifications);
const scheduled = (Notifications as unknown as { __scheduled: Map<string, { trigger: { date: Date } }> }).__scheduled;

const LUNCH_WEEKDAYS = {
  ...PREFERENCES,
  meal_reminder_days: ["mon", "tue", "wed", "thu", "fri"] as const,
  lunch_reminder: "12:00",
};
const MONDAY_10AM = new Date(2027, 3, 26, 10, 0); // Mon Apr 26 2027, local time

beforeEach(() => {
  scheduled.clear();
  jest.clearAllMocks();
  notifications.getPermissionsAsync.mockResolvedValue({ status: "granted" } as never);
  mocked.fetchPreferences.mockResolvedValue({ ...LUNCH_WEEKDAYS, meal_reminder_days: [...LUNCH_WEEKDAYS.meal_reminder_days] });
});

describe("phone meal reminders", () => {
  it("schedules the week ahead at local times, one per slot per day", async () => {
    expect(await syncReminderNotifications(MONDAY_10AM)).toBe("scheduled");
    expect([...scheduled.keys()]).toEqual([
      "meal_reminder:lunch:2027-04-26",
      "meal_reminder:lunch:2027-04-27",
      "meal_reminder:lunch:2027-04-28",
      "meal_reminder:lunch:2027-04-29",
      "meal_reminder:lunch:2027-04-30",
    ]);
    const first = scheduled.get("meal_reminder:lunch:2027-04-26")?.trigger.date as Date;
    expect([first.getFullYear(), first.getMonth(), first.getDate(), first.getHours(), first.getMinutes()]).toEqual([2027, 3, 26, 12, 0]);
  });

  it("is idempotent: syncing again (or twice at once) leaves the same schedule", async () => {
    await Promise.all([syncReminderNotifications(MONDAY_10AM), syncReminderNotifications(MONDAY_10AM)]);
    await syncReminderNotifications(MONDAY_10AM);
    expect(scheduled.size).toBe(5);
  });

  it("leaves out today's reminder only once its time has passed", async () => {
    await syncReminderNotifications(new Date(2027, 3, 26, 12, 0));
    expect(scheduled.has("meal_reminder:lunch:2027-04-26")).toBe(false);
    expect(scheduled.has("meal_reminder:lunch:2027-04-27")).toBe(true);
  });

  it("clears them when reminders are turned off, or notifications aren't allowed (without asking)", async () => {
    await syncReminderNotifications(MONDAY_10AM);
    mocked.fetchPreferences.mockResolvedValue({ ...PREFERENCES, lunch_reminder: null });
    await syncReminderNotifications(MONDAY_10AM);
    expect(scheduled.size).toBe(0);

    mocked.fetchPreferences.mockResolvedValue({ ...LUNCH_WEEKDAYS, meal_reminder_days: ["mon"] });
    await syncReminderNotifications(MONDAY_10AM);
    expect(scheduled.size).toBe(1);
    notifications.getPermissionsAsync.mockResolvedValue({ status: "denied" } as never);
    expect(await syncReminderNotifications(MONDAY_10AM)).toBe("no_permission");
    expect(scheduled.size).toBe(0);
    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it("leaves other notifications alone when cancelling", async () => {
    scheduled.set("something-else", { trigger: { date: new Date() } });
    await syncReminderNotifications(MONDAY_10AM);
    await cancelReminderNotifications();
    expect([...scheduled.keys()]).toEqual(["something-else"]);
  });

  it("asks for permission only if it hasn't been answered", async () => {
    notifications.getPermissionsAsync.mockResolvedValue({ status: "undetermined" } as never);
    notifications.requestPermissionsAsync.mockResolvedValue({ status: "denied" } as never);
    expect(await requestReminderPermission()).toBe("denied");
    expect(notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    notifications.getPermissionsAsync.mockResolvedValue({ status: "denied" } as never);
    expect(await requestReminderPermission()).toBe("denied");
    expect(notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it("reports a failure instead of throwing (e.g. offline)", async () => {
    mocked.fetchPreferences.mockRejectedValue(new Error("Can't reach the PolyProvision server. Try again."));
    expect(await syncReminderNotifications(MONDAY_10AM)).toBe("failed");
  });
});
