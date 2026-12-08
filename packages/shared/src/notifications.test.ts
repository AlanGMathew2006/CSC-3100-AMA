import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  NO_REMINDERS,
  REMINDER_ERRORS,
  budgetPace,
  dueReminders,
  formatReminderTime,
  fromTwelveHour,
  toTwelveHour,
  deviceClock,
  deviceTimeZone,
  upcomingReminders,
  isValidTimeZone,
  notificationTime,
  unreadCount,
  paceWarningBody,
  reminderFormProblem,
  reminderSettingsProblem,
  zonedClock,
  type DayCharge,
  type LocalClock,
  type ReminderSettings,
} from "./notifications.js";

const LA = "America/Los_Angeles";

describe("zonedClock", () => {
  it("gives the local date, weekday and minute, with each season's offset", () => {
    assert.deepEqual(zonedClock(new Date("2027-01-15T20:00:00Z"), LA), { date: "2027-01-15", day: "fri", minute: 12 * 60 });
    assert.deepEqual(zonedClock(new Date("2027-07-15T19:00:00Z"), LA), { date: "2027-07-15", day: "thu", minute: 12 * 60 });
    // 05:30 UTC on the 27th is still the evening of the 26th in California.
    assert.deepEqual(zonedClock(new Date("2027-04-27T05:30:00Z"), LA), { date: "2027-04-26", day: "mon", minute: 22 * 60 + 30 });
    assert.equal(zonedClock(new Date("2027-04-27T05:30:00Z"), "America/New_York").date, "2027-04-27");
  });

  it("follows daylight-saving changes", () => {
    // Mar 14 2027: 1:59 PST is followed by 3:00 PDT.
    assert.equal(zonedClock(new Date("2027-03-14T09:59:00Z"), LA).minute, 1 * 60 + 59);
    assert.equal(zonedClock(new Date("2027-03-14T10:00:00Z"), LA).minute, 3 * 60);
    // Nov 7 2027: 1:30 happens twice (PDT, then PST).
    assert.equal(zonedClock(new Date("2027-11-07T08:30:00Z"), LA).minute, 90);
    assert.equal(zonedClock(new Date("2027-11-07T09:30:00Z"), LA).minute, 90);
  });

  it("accepts only real IANA time zones", () => {
    assert.equal(isValidTimeZone("America/New_York"), true);
    assert.equal(isValidTimeZone("UTC"), true);
    for (const bad of ["Mars/Base", "", 5, null, "x".repeat(65)]) assert.equal(isValidTimeZone(bad), false);
  });
});

