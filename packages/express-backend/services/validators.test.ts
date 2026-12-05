import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError } from "./api-errors.js";
import * as v from "./validators.js";

const ID = "3f2b1c9a-7d4e-4a10-9b62-0c5d8e1f2a34";
const ONBOARDING = {
  dining_dollars_balance: 500,
  daily_spending_target: 20,
  calories: 2000,
  protein_g: 100,
  carbs_g: 250,
  fat_g: 70,
};

// Asserts a 400 whose message names the problem.
function rejects(run: () => unknown, message: RegExp) {
  assert.throws(run, (error: unknown) => {
    assert.ok(error instanceof ApiError, `expected ApiError, got ${String(error)}`);
    assert.equal(error.status, 400);
    assert.equal(error.code, "invalid_request");
    assert.match(error.message, message);
    return true;
  });
}

test("validators: bodies must be JSON objects", () => {
  for (const body of [undefined, null, [], "text", 4]) {
    for (const parse of [v.parseProfileUpdate, v.parseGoals, v.parsePreferences, v.parseOnboarding, v.parseMealLog]) {
      rejects(() => parse(body), /JSON object/);
    }
  }
});

test("validators: ids must be UUIDs", () => {
  assert.equal(v.uuid(ID, "mealId"), ID);
  assert.equal(v.uuid(ID.toUpperCase(), "mealId"), ID.toUpperCase());
  for (const bad of ["", "1", "abc", `${ID}x`, ID.replaceAll("-", ""), 5, undefined]) {
    rejects(() => v.uuid(bad, "mealId"), /mealId must be a valid id/);
  }
});

test("validators: dates and date-times", () => {
  for (const good of [
    "2026-12-03",
    "2028-02-29",
    "2026-12-03T08:00:00Z",
    "2026-12-03T08:00:00.000Z",
    "2026-12-03T00:00-08:00",
    "2026-12-03T23:59:59+0530",
  ]) {
    assert.equal(v.dateTime(good, "from"), good);
  }
  for (const bad of [
    "yesterday",
    "12/03/2026",
    "2026-13-01",
    "2026-02-29",
    "2026-04-31",
    "2026-12-03T24:00:00Z",
    "2026-12-03T08:00:00", // no time zone
    "0000-01-01",
    1_764_000_000,
  ]) {
    rejects(() => v.dateTime(bad, "from"), /from must be an ISO 8601/);
  }
  assert.equal(v.date("2026-12-03", "service_date"), "2026-12-03");
  rejects(() => v.date("2026-12-03T08:00:00Z", "service_date"), /YYYY-MM-DD/);
});

test("validators: profile update", () => {
  assert.deepEqual(
    v.parseProfileUpdate({ dining_dollars_balance: 0, daily_spending_target: 0 }),
    { dining_dollars_balance: 0, daily_spending_target: 0 },
  );
  assert.deepEqual(v.parseProfileUpdate({ daily_spending_target: null }), {
    daily_spending_target: null,
  });
  rejects(() => v.parseProfileUpdate({ dining_dollars_balance: -1 }), /dining_dollars_balance/);
  rejects(() => v.parseProfileUpdate({ dining_dollars_balance: null }), /dining_dollars_balance/);
  rejects(() => v.parseProfileUpdate({ dining_dollars_balance: "10" }), /dining_dollars_balance/);
  rejects(() => v.parseProfileUpdate({ daily_spending_target: 100_001 }), /daily_spending_target/);
  rejects(() => v.parseProfileUpdate({ display_name: "  " }), /display_name must be a non-empty/);
  rejects(() => v.parseProfileUpdate({ display_name: "a".repeat(81) }), /at most 80/);
  rejects(() => v.parseProfileUpdate({ onboarding_completed: "yes" }), /true or false/);
  rejects(() => v.parseProfileUpdate({}), /at least one of/);
  rejects(() => v.parseProfileUpdate({ id: ID }), /at least one of/);
});

