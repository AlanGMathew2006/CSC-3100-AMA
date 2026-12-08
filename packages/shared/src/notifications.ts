// In-app notifications: the spending-pace warning and meal reminders (rules shared by the API,
// which creates the notifications, and the apps, which show them and edit reminder settings).
// Everything here is an estimate from what the student entered or logged in PolyProvision; it never
// reads or changes their official Cal Poly account, and making a notification never changes the
// tracked balance. Notifications appear only in the app, while it is open: there is no push, email
// or SMS, and nothing is sent when the app is closed.
import { BUDGET_SOURCE_NOTE, dayNumber, formatIsoDate, localIsoDate, validateBudgetPeriod } from "./budget-period.js";
import { DAY_KEYS, DINING_TIME_ZONE, parseClockTime, type DayKey } from "./hours.js";

export type NotificationKind = "budget_pace" | "meal_reminder";
// Where a notification's button goes: Profile's Dining Dollars settings, or Explore to log a meal.
export type NotificationAction = "budget" | "log_meal";

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  action: NotificationAction | null;
  created_at: string;
  read_at: string | null;
}

export interface NotificationsResponse {
  notifications: AppNotification[];
  // The spending-pace status to show above the list (setup, too early, on pace, ...).
  budget: BudgetPace;
}

export const NOTIFICATION_ACTION_LABELS: Record<NotificationAction, string> = {
  budget: "Review budget settings",
  log_meal: "Log a meal",
};

const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");
const isoFromDay = (day: number) => {
  const date = new Date(day * DAY_MS);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
};
const dollars = (amount: number) => `$${amount.toFixed(2)}`;

// ---------- The student's local clock ----------

export function isValidTimeZone(timeZone: unknown): timeZone is string {
  if (typeof timeZone !== "string" || !timeZone || timeZone.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

const clockFormatters = new Map<string, Intl.DateTimeFormat>();

export interface LocalClock {
  date: string; // "2027-04-26"
  day: DayKey;
  minute: number; // minutes since local midnight, 0-1439
}

// The local date, weekday and time of `at` in an IANA time zone. Intl applies that zone's offset
// for that instant, so daylight-saving changes are handled: 12:00 is noon local time all year.
export function zonedClock(at: Date, timeZone: string): LocalClock {
  let formatter = clockFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    clockFormatters.set(timeZone, formatter);
  }
  const parts = Object.fromEntries(formatter.formatToParts(at).map((part) => [part.type, part.value]));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    day: String(parts.weekday).slice(0, 3).toLowerCase() as DayKey,
    minute: (Number(parts.hour) % 24) * 60 + Number(parts.minute),
  };
}

// ---------- Spending pace ----------

// The pace rule (documented in TESTING.md and SRD.md too):
//   history  = the 7 full local days before today (today's partial day is left out)
//   pace     = Dining Dollars charged by logs in those 7 days / 7
//   funds    = tracked balance + Dining Dollars charged today (as in the suggested daily budget,
//              so the estimate doesn't move as today's meals are logged)
//   daysLeft = end date - today + 1 (today counts)
//   warning when funds / pace < daysLeft, i.e. at this pace the balance runs out before the end
//   date; it would run out on today + floor(funds / pace).
// No forecast (a status message instead) when: the balance or dates are missing or invalid, the
// balance is $0 or less, the period hasn't started or has ended, fewer than 7 days of the period
// have passed, or those 7 days have fewer than 3 logs that charged Dining Dollars.
export const PACE_HISTORY_DAYS = 7;
export const PACE_MIN_CHARGES = 3;

export type BudgetPace =
  | { kind: "off" | "setup" | "empty" | "not_started" | "ended" | "too_early" | "few_logs"; message: string }
  | { kind: "on_pace"; message: string; pace: number }
  | { kind: "warning"; message: string; pace: number; runsOutOn: string };

export interface DayCharge {
  date: string; // local date of the log
  charged: number; // Dining Dollars it charged
}