describe("budgetPace", () => {
  const period = { start: "2027-01-25", end: "2027-05-25" };
  const today = "2027-04-26"; // 30 days left, today through May 25
  // $70 over the 7 full days before today: $10/day.
  const week: DayCharge[] = [
    { date: "2027-04-19", charged: 20 },
    { date: "2027-04-21", charged: 25 },
    { date: "2027-04-25", charged: 25 },
  ];
  const pace = (overrides: Partial<Parameters<typeof budgetPace>[0]> = {}) =>
    budgetPace({ enabled: true, balance: 300, ...period, today, charges: week, ...overrides });

  it("is on pace when the balance lasts exactly through the end date", () => {
    const result = pace();
    assert.equal(result.kind, "on_pace");
    assert.equal(result.message, "On pace: at about $10.00/day over the last 7 days, your tracked balance lasts through May 25, 2027.");
  });

  it("warns one cent short of lasting, with the day it runs out", () => {
    const result = pace({ balance: 299.99 });
    assert.equal(result.kind, "warning");
    assert.ok(result.kind === "warning" && result.runsOutOn === "2027-05-25");
    assert.equal(
      result.message,
      "At about $10.00/day over the last 7 days, your tracked balance of $299.99 covers about 29 of the 30 days left in your period (through May 25, 2027), running out around May 25, 2027.",
    );
    assert.ok(result.kind === "warning" && /not your official Cal Poly account/.test(paceWarningBody(result)));
    assert.ok(result.kind === "warning" && /estimate|tracked/i.test(paceWarningBody(result)));
  });

  it("adds back today's charges, so logging today's meals doesn't move it", () => {
    assert.equal(pace({ balance: 290, charges: [...week, { date: today, charged: 10 }] }).kind, "on_pace");
    assert.equal(pace({ balance: 150 }).kind, "warning");
  });

  it("counts only Dining Dollar charges in the 7 full days before today", () => {
    const extra: DayCharge[] = [
      { date: "2027-04-18", charged: 500 }, // 8 days ago
      { date: today, charged: 0 },
      { date: "2027-04-20", charged: 0 }, // a location that doesn't take Dining Dollars
    ];
    assert.equal(pace({ charges: [...week, ...extra] }).kind, "on_pace");
  });

  it("needs 3 charges in the week", () => {
    const result = pace({ charges: week.slice(0, 2) });
    assert.equal(result.kind, "few_logs");
    assert.equal(pace({ charges: [...week.slice(0, 2), { date: "2027-04-20", charged: 0 }] }).kind, "few_logs");
  });

  it("makes no forecast without a balance or valid dates", () => {
    for (const overrides of [
      { balance: null },
      { balance: Number.NaN },
      { start: null },
      { end: "" },
      { start: "2027-02-30" },
      { start: "2027-06-01" }, // after the end
    ]) {
      assert.equal(pace(overrides).kind, "setup", JSON.stringify(overrides));
    }
  });

  it("makes no forecast with a $0 or negative balance, before the period, in its first week, or after it", () => {
    assert.equal(pace({ balance: 0 }).kind, "empty");
    assert.equal(pace({ balance: -5 }).kind, "empty");
    assert.equal(pace({ today: "2027-01-10" }).kind, "not_started");
    const early = pace({ today: "2027-01-31" });
    assert.equal(early.kind, "too_early");
    assert.equal(early.message, "Pace warnings start on Feb 1, 2027, after a week of your period.");
    assert.equal(pace({ today: "2027-02-01", charges: [] }).kind, "few_logs");
    assert.equal(pace({ today: "2027-05-26" }).kind, "ended");
  });

  it("is off when budget alerts are off", () => {
    assert.equal(pace({ enabled: false, balance: 1 }).kind, "off");
  });
});

