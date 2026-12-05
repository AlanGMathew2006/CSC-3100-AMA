import {
  ALLERGENS,
  normalizeAllergen,
  type OnboardingInput,
} from "@csc-3100-ama/shared";
import { ApiError } from "./api-errors.js";
import type {
  GoalsInput,
  MealLogInput,
  PreferencesInput,
  ProfileInput,
} from "./user-service.js";

// Hand-written checks for every route's params, query and body. Each throws a 400 ApiError.
// Parsers return only the fields they know, so anything else a client sends (such as another
// user's id) never reaches the database.

export const LIMITS = {
  money: 100_000, // balance and daily spending target
  price: 1_000, // one meal log
  calories: 20_000,
  grams: 2_000,
  displayName: 80,
  mealName: 500, // a logged combo or recommendation lists its items
  locationName: 200,
  listValue: 100,
} as const;

// Dietary restriction labels offered by the apps, compared the way shared/dietary.ts does.
export const DIETARY_RESTRICTIONS = [
  "Vegetarian",
  "Vegan",
  "Halal-friendly",
  "Gluten-free",
  "No seafood",
] as const;

const key = (value: string) => value.trim().toLowerCase().replace(/[\s-]+/g, "_");
const DIETARY_KEYS = new Set<string>(DIETARY_RESTRICTIONS.map(key));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_TIME =
  /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:Z|[+-](\d{2}):?(\d{2})))?$/;

type Fields = Record<string, unknown>;

const fail = (message: string): never => {
  throw new ApiError("invalid_request", message);
};

// ---------- Single values ----------

export function objectBody(body: unknown): Fields {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return fail("Request body must be a JSON object");
  }
  return body as Fields;
}

export function uuid(value: unknown, name: string): string {
  return typeof value === "string" && UUID.test(value)
    ? value
    : fail(`${name} must be a valid id (UUID)`);
}

interface NumberRule {
  max: number;
  integer?: boolean;
  positive?: boolean; // greater than 0 rather than 0 or more
}

export function number(value: unknown, name: string, rule: NumberRule): number {
  const { max, integer = false, positive = false } = rule;
  const valid =
    typeof value === "number" &&
    Number.isFinite(value) &&
    (positive ? value > 0 : value >= 0) &&
    value <= max &&
    (!integer || Number.isInteger(value));
  if (valid) return value;
  const kind = integer ? "a whole number" : "a number";
  const range = positive ? `greater than 0 and at most ${max}` : `from 0 to ${max}`;
  return fail(`${name} must be ${kind} ${range}`);
}

export function text(value: unknown, name: string, maxLength: number): string {
  if (typeof value !== "string" || !value.trim()) {
    return fail(`${name} must be a non-empty string`);
  }
  return value.length <= maxLength
    ? value
    : fail(`${name} must be at most ${maxLength} characters`);
}

export function boolean(value: unknown, name: string): boolean {
  return typeof value === "boolean" ? value : fail(`${name} must be true or false`);
}

export function oneOf<T extends string>(
  value: unknown,
  name: string,
  allowed: readonly T[],
): T {
  return (allowed as readonly unknown[]).includes(value)
    ? (value as T)
    : fail(`${name} must be one of: ${allowed.join(", ")}`);
}

// YYYY-MM-DD, or a date-time with its zone (as toISOString() sends). Rejects dates that don't exist,
// such as Feb 30.
export function dateTime(value: unknown, name: string): string {
  const match = typeof value === "string" ? DATE_TIME.exec(value) : null;
  if (match) {
    const [year = 0, month = 0, day = 0, hour = 0, minute = 0, second = 0, zh = 0, zm = 0] =
      match.slice(1).map((part) => Number(part ?? 0));
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    if (
      year >= 1900 &&
      month >= 1 &&
      month <= 12 &&
      day >= 1 &&
      day <= daysInMonth &&
      hour <= 23 &&
      minute <= 59 &&
      second <= 59 &&
      zh <= 14 &&
      zm <= 59
    ) {
      return value as string;
    }
  }
  return fail(`${name} must be an ISO 8601 date or date-time`);
}

