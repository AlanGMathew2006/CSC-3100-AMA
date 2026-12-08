import {
  DIETARY_OPTIONS,
  errorMessage,
  GOAL_FIELDS,
  HALAL_FRIENDLY_NOTE,
  localIsoDate,
  NUTRITION_PRIORITIES,
  PHONE_REMINDERS_BLOCKED,
  profileSectionChanged,
  profileSectionSave,
  profileSectionTitle,
  sendProfileSection,
  toggleValue,
  type BudgetPeriodField,
  type DiningLocation,
  type GoalFieldName,
  type ProfileSectionId,
  type ProfileValues,
  type UserPreferences,
} from "@csc-3100-ama/shared";
import { useCallback, useEffect, useState } from "react";
import { AccessibilityInfo, Alert, BackHandler, StyleSheet, View } from "react-native";
import { AvoidancePicker } from "../components/AvoidancePicker";
import { BackHeader } from "../components/BackHeader";
import { BudgetPeriodFields, BudgetSuggestion } from "../components/BudgetPeriodFields";
import { ChoiceChip, ChoiceList } from "../components/Choice";
import { Field, Helper, LinkText, PrimaryButton } from "../components/FormFields";
import { MealReminderSettings } from "../components/MealReminderSettings";
import { Page } from "../components/Page";
import { tabContent } from "../components/PageTitle";
import { Text, TextInput } from "../components/Text";
import { api } from "../lib/api";
import {
  reminderPermission,
  requestReminderPermission,
  syncReminderNotifications,
  type ReminderPermission,
} from "../lib/reminderNotifications";
import { radii, useStyles, type Palette } from "../theme";

const GOAL_LABELS: Record<GoalFieldName, [label: string, unit: string]> = {
  calories: ["Calories", "kcal"],
  protein: ["Protein", "g"],
  carbs: ["Carbs", "g"],
  fat: ["Fat", "g"],
};

type ChoiceKey = "nutrition_priorities" | "dietary_restrictions" | "preferred_location_ids";

const wantsReminders = (preferences: UserPreferences) =>
  preferences.meal_reminder_days.length > 0 &&
  [preferences.breakfast_reminder, preferences.lunch_reminder, preferences.dinner_reminder].some(Boolean);