export function budgetPace({
  enabled,
  balance,
  start,
  end,
  today,
  charges,
}: {
  enabled: boolean;
  balance: number | null;
  start: string | null;
  end: string | null;
  today: string;
  charges: DayCharge[];
}): BudgetPace {
  if (!enabled) {
    return { kind: "off", message: "Budget alerts are off. Turn them on in Profile to get spending-pace warnings." };
  }
  const period = { termId: "", start: start ?? "", end: end ?? "" };
  if (balance == null || !Number.isFinite(balance) || !start || !end || validateBudgetPeriod(period)) {
    return {
      kind: "setup",
      message: "Add your tracked balance and Dining Dollars period dates in Profile to get spending-pace warnings.",
    };
  }
  const from = dayNumber(start) as number;
  const to = dayNumber(end) as number;
  const now = dayNumber(today) as number;
  if (now > to) {
    return {
      kind: "ended",
      message: `Your Dining Dollars period ended on ${formatIsoDate(end)}. Choose your next term in Profile to keep pace warnings on.`,
    };
  }
  if (balance <= 0) {
    return {
      kind: "empty",
      message: "Your tracked balance is $0.00, so there's no pace to estimate. Update it in Profile if you've added Dining Dollars.",
    };
  }
  if (now < from) {
    return { kind: "not_started", message: `Pace warnings start once your period begins on ${formatIsoDate(start)}.` };
  }
  if (now - PACE_HISTORY_DAYS < from) {
    return {
      kind: "too_early",
      message: `Pace warnings start on ${formatIsoDate(isoFromDay(from + PACE_HISTORY_DAYS))}, after a week of your period.`,
    };
  }
  let spent = 0;
  let count = 0;
  let spentToday = 0;
  for (const charge of charges) {
    const day = dayNumber(charge.date);
    const amount = Number(charge.charged);
    if (day == null || !(amount > 0)) continue;
    if (day === now) spentToday += amount;
    else if (day >= now - PACE_HISTORY_DAYS && day < now) {
      spent += amount;
      count += 1;
    }
  }
  if (count < PACE_MIN_CHARGES) {
    return {
      kind: "few_logs",
      message: `Log at least ${PACE_MIN_CHARGES} Dining Dollar meals in a week to get a spending-pace estimate.`,
    };
  }
  const pace = Math.round((spent / PACE_HISTORY_DAYS) * 100) / 100;
  const funds = balance + spentToday;
  const lasts = funds / (spent / PACE_HISTORY_DAYS);
  const daysLeft = to - now + 1;
  const about = `about ${dollars(pace)}/day over the last ${PACE_HISTORY_DAYS} days`;
  if (lasts >= daysLeft) {
    return {
      kind: "on_pace",
      pace,
      message: `On pace: at ${about}, your tracked balance lasts through ${formatIsoDate(end)}.`,
    };
  }
  const covered = Math.floor(lasts);
  const runsOutOn = isoFromDay(now + covered);
  return {
    kind: "warning",
    pace,
    runsOutOn,
    message: `At ${about}, your tracked balance of ${dollars(funds)} covers about ${covered} of the ${daysLeft} days left in your period (through ${formatIsoDate(end)}), running out around ${formatIsoDate(runsOutOn)}.`,
  };
}

export const PACE_WARNING_TITLE = "Your Dining Dollars may run out early";
// The warning's notification text: the estimate, and where it comes from.
export const paceWarningBody = (pace: Extract<BudgetPace, { kind: "warning" }>) =>
  `${pace.message} ${BUDGET_SOURCE_NOTE} Meals you didn't log aren't counted.`;

// A dismissed warning comes back only after the student is back on pace (or it no longer applies)
// and then falls behind again, and no sooner than this long after the dismissal.
export const PACE_REAPPEAR_AFTER_MS = 3 * DAY_MS;

// ---------- Meal reminders ----------

export const MEAL_SLOTS = ["breakfast", "lunch", "dinner"] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];
export const MEAL_SLOT_LABELS: Record<MealSlot, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
};

export interface ReminderSettings {
  meal_reminder_days: DayKey[];
  breakfast_reminder: string | null; // local "HH:MM", or null for no reminder
  lunch_reminder: string | null;
  dinner_reminder: string | null;
}

export const NO_REMINDERS: ReminderSettings = {
  meal_reminder_days: [],
  breakfast_reminder: null,
  lunch_reminder: null,
  dinner_reminder: null,
};

const slotKey = (slot: MealSlot) => `${slot}_reminder` as const;
const REMINDER_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const REMINDER_ERRORS = {
  days: "Reminder days must be days of the week.",
  time: "Reminder times must be like 12:30 PM.",
  order: "Reminder times must go breakfast, then lunch, then dinner.",
  noDays: "Choose at least one day for your meal reminders.",
} as const;

