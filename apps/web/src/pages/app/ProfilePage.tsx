import { useEffect, useLayoutEffect, useState, type FormEvent } from "react";
import {
  budgetPeriodInput,
  budgetPeriodValues,
  changedGoals,
  changedMoney,
  chargedToday,
  localIsoDate,
  sameBudgetPeriod,
  validateBudgetPeriod,
  DIETARY_OPTIONS,
  displayName,
  EMPTY_PREFERENCES,
  errorMessage,
  GOAL_FIELDS,
  goalValues,
  HALAL_FRIENDLY_NOTE,
  moneyFields,
  NUTRITION_PRIORITIES as PRIORITIES,
  reminderFormProblem,
  validateGoalEdits,
  validateProfileMoney,
  type GoalFieldName,
  type Profile,
} from "@csc-3100-ama/shared";
import { useAuth } from "../../auth/AuthProvider";
import { BottomNav, type AppTab } from "../../components/BottomNav";
import { AvoidancePicker } from "../../components/AvoidancePicker";
import { BrandHeader } from "../../components/BrandHeader";
import { InitialsAvatar } from "../../components/InitialsAvatar";
import { BudgetPeriodFields, BudgetSuggestion } from "../../components/BudgetPeriodFields";
import { MealReminderSettings } from "../../components/MealReminderSettings";
import {
  fetchGoals,
  fetchMealLogs,
  fetchPreferences,
  fetchProfile,
  saveGoals,
  updatePreferences,
  updateProfile,
} from "../../lib/api";

const GOAL_LABELS: Record<GoalFieldName, [label: string, unit: string]> = {
  calories: ["Calories", "kcal"],
  protein: ["Protein", "g"],
  carbs: ["Carbs", "g"],
  fat: ["Fat", "g"],
};