// One Profile section (ProfileSectionPage on the web): its fields, Back, and a Save that sends
// only this section's changes. Leaving with unsaved edits (Back or Android's back) asks first.
export function ProfileSectionScreen({
  section,
  values,
  locations,
  locationError,
  onRetryLocations,
  spentToday,
  onBack,
  onSaved,
}: {
  section: ProfileSectionId;
  values: ProfileValues;
  locations: DiningLocation[];
  locationError: string;
  onRetryLocations: () => void;
  spentToday: number;
  onBack: () => void;
  // `message` is the confirmation to show once back on the list.
  onSaved: (values: ProfileValues, message: string) => void;
}) {
  const styles = useStyles(makeStyles);
  // What the edits are compared with. Profile reloads when its tab comes back into view (a meal
  // logged on Home changes the balance): with no edits the section shows the reload; with edits it
  // keeps comparing with what it opened with, so an untouched field isn't sent back over the
  // server's newer value.
  const [opened, setOpened] = useState(values);
  const [edited, setEdited] = useState(values);
  const [shownValues, setShownValues] = useState(values);
  const [error, setError] = useState("");
  const [periodErrorField, setPeriodErrorField] = useState<BudgetPeriodField | null>(null);
  const [saving, setSaving] = useState(false);
  const [permission, setPermission] = useState<ReminderPermission>("undetermined");
  const title = profileSectionTitle(section);
  const changed = profileSectionChanged(section, opened, edited);

  if (values !== shownValues) {
    setShownValues(values);
    if (!changed) {
      setOpened(values);
      setEdited(values);
    }
  }

  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(title);
  }, [title]);

  useEffect(() => {
    if (section !== "reminders") return;
    let active = true;
    void reminderPermission().then((status) => {
      if (active) setPermission(status);
    });
    return () => {
      active = false;
    };
  }, [section]);

  const leave = useCallback(() => {
    if (!changed) {
      onBack();
      return;
    }
    Alert.alert(`Discard your changes to ${title}?`, undefined, [
      { text: "Keep editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: onBack },
    ]);
  }, [changed, onBack, title]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      leave();
      return true;
    });
    return () => subscription.remove();
  }, [leave]);

  const setPreferences = (changes: Partial<UserPreferences>) =>
    setEdited((current) => ({ ...current, preferences: { ...current.preferences, ...changes } }));
  const setMoney = (changes: Partial<ProfileValues["money"]>) =>
    setEdited((current) => ({ ...current, money: { ...current.money, ...changes } }));

  async function handleSave() {
    if (saving) return;
    setError("");
    setPeriodErrorField(null);
    const result = profileSectionSave(section, opened, edited);
    if (!result.ok) {
      setError(result.message);
      setPeriodErrorField(result.periodField ?? null);
      return;
    }
    setSaving(true);
    let saved: ProfileValues;
    try {
      // Onto the latest values, which may have reloaded since the section opened.
      saved = await sendProfileSection(result.request, values, api);
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
      return;
    }
    let message = `${title} saved.`;
    if (section === "reminders") {
      // Phone reminders: ask for notifications only once a reminder is set, then reschedule (which
      // also clears them when reminders were turned off).
      if (wantsReminders(saved.preferences)) {
        const status = await requestReminderPermission();
        if (status === "granted") message = `${title} saved. They're scheduled on this phone.`;
        // The section's note says this too, but the list (where saving returns) doesn't show it.
        if (status === "denied") message = `${title} saved. ${PHONE_REMINDERS_BLOCKED}`;
      }
      void syncReminderNotifications();
    }
    onSaved(saved, message);
  }

  const chip = (key: ChoiceKey, value: string, label = value) => (
    <ChoiceChip
      key={value}
      label={label}
      selected={edited.preferences[key].includes(value)}
      onPress={() => setPreferences({ [key]: toggleValue(value, edited.preferences[key]) })}
    />
  );

  const currency = (label: string, value: string, onChange: (value: string) => void) => (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <View style={styles.currency}>
        <Text style={styles.currencySign}>$</Text>
        <TextInput
          accessibilityLabel={label}
          value={value}
          onChangeText={onChange}
          keyboardType="decimal-pad"
          style={styles.currencyInput}
        />
      </View>
    </View>
  );

  return (
    <Page tabs contentStyle={tabContent}>
      <BackHeader title={title} label="Back to Profile" onBack={leave} />

      {section === "name" && (
        <Field
          label="Name"
          value={edited.name}
          onChangeText={(name) => setEdited((current) => ({ ...current, name }))}
          autoComplete="name"
          invalid={Boolean(error)}
        />
      )}

      {section === "dollars" && (
        <>
          <BudgetPeriodFields
            variant="profile"
            values={edited.period}
            onChange={(period) => setEdited((current) => ({ ...current, period }))}
            today={localIsoDate(new Date())}
            invalidField={periodErrorField}
          />
          <View style={styles.metrics}>
            {currency("Balance", edited.money.balance, (balance) => setMoney({ balance }))}
            {currency("Daily Target", edited.money.target, (target) => setMoney({ target }))}
          </View>
          <BudgetSuggestion
            values={edited.period}
            balance={edited.money.balance}
            target={edited.money.target}
            onUseSuggestion={(target) => setMoney({ target })}
            today={localIsoDate(new Date())}
            spentToday={spentToday}
          />
        </>
      )}

      {section === "nutrition" && (
        <>
          <View style={styles.goalGrid}>
            {GOAL_FIELDS.map((name) => (
              <View key={name} style={styles.goalMetric}>
                <Text style={styles.metricLabel}>{GOAL_LABELS[name][0]}</Text>
                <View style={styles.currency}>
                  <TextInput
                    accessibilityLabel={`Daily ${GOAL_LABELS[name][0].toLowerCase()} target`}
                    value={edited.goals[name]}
                    onChangeText={(value) =>
                      setEdited((current) => ({ ...current, goals: { ...current.goals, [name]: value } }))
                    }
                    keyboardType="number-pad"
                    style={styles.currencyInput}
                  />
                  <Text style={styles.currencySign}>{GOAL_LABELS[name][1]}</Text>
                </View>
              </View>
            ))}
          </View>
          <Helper tone="muted">Daily targets. Recommendations use them as soon as you save.</Helper>
        </>
      )}

      {section === "diet" && (
        <>
          <ChoiceList>
            {NUTRITION_PRIORITIES.map((value) => chip("nutrition_priorities", value))}
            {DIETARY_OPTIONS.map((value) => chip("dietary_restrictions", value))}
          </ChoiceList>
          {edited.preferences.dietary_restrictions.includes("Halal-friendly") && <Helper>{HALAL_FRIENDLY_NOTE}</Helper>}
        </>
      )}

      {section === "avoid" && (
        <AvoidancePicker
          inputHeight={52}
          allergens={edited.preferences.allergens}
          excludedFoods={edited.preferences.excluded_foods}
          onAllergensChange={(allergens) => setPreferences({ allergens })}
          onExcludedFoodsChange={(excluded_foods) => setPreferences({ excluded_foods })}
        />
      )}

      {section === "locations" &&
        (locationError ? (
          <Helper tone="error">
            {locationError} <LinkText label="Retry" onPress={onRetryLocations} />
          </Helper>
        ) : locations.length === 0 ? (
          <Helper tone="muted">No dining locations are available yet.</Helper>
        ) : (
          <ChoiceList>
            {locations.map((location) => chip("preferred_location_ids", location.id, location.name))}
          </ChoiceList>
        ))}

      {section === "reminders" && (
        <MealReminderSettings
          value={edited.preferences}
          onChange={(reminders) => setPreferences(reminders)}
          blocked={permission === "denied"}
        />
      )}

      {error ? <Helper tone="error">{error}</Helper> : null}
      <PrimaryButton
        label={saving ? "Saving…" : "Save"}
        onPress={() => void handleSave()}
        disabled={saving || !changed}
      />
    </Page>
  );
}

const makeStyles = (p: Palette) =>
  StyleSheet.create({
    metrics: { flexDirection: "row", gap: 10 },
    metric: { flex: 1, gap: 6 },
    metricLabel: { fontSize: 11, fontWeight: "700", color: p.text },
    goalGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
    goalMetric: { flexGrow: 1, flexBasis: "45%", gap: 6 },
    currency: {
      height: 42,
      flexDirection: "row",
      alignItems: "center",
      gap: 7,
      paddingHorizontal: 10,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: radii.field,
      backgroundColor: p.surface,
    },
    currencySign: { fontSize: 14, color: p.muted },
    currencyInput: { flex: 1, minWidth: 0, fontSize: 14, fontWeight: "700", color: p.inputText },
  });