// The problem with reminder settings in a request body (only the fields present), or null.
export function reminderSettingsProblem(body: unknown): string | null {
  const record = (body ?? {}) as Record<string, unknown>;
  const days = record.meal_reminder_days;
  if (
    days !== undefined &&
    (!Array.isArray(days) || days.length > 7 || !days.every((day) => DAY_KEYS.includes(day as DayKey)))
  ) {
    return REMINDER_ERRORS.days;
  }
  for (const slot of MEAL_SLOTS) {
    const value = record[slotKey(slot)];
    if (value !== undefined && value !== null && (typeof value !== "string" || !REMINDER_TIME.test(value))) {
      return REMINDER_ERRORS.time;
    }
  }
  const times = MEAL_SLOTS.map((slot) => record[slotKey(slot)]).filter(
    (value): value is string => typeof value === "string",
  );
  // Only checkable when all three are sent (the apps always send them together).
  if (MEAL_SLOTS.every((slot) => record[slotKey(slot)] !== undefined)) {
    if (times.some((time, i) => i > 0 && time <= times[i - 1])) return REMINDER_ERRORS.order;
  }
  return null;
}

// The form's problem before saving: the request problem, or times chosen with no days.
export function reminderFormProblem(settings: ReminderSettings): string | null {
  const problem = reminderSettingsProblem(settings);
  if (problem) return problem;
  const anyTime = MEAL_SLOTS.some((slot) => settings[slotKey(slot)] != null);
  return anyTime && settings.meal_reminder_days.length === 0 ? REMINDER_ERRORS.noDays : null;
}

export interface LoggedAt {
  date: string; // local date of the log
  minute: number; // local minutes since midnight
}

export interface DueReminder {
  slot: MealSlot;
  key: string; // "meal_reminder:lunch:2027-04-26": one per slot per local day
}

// The reminders due now. A slot is due at its time on the chosen days, whatever was logged earlier
// that day, and stays due until the next chosen slot's time (or the end of the day) unless a meal
// is logged at or after its time (then the reminder has done its job). Times and days are local (zonedClock), so a 12:00 reminder is at noon in winter and summer alike. On a
// daylight-saving day, a time skipped by the clock change is due from the next minute that exists;
// a repeated hour can't repeat a reminder, since its key is one per slot per local date.
export function dueReminders(settings: ReminderSettings, clock: LocalClock, logs: LoggedAt[]): DueReminder[] {
  if (!settings.meal_reminder_days.includes(clock.day)) return [];
  const chosen = chosenSlots(settings);
  return chosen.flatMap(({ slot, minute }, i) => {
    const next = chosen[i + 1]?.minute ?? 24 * 60;
    if (clock.minute < minute || clock.minute >= next) return [];
    const loggedSince = logs.some((log) => log.date === clock.date && log.minute >= minute);
    return loggedSince ? [] : [{ slot, key: `meal_reminder:${slot}:${clock.date}` }];
  });
}

// The chosen slots with their local minute, in meal order.
function chosenSlots(settings: ReminderSettings) {
  return MEAL_SLOTS.flatMap((slot) => {
    const minute = parseClockTime(settings[slotKey(slot)]);
    return minute == null ? [] : [{ slot, minute }];
  });
}

// Phone notifications are scheduled this many days ahead and rescheduled whenever the app opens.
export const REMINDER_SCHEDULE_DAYS = 7;

export interface UpcomingReminder extends DueReminder {
  date: string; // local date it fires
  minute: number; // local minutes since midnight
}

// The reminders to schedule as phone notifications: each chosen slot on each chosen day from now
// through REMINDER_SCHEDULE_DAYS days, at its local time, whatever has been logged (they're
// delivered on time). Today's are left out once their time has come (the app's notification list
// shows a due one). Keys match dueReminders, one per slot per local date.
export function upcomingReminders(
  settings: ReminderSettings,
  clock: LocalClock,
  days = REMINDER_SCHEDULE_DAYS,
): UpcomingReminder[] {
  const chosen = chosenSlots(settings);
  const today = dayNumber(clock.date);
  const weekday = DAY_KEYS.indexOf(clock.day);
  if (today == null || weekday < 0) return [];
  const upcoming: UpcomingReminder[] = [];
  for (let d = 0; d < days; d += 1) {
    const day = DAY_KEYS[(weekday + d) % 7] as DayKey;
    if (!settings.meal_reminder_days.includes(day)) continue;
    const date = isoFromDay(today + d);
    chosen.forEach(({ slot, minute }) => {
      if (d === 0 && minute <= clock.minute) return;
      upcoming.push({ slot, date, minute, key: `meal_reminder:${slot}:${date}` });
    });
  }
  return upcoming;
}