test("validators: goals are whole numbers in range", () => {
  assert.deepEqual(v.parseGoals({ calories: 2200, fiber_g: null, user_id: ID }), {
    calories: 2200,
    fiber_g: null,
  });
  rejects(() => v.parseGoals({ calories: 2200.5 }), /calories must be a whole number/);
  rejects(() => v.parseGoals({ calories: 20_001 }), /calories/);
  rejects(() => v.parseGoals({ protein_g: -1 }), /protein_g/);
  rejects(() => v.parseGoals({ carbs_g: 2001 }), /carbs_g/);
  rejects(() => v.parseGoals({ fat_g: Number.NaN }), /fat_g/);
  rejects(() => v.parseGoals({}), /at least one of/);
});

test("validators: preferences only accept known allergens, restrictions and themes", () => {
  const preferences = {
    dietary_restrictions: ["Vegetarian", "Halal-friendly", "gluten_free", "No seafood"],
    allergens: ["tree_nut", "Nuts", "Dairy", "sesame"],
    cuisine_preferences: [],
    preferred_location_ids: [ID],
    excluded_foods: ["mushroom"],
    nutrition_priorities: ["High protein"],
    budget_alerts_enabled: false,
    theme: "dark",
  };
  assert.deepEqual(v.parsePreferences(preferences), preferences);
  rejects(() => v.parsePreferences({ allergens: ["milk", "kryptonite"] }), /allergens\[1\] must be a known allergen/);
  rejects(() => v.parsePreferences({ dietary_restrictions: ["Carnivore"] }), /dietary_restrictions\[0\] must be one of/);
  rejects(() => v.parsePreferences({ preferred_location_ids: ["campus-market"] }), /preferred_location_ids\[0\] must be a valid id/);
  rejects(() => v.parsePreferences({ excluded_foods: "mushroom" }), /array of strings/);
  rejects(() => v.parsePreferences({ excluded_foods: [7] }), /excluded_foods\[0\]/);
  rejects(() => v.parsePreferences({ excluded_foods: ["a".repeat(101)] }), /at most 100 characters/);
  rejects(() => v.parsePreferences({ excluded_foods: Array(101).fill("a") }), /at most 100 entries/);
  rejects(() => v.parsePreferences({ allergens: null }), /allergens/);
  rejects(() => v.parsePreferences({ theme: "blue" }), /theme must be one of: light, dark/);
  rejects(() => v.parsePreferences({ budget_alerts_enabled: 1 }), /budget_alerts_enabled/);
  rejects(() => v.parsePreferences({}), /at least one of/);
});

test("validators: onboarding requires every number", () => {
  assert.deepEqual(v.parseOnboarding({ ...ONBOARDING, user_id: ID }), ONBOARDING);
  const full = {
    ...ONBOARDING,
    nutrition_priorities: ["Balanced"],
    dietary_restrictions: ["Vegan"],
    preferred_location_ids: [ID],
  };
  assert.deepEqual(v.parseOnboarding(full), full);
  for (const name of Object.keys(ONBOARDING)) {
    rejects(() => v.parseOnboarding({ ...ONBOARDING, [name]: undefined }), new RegExp(`${name} is required`));
    rejects(() => v.parseOnboarding({ ...ONBOARDING, [name]: null }), new RegExp(`${name} is required`));
    rejects(() => v.parseOnboarding({ ...ONBOARDING, [name]: -5 }), new RegExp(name));
  }
  rejects(() => v.parseOnboarding({ ...ONBOARDING, protein_g: 10.5 }), /protein_g must be a whole number/);
  rejects(() => v.parseOnboarding({ ...ONBOARDING, dietary_restrictions: ["x"] }), /dietary_restrictions/);
});