describe("meal reminders", () => {
  const weekdays: ReminderSettings = {
    meal_reminder_days: ["mon", "tue", "wed", "thu", "fri"],
    breakfast_reminder: "08:00",
    lunch_reminder: "12:00",
    dinner_reminder: "18:00",
  };
  const at = (minute: number, day: LocalClock["day"] = "mon"): LocalClock => ({ date: "2027-04-26", day, minute });
  const slots = (settings: ReminderSettings, clock: LocalClock, logs: { date: string; minute: number }[] = []) =>
    dueReminders(settings, clock, logs).map((reminder) => reminder.slot);

  it("is due from its time until the next reminder's, on the chosen days", () => {
    assert.deepEqual(slots(weekdays, at(7 * 60 + 59)), []);
    assert.deepEqual(slots(weekdays, at(8 * 60)), ["breakfast"]);
    assert.deepEqual(slots(weekdays, at(11 * 60 + 59)), ["breakfast"]);
    assert.deepEqual(slots(weekdays, at(12 * 60)), ["lunch"]);
    assert.deepEqual(slots(weekdays, at(23 * 60 + 59)), ["dinner"]);
    assert.deepEqual(slots(weekdays, at(12 * 60, "sat")), []);
    assert.deepEqual(dueReminders(weekdays, at(12 * 60), []), [{ slot: "lunch", key: "meal_reminder:lunch:2027-04-26" }]);
  });

  it("does nothing when off: no times, or no days", () => {
    assert.deepEqual(slots(NO_REMINDERS, at(12 * 60)), []);
    assert.deepEqual(slots({ ...weekdays, meal_reminder_days: [] }, at(12 * 60)), []);
  });

  it("comes at its time even if meals were logged earlier, and clears once a meal is logged after it", () => {
    const morning = [{ date: "2027-04-26", minute: 8 * 60 + 30 }, { date: "2027-04-26", minute: 11 * 60 + 59 }];
    assert.deepEqual(slots(weekdays, at(12 * 60), morning), ["lunch"]);
    assert.deepEqual(slots(weekdays, at(12 * 60 + 30), [{ date: "2027-04-26", minute: 12 * 60 }]), []);
    assert.deepEqual(slots(weekdays, at(12 * 60 + 30), [{ date: "2027-04-25", minute: 13 * 60 }]), ["lunch"]);
    // Only lunch chosen: due until the end of the day.
    const lunchOnly = { ...NO_REMINDERS, meal_reminder_days: weekdays.meal_reminder_days, lunch_reminder: "12:00" };
    assert.deepEqual(slots(lunchOnly, at(21 * 60), [{ date: "2027-04-26", minute: 9 * 60 }]), ["lunch"]);
    assert.deepEqual(slots(lunchOnly, at(21 * 60), [{ date: "2027-04-26", minute: 13 * 60 }]), []);
  });

  it("uses local time: noon is noon in winter and summer, and DST days don't skip or repeat one", () => {
    const daily: ReminderSettings = { ...NO_REMINDERS, meal_reminder_days: ["sun", "mon", "tue", "wed", "thu", "fri", "sat"], lunch_reminder: "12:00" };
    const due = (iso: string, settings = daily) => dueReminders(settings, zonedClock(new Date(iso), LA), []);
    assert.equal(due("2027-01-15T20:00:00Z").length, 1); // 12:00 PST
    assert.equal(due("2027-07-15T19:00:00Z").length, 1); // 12:00 PDT
    assert.equal(due("2027-07-15T18:59:00Z").length, 0); // 11:59 PDT (would be 10:59 if UTC-8 were assumed)
    // 2:30 doesn't exist on Mar 14 2027: due from 3:00.
    const early = { ...daily, lunch_reminder: null, breakfast_reminder: "02:30" };
    assert.equal(due("2027-03-14T09:59:00Z", early).length, 0);
    assert.equal(due("2027-03-14T10:00:00Z", early).length, 1);
    // 1:30 happens twice on Nov 7 2027: both give the same key, so it's made once.
    const night = { ...daily, lunch_reminder: null, breakfast_reminder: "01:30" };
    assert.deepEqual(due("2027-11-07T08:30:00Z", night), due("2027-11-07T09:30:00Z", night));
    assert.equal(due("2027-11-07T08:30:00Z", night)[0]?.key, "meal_reminder:breakfast:2027-11-07");
  });

  it("validates settings", () => {
    assert.equal(reminderSettingsProblem(weekdays), null);
    assert.equal(reminderSettingsProblem({}), null);
    assert.equal(reminderSettingsProblem({ lunch_reminder: null }), null);
    assert.equal(reminderSettingsProblem({ meal_reminder_days: ["monday"] }), REMINDER_ERRORS.days);
    assert.equal(reminderSettingsProblem({ meal_reminder_days: "mon" }), REMINDER_ERRORS.days);
    for (const time of ["24:00", "7:00", "12:60", 1200, "noon"]) {
      assert.equal(reminderSettingsProblem({ lunch_reminder: time }), REMINDER_ERRORS.time, String(time));
    }
    assert.equal(reminderSettingsProblem({ ...weekdays, lunch_reminder: "07:00" }), REMINDER_ERRORS.order);
    assert.equal(reminderSettingsProblem({ ...weekdays, dinner_reminder: "12:00" }), REMINDER_ERRORS.order);
    assert.equal(reminderFormProblem({ ...weekdays, meal_reminder_days: [] }), REMINDER_ERRORS.noDays);
    assert.equal(reminderFormProblem(NO_REMINDERS), null);
  });

  it("formats times for display", () => {
    assert.equal(formatReminderTime("00:05"), "12:05 AM");
    assert.equal(formatReminderTime("12:30"), "12:30 PM");
    assert.equal(formatReminderTime("18:00"), "6:00 PM");
    assert.equal(formatReminderTime(null), "");
  });
});