// This device's local clock from its own date and time (no Intl, so it also works where Intl time
// zones are limited, e.g. on the phone).
export const deviceClock = (at: Date): LocalClock => ({
  date: localIsoDate(at),
  day: DAY_KEYS[at.getDay()] as DayKey,
  minute: at.getHours() * 60 + at.getMinutes(),
});

export const reminderTitle = (slot: MealSlot) => `${MEAL_SLOT_LABELS[slot]} reminder`;
export const REMINDER_BODY = "Log your meal to keep your nutrition totals and tracked Dining Dollars up to date.";

// Shown with the reminder settings, so nobody expects an alert while the app is closed (web).
export const REMINDER_LIMIT_NOTE =
  "Reminders appear in PolyProvision's notifications while the app is open. They aren't sent when it's closed.";
// The phone app's version: reminders are scheduled on the phone as notifications.
export const PHONE_REMINDER_NOTE =
  "If you allow notifications, reminders come as phone notifications at these times, even when the app is closed. They're scheduled a week ahead, so open the app at least once a week to keep them coming.";
export const PHONE_REMINDERS_BLOCKED =
  "Notifications are off for PolyProvision, so reminders only show in the app. Turn them on in your phone's Settings.";

// "12:30" -> "12:30 PM"
export function formatReminderTime(value: string | null): string {
  const minute = parseClockTime(value);
  if (minute == null) return "";
  const hour = Math.floor(minute / 60) % 24;
  return `${hour % 12 || 12}:${pad(minute % 60)} ${hour < 12 ? "AM" : "PM"}`;
}

// 12-hour entry (the phone's reminder fields): "18:05" <-> "6:05" + "PM". Stored times stay 24-hour.
export type DayPeriod = "AM" | "PM";

export function toTwelveHour(value: string | null): { text: string; period: DayPeriod } | null {
  const minute = parseClockTime(value);
  if (minute == null || minute >= 24 * 60) return null;
  const hour = Math.floor(minute / 60);
  return { text: `${hour % 12 || 12}:${pad(minute % 60)}`, period: hour < 12 ? "AM" : "PM" };
}

// "6:05" + "PM" -> "18:05"; "12:30" + "AM" -> "00:30"; null unless it's h:mm with h 1-12.
export function fromTwelveHour(text: string, period: DayPeriod): string | null {
  const match = /^(1[0-2]|0?[1-9]):([0-5]\d)$/.exec(text.trim());
  if (!match) return null;
  const hour = (Number(match[1]) % 12) + (period === "PM" ? 12 : 0);
  return `${pad(hour)}:${match[2]}`;
}

// ---------- Showing notifications ----------

// How often an open app checks again, so a reminder shows up once its time comes.
export const NOTIFICATION_REFRESH_MS = 5 * 60_000;

// This device's IANA time zone, sent with each check (Cal Poly's if the device doesn't say).
export function deviceTimeZone(): string {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isValidTimeZone(zone) ? zone : DINING_TIME_ZONE;
  } catch {
    return DINING_TIME_ZONE;
  }
}

export const unreadCount = (notifications: Pick<AppNotification, "read_at">[] = []) =>
  notifications.filter((notification) => !notification.read_at).length;

// "Today, 12:05 PM", "Yesterday, 6:00 PM" or "Apr 20, 2027, 8:00 AM", in this device's time.
export function notificationTime(iso: string, now = new Date()): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const time = formatReminderTime(`${pad(at.getHours())}:${pad(at.getMinutes())}`);
  const day = dayNumber(localIsoDate(at));
  const today = dayNumber(localIsoDate(now));
  if (day === today) return `Today, ${time}`;
  if (day != null && today != null && day === today - 1) return `Yesterday, ${time}`;
  return `${formatIsoDate(localIsoDate(at))}, ${time}`;
}