test("validators: meal logs", () => {
  assert.deepEqual(v.parseMealLog({ name: "Water" }), { name: "Water" });
  assert.deepEqual(
    v.parseMealLog({
      name: "Plate",
      meal_id: ID,
      location_id: ID,
      location_name: "Campus Market",
      price: 10.25,
      calories: 0,
      protein_g: 31.5,
      fiber_g: null,
      price_note: "ignored",
      user_id: ID,
      eaten_at: "2026-12-03T12:00:00Z",
    }),
    {
      name: "Plate",
      meal_id: ID,
      location_id: ID,
      location_name: "Campus Market",
      price: 10.25,
      calories: 0,
      protein_g: 31.5,
      eaten_at: "2026-12-03T12:00:00Z",
    },
  );
  // Half servings add up to fractions; the calories column holds whole numbers.
  assert.equal(v.parseMealLog({ name: "Half and half", calories: 515.5 }).calories, 516);
  rejects(() => v.parseMealLog({}), /name is required/);
  rejects(() => v.parseMealLog({ name: " " }), /name must be a non-empty string/);
  rejects(() => v.parseMealLog({ name: "a".repeat(501) }), /at most 500/);
  rejects(() => v.parseMealLog({ name: "a", price: 0 }), /price must be a number greater than 0/);
  rejects(() => v.parseMealLog({ name: "a", price: -3 }), /price/);
  rejects(() => v.parseMealLog({ name: "a", price: 1001 }), /price/);
  rejects(() => v.parseMealLog({ name: "a", calories: -1 }), /calories/);
  rejects(() => v.parseMealLog({ name: "a", calories: "300" }), /calories/);
  rejects(() => v.parseMealLog({ name: "a", protein_g: 2001 }), /protein_g/);
  rejects(() => v.parseMealLog({ name: "a", carbs_g: Infinity }), /carbs_g/);
  rejects(() => v.parseMealLog({ name: "a", meal_id: "pasta" }), /meal_id/);
  rejects(() => v.parseMealLog({ name: "a", location_id: 3 }), /location_id/);
  rejects(() => v.parseMealLog({ name: "a", eaten_at: "noon" }), /eaten_at/);
});

test("validators: query strings", () => {
  assert.deepEqual(v.parseRecommendationQuery({}), {
    limit: undefined,
    mealsRemaining: undefined,
    locationId: undefined,
  });
  assert.deepEqual(v.parseRecommendationQuery({ limit: "10", meals_remaining: "1", location_id: ID }), {
    limit: 10,
    mealsRemaining: 1,
    locationId: ID,
  });
  assert.equal(v.parseRecommendationQuery({ location_id: "" }).locationId, undefined);
  for (const limit of ["0", "11", "-1", "2.5", "two", ""]) {
    rejects(() => v.parseRecommendationQuery({ limit }), /limit must be a whole number from 1 to 10/);
  }
  rejects(() => v.parseRecommendationQuery({ meals_remaining: "7" }), /meals_remaining/);
  rejects(() => v.parseRecommendationQuery({ location_id: "x" }), /location_id/);
  rejects(() => v.parseRecommendationQuery({ limit: ["1", "2"] }), /limit must be given once/);

  assert.deepEqual(v.parseMenuQuery({}), { openNow: false });
  assert.deepEqual(v.parseMenuQuery({ open_now: "true" }), { openNow: true });
  rejects(() => v.parseMenuQuery({ open_now: "1" }), /open_now must be one of/);

  rejects(() => v.parseOfferingsQuery({ service_date: "today" }), /service_date/);
  rejects(() => v.parseOfferingsQuery({ location_id: "x" }), /location_id/);
  rejects(() => v.parseDashboardQuery({ day_start: "x" }), /day_start/);
  rejects(() => v.parseDashboardQuery({ week_start: "x" }), /week_start/);
  rejects(() => v.parseMealLogQuery({ from: "x" }), /from/);
  rejects(() => v.parseMealLogQuery({ to: ["2026-12-01", "2026-12-02"] }), /to must be given once/);
});