export function date(value: unknown, name: string): string {
  return typeof value === "string" && value.length === 10
    ? dateTime(value, name)
    : fail(`${name} must be a date (YYYY-MM-DD)`);
}

function list(
  value: unknown,
  name: string,
  maxItems: number,
  item: (value: unknown, name: string) => string,
): string[] {
  if (!Array.isArray(value)) return fail(`${name} must be an array of strings`);
  if (value.length > maxItems) return fail(`${name} must have at most ${maxItems} entries`);
  return value.map((entry, index) => item(entry, `${name}[${index}]`));
}

const listText = (value: unknown, name: string) => text(value, name, LIMITS.listValue);

const allergen = (value: unknown, name: string): string => {
  const entry = listText(value, name);
  // An allergen we don't track would filter nothing, so it is refused rather than stored.
  return normalizeAllergen(entry)
    ? entry
    : fail(`${name} must be a known allergen: ${ALLERGENS.join(", ")}`);
};

const dietaryRestriction = (value: unknown, name: string): string => {
  const entry = listText(value, name);
  return DIETARY_KEYS.has(key(entry))
    ? entry
    : fail(`${name} must be one of: ${DIETARY_RESTRICTIONS.join(", ")}`);
};

const dietaryList = (value: unknown, name: string) =>
  list(value, name, 20, dietaryRestriction);
const priorityList = (value: unknown, name: string) => list(value, name, 20, listText);
const locationIdList = (value: unknown, name: string) => list(value, name, 100, uuid);

// ---------- Bodies ----------

type Rules<T> = { [K in keyof T]-?: (value: unknown, name: string) => T[K] };

// Runs each rule on the fields that are present.
function optionalFields<T>(source: Fields, rules: Rules<T>): Partial<T> {
  const result: Fields = {};
  for (const [name, rule] of Object.entries(rules)) {
    const value = source[name];
    if (value !== undefined) {
      result[name] = (rule as (value: unknown, name: string) => unknown)(value, name);
    }
  }
  return result as Partial<T>;
}

function atLeastOne<T extends object>(result: T, rules: object): T {
  return Object.keys(result).length > 0
    ? result
    : fail(`Provide at least one of: ${Object.keys(rules).join(", ")}`);
}

// For columns that may be cleared with null.
const nullable =
  <T>(rule: (value: unknown, name: string) => T) =>
  (value: unknown, name: string): T | null =>
    value === null ? null : rule(value, name);

const money = (value: unknown, name: string) => number(value, name, { max: LIMITS.money });
const calorieGoal = (value: unknown, name: string) =>
  number(value, name, { max: LIMITS.calories, integer: true });
const gramGoal = (value: unknown, name: string) =>
  number(value, name, { max: LIMITS.grams, integer: true });
const grams = (value: unknown, name: string) => number(value, name, { max: LIMITS.grams });

const PROFILE_RULES: Rules<Required<ProfileInput>> = {
  display_name: nullable((value, name) => text(value, name, LIMITS.displayName)),
  dining_dollars_balance: money,
  daily_spending_target: nullable(money),
  onboarding_completed: boolean,
};

export function parseProfileUpdate(body: unknown): ProfileInput {
  return atLeastOne(
    optionalFields<Required<ProfileInput>>(objectBody(body), PROFILE_RULES),
    PROFILE_RULES,
  );
}

const GOAL_RULES: Rules<Required<GoalsInput>> = {
  calories: nullable(calorieGoal),
  protein_g: nullable(gramGoal),
  carbs_g: nullable(gramGoal),
  fat_g: nullable(gramGoal),
  fiber_g: nullable(gramGoal),
};

export function parseGoals(body: unknown): GoalsInput {
  return atLeastOne(
    optionalFields<Required<GoalsInput>>(objectBody(body), GOAL_RULES),
    GOAL_RULES,
  );
}

const PREFERENCE_RULES: Rules<Required<PreferencesInput>> = {
  dietary_restrictions: dietaryList,
  allergens: (value, name) => list(value, name, 30, allergen),
  cuisine_preferences: (value, name) => list(value, name, 50, listText),
  preferred_location_ids: locationIdList,
  excluded_foods: (value, name) => list(value, name, 100, listText),
  nutrition_priorities: priorityList,
  budget_alerts_enabled: boolean,
  theme: (value, name) => oneOf(value, name, ["light", "dark"] as const),
};