export function ProfilePage({
  profile,
  onNavigate,
  onProfileChanged,
}: {
  profile: Profile;
  onNavigate: (tab: AppTab) => void;
  onProfileChanged: () => void;
}) {
  const { user, signOut } = useAuth();
  const [preferences, setPreferences] = useState(EMPTY_PREFERENCES);
  const [loadedMoney, setLoadedMoney] = useState(() => moneyFields(profile));
  const [balance, setBalance] = useState(loadedMoney.balance);
  const [target, setTarget] = useState(loadedMoney.target);
  // Nutrition targets: the same user_goals row onboarding saved.
  const [loadedGoals, setLoadedGoals] = useState(() => goalValues(null));
  const [goals, setGoals] = useState(loadedGoals);
  // The Dining Dollars period: the saved term id and the student's own dates.
  const [loadedPeriod, setLoadedPeriod] = useState(() => budgetPeriodValues(profile));
  const [period, setPeriod] = useState(loadedPeriod);
  const [periodErrorField, setPeriodErrorField] = useState<"term" | "start" | "end" | null>(null);
  // Dining Dollars charged today, added back so today's suggestion doesn't drop as meals are logged.
  const [spentToday, setSpentToday] = useState(0);
  const [loading, setLoading] = useState(true);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [logoutError, setLogoutError] = useState("");

  useEffect(() => {
    let active = true;
    // `profile` was read at sign-in; meals logged since then have changed the balance.
    void Promise.all([fetchPreferences(), fetchProfile(), fetchGoals()])
      .then(([savedPreferences, current, savedGoals]) => {
        if (!active) return;
        setPreferences({ ...EMPTY_PREFERENCES, ...savedPreferences });
        setPreferencesLoaded(true);
        const goalText = goalValues(savedGoals);
        setLoadedGoals(goalText);
        setGoals(goalText);
        if (current) {
          const money = moneyFields(current);
          setLoadedMoney(money);
          setBalance(money.balance);
          setTarget(money.target);
          const savedPeriod = budgetPeriodValues(current);
          setLoadedPeriod(savedPeriod);
          setPeriod(savedPeriod);
        }
      })
      .catch((err: unknown) => {
        if (active) setError(errorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    // Only for the suggestion; without it today's charges just aren't added back.
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    void fetchMealLogs(midnight.toISOString())
      .then((logs) => {
        if (active) setSpentToday(chargedToday(logs));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useLayoutEffect(() => {
    if (!preferencesLoaded) return;
    document.documentElement.dataset.theme = preferences.theme;
  }, [preferences.theme, preferencesLoaded]);

  const toggleChoice = (key: "nutrition_priorities" | "dietary_restrictions", value: string) => {
    setPreferences((current) => ({
      ...current,
      [key]: current[key].includes(value)
        ? current[key].filter((entry) => entry !== value)
        : [...current[key], value],
    }));
  };

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setError("");
    setNotice("");
    setPeriodErrorField(null);
    const moneyError = validateProfileMoney(balance, target, loadedMoney);
    if (moneyError) {
      setError(moneyError);
      return;
    }
    const goalError = validateGoalEdits(loadedGoals, goals);
    if (goalError) {
      setError(goalError.message);
      return;
    }
    const reminderIssue = reminderFormProblem(preferences);
    if (reminderIssue) {
      setError(reminderIssue);
      return;
    }
    const periodChanged = !sameBudgetPeriod(loadedPeriod, period);
    const periodIssue = periodChanged ? validateBudgetPeriod(period) : null;
    if (periodIssue) {
      setPeriodErrorField(periodIssue.field);
      setError(periodIssue.message);
      return;
    }
    const profileChanges = {
      ...changedMoney(loadedMoney, { balance, target }),
      ...(periodChanged ? budgetPeriodInput(period) : {}),
    };
    const goalChanges = changedGoals(loadedGoals, goals);
    setSaving(true);
    try {
      await Promise.all([
        Object.keys(profileChanges).length > 0 ? updateProfile(profileChanges) : null,
        Object.keys(goalChanges).length > 0 ? saveGoals(goalChanges) : null,
        updatePreferences(preferences),
      ]);
      setLoadedMoney({ balance, target });
      setLoadedGoals(goals);
      setLoadedPeriod(period);
      setNotice("Preferences saved.");
      onProfileChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleSignOut() {
    setLogoutError("");
    try {
      await signOut();
    } catch (err) {
      setLogoutError(errorMessage(err));
    }
  }

  const name = displayName(profile, user);

  return (
    <div className="page-shell page-shell--dashboard">
      <BrandHeader />
      <main className="app-content profile-content">
        <h1>Preferences</h1>
        <div className="profile-summary-card">
          <InitialsAvatar name={name} size="large" />
          <div>
            <strong>{name}</strong>
            <span>Dining Dollars Plan · active</span>
          </div>
        </div>

        {loading ? (
          <p className="field-helper success" role="status">Loading preferences…</p>
        ) : (
          <form className="profile-form" onSubmit={handleSave}>
            <BudgetPeriodFields
              values={period}
              onChange={setPeriod}
              today={localIsoDate(new Date())}
              variant="profile"
              invalidField={periodErrorField}
            />
            <div className="profile-metrics">
              <label>
                Balance
                <span className="currency-input">
                  $<input value={balance} inputMode="decimal" onChange={(event) => setBalance(event.target.value)} />
                </span>
              </label>
              <label>
                Daily Target
                <span className="currency-input">
                  $<input value={target} inputMode="decimal" onChange={(event) => setTarget(event.target.value)} />
                </span>
              </label>
            </div>
            <BudgetSuggestion
              values={period}
              balance={balance}
              target={target}
              onUseSuggestion={setTarget}
              today={localIsoDate(new Date())}
              spentToday={spentToday}
            />

            <fieldset className="choice-group">
              <legend>Nutrition targets</legend>
              <div className="profile-metrics">
                {GOAL_FIELDS.map((name) => (
                  <label key={name}>
                    {GOAL_LABELS[name][0]}
                    <span className="currency-input">
                      <input
                        value={goals[name]}
                        inputMode="numeric"
                        aria-label={`Daily ${GOAL_LABELS[name][0].toLowerCase()} target`}
                        onChange={(event) =>
                          setGoals((current) => ({ ...current, [name]: event.target.value }))
                        }
                      />
                      {GOAL_LABELS[name][1]}
                    </span>
                  </label>
                ))}
              </div>
              <p className="field-helper">Daily targets. Recommendations use them as soon as you save.</p>
            </fieldset>

            <fieldset className="choice-group">
              <legend>Your Goals &amp; Dietary</legend>
              <div className="choice-list">
                {PRIORITIES.map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={`choice-chip${preferences.nutrition_priorities.includes(value) ? " choice-chip--selected" : ""}`}
                    aria-pressed={preferences.nutrition_priorities.includes(value)}
                    onClick={() => toggleChoice("nutrition_priorities", value)}
                  >
                    {value}
                  </button>
                ))}
                {DIETARY_OPTIONS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={`choice-chip${preferences.dietary_restrictions.includes(value) ? " choice-chip--selected" : ""}`}
                    aria-pressed={preferences.dietary_restrictions.includes(value)}
                    onClick={() => toggleChoice("dietary_restrictions", value)}
                  >
                    {value}
                  </button>
                ))}
              </div>
              {preferences.dietary_restrictions.includes("Halal-friendly") && (
                <p className="field-helper">{HALAL_FRIENDLY_NOTE}</p>
              )}
            </fieldset>

            <AvoidancePicker
              allergens={preferences.allergens}
              excludedFoods={preferences.excluded_foods}
              onAllergensChange={(allergens) => setPreferences((current) => ({ ...current, allergens }))}
              onExcludedFoodsChange={(excluded_foods) =>
                setPreferences((current) => ({ ...current, excluded_foods }))
              }
            />

            <section className="profile-setting-section">
              <h2>Settings</h2>
              <label className="setting-card setting-switch">
                <span>
                  <strong>Budget alerts</strong>
                  <small>
                    Your daily target status on Home, and a warning in notifications if your
                    recent spending would use up your tracked balance before your period ends.
                    Estimates from what you log here, not your Cal Poly account.
                  </small>
                </span>
                <input
                  type="checkbox"
                  checked={preferences.budget_alerts_enabled}
                  onChange={(event) =>
                    setPreferences((current) => ({
                      ...current,
                      budget_alerts_enabled: event.target.checked,
                    }))
                  }
                />
              </label>
              <MealReminderSettings
                value={preferences}
                onChange={(reminders) => setPreferences((current) => ({ ...current, ...reminders }))}
              />
            </section>

            <section className="profile-setting-section">
              <h2>Appearance</h2>
              <div className="setting-card theme-setting">
                <strong>Theme</strong>
                <div className="theme-options">
                  {(["light", "dark"] as const).map((theme) => (
                    <button
                      key={theme}
                      type="button"
                      className={`theme-option${preferences.theme === theme ? " theme-option--active" : ""}`}
                      aria-pressed={preferences.theme === theme}
                      onClick={() => setPreferences((current) => ({ ...current, theme }))}
                    >
                      <img src={`/assets/figma/${theme === "light" ? "sun" : "moon"}.svg`} alt="" />
                      {theme === "light" ? "Light" : "Dark"}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <p className="profile-legal">
              <a href="#privacy">Privacy policy</a>
              <a href="#terms">Terms of use</a>
            </p>
            {error && <p className="field-helper error" role="alert">{error}</p>}
            {notice && <p className="field-helper success" role="status">{notice}</p>}
            {/* Without the saved preferences, saving would replace them (allergens included) with blanks. */}
            <button className="primary-button" type="submit" disabled={saving || !preferencesLoaded}>
              {saving ? "Saving…" : "Save preferences"}
            </button>
            {logoutError && <p className="field-helper error" role="alert">{logoutError}</p>}
            <button className="profile-logout" type="button" onClick={() => void handleSignOut()}>
              Log out
            </button>
          </form>
        )}
      </main>
      <BottomNav active="profile" onNavigate={onNavigate} />
    </div>
  );
}
