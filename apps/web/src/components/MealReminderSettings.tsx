import {
  DAY_KEYS,
  MEAL_SLOTS,
  MEAL_SLOT_LABELS,
  REMINDER_LIMIT_NOTE,
  type DayKey,
  type MealSlot,
  type ReminderSettings,
} from "@csc-3100-ama/shared";

const DAY_LABELS: Record<DayKey, string> = {
  sun: "Sun",
  mon: "Mon",
  tue: "Tue",
  wed: "Wed",
  thu: "Thu",
  fri: "Fri",
  sat: "Sat",
};

// Profile's meal reminder settings: an optional local time per meal and the days they apply.
// Saved with the rest of Profile; reminders show in the app's notifications while it's open.
export function MealReminderSettings({
  value,
  onChange,
}: {
  value: ReminderSettings;
  onChange: (value: ReminderSettings) => void;
}) {
  const setTime = (slot: MealSlot, time: string) => onChange({ ...value, [`${slot}_reminder`]: time || null });
  const toggleDay = (day: DayKey) =>
    onChange({
      ...value,
      meal_reminder_days: value.meal_reminder_days.includes(day)
        ? value.meal_reminder_days.filter((d) => d !== day)
        : DAY_KEYS.filter((d) => d === day || value.meal_reminder_days.includes(d)),
    });

  return (
    <fieldset className="setting-card meal-reminders">
      <legend>
        <strong>Meal reminders</strong>
      </legend>
      <small>Choose a time for any meal you want a reminder to log. Leave a time blank for none.</small>
      <div className="meal-reminder-times">
        {MEAL_SLOTS.map((slot) => (
          <label key={slot}>
            {MEAL_SLOT_LABELS[slot]}
            <span className="currency-input">
              <input
                type="time"
                value={value[`${slot}_reminder`] ?? ""}
                onChange={(event) => setTime(slot, event.target.value)}
              />
            </span>
          </label>
        ))}
      </div>
      <div className="meal-reminder-days" role="group" aria-label="Reminder days">
        {DAY_KEYS.map((day) => (
          <button
            key={day}
            type="button"
            className={`choice-chip${value.meal_reminder_days.includes(day) ? " choice-chip--selected" : ""}`}
            aria-pressed={value.meal_reminder_days.includes(day)}
            onClick={() => toggleDay(day)}
          >
            {DAY_LABELS[day]}
          </button>
        ))}
      </div>
      <small>{REMINDER_LIMIT_NOTE}</small>
    </fieldset>
  );
}
