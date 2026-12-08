import type { OnboardingInput } from "./index.js";
import type { Goals, GoalsInput, UserPreferences } from "./dashboard-types.js";
import type { MoneyFields } from "./profile-money.js";

// Onboarding and Profile form rules shared by the web and mobile apps.

export const NUTRITION_PRIORITIES = ["High protein", "Lower calorie", "Balanced", "Budget-friendly"];
export const DIETARY_OPTIONS = ["Vegetarian", "Vegan", "Halal-friendly", "Gluten-free", "No seafood"];

export const EMPTY_PREFERENCES: UserPreferences = {
  dietary_restrictions: [],
  allergens: [],
  cuisine_preferences: [],
  preferred_location_ids: [],
  excluded_foods: [],
  nutrition_priorities: [],
  budget_alerts_enabled: true,
  theme: "light",
  meal_reminder_days: [],
  breakfast_reminder: null,
  lunch_reminder: null,
  dinner_reminder: null,
};

export type OnboardingFieldName = "balance" | "target" | "calories" | "protein" | "carbs" | "fat";
export type OnboardingValues = Record<OnboardingFieldName, string>;

export const DEFAULT_ONBOARDING_VALUES: OnboardingValues = {
  balance: "",
  target: "",
  calories: "2000",
  protein: "100",
  carbs: "250",
  fat: "70",
};

export const ALLERGEN_SAVE_FAILED_MESSAGE =
  "Your plan was saved, but we couldn't save your allergens and avoided foods. Try again.";

export const toNumber = (value: string): number => Number(value.trim());

const isValid = (value: string): boolean => {
  const trimmed = value.trim();
  return trimmed !== "" && Number.isFinite(Number(trimmed)) && Number(trimmed) >= 0;
};

export function toggleValue(value: string, values: string[]): string[] {
  return values.includes(value)
    ? values.filter((current) => current !== value)
    : [...values, value];
}

// The first problem in the onboarding form, or null when it can be submitted.
export function validateOnboarding(
  values: OnboardingValues,
): { field: OnboardingFieldName; message: string } | null {
  const invalid = (Object.keys(values) as OnboardingFieldName[]).find(
    (name) => !isValid(values[name]),
  );
  if (invalid) return { field: invalid, message: "Enter a number of 0 or more in every field." };
  const fractionalGoal = (["calories", "protein", "carbs", "fat"] as const).find(
    (name) => !Number.isInteger(toNumber(values[name])),
  );
  if (fractionalGoal) {
    return { field: fractionalGoal, message: "Enter whole numbers for your nutrition goals." };
  }
  return null;
}

export function onboardingInput(
  values: OnboardingValues,
  choices: {
    nutritionPriorities: string[];
    dietaryRestrictions: string[];
    preferredLocations: string[];
  },
): OnboardingInput {
  return {
    dining_dollars_balance: toNumber(values.balance),
    daily_spending_target: toNumber(values.target),
    calories: toNumber(values.calories),
    protein_g: toNumber(values.protein),
    carbs_g: toNumber(values.carbs),
    fat_g: toNumber(values.fat),
    nutrition_priorities: choices.nutritionPriorities,
    dietary_restrictions: choices.dietaryRestrictions,
    preferred_location_ids: choices.preferredLocations,
  };
}

// The Profile page's money fields; returns the error to show, or null. Both stay as typed text.
// A blank field is invalid (it would otherwise be saved as $0). With `loaded`, only the fields the
// student changed are checked, so a profile that never had a daily target can still save.
export function validateProfileMoney(
  balance: string,
  target: string,
  loaded?: MoneyFields,
): string | null {
  const check = (value: string, before: string | undefined) =>
    value === before || isValid(value);
  if (!check(balance, loaded?.balance)) {
    return "Enter a valid non-negative Dining Dollars balance.";
  }
  if (!check(target, loaded?.target)) {
    return "Enter a valid non-negative daily target.";
  }
  return null;
}

// ---------- Nutrition targets on the Profile page ----------
// The same user_goals row onboarding saves (PUT /api/goals); the recommender reads it on every
// request, so a saved change is used by the next recommendation.

export const GOAL_FIELDS = ["calories", "protein", "carbs", "fat"] as const;
export type GoalFieldName = (typeof GOAL_FIELDS)[number];
export type GoalValues = Record<GoalFieldName, string>;

const GOAL_COLUMNS = {
  calories: "calories",
  protein: "protein_g",
  carbs: "carbs_g",
  fat: "fat_g",
} as const satisfies Record<GoalFieldName, keyof GoalsInput>;

// The saved goals as form text; a goal that was never set is an empty field.
export function goalValues(goals: Partial<Goals> | null | undefined): GoalValues {
  const text = (value: number | null | undefined) => (value == null ? "" : String(value));
  return {
    calories: text(goals?.calories),
    protein: text(goals?.protein_g),
    carbs: text(goals?.carbs_g),
    fat: text(goals?.fat_g),
  };
}

const changedGoalFields = (loaded: GoalValues, edited: GoalValues) =>
  GOAL_FIELDS.filter((name) => edited[name] !== loaded[name]);

// The first problem among the goals the student changed, or null. The rules match onboarding:
// whole numbers of 0 or more. A goal that was never set and is still blank is left alone.
export function validateGoalEdits(
  loaded: GoalValues,
  edited: GoalValues,
): { field: GoalFieldName; message: string } | null {
  const changed = changedGoalFields(loaded, edited);
  const invalid = changed.find((name) => !isValid(edited[name]));
  if (invalid) {
    return { field: invalid, message: "Enter a number of 0 or more for each nutrition target." };
  }
  const fractional = changed.find((name) => !Number.isInteger(toNumber(edited[name])));
  if (fractional) {
    return { field: fractional, message: "Enter whole numbers for your nutrition goals." };
  }
  return null;
}

// Only the goals the student changed, as numbers for PUT /api/goals ({} when nothing changed).
export function changedGoals(loaded: GoalValues, edited: GoalValues): GoalsInput {
  return Object.fromEntries(
    changedGoalFields(loaded, edited).map((name) => [GOAL_COLUMNS[name], toNumber(edited[name])]),
  );
}