export function parsePreferences(body: unknown): PreferencesInput {
  return atLeastOne(
    optionalFields<Required<PreferencesInput>>(objectBody(body), PREFERENCE_RULES),
    PREFERENCE_RULES,
  );
}

export function parseOnboarding(body: unknown): OnboardingInput {
  const fields = objectBody(body);
  const required = (name: string, rule: (value: unknown, name: string) => number) =>
    fields[name] === undefined || fields[name] === null
      ? fail(`${name} is required`)
      : rule(fields[name], name);
  return {
    dining_dollars_balance: required("dining_dollars_balance", money),
    daily_spending_target: required("daily_spending_target", money),
    calories: required("calories", calorieGoal),
    protein_g: required("protein_g", gramGoal),
    carbs_g: required("carbs_g", gramGoal),
    fat_g: required("fat_g", gramGoal),
    ...optionalFields<{
      nutrition_priorities: string[];
      dietary_restrictions: string[];
      preferred_location_ids: string[];
    }>(fields, {
      nutrition_priorities: priorityList,
      dietary_restrictions: dietaryList,
      preferred_location_ids: locationIdList,
    }),
  };
}

export function parseMealLog(body: unknown): MealLogInput {
  // Every optional field may be left out or sent as null; both mean "unknown".
  const fields = Object.fromEntries(
    Object.entries(objectBody(body)).filter(([, value]) => value !== null),
  );
  if (fields.name === undefined) fail("name is required");
  // meal_logs.calories is a whole-number column; half servings can add up to a .5.
  const calories = (value: unknown, name: string) =>
    Math.round(number(value, name, { max: LIMITS.calories }));
  return {
    name: text(fields.name, "name", LIMITS.mealName),
    ...optionalFields<Required<Omit<MealLogInput, "name">>>(fields, {
      meal_id: uuid,
      location_id: uuid,
      location_name: (value, name) => text(value, name, LIMITS.locationName),
      price: (value, name) => number(value, name, { max: LIMITS.price, positive: true }),
      calories,
      protein_g: grams,
      carbs_g: grams,
      fat_g: grams,
      fiber_g: grams,
      eaten_at: dateTime,
    }),
  };
}

// ---------- Query strings ----------

// A query parameter given once; repeating it (?a=1&a=2) is refused.
function queryParam<T>(
  query: Fields,
  name: string,
  rule: (value: string, name: string) => T,
): T | undefined {
  const value = query[name];
  if (value === undefined) return undefined;
  return typeof value === "string" ? rule(value, name) : fail(`${name} must be given once`);
}

const wholeNumber = (min: number, max: number) => (value: string, name: string) => {
  const parsed = /^\d+$/.test(value) ? Number(value) : NaN;
  return parsed >= min && parsed <= max
    ? parsed
    : fail(`${name} must be a whole number from ${min} to ${max}`);
};

// An empty ?location_id= means no location filter.
const optionalId = (value: string, name: string) =>
  value === "" ? undefined : uuid(value, name);

export function parseMenuQuery(query: Fields) {
  const openNow = queryParam(query, "open_now", (value, name) =>
    oneOf(value, name, ["true", "false"] as const),
  );
  return { openNow: openNow === "true" };
}

export function parseRecommendationQuery(query: Fields) {
  return {
    limit: queryParam(query, "limit", wholeNumber(1, 10)),
    mealsRemaining: queryParam(query, "meals_remaining", wholeNumber(1, 6)),
    locationId: queryParam(query, "location_id", optionalId),
  };
}

export function parseOfferingsQuery(query: Fields) {
  return {
    locationId: queryParam(query, "location_id", optionalId),
    serviceDate: queryParam(query, "service_date", date),
  };
}

export function parseDashboardQuery(query: Fields) {
  return {
    dayStart: queryParam(query, "day_start", dateTime),
    weekStart: queryParam(query, "week_start", dateTime),
  };
}

export function parseMealLogQuery(query: Fields) {
  return {
    from: queryParam(query, "from", dateTime),
    to: queryParam(query, "to", dateTime),
  };
}
