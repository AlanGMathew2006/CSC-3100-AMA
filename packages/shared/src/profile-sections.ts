import { allergenLabel } from "./allergens.js";
import type { ApiClient } from "./api-client.js";
import {
  budgetPeriodInput,
  budgetPeriodValues,
  sameBudgetPeriod,
  termLabel,
  validateBudgetPeriod,
  type BudgetPeriodField,
  type BudgetPeriodValues,
} from "./budget-period.js";
import { displayName, money, type UserLike } from "./dashboard.js";
import type { Goals, GoalsInput, ProfileInput, UserPreferences } from "./dashboard-types.js";
import type { Profile } from "./index.js";
import { listOr } from "./format.js";
import {
  MEAL_SLOTS,
  MEAL_SLOT_LABELS,
  formatReminderTime,
  reminderFormProblem,
  type NotificationAction,
} from "./notifications.js";
import {
  changedGoals,
  EMPTY_PREFERENCES,
  goalValues,
  toNumber,
  validateGoalEdits,
  validateProfileMoney,
  type GoalValues,
} from "./onboarding.js";
import { changedMoney, moneyFields, type MoneyFields } from "./profile-money.js";

// The Profile tab as a list of sections, each edited and saved on its own (web and mobile).

export const PROFILE_SECTIONS = [
  { id: "name", title: "Name" },
  { id: "dollars", title: "Dining Dollars" },
  { id: "nutrition", title: "Nutrition targets" },
  { id: "diet", title: "Goals & diet" },
  { id: "avoid", title: "Allergens & avoided foods" },
  { id: "locations", title: "Where you eat" },
  { id: "reminders", title: "Meal reminders" },
] as const;

export type ProfileSectionId = (typeof PROFILE_SECTIONS)[number]["id"];

// Notification buttons that open a Profile section ("Review budget settings" opens Dining Dollars).
export const NOTIFICATION_ACTION_SECTION: Partial<Record<NotificationAction, ProfileSectionId>> = {
  budget: "dollars",
};

export const profileSectionTitle = (id: ProfileSectionId) =>
  PROFILE_SECTIONS.find((section) => section.id === id)?.title ?? id;

// ---------- Display name ----------

export const MAX_DISPLAY_NAME_LENGTH = 60;
export const DISPLAY_NAME_ERRORS = {
  required: "Enter your name.",
  tooLong: `Keep your name to ${MAX_DISPLAY_NAME_LENGTH} characters or fewer.`,
  invalid: "Use letters, numbers, spaces and punctuation in your name.",
};

// The problem with a name, or null. Checked by the app before saving and by PATCH /api/profile.
export function displayNameProblem(value: unknown): string | null {
  if (typeof value !== "string" || value.trim() === "") return DISPLAY_NAME_ERRORS.required;
  const name = value.trim();
  if (Array.from(name).length > MAX_DISPLAY_NAME_LENGTH) return DISPLAY_NAME_ERRORS.tooLong;
  // Control characters (newlines, tabs, ...) would break the greeting and the list rows.
  if (/\p{Cc}/u.test(name)) return DISPLAY_NAME_ERRORS.invalid;
  return null;
}

// ---------- What each section edits ----------

// Everything the Profile sections show, as typed text where the student types it.
export interface ProfileValues {
  name: string;
  money: MoneyFields;
  period: BudgetPeriodValues;
  goals: GoalValues;
  preferences: UserPreferences;
}

// The loaded profile, goals and preferences as the sections' values. `name` is what the app shows
// (displayName: the saved name, else the sign-up name or email).
export function profileValues(
  name: string,
  profile: Profile,
  goals: Partial<Goals> | null | undefined,
  preferences: Partial<UserPreferences> | null | undefined,
): ProfileValues {
  return {
    name,
    money: moneyFields(profile),
    period: budgetPeriodValues(profile),
    goals: goalValues(goals),
    preferences: { ...EMPTY_PREFERENCES, ...preferences },
  };
}

// Loads the sections' values. `signedIn` is the profile read at sign-in: the server's current one
// replaces it (meals logged since then have changed the balance) unless there is none.
export async function loadProfileValues(
  client: Pick<ApiClient, "fetchPreferences" | "fetchProfile" | "fetchGoals">,
  signedIn: Profile,
  user: UserLike | null | undefined,
): Promise<ProfileValues> {
  const [preferences, current, goals] = await Promise.all([
    client.fetchPreferences(),
    client.fetchProfile(),
    client.fetchGoals(),
  ]);
  const profile = current ?? signedIn;
  return profileValues(displayName(profile, user), profile, goals, preferences);
}

// The preference fields each section owns. Saving a section sends only these, so it can't
// overwrite what another section (or another device) saved.
const SECTION_PREFERENCES = {
  diet: ["nutrition_priorities", "dietary_restrictions"],
  avoid: ["allergens", "excluded_foods"],
  locations: ["preferred_location_ids"],
  reminders: ["meal_reminder_days", "breakfast_reminder", "lunch_reminder", "dinner_reminder"],
} as const satisfies Partial<Record<ProfileSectionId, readonly (keyof UserPreferences)[]>>;

type PreferenceSection = keyof typeof SECTION_PREFERENCES;
const isPreferenceSection = (id: ProfileSectionId): id is PreferenceSection => id in SECTION_PREFERENCES;

export interface ProfileSectionRequest {
  profile?: ProfileInput;
  goals?: GoalsInput;
  preferences?: Partial<UserPreferences>;
}

export type ProfileSectionSave =
  | { ok: true; request: ProfileSectionRequest }
  | { ok: false; message: string; periodField?: BudgetPeriodField };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function changedPreferences(section: PreferenceSection, loaded: UserPreferences, edited: UserPreferences) {
  const keys = SECTION_PREFERENCES[section];
  return keys.some((key) => !same(loaded[key], edited[key]))
    ? Object.fromEntries(keys.map((key) => [key, edited[key]]))
    : null;
}