describe("showing notifications", () => {
  it("counts unread and labels times in this device's time", () => {
    assert.equal(unreadCount([{ read_at: null }, { read_at: "2027-04-26T19:00:00Z" }, { read_at: null }]), 2);
    const now = new Date(2027, 3, 26, 15, 0);
    assert.equal(notificationTime(new Date(2027, 3, 26, 12, 5).toISOString(), now), "Today, 12:05 PM");
    assert.equal(notificationTime(new Date(2027, 3, 25, 18, 0).toISOString(), now), "Yesterday, 6:00 PM");
    assert.equal(notificationTime(new Date(2027, 3, 20, 8, 0).toISOString(), now), "Apr 20, 2027, 8:00 AM");
    assert.equal(notificationTime("not a date", now), "");
    assert.equal(isValidTimeZone(deviceTimeZone()), true);
  });
});

describe("upcomingReminders (phone notifications)", () => {
  const weekdays: ReminderSettings = {
    meal_reminder_days: ["mon", "tue", "wed", "thu", "fri"],
    breakfast_reminder: "08:00",
    lunch_reminder: "12:00",
    dinner_reminder: "18:00",
  };
  const monday = (minute: number): LocalClock => ({ date: "2027-04-26", day: "mon", minute });
  const keys = (list: { key: string }[]) => list.map((r) => r.key);

  it("schedules each chosen slot on each chosen day for the next 7 days, at its local time", () => {
    const list = upcomingReminders(weekdays, monday(7 * 60));
    assert.equal(list.length, 15); // Mon-Fri x 3 (Sat and Sun not chosen)
    assert.deepEqual(list[0], { slot: "breakfast", date: "2027-04-26", minute: 8 * 60, key: "meal_reminder:breakfast:2027-04-26" });
    assert.equal(list.at(-1)?.key, "meal_reminder:dinner:2027-04-30");
    assert.ok(list.every((r) => !["2027-05-01", "2027-05-02"].includes(r.date)));
    assert.equal(new Set(keys(list)).size, list.length);
  });

  it("leaves out today's slots whose time has come", () => {
    const list = upcomingReminders(weekdays, monday(12 * 60));
    assert.deepEqual(keys(list).filter((k) => k.endsWith("2027-04-26")), ["meal_reminder:dinner:2027-04-26"]);
  });

  it("schedules today's later reminders whatever was logged (on time, not skipped)", () => {
    const list = upcomingReminders(weekdays, monday(10 * 60 + 45));
    assert.deepEqual(keys(list).filter((k) => k.endsWith("2027-04-26")), [
      "meal_reminder:lunch:2027-04-26",
      "meal_reminder:dinner:2027-04-26",
    ]);
  });

  it("schedules nothing when reminders are off", () => {
    assert.deepEqual(upcomingReminders(NO_REMINDERS, monday(0)), []);
    assert.deepEqual(upcomingReminders({ ...weekdays, meal_reminder_days: [] }, monday(0)), []);
  });

  it("reads the device's own local clock", () => {
    assert.deepEqual(deviceClock(new Date(2027, 3, 26, 12, 5)), { date: "2027-04-26", day: "mon", minute: 12 * 60 + 5 });
  });
});

describe("12-hour reminder times", () => {
  it("converts between 12-hour entry and stored 24-hour times", () => {
    assert.deepEqual(toTwelveHour("18:05"), { text: "6:05", period: "PM" });
    assert.deepEqual(toTwelveHour("00:30"), { text: "12:30", period: "AM" });
    assert.deepEqual(toTwelveHour("12:00"), { text: "12:00", period: "PM" });
    assert.deepEqual(toTwelveHour("07:15"), { text: "7:15", period: "AM" });
    assert.equal(toTwelveHour(null), null);
    assert.equal(fromTwelveHour("6:05", "PM"), "18:05");
    assert.equal(fromTwelveHour("06:05", "AM"), "06:05");
    assert.equal(fromTwelveHour("12:30", "AM"), "00:30");
    assert.equal(fromTwelveHour("12:30", "PM"), "12:30");
    for (const bad of ["", "6", "13:00", "0:30", "6:5", "6:60", "18:00", "6pm"]) {
      assert.equal(fromTwelveHour(bad, "PM"), null, bad);
    }
  });
});
