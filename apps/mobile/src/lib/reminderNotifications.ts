import {
  REMINDER_BODY,
  deviceClock,
  reminderTitle,
  upcomingReminders,
  type ReminderSettings,
} from "@csc-3100-ama/shared";
import * as Notifications from "expo-notifications";
// A named import: eslint's import/namespace can't see this enum through the namespace.
import { AndroidImportance } from "expo-notifications";
import { Platform } from "react-native";
import { api } from "./api";

// Meal reminders as phone notifications, scheduled on the phone itself (expo-notifications local
// notifications; no push service, server job or account). They fire at the student's local times
// even when the app is closed, whatever has been logged. The next REMINDER_SCHEDULE_DAYS days are
// scheduled, and rescheduled whenever the app opens or comes to the front, or Profile is saved.
// Only reminders are sent this way: the
// spending-pace warning needs the server, so it stays in the app's notification list.

const ID_PREFIX = "meal_reminder:";
const CHANNEL_ID = "meal-reminders";

export type ReminderPermission = "granted" | "denied" | "undetermined";

let configured = false;

// Once per app run: show a reminder that fires while the app is open (as a banner), and on Android
// create the channel the reminders post to (Settings shows it as "Meal reminders").
export function configureReminderNotifications() {
  if (configured) return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  if (Platform.OS === "android") {
    void Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: "Meal reminders",
      importance: AndroidImportance.DEFAULT,
    }).catch(() => {});
  }
}

export async function reminderPermission(): Promise<ReminderPermission> {
  try {
    return (await Notifications.getPermissionsAsync()).status as ReminderPermission;
  } catch {
    return "denied";
  }
}

// Shows the phone's "Allow notifications?" prompt if it hasn't been answered yet (it only appears
// once; after a "Don't allow" the student has to change it in Settings).
export async function requestReminderPermission(): Promise<ReminderPermission> {
  const current = await reminderPermission();
  if (current !== "undetermined") return current;
  try {
    return (await Notifications.requestPermissionsAsync()).status as ReminderPermission;
  } catch {
    return "denied";
  }
}

// Removes every meal reminder this app scheduled (other notifications are left alone).
export async function cancelReminderNotifications() {
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      scheduled
        .filter((request) => request.identifier.startsWith(ID_PREFIX))
        .map((request) => Notifications.cancelScheduledNotificationAsync(request.identifier)),
    );
  } catch {
    // Nothing scheduled, or notifications aren't available here.
  }
}

// The reminder's local date and time as a Date on this phone (JavaScript applies the phone's
// time zone and daylight-saving rules).
const fireAt = (date: string, minute: number) => {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year as number, (month as number) - 1, day, Math.floor(minute / 60), minute % 60);
};

// Replaces the scheduled reminders with the ones that should be coming, from the saved settings.
// Without permission it only clears them (it never asks). Runs one at a time, so
// overlapping calls can't leave a stale schedule; identifiers are one per slot per local date, so
// a reminder is never scheduled twice.
async function reschedule(now: Date): Promise<"scheduled" | "no_permission"> {
  if ((await reminderPermission()) !== "granted") {
    await cancelReminderNotifications();
    return "no_permission";
  }
  const preferences = await api.fetchPreferences();
  const settings: ReminderSettings = {
    meal_reminder_days: preferences?.meal_reminder_days ?? [],
    breakfast_reminder: preferences?.breakfast_reminder ?? null,
    lunch_reminder: preferences?.lunch_reminder ?? null,
    dinner_reminder: preferences?.dinner_reminder ?? null,
  };
  const upcoming = upcomingReminders(settings, deviceClock(now));
  await cancelReminderNotifications();
  for (const reminder of upcoming) {
    await Notifications.scheduleNotificationAsync({
      identifier: reminder.key,
      content: { title: reminderTitle(reminder.slot), body: REMINDER_BODY, data: { tab: "Explore" } },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: fireAt(reminder.date, reminder.minute),
        channelId: CHANNEL_ID,
      },
    });
  }
  return "scheduled";
}

let queue: Promise<unknown> = Promise.resolve();

export function syncReminderNotifications(now = new Date()): Promise<"scheduled" | "no_permission" | "failed"> {
  const run = () => reschedule(now).catch(() => "failed" as const);
  const next = queue.then(run, run);
  queue = next;
  return next;
}