// What saving `section` sends: only that section's fields that changed (nothing when none did),
// or the first problem, using the same checks the single Profile form used.
export function profileSectionSave(
  section: ProfileSectionId,
  loaded: ProfileValues,
  edited: ProfileValues,
): ProfileSectionSave {
  if (section === "name") {
    const problem = displayNameProblem(edited.name);
    if (problem) return { ok: false, message: problem };
    const name = edited.name.trim();
    return { ok: true, request: name === loaded.name.trim() ? {} : { profile: { display_name: name } } };
  }
  if (section === "dollars") {
    const moneyProblem = validateProfileMoney(edited.money.balance, edited.money.target, loaded.money);
    if (moneyProblem) return { ok: false, message: moneyProblem };
    const periodChanged = !sameBudgetPeriod(loaded.period, edited.period);
    const periodProblem = periodChanged ? validateBudgetPeriod(edited.period) : null;
    if (periodProblem) return { ok: false, message: periodProblem.message, periodField: periodProblem.field };
    const profile = {
      ...changedMoney(loaded.money, edited.money),
      ...(periodChanged ? budgetPeriodInput(edited.period) : {}),
    };
    return { ok: true, request: Object.keys(profile).length ? { profile } : {} };
  }
  if (section === "nutrition") {
    const problem = validateGoalEdits(loaded.goals, edited.goals);
    if (problem) return { ok: false, message: problem.message };
    const goals = changedGoals(loaded.goals, edited.goals);
    return { ok: true, request: Object.keys(goals).length ? { goals } : {} };
  }
  if (section === "reminders") {
    const problem = reminderFormProblem(edited.preferences);
    if (problem) return { ok: false, message: problem };
  }
  const preferences = isPreferenceSection(section)
    ? changedPreferences(section, loaded.preferences, edited.preferences)
    : null;
  return { ok: true, request: preferences ? { preferences } : {} };
}

// Sends a section's request (only the endpoints it needs) and returns the values the server now
// has: the saved profile, goals or preferences replace what was loaded.
export async function sendProfileSection(
  request: ProfileSectionRequest,
  values: ProfileValues,
  client: Pick<ApiClient, "updateProfile" | "saveGoals" | "updatePreferences">,
): Promise<ProfileValues> {
  const [profile, goals, preferences] = await Promise.all([
    request.profile ? client.updateProfile(request.profile) : null,
    request.goals ? client.saveGoals(request.goals) : null,
    request.preferences ? client.updatePreferences(request.preferences) : null,
  ]);
  return {
    name: profile?.display_name ?? values.name,
    money: profile ? moneyFields(profile) : values.money,
    period: profile ? budgetPeriodValues(profile) : values.period,
    goals: goals ? goalValues(goals) : values.goals,
    preferences: preferences ? { ...values.preferences, ...preferences } : values.preferences,
  };
}

// True when the section has edits that haven't been saved (for "Discard changes?").
export function profileSectionChanged(section: ProfileSectionId, loaded: ProfileValues, edited: ProfileValues) {
  if (section === "name") return edited.name.trim() !== loaded.name.trim();
  if (section === "dollars") return !same(loaded.money, edited.money) || !sameBudgetPeriod(loaded.period, edited.period);
  if (section === "nutrition") return !same(loaded.goals, edited.goals);
  return changedPreferences(section, loaded.preferences, edited.preferences) !== null;
}

// ---------- The list ----------

// The Dining Dollars line on the summary card and its row: "$412.50 left, $25.00/day".
export function dollarsSummary(values: Pick<ProfileValues, "money">): string {
  const { balance, target } = values.money;
  const left = balance.trim() === "" ? "No balance set" : `${money(toNumber(balance))} left`;
  return target.trim() === "" ? `${left}, no daily target` : `${left}, ${money(toNumber(target))}/day`;
}

// The current value shown on each section's row.
export function profileSectionSummary(
  section: ProfileSectionId,
  values: ProfileValues,
  locations: { id: string; name: string }[],
): string {
  const { preferences } = values;
  switch (section) {
    case "name":
      return values.name;
    case "dollars": {
      const term = values.period.termId ? termLabel(values.period.termId) : "";
      return term ? `${term}, ${dollarsSummary(values)}` : dollarsSummary(values);
    }
    case "nutrition": {
      const { calories, protein } = values.goals;
      return calories || protein
        ? [calories && `${calories} cal`, protein && `${protein} g protein`].filter(Boolean).join(", ")
        : "Not set";
    }
    case "diet":
      return listOr([...preferences.nutrition_priorities, ...preferences.dietary_restrictions], "None chosen");
    case "avoid": {
      const foods = preferences.excluded_foods.length;
      return listOr(
        [
          ...preferences.allergens.map(allergenLabel),
          ...(foods ? [`${foods} food${foods === 1 ? "" : "s"}`] : []),
        ],
        "Nothing to avoid",
      );
    }
    case "locations":
      return listOr(
        preferences.preferred_location_ids.map((id) => locations.find((location) => location.id === id)?.name ?? id),
        "No preferred locations",
      );
    case "reminders": {
      const times = MEAL_SLOTS.filter((slot) => preferences[`${slot}_reminder`]).map(
        (slot) => `${MEAL_SLOT_LABELS[slot]} ${formatReminderTime(preferences[`${slot}_reminder`])}`,
      );
      const days = preferences.meal_reminder_days.length;
      return times.length && days ? `${times.join(", ")} on ${days} day${days === 1 ? "" : "s"}` : "Off";
    }
  }
}
