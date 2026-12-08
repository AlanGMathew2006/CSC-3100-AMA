import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  DIETARY_OPTIONS,
  errorMessage,
  GOAL_FIELDS,
  HALAL_FRIENDLY_NOTE,
  localIsoDate,
  NUTRITION_PRIORITIES as PRIORITIES,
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
import { AvoidancePicker } from "../../components/AvoidancePicker";
import { BudgetPeriodFields, BudgetSuggestion } from "../../components/BudgetPeriodFields";
import { Field, FormMessage } from "../../components/FormFields";
import { MealReminderSettings } from "../../components/MealReminderSettings";
import { saveGoals, updatePreferences, updateProfile } from "../../lib/api";

const GOAL_LABELS: Record<GoalFieldName, [label: string, unit: string]> = {
  calories: ["Calories", "kcal"],
  protein: ["Protein", "g"],
  carbs: ["Carbs", "g"],
  fat: ["Fat", "g"],
};

type ChoiceKey = "nutrition_priorities" | "dietary_restrictions" | "preferred_location_ids";

// One Profile section on its own screen: its fields, Back, and a Save that sends only this
// section's changes (profileSectionSave). Leaving with unsaved edits asks first.
export function ProfileSectionPage({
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
  onSaved: (values: ProfileValues) => void;
}) {
  const [edited, setEdited] = useState(values);
  const [error, setError] = useState("");
  const [periodErrorField, setPeriodErrorField] = useState<BudgetPeriodField | null>(null);
  const [saving, setSaving] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  const title = profileSectionTitle(section);
  const changed = profileSectionChanged(section, values, edited);

  useEffect(() => headingRef.current?.focus(), []);

  const setPreferences = (changes: Partial<UserPreferences>) =>
    setEdited((current) => ({ ...current, preferences: { ...current.preferences, ...changes } }));
  const toggle = (key: ChoiceKey, value: string) =>
    setPreferences({ [key]: toggleValue(value, edited.preferences[key]) });

  function leave() {
    if (changed && !window.confirm(`Discard your changes to ${title}?`)) return;
    onBack();
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setError("");
    setPeriodErrorField(null);
    const result = profileSectionSave(section, values, edited);
    if (!result.ok) {
      setError(result.message);
      setPeriodErrorField(result.periodField ?? null);
      return;
    }
    setSaving(true);
    try {
      onSaved(await sendProfileSection(result.request, values, { updateProfile, saveGoals, updatePreferences }));
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  const chip = (key: ChoiceKey, value: string, label = value) => {
    const selected = edited.preferences[key].includes(value);
    return (
      <button
        key={value}
        type="button"
        className={`choice-chip${selected ? " choice-chip--selected" : ""}`}
        aria-pressed={selected}
        onClick={() => toggle(key, value)}
      >
        {label}
      </button>
    );
  };

  return (
    <form className="profile-form" onSubmit={handleSave} noValidate>
      <div className="profile-section-heading">
        <button type="button" className="back-button" aria-label="Back to Profile" onClick={leave}>
          <img src="/assets/figma/back.svg" alt="" />
        </button>
        <h1 id={headingId} ref={headingRef} tabIndex={-1}>
          {title}
        </h1>
      </div>

      {section === "name" && (
        <Field
          label="Name"
          value={edited.name}
          autoComplete="name"
          onChange={(name) => setEdited((current) => ({ ...current, name }))}
          invalid={Boolean(error)}
        />
      )}

      {section === "dollars" && (
        <>
          <BudgetPeriodFields
            values={edited.period}
            onChange={(period) => setEdited((current) => ({ ...current, period }))}
            today={localIsoDate(new Date())}
            variant="profile"
            invalidField={periodErrorField}
          />
          <div className="profile-metrics">
            <label>
              Balance
              <span className="currency-input">
                $<input
                  value={edited.money.balance}
                  inputMode="decimal"
                  onChange={(event) =>
                    setEdited((current) => ({ ...current, money: { ...current.money, balance: event.target.value } }))
                  }
                />
              </span>
            </label>
            <label>
              Daily Target
              <span className="currency-input">
                $<input
                  value={edited.money.target}
                  inputMode="decimal"
                  onChange={(event) =>
                    setEdited((current) => ({ ...current, money: { ...current.money, target: event.target.value } }))
                  }
                />
              </span>
            </label>
          </div>
          <BudgetSuggestion
            values={edited.period}
            balance={edited.money.balance}
            target={edited.money.target}
            onUseSuggestion={(target) => setEdited((current) => ({ ...current, money: { ...current.money, target } }))}
            today={localIsoDate(new Date())}
            spentToday={spentToday}
          />
        </>
      )}

      {section === "nutrition" && (
        <div className="choice-group">
          <div className="profile-metrics">
            {GOAL_FIELDS.map((name) => (
              <label key={name}>
                {GOAL_LABELS[name][0]}
                <span className="currency-input">
                  <input
                    value={edited.goals[name]}
                    inputMode="numeric"
                    aria-label={`Daily ${GOAL_LABELS[name][0].toLowerCase()} target`}
                    onChange={(event) =>
                      setEdited((current) => ({ ...current, goals: { ...current.goals, [name]: event.target.value } }))
                    }
                  />
                  {GOAL_LABELS[name][1]}
                </span>
              </label>
            ))}
          </div>
          <p className="field-helper">Daily targets. Recommendations use them as soon as you save.</p>
        </div>
      )}

      {section === "diet" && (
        <div className="choice-group" role="group" aria-labelledby={headingId}>
          <div className="choice-list">
            {PRIORITIES.map((value) => chip("nutrition_priorities", value))}
            {DIETARY_OPTIONS.map((value) => chip("dietary_restrictions", value))}
          </div>
          {edited.preferences.dietary_restrictions.includes("Halal-friendly") && (
            <p className="field-helper">{HALAL_FRIENDLY_NOTE}</p>
          )}
        </div>
      )}

      {section === "avoid" && (
        <AvoidancePicker
          allergens={edited.preferences.allergens}
          excludedFoods={edited.preferences.excluded_foods}
          onAllergensChange={(allergens) => setPreferences({ allergens })}
          onExcludedFoodsChange={(excluded_foods) => setPreferences({ excluded_foods })}
        />
      )}

      {section === "locations" &&
        (locationError ? (
          <p className="field-helper error" role="alert">
            {locationError}{" "}
            <button type="button" className="link-button" onClick={onRetryLocations}>
              Retry
            </button>
          </p>
        ) : locations.length === 0 ? (
          <p className="field-helper success">No dining locations are available yet.</p>
        ) : (
          <div className="choice-list" role="group" aria-labelledby={headingId}>
            {locations.map((location) => chip("preferred_location_ids", location.id, location.name))}
          </div>
        ))}

      {section === "reminders" && (
        <MealReminderSettings value={edited.preferences} onChange={(reminders) => setPreferences(reminders)} />
      )}

      <FormMessage error={error} />
      <button className="primary-button" type="submit" disabled={saving || !changed}>
        {saving ? "Saving…" : "Save"}
      </button>
    </form>
  );
}
