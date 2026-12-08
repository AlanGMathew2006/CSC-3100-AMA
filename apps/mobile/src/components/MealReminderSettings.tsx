import {
  DAY_KEYS,
  MEAL_SLOTS,
  MEAL_SLOT_LABELS,
  PHONE_REMINDERS_BLOCKED,
  PHONE_REMINDER_NOTE,
  fromTwelveHour,
  toTwelveHour,
  type DayKey,
  type DayPeriod,
  type MealSlot,
  type ReminderSettings,
} from "@csc-3100-ama/shared";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { radii, useStyles, type Palette } from "../theme";
import { ChoiceChip, ChoiceList } from "./Choice";
import { Text, TextInput } from "./Text";

const DAY_LABELS: Record<DayKey, string> = {
  sun: "Sun",
  mon: "Mon",
  tue: "Tue",
  wed: "Wed",
  thu: "Thu",
  fri: "Fri",
  sat: "Sat",
};

// Profile's meal reminder settings (MealReminderSettings on the web): an optional local time per
// meal, typed as h:mm with an AM/PM toggle (no time-picker dependency), and the days they apply.
// Times are saved as 24-hour "HH:MM"; a half-typed time is passed on as typed, so the form's
// check stops it from being saved. Saved with the
// rest of Profile; they come as phone notifications when allowed (lib/reminderNotifications.ts) and
// always show in the app's notification list. `blocked`: the student said no to notifications.
export function MealReminderSettings({
  value,
  onChange,
  blocked = false,
}: {
  value: ReminderSettings;
  onChange: (value: ReminderSettings) => void;
  blocked?: boolean;
}) {
  const styles = useStyles(makeStyles);
  // What's typed and the AM/PM choice per meal, starting from the saved times. A new time starts
  // at AM for breakfast and PM for lunch and dinner.
  const [drafts, setDrafts] = useState<Record<MealSlot, { text: string; period: DayPeriod }>>(() => ({
    breakfast: toTwelveHour(value.breakfast_reminder) ?? { text: "", period: "AM" },
    lunch: toTwelveHour(value.lunch_reminder) ?? { text: "", period: "PM" },
    dinner: toTwelveHour(value.dinner_reminder) ?? { text: "", period: "PM" },
  }));
  const setDraft = (slot: MealSlot, draft: { text: string; period: DayPeriod }) => {
    setDrafts((current) => ({ ...current, [slot]: draft }));
    const text = draft.text.trim();
    onChange({
      ...value,
      [`${slot}_reminder`]: text === "" ? null : (fromTwelveHour(text, draft.period) ?? `${text} ${draft.period}`),
    });
  };
  const toggleDay = (day: DayKey) =>
    onChange({
      ...value,
      meal_reminder_days: value.meal_reminder_days.includes(day)
        ? value.meal_reminder_days.filter((d) => d !== day)
        : DAY_KEYS.filter((d) => d === day || value.meal_reminder_days.includes(d)),
    });

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>
        Meal reminders
      </Text>
      <Text style={styles.note}>
        Type a time (like 12:30) and choose AM or PM for any meal you want a reminder to log. Leave it
        blank for none.
      </Text>
      <View style={styles.times}>
        {MEAL_SLOTS.map((slot) => (
          <View key={slot} style={styles.slot}>
            <Text style={styles.label}>{MEAL_SLOT_LABELS[slot]}</Text>
            <View style={styles.box}>
              <TextInput
                accessibilityLabel={`${MEAL_SLOT_LABELS[slot]} reminder time`}
                value={drafts[slot].text}
                onChangeText={(text) => setDraft(slot, { ...drafts[slot], text })}
                placeholder="h:mm"
                keyboardType="numbers-and-punctuation"
                maxLength={5}
                style={styles.input}
              />
            </View>
            <View style={styles.periods}>
              {(["AM", "PM"] as const).map((period) => {
                const selected = drafts[slot].period === period;
                return (
                  <Pressable
                    key={period}
                    accessibilityRole="button"
                    accessibilityLabel={`${MEAL_SLOT_LABELS[slot]} ${period}`}
                    accessibilityState={{ selected }}
                    onPress={() => setDraft(slot, { ...drafts[slot], period })}
                    style={[styles.period, selected && styles.periodSelected]}>
                    <Text style={[styles.periodText, selected && styles.periodTextSelected]}>{period}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
      </View>
      <ChoiceList>
        {DAY_KEYS.map((day) => (
          <ChoiceChip
            key={day}
            label={DAY_LABELS[day]}
            selected={value.meal_reminder_days.includes(day)}
            onPress={() => toggleDay(day)}
          />
        ))}
      </ChoiceList>
      <Text style={styles.note}>{PHONE_REMINDER_NOTE}</Text>
      {blocked ? <Text style={[styles.note, styles.blocked]}>{PHONE_REMINDERS_BLOCKED}</Text> : null}
    </View>
  );
}

const makeStyles = (p: Palette) =>
  StyleSheet.create({
    card: {
      gap: 10,
      padding: 12,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: radii.field,
      backgroundColor: p.surface,
    },
    title: { fontSize: 13, fontWeight: "700", color: p.mode === "dark" ? p.gold : p.heading },
    note: { fontSize: 10, lineHeight: 14, color: p.muted },
    blocked: { fontWeight: "700", color: p.error },
    times: { flexDirection: "row", gap: 8 },
    slot: { flex: 1, gap: 6 },
    label: { fontSize: 11, fontWeight: "700", color: p.text },
    box: {
      height: 42,
      justifyContent: "center",
      paddingHorizontal: 10,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: radii.field,
      backgroundColor: p.surface,
    },
    input: { fontSize: 14, fontWeight: "700", color: p.inputText },
    periods: { flexDirection: "row", gap: 4 },
    period: {
      flex: 1,
      minHeight: 30,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: p.chipBorder,
      borderRadius: radii.field,
      backgroundColor: p.chipBg,
    },
    periodSelected: { borderColor: p.selectedBorder, backgroundColor: p.selectedBg },
    periodText: { fontSize: 11, fontWeight: "700", color: p.chipText },
    periodTextSelected: { color: p.selectedText },
  });
