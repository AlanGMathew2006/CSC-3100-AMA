import assert from "node:assert/strict";
import { test } from "node:test";
import type { ComboContents, MealRole, MenuCombo, MenuItem } from "@csc-3100-ama/shared";
import {
  buildModel,
  defaultMealsRemaining,
  explain,
  mealBudget,
  mealTargets,
  objectiveWeights,
  recommend,
  type LocationRecord,
  type RecommendationData
} from "./recommendation-service.js";

// Mock data only (not real menu values): Wednesday 2026-10-28 12:00 in Los Angeles.
const NOON_WED = new Date("2026-10-28T12:00:00-07:00");
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const allDay = Object.fromEntries(
  DAYS.map((d) => [d, [{ open: "00:00", close: "24:00" }]])
);
const neverOpen = Object.fromEntries(DAYS.map((d) => [d, []]));

const location = (
  id: string,
  restaurant: string,
  hours: LocationRecord["hours"],
  accepts = true
): LocationRecord => ({
  id,
  name: `${restaurant} (Test)`,
  restaurant,
  campus_area: "Test",
  accepts_dining_dollars: accepts,
  hours
});

const LOCATIONS = [
  location("loc-sub", "Subway", allDay),
  location("loc-panda", "Panda Express", {}), // hours unknown -> still eligible
  location("loc-tb", "Taco Bell", neverOpen),
  location("loc-cafe", "Cafe", allDay, false)
];

const item = (
  id: string,
  restaurant: string,
  macros: [number | null, number, number, number],
  {
    price,
    locationId,
    allergens = [],
    verified = true,
    component = null,
    windows = null,
    role = "main"
  }: {
    price?: number;
    locationId?: string;
    allergens?: string[];
    verified?: boolean;
    component?: "base" | "entree" | null;
    windows?: MenuItem["serving_windows"];
    role?: MealRole;
  } = {}
): MenuItem => ({
  id,
  name: id,
  restaurant,
  category: "Test",
  serving: null,
  calories: macros[0],
  protein_g: macros[1],
  carbs_g: macros[2],
  fat_g: macros[3],
  meal_component: component,
  tags: [],
  allergens,
  allergens_verified: verified,
  serving_windows: windows,
  meal_role: role,
  offerings:
    price == null || !locationId
      ? []
      : [
          {
            location_id: locationId,
            location_name: "x",
            campus_area: null,
            price,
            service_date: "2026-10-05",
            open_status: "open",
            availability: "available"
          }
        ]
});

const sub = (id: string, macros: [number, number, number, number], price: number, allergens: string[], verified = true, role: MealRole = "main") =>
  item(id, "Subway", macros, { price, locationId: "loc-sub", allergens, verified, role });
const panda = (id: string, macros: [number, number, number, number], component: "base" | "entree", allergens: string[]) =>
  item(id, "Panda Express", macros, { component, allergens });

const ITEMS: MenuItem[] = [
  sub("sub-turkey", [280, 18, 46, 3.5], 8.29, ["wheat", "soy"]),
  sub("sub-veggie", [230, 9, 44, 2.5], 7.69, ["wheat"]),
  sub("sub-tuna", [480, 19, 45, 25], 8.19, ["egg", "fish", "wheat"]),
  sub("sub-cookie", [220, 2, 30, 10], 0.99, ["milk", "egg", "wheat", "soy"], true, "dessert"),
  sub("sub-chips", [230, 2, 30, 11], 1.49, [], true, "side"),
  sub("sub-soda", [140, 0, 39, 0], 2.19, [], true, "drink"),
  sub("sub-meatball", [400, 20, 50, 15], 4.99, [], false),
  item("sub-mystery", "Subway", [null, 5, 5, 5], { price: 3, locationId: "loc-sub" }),
  panda("px-rice", [520, 11, 85, 16], "base", ["egg", "soy", "wheat"]),
  panda("px-greens", [90, 6, 10, 3], "base", []),
  panda("px-orange", [490, 25, 51, 23], "entree", ["egg", "milk", "soy", "wheat"]),
  panda("px-broccoli", [150, 9, 13, 7], "entree", ["soy", "wheat"]),
  panda("px-shrimp", [360, 13, 35, 19], "entree", ["shellfish", "egg", "milk", "soy", "wheat"]),
  item("px-eggroll", "Panda Express", [200, 6, 20, 10], {
    price: 2,
    locationId: "loc-panda",
    allergens: ["wheat", "soy"],
    role: "side"
  }),
  item("tb-bean", "Taco Bell", [350, 13, 54, 9], { price: 2.69, locationId: "loc-tb" }),
  item("cafe-bar", "Cafe", [200, 10, 20, 8], { price: 1, locationId: "loc-cafe" })
];

const combo = (id: string, restaurant: string, name: string, price: number, bases: number | null, entrees: number | null): MenuCombo => ({
  id,
  restaurant,
  name,
  description: null,
  base_count: bases,
  entree_count: entrees,
  price
});

const COMBOS = [
  combo("c-bowl", "Panda Express", "Bowl", 9.4, 1, 1),
  combo("c-plate", "Panda Express", "Plate", 11.3, 1, 2),
  combo("c-fixed", "Panda Express", "#1 Plate", 1, 1, 2), // fixed contents: must never be used
  combo("c-tb", "Taco Bell", "3 Crunchy Taco Combo", 9.19, null, null)
];

const data = (overrides: Partial<RecommendationData> = {}): RecommendationData => ({
  profile: { dining_dollars_balance: 100, daily_spending_target: 25 },
  goals: { calories: 2000, protein_g: 100, carbs_g: 250, fat_g: 70 },
  preferences: { dietary_restrictions: [], allergens: [], excluded_foods: [] },
  todayLogs: [{ price: 5, calories: 500, protein_g: 20, carbs_g: 60, fat_g: 20 }],
  locations: LOCATIONS,
  menu: { items: ITEMS, combos: COMBOS },
  ...overrides
});

const itemAllergens = new Map(ITEMS.map((i) => [i.id, i]));

// ---------- Targets and budget ----------

test("default meals remaining depends on Los Angeles time", () => {
  assert.equal(defaultMealsRemaining(new Date("2026-10-28T10:59:00-07:00")), 3);
  assert.equal(defaultMealsRemaining(new Date("2026-10-28T11:00:00-07:00")), 2);
  assert.equal(defaultMealsRemaining(new Date("2026-10-28T15:59:00-07:00")), 2);
  assert.equal(defaultMealsRemaining(new Date("2026-10-28T16:00:00-07:00")), 1);
});

test("mealTargets splits what is left of today's goals, floored at 0", () => {
  const { targets, remaining } = mealTargets(
    { calories: 2000, protein_g: 100, carbs_g: null, fat_g: 70 },
    [
      { price: 5, calories: 1200, protein_g: 110, carbs_g: 10, fat_g: null },
      { price: 3, calories: 300, protein_g: 10, carbs_g: 10, fat_g: 20 }
    ],
    2
  );
  assert.deepEqual(remaining, { calories: 500, protein_g: 0, carbs_g: null, fat_g: 50 });
  assert.deepEqual(targets, { calories: 250, protein_g: 0, carbs_g: null, fat_g: 25 });
});

test("mealBudget is min(balance, daily target - spent), or the balance with no target", () => {
  assert.equal(mealBudget(100, 25, 5), 20);
  assert.equal(mealBudget(12.5, 25, 5), 12.5);
  assert.equal(mealBudget(40, null, 30), 40);
  assert.equal(mealBudget(40, 10, 12), -2);
});

test("nutrition priorities adjust the objective weights", () => {
  assert.deepEqual(objectiveWeights(["Balanced"]), objectiveWeights([]));
  const weights = objectiveWeights(["High protein", "Lower calorie", "Budget-friendly"]);
  assert.equal(weights.under.protein_g, 3);
  assert.equal(weights.over.protein_g, 0.2);
  assert.equal(weights.over.calories, 3);
  assert.equal(weights.lambda, 0.5);
  assert.equal(objectiveWeights([]).lambda, 0.1);
});

// ---------- Model builder (no solver) ----------

const nutrition = (calories: number, protein_g: number, carbs_g: number, fat_g: number) => ({
  calories,
  protein_g,
  carbs_g,
  fat_g
});

test("buildModel writes the goal-programming MILP in CPLEX LP format", () => {
  const model = buildModel({
    standalone: [
      { id: "b", name: "B", price: 4, nutrition: nutrition(400, 20, 40, 10), role: "main" },
      { id: "a", name: "A", price: 2, nutrition: nutrition(200, 10, 20, 5), role: "side" }
    ],
    components: [
      { id: "rice", name: "Rice", part: "base", nutrition: nutrition(500, 10, 80, 15) },
      { id: "chicken", name: "Chicken", part: "entree", nutrition: nutrition(300, 25, 10, 15) }
    ],
    combos: [{ id: "bowl", name: "Bowl", price: 9, base_count: 1, entree_count: 1 }],
    targets: { calories: 800, protein_g: 0, carbs_g: null, fat_g: 30 },
    budget: 10,
    weights: objectiveWeights([])
  });
  assert.ok(model);

  // Inputs are sorted by id, so variable names are stable.
  assert.deepEqual(
    Object.entries(model.variables).map(([name, v]) => [name, v.option.id]),
    [["x0", "a"], ["x1", "b"], ["y0", "bowl"], ["z0", "chicken"], ["z1", "rice"]]
  );
  const lines = model.lp.split("\n");
  assert.equal(lines[0], "Minimize");
  // Calories: 1/800 per unit; protein target 0 -> only "over" is penalized (1/max(0,1));
  // cost: 0.1 * price / budget.
  assert.equal(
    lines[1],
    " obj: 0.00125 under_calories + 0.00125 over_calories + 1 over_protein_g + 0.033333 under_fat_g + 0.033333 over_fat_g + 0.02 x0 + 0.04 x1 + 0.09 y0"
  );
  assert.ok(lines.includes(" macro_calories: 200 x0 + 400 x1 + 300 z0 + 500 z1 - 1 over_calories + 1 under_calories = 800"));
  assert.ok(lines.includes(" macro_protein_g: 10 x0 + 20 x1 + 25 z0 + 10 z1 - 1 over_protein_g + 1 under_protein_g = 0"));
  assert.ok(!model.lp.includes("carbs_g"), "no goal -> no carbs row");
  assert.ok(lines.includes(" budget: 2 x0 + 4 x1 + 9 y0 <= 10"));
  assert.ok(lines.includes(" one_combo: 1 y0 <= 1"));
  assert.ok(lines.includes(" bases: 1 z1 - 1 y0 = 0"));
  assert.ok(lines.includes(" entrees: 1 z0 - 1 y0 = 0"));
  // Roles: x1 (b) is the main, x0 (a) a side; the combo counts as a main.
  assert.ok(lines.includes(" min_mains: 1 x1 + 1 y0 >= 1"));
  assert.ok(lines.includes(" max_mains: 1 x1 + 1 y0 <= 2"));
  assert.ok(lines.includes(" max_sides: 1 x0 <= 1"));
  assert.ok(!model.lp.includes("max_drinks"), "no drinks -> no drink row");
  assert.ok(lines.includes(" max_items: 1 x0 + 1 x1 + 1 y0 <= 4"));
  assert.ok(lines.includes(" 0 <= x0 <= 1"), "sides at most 1");
  assert.ok(lines.includes(" 0 <= x1 <= 2"), "mains up to 2");
  assert.ok(lines.includes(" 0 <= z1 <= 1"));
  assert.deepEqual(lines.slice(-5), ["Generals", " x0 x1 z0 z1", "Binaries", " y0", "End"]);
});

test("buildModel returns null with nothing to choose and drops combos without components", () => {
  const empty = {
    standalone: [],
    components: [],
    combos: [{ id: "bowl", name: "Bowl", price: 9, base_count: 1, entree_count: 1 }],
    targets: { calories: 800 },
    budget: 10,
    weights: objectiveWeights([])
  };
  assert.equal(buildModel(empty), null);
  // Sides and drinks alone can't make a meal.
  assert.equal(
    buildModel({
      ...empty,
      combos: [],
      standalone: [{ id: "s", name: "S", price: 2, nutrition: nutrition(200, 5, 20, 5), role: "side" }]
    }),
    null
  );
});

// ---------- Recommending (real HiGHS solver, mock data) ----------

test("returns targets, budget and up to `limit` recommendations with explanations", async () => {
  const result = await recommend(data(), { at: NOON_WED, limit: 3 });
  assert.equal(result.reason, null);
  assert.equal(result.meals_remaining, 2);
  assert.equal(result.budget, 20);
  assert.deepEqual(result.targets, { calories: 750, protein_g: 40, carbs_g: 95, fat_g: 25 });
  assert.ok(result.recommendations.length >= 1 && result.recommendations.length <= 3);
  for (const rec of result.recommendations) {
    assert.ok(rec.items.length > 0);
    assert.match(rec.explanation, /^Covers \d+% of your remaining protein for this meal and (stays \$\d+\.\d\d under|uses the rest of) today's budget\.$/);
    assert.ok(rec.macro_match.score !== null && rec.macro_match.score >= 0 && rec.macro_match.score <= 100);
  }
  // Sorted by objective.
  const objectives = result.recommendations.map((r) => r.objective);
  assert.deepEqual(objectives, [...objectives].sort((a, b) => a - b));
});

test("the balance is never exceeded; going past today's target is labeled, not hidden", async () => {
  for (const spent of [0, 10, 15.6, 18, 21.5, 24]) {
    const result = await recommend(
      data({ todayLogs: [{ price: spent, calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }] }),
      { at: NOON_WED, limit: 10 }
    );
    assert.ok(result.recommendations.length > 0, `spent ${spent}`);
    const left = Math.round((25 - spent) * 100) / 100; // daily target 25
    for (const rec of result.recommendations) {
      assert.ok(rec.total_price <= 100 + 1e-9, `${rec.total_price} > balance 100`);
      const over = Math.max(Math.round((rec.total_price - left) * 100) / 100, 0);
      assert.equal(rec.over_budget_by, over, `spent ${spent}, ${rec.total_price}`);
      if (over > 0) assert.match(rec.explanation, /is \$\d+\.\d\d over today's budget\.$/);
      const itemsCost = rec.items.reduce((sum, i) => sum + (i.unit_price ?? 0) * i.quantity, 0);
      assert.equal(Math.round((itemsCost + (rec.combo?.price ?? 0)) * 100) / 100, rec.total_price);
    }
  }
});

test("excluded allergens and unverified meals never appear", async () => {
  for (const allergen of ["milk", "wheat", "fish", "shellfish"]) {
    const result = await recommend(
      data({ preferences: { allergens: [allergen] } }),
      { at: NOON_WED, limit: 10 }
    );
    for (const rec of result.recommendations) {
      for (const chosen of rec.items) {
        const meal = itemAllergens.get(chosen.meal_id);
        assert.ok(meal?.allergens_verified, `${chosen.meal_id} is unverified`);
        assert.ok(!meal.allergens?.includes(allergen), `${chosen.meal_id} contains ${allergen}`);
      }
    }
  }
});

test("location_id limits results to that location; preferred locations are respected", async () => {
  const panda = await recommend(data(), { at: NOON_WED, locationId: "loc-panda", limit: 3 });
  assert.deepEqual(panda.recommendations.map((r) => r.location.id), ["loc-panda"]);
  assert.equal(panda.recommendations[0]?.location.open_status, "unknown");

  const preferred = await recommend(
    data({ preferences: { preferred_location_ids: ["loc-sub"] } }),
    { at: NOON_WED, limit: 3 }
  );
  assert.deepEqual(preferred.recommendations.map((r) => r.location.id), ["loc-sub"]);
});

test("closed locations and ones without Dining Dollars are skipped with a reason", async () => {
  const result = await recommend(data(), { at: NOON_WED, limit: 10 });
  assert.deepEqual(
    result.skipped.map((s) => [s.location_id, s.reason]),
    [
      ["loc-cafe", "Doesn't take Dining Dollars"],
      ["loc-tb", "Closed right now"]
    ]
  );
  assert.ok(result.recommendations.every((r) => r.location.id !== "loc-tb" && r.location.id !== "loc-cafe"));
});

test("fixed-content combos without contents are never used; build-your-own fill their counts", async () => {
  const result = await recommend(data(), { at: NOON_WED, locationId: "loc-panda" });
  const rec = result.recommendations[0];
  assert.ok(rec);
  assert.notEqual(rec.combo?.id, "c-fixed");
  if (rec.combo) {
    const parts = rec.items.filter((i) => i.combo_part !== null);
    const bases = parts.filter((i) => i.combo_part === "base").reduce((n, i) => n + i.quantity, 0);
    const entrees = parts.filter((i) => i.combo_part === "entree").reduce((n, i) => n + i.quantity, 0);
    const chosen = COMBOS.find((c) => c.id === rec.combo?.id);
    assert.equal(bases, chosen?.base_count);
    assert.equal(entrees, chosen?.entree_count);
  }
});

test("the same inputs give the same output, regardless of input order", async () => {
  const first = await recommend(data(), { at: NOON_WED, limit: 10 });
  const second = await recommend(data(), { at: NOON_WED, limit: 10 });
  const shuffled = await recommend(
    data({
      locations: [...LOCATIONS].reverse(),
      menu: { items: [...ITEMS].reverse(), combos: [...COMBOS].reverse() }
    }),
    { at: NOON_WED, limit: 10 }
  );
  assert.deepEqual(second, first);
  assert.deepEqual(shuffled, first);
});

test("with today's target used up, meals still show, each labeled with how far over it goes", async () => {
  const result = await recommend(
    data({ todayLogs: [{ price: 25, calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }] }),
    { at: NOON_WED }
  );
  assert.equal(result.reason, null);
  assert.equal(result.budget, 0);
  assert.ok(result.recommendations.length > 0);
  for (const rec of result.recommendations) {
    assert.equal(rec.over_budget_by, rec.total_price);
    assert.ok(rec.explanation.endsWith(`is $${rec.total_price.toFixed(2)} over today's budget.`));
  }
});

test("a $0 tracked balance returns an empty result with reason no_balance", async () => {
  for (const profile of [{ dining_dollars_balance: 0, daily_spending_target: 25 }, null]) {
    const result = await recommend(data({ profile }), { at: NOON_WED });
    assert.equal(result.reason, "no_balance");
    assert.deepEqual(result.recommendations, []);
  }
});

test("the balance stays a hard limit even when the daily target is larger", async () => {
  const result = await recommend(
    data({ profile: { dining_dollars_balance: 6, daily_spending_target: 25 } }),
    { at: NOON_WED, limit: 10 }
  );
  for (const rec of result.recommendations) {
    assert.ok(rec.total_price <= 6 + 1e-9);
    assert.equal(rec.over_budget_by, 0);
  }
});

test("meals within today's target rank ahead of a closer nutrition fit that goes over it", async () => {
  // Same location, two mains: an exact fit for $12 and a slightly worse fit for $4. With $5 of the
  // target left, going $7 over outweighs the small nutrition gap; with $20 left, the exact fit wins.
  const fit = item("fit", "Subway", [750, 40, 95, 25], { price: 12, locationId: "loc-sub" });
  const cheap = item("cheap", "Subway", [700, 36, 88, 23], { price: 4, locationId: "loc-sub" });
  const run = (spent: number) =>
    recommend(
      data({
        locations: [location("loc-sub", "Subway", allDay)],
        menu: { items: [fit, cheap], combos: [] },
        todayLogs: [{ price: spent, calories: 500, protein_g: 20, carbs_g: 60, fat_g: 20 }]
      }),
      { at: NOON_WED, limit: 1, mealsRemaining: 2 }
    );
  const tight = (await run(20)).recommendations[0];
  assert.deepEqual(tight?.items.map((i) => i.meal_id), ["cheap"]);
  assert.equal(tight?.over_budget_by, 0);
  const roomy = (await run(5)).recommendations[0];
  assert.deepEqual(roomy?.items.map((i) => i.meal_id), ["fit"]);
});

test("buildModel adds today's target as a penalized soft limit next to the hard balance limit", () => {
  const model = buildModel({
    standalone: [{ id: "b", name: "B", price: 4, nutrition: nutrition(400, 20, 40, 10), role: "main" }],
    components: [],
    combos: [],
    targets: { calories: 800 },
    budget: 50,
    costScale: 10,
    daily: { left: -2, scale: 20 },
    weights: objectiveWeights([])
  });
  const lines = model!.lp.split("\n");
  assert.equal(lines[1], " obj: 0.00125 under_calories + 0.00125 over_calories + 0.04 x0 + 0.05 over_budget");
  assert.ok(lines.includes(" budget: 4 x0 <= 50"));
  assert.ok(lines.includes(" daily_budget: 4 x0 - 1 over_budget <= -2"));
  assert.equal(objectiveWeights(["Budget-friendly"]).overBudget, 3);
});

test("when nothing fits the budget, every location is skipped and the reason says why", async () => {
  const result = await recommend(
    data({ profile: { dining_dollars_balance: 0.5, daily_spending_target: null } }),
    { at: NOON_WED }
  );
  assert.equal(result.reason, "no_feasible_meals");
  assert.ok(result.skipped.some((s) => s.reason === "Nothing here fits your budget"));
});

test("a location whose filtered menu can't make any meal says so instead of blaming the budget", async () => {
  // No wheat-free entree at Panda and every Subway item has wheat.
  const result = await recommend(data({ preferences: { allergens: ["wheat"] } }), { at: NOON_WED });
  assert.equal(result.reason, "no_feasible_meals");
  assert.deepEqual(
    result.skipped.filter((s) => s.location_id === "loc-panda" || s.location_id === "loc-sub").map((s) => s.reason),
    [
      "No priced main dish or combo with nutrition info matches your filters",
      "No priced main dish or combo with nutrition info matches your filters"
    ]
  );
});

test("meals_remaining overrides the time-of-day default", async () => {
  const result = await recommend(data(), { at: NOON_WED, mealsRemaining: 1 });
  assert.equal(result.meals_remaining, 1);
  assert.deepEqual(result.targets, { calories: 1500, protein_g: 80, carbs_g: 190, fat_g: 50 });
});

// Breakfast served 00:00-10:30 every day (same shape as the Chick-fil-A rule).
const BREAKFAST = Object.fromEntries(DAYS.map((d) => [d, [{ open: "00:00", close: "10:30" }]]));
// Exactly the per-meal targets for 2 meals left (750 / 40 / 95 / 25), cheap: the best possible fit.
const perfectBreakfast = (windows: MenuItem["serving_windows"]) =>
  item("sub-breakfast", "Subway", [750, 40, 95, 25], {
    price: 5,
    locationId: "loc-sub",
    windows
  });

test("a breakfast item that is the best macro fit is never picked at 13:00", async () => {
  const menu = { items: [...ITEMS, perfectBreakfast(BREAKFAST)], combos: COMBOS };
  const options = { locationId: "loc-sub", mealsRemaining: 2, limit: 1 };

  const morning = await recommend(data({ menu }), {
    ...options,
    at: new Date("2026-10-28T09:00:00-07:00")
  });
  assert.deepEqual(morning.recommendations[0]?.items.map((i) => i.meal_id), ["sub-breakfast"]);

  const afternoon = await recommend(data({ menu }), {
    ...options,
    at: new Date("2026-10-28T13:00:00-07:00")
  });
  assert.ok(afternoon.recommendations.length > 0);
  for (const rec of afternoon.recommendations) {
    assert.ok(rec.items.every((i) => i.meal_id !== "sub-breakfast"));
  }
});

test("items and combos with an unknown serving time are never recommended", async () => {
  const result = await recommend(
    data({
      menu: {
        items: [...ITEMS, perfectBreakfast("unknown")],
        combos: COMBOS.map((c) => (c.id === "c-bowl" || c.id === "c-plate" ? { ...c, serving_windows: "unknown" as const } : c))
      }
    }),
    { at: new Date("2026-10-28T09:00:00-07:00"), mealsRemaining: 2, limit: 10 }
  );
  for (const rec of result.recommendations) {
    assert.ok(rec.items.every((i) => i.meal_id !== "sub-breakfast"));
    assert.equal(rec.combo, null);
  }
});

// ---------- Meal roles ----------

const hasMainOrCombo = (rec: { combo: unknown; items: { meal_role: string; combo_part: unknown }[] }) =>
  rec.combo !== null || rec.items.some((i) => i.meal_role === "main" && i.combo_part === null);

test("desserts and a drink that fit the macros better than any main are still not a meal", async () => {
  // Targets for 2 meals left: 750 / 40 / 95 / 25. Shake + cookie + drink hit them almost exactly.
  const menu = {
    items: [
      item("cfa-sandwich", "Chick-fil-A", [440, 28, 41, 17], { price: 6.49, locationId: "loc-sub" }),
      item("cfa-shake", "Chick-fil-A", [390, 20, 50, 13], { price: 5.65, locationId: "loc-sub", role: "dessert" }),
      item("cfa-cookie", "Chick-fil-A", [220, 18, 15, 12], { price: 2.09, locationId: "loc-sub", role: "dessert" }),
      item("cfa-milk", "Chick-fil-A", [140, 2, 30, 0], { price: 2.29, locationId: "loc-sub", role: "drink" }),
      item("cfa-sauce", "Chick-fil-A", [140, 0, 7, 13], { price: 0.5, locationId: "loc-sub", role: "sauce" })
    ],
    combos: []
  };
  const result = await recommend(data({ menu }), { at: NOON_WED, locationId: "loc-sub" });
  const rec = result.recommendations[0];
  assert.ok(rec);
  assert.ok(rec.items.some((i) => i.meal_id === "cfa-sandwich"));
  assert.ok(rec.items.every((i) => i.meal_id !== "cfa-shake" && i.meal_id !== "cfa-cookie" && i.meal_id !== "cfa-sauce"));
});

test("a free-with-a-meal item is never recommended on its own, even with a price and a perfect fit", async () => {
  // Targets for 2 meals left: 750 / 40 / 95 / 25. The sandwich + "free" side hit them almost exactly.
  const freeSide: MenuItem = {
    ...item("cfa-free-side", "Chick-fil-A", [310, 12, 54, 8], { price: 0.25, locationId: "loc-sub", role: "side" }),
    free_with_meal: true
  };
  const sandwich = item("cfa-sandwich", "Chick-fil-A", [440, 28, 41, 17], { price: 6.49, locationId: "loc-sub" });
  const menu = { items: [sandwich, freeSide], combos: [] };
  const result = await recommend(data({ menu }), { at: NOON_WED, locationId: "loc-sub" });
  assert.ok(result.recommendations.length > 0);
  assert.ok(result.recommendations.every((rec) => rec.items.every((i) => i.meal_id !== "cfa-free-side")));
  const control = await recommend(
    data({ menu: { ...menu, items: [sandwich, { ...freeSide, free_with_meal: false }] } }),
    { at: NOON_WED, locationId: "loc-sub" }
  );
  // Without the flag the same item would be picked, so the flag is what keeps it out.
  assert.ok(control.recommendations[0]?.items.some((i) => i.meal_id === "cfa-free-side"));
});

test("every recommendation has a main or a combo and respects the role limits", async () => {
  for (const prefs of [{}, { nutrition_priorities: ["High protein"] }, { nutrition_priorities: ["Lower calorie"] }, { allergens: ["milk"] }]) {
    for (const spent of [0, 12, 18]) {
      const result = await recommend(
        data({ preferences: prefs, todayLogs: [{ price: spent, calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }] }),
        { at: NOON_WED, limit: 10 }
      );
      for (const rec of result.recommendations) {
        assert.ok(hasMainOrCombo(rec), JSON.stringify(rec.items));
        const count = (role: string) =>
          rec.items.filter((i) => i.meal_role === role && i.combo_part === null).reduce((n, i) => n + i.quantity, 0);
        assert.ok(count("main") + (rec.combo ? 1 : 0) <= 2);
        assert.ok(count("side") <= 1);
        assert.ok(count("drink") <= 1);
        assert.equal(count("dessert") + count("sauce"), 0);
        assert.ok(rec.items.filter((i) => i.meal_role !== "main").every((i) => i.quantity === 1));
      }
    }
  }
});

test("items are listed main first", async () => {
  const result = await recommend(data(), { at: NOON_WED, limit: 10 });
  for (const rec of result.recommendations) {
    const roles = rec.items.map((i) => (i.combo_part === "base" ? "base" : i.meal_role));
    const order = ["main", "base", "side", "drink"];
    assert.deepEqual(roles, [...roles].sort((a, b) => order.indexOf(a) - order.indexOf(b)));
    assert.equal(rec.items[0]?.meal_role, "main");
  }
});

test("the explanation leads with the macro the user's priorities care about", () => {
  const match = {
    score: 88,
    breakdown: {
      calories: { actual: 600, target: 750, pct_of_target: 80, status: "under" as const },
      protein_g: { actual: 38, target: 40, pct_of_target: 95, status: "on_target" as const },
      carbs_g: { actual: 90, target: 95, pct_of_target: 95, status: "on_target" as const },
      fat_g: { actual: 20, target: 25, pct_of_target: 80, status: "under" as const }
    }
  };
  assert.equal(
    explain(match, 10, 20, ["High protein"]),
    "Covers 95% of your remaining protein for this meal and stays $10.00 under today's budget."
  );
  assert.equal(
    explain(match, 10, 20, ["Lower calorie"]),
    "Uses 80% of your remaining calories for this meal and stays $10.00 under today's budget."
  );
  assert.equal(
    explain(match, 20, 20, ["High protein", "Lower calorie"]),
    "Covers 95% of your remaining protein with 80% of your remaining calories and uses the rest of today's budget."
  );
  assert.equal(
    explain(match, 10, 20, ["Balanced"]),
    "Balances your macros for this meal (Macro Match 88) and stays $10.00 under today's budget."
  );
  assert.match(explain(match, 10, 20, []), /^Covers 95% of your remaining protein/);
});

// ---------- Fixed-content combos ----------

// Mock Chick-fil-A: sandwich + fries + tea hit the 2-meals-left targets (750 / 40 / 95 / 25)
// exactly. Bought separately they cost $13.73; the meal is $11.55.
const cfa = (id: string, macros: [number, number, number, number], price: number, role: MealRole, allergens: string[] = []) =>
  item(id, "Chick-fil-A", macros, { price, locationId: "loc-cfa", allergens, role });
const CFA_ITEMS = [
  cfa("cfa-sandwich", [450, 35, 30, 12], 7.39, "main", ["milk", "wheat"]),
  cfa("cfa-nuggets", [250, 27, 11, 11], 6.59, "main", ["milk"]),
  cfa("cfa-fries", [180, 5, 34, 13], 3.45, "side", ["soy"]),
  cfa("cfa-fruit", [60, 1, 14, 0], 4.99, "side"),
  cfa("cfa-tea", [120, 0, 31, 0], 2.89, "drink"),
  cfa("cfa-lemonade", [260, 0, 66, 0], 3.39, "drink")
];
const fixedCombo = (id: string, restaurant: string, name: string, price: number, contents: ComboContents): MenuCombo => ({
  ...combo(id, restaurant, name, price, null, null),
  contents
});
const SANDWICH_MEAL = fixedCombo("c-cfa-meal", "Chick-fil-A", "Sandwich Meal", 11.55, {
  source: "mock",
  verified: true,
  components: [
    { meal: "cfa-sandwich", servings: 1 },
    { slot: "side", choices: ["cfa-fruit", "cfa-fries"], default: "cfa-fries" },
    { slot: "drink", choices: ["cfa-tea"], default: "cfa-tea" }
  ]
});
const cfaData = (combos: MenuCombo[] = [SANDWICH_MEAL], overrides: Partial<RecommendationData> = {}) =>
  data({
    locations: [location("loc-cfa", "Chick-fil-A", allDay)],
    menu: { items: CFA_ITEMS, combos },
    ...overrides
  });

test("buildModel adds a fixed combo with one choice per slot and counts its slots as side/drink", () => {
  const model = buildModel({
    standalone: [
      { id: "fries", name: "Fries", price: 3, nutrition: nutrition(400, 5, 45, 24), role: "side" }
    ],
    components: [],
    combos: [],
    fixedCombos: [
      {
        id: "meal",
        name: "Meal",
        price: 11,
        parts: [{ id: "sandwich", name: "Sandwich", servings: 1, nutrition: nutrition(400, 30, 40, 15), role: "main", part: "entree" }],
        slots: [
          {
            slot: "side",
            choices: [
              { id: "fruit", name: "Fruit", nutrition: nutrition(60, 1, 14, 0), role: "side" },
              { id: "fries", name: "Fries", nutrition: nutrition(400, 5, 45, 24), role: "side" }
            ]
          },
          { slot: "drink", choices: [{ id: "tea", name: "Tea", nutrition: nutrition(120, 0, 31, 0), role: "drink" }] }
        ]
      }
    ],
    targets: { calories: 800 },
    budget: 20,
    weights: objectiveWeights([])
  });
  assert.ok(model);
  // Slot choices are sorted by id: fries before fruit.
  assert.deepEqual(
    Object.entries(model.variables).map(([name, v]) => [name, v.kind, v.option.id]),
    [
      ["x0", "item", "fries"],
      ["w0", "fixed_combo", "meal"],
      ["s0_0_0", "slot_choice", "fries"],
      ["s0_0_1", "slot_choice", "fruit"],
      ["s0_1_0", "slot_choice", "tea"]
    ]
  );
  const lines = model.lp.split("\n");
  assert.ok(lines.includes(" macro_calories: 400 x0 + 400 w0 + 400 s0_0_0 + 60 s0_0_1 + 120 s0_1_0 - 1 over_calories + 1 under_calories = 800"));
  assert.ok(lines.includes(" budget: 3 x0 + 11 w0 <= 20"));
  assert.ok(lines.includes(" one_combo: 1 w0 <= 1"));
  assert.ok(lines.includes(" slot_w0_side: 1 s0_0_0 + 1 s0_0_1 - 1 w0 = 0"));
  assert.ok(lines.includes(" slot_w0_drink: 1 s0_1_0 - 1 w0 = 0"));
  assert.ok(lines.includes(" min_mains: 1 w0 >= 1"));
  assert.ok(lines.includes(" max_sides: 1 x0 + 1 s0_0_0 + 1 s0_0_1 <= 1"));
  assert.ok(lines.includes(" max_drinks: 1 s0_1_0 <= 1"));
  assert.ok(lines.includes(" max_items: 1 x0 + 1 w0 <= 4"), "the combo counts as one item");
  assert.deepEqual(lines.slice(-3), ["Binaries", " w0 s0_0_0 s0_0_1 s0_1_0", "End"]);
});

test("a Chick-fil-A meal that is the best fit is picked with its slots filled", async () => {
  const result = await recommend(cfaData(), { at: NOON_WED, limit: 1 });
  const rec = result.recommendations[0];
  assert.ok(rec);
  assert.deepEqual(rec.combo, { id: "c-cfa-meal", name: "Sandwich Meal", price: 11.55 });
  assert.deepEqual(
    rec.items.map((i) => [i.meal_id, i.quantity, i.unit_price, i.combo_part, i.meal_role]),
    [
      ["cfa-sandwich", 1, null, "entree", "main"],
      ["cfa-fries", 1, null, "side", "side"],
      ["cfa-tea", 1, null, "drink", "drink"]
    ]
  );
  assert.equal(rec.total_price, 11.55);
  assert.deepEqual(rec.nutrition, { calories: 750, protein_g: 40, carbs_g: 95, fat_g: 25 });
  assert.equal(rec.macro_match.score, 100);
});

test("the optimizer uses the meal when it is cheaper than the same items bought separately", async () => {
  const separate = (await recommend(cfaData([]), { at: NOON_WED, limit: 1 })).recommendations[0];
  assert.ok(separate);
  assert.equal(separate.combo, null);
  assert.deepEqual(separate.items.map((i) => i.meal_id), ["cfa-sandwich", "cfa-fries", "cfa-tea"]);
  assert.equal(separate.total_price, 13.73);

  const withMeal = (await recommend(cfaData(), { at: NOON_WED, limit: 1 })).recommendations[0];
  assert.equal(withMeal?.combo?.id, "c-cfa-meal");
  assert.ok((withMeal?.total_price ?? Infinity) < separate.total_price);
  assert.ok((withMeal?.objective ?? Infinity) < separate.objective);
});

test("a fixed combo's slots use up the side and drink, so no extra side or drink is added", async () => {
  for (const spent of [0, 5, 10]) {
    const result = await recommend(
      cfaData([SANDWICH_MEAL], { todayLogs: [{ price: spent, calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }] }),
      { at: NOON_WED, limit: 1, mealsRemaining: 1 }
    );
    for (const rec of result.recommendations) {
      assert.ok(rec.total_price <= 100 + 1e-9); // the balance
      const sides = rec.items.filter((i) => i.meal_role === "side").length;
      const drinks = rec.items.filter((i) => i.meal_role === "drink").length;
      assert.ok(sides <= 1 && drinks <= 1, JSON.stringify(rec.items));
      const mains = rec.items.filter((i) => i.meal_role === "main" && i.combo_part === null).reduce((n, i) => n + i.quantity, 0);
      assert.ok(mains + (rec.combo ? 1 : 0) <= 2);
    }
  }
});

test("a combo with a disallowed allergen in a fixed part is never picked", async () => {
  for (const allergen of ["milk", "wheat"]) {
    const result = await recommend(cfaData([SANDWICH_MEAL], { preferences: { allergens: [allergen] } }), {
      at: NOON_WED,
      limit: 10
    });
    for (const rec of result.recommendations) {
      assert.notEqual(rec.combo?.id, "c-cfa-meal");
      assert.ok(rec.items.every((i) => i.meal_id !== "cfa-sandwich"));
    }
  }
});

test("an excluded slot choice is dropped; a slot with no choice left makes the combo ineligible", async () => {
  // Fries contain soy: the meal comes with fruit instead. Fruit and tea are only sold in the meal
  // here, so the meal is clearly better than the sandwich alone.
  const mealOnly = [
    CFA_ITEMS[0] as MenuItem,
    CFA_ITEMS[2] as MenuItem,
    item("cfa-fruit", "Chick-fil-A", [60, 1, 14, 0], { role: "side" }),
    item("cfa-tea", "Chick-fil-A", [120, 0, 31, 0], { role: "drink" })
  ];
  const noSoy = (await recommend(
    cfaData([SANDWICH_MEAL], { preferences: { allergens: ["soy"] }, menu: { items: mealOnly, combos: [SANDWICH_MEAL] } }),
    { at: NOON_WED, limit: 1 }
  )).recommendations[0];
  assert.equal(noSoy?.combo?.id, "c-cfa-meal");
  assert.ok(noSoy?.items.some((i) => i.meal_id === "cfa-fruit" && i.combo_part === "side"));
  assert.ok(noSoy?.items.every((i) => i.meal_id !== "cfa-fries"));

  const friesOnly = fixedCombo("c-cfa-meal", "Chick-fil-A", "Sandwich Meal", 11.55, {
    ...(SANDWICH_MEAL.contents as ComboContents),
    components: [
      { meal: "cfa-sandwich", servings: 1 },
      { slot: "side", choices: ["cfa-fries"], default: "cfa-fries" }
    ]
  });
  const result = await recommend(cfaData([friesOnly], { preferences: { allergens: ["soy"] } }), { at: NOON_WED, limit: 10 });
  assert.ok(result.recommendations.every((rec) => rec.combo === null));
});

test("unverified combos (Taco Bell, Panda #4) are never picked, even as the perfect fit", async () => {
  const perfect = (restaurant: string, id: string, name: string, meal: string) =>
    fixedCombo(id, restaurant, name, 1, {
      source: "mock",
      verified: false,
      components: [{ meal, servings: 1 }]
    });
  const tbPerfect = item("tb-perfect", "Taco Bell", [750, 40, 95, 25], { role: "main" });
  const pxPerfect = item("px-perfect", "Panda Express", [750, 40, 95, 25], { component: "entree", role: "main" });
  const result = await recommend(
    data({
      locations: [location("loc-tb", "Taco Bell", allDay), location("loc-panda", "Panda Express", allDay)],
      menu: {
        items: [...ITEMS, tbPerfect, pxPerfect],
        combos: [
          ...COMBOS,
          perfect("Taco Bell", "c-tb-combo", "3 Crunchy Taco Combo", "tb-perfect"),
          perfect("Panda Express", "c-px-4", "#4 Plate", "px-perfect")
        ]
      }
    }),
    { at: NOON_WED, limit: 10 }
  );
  for (const rec of result.recommendations) {
    assert.ok(rec.combo?.id !== "c-tb-combo" && rec.combo?.id !== "c-px-4", rec.combo?.id);
  }
});

test("a verified fixed Panda plate lists its half-and-half base and doubled entree", async () => {
  // Rice and greens (0.5 each) + 2x orange: 260 + 45 + 980 = 1285 cal. Price $1 so it wins on cost.
  const plate = fixedCombo("c-px-6", "Panda Express", "#6 Plate", 1, {
    source: "mock",
    verified: true,
    components: [
      { meal: "px-rice", servings: 0.5 },
      { meal: "px-greens", servings: 0.5 },
      { meal: "px-orange", servings: 2 }
    ]
  });
  const result = await recommend(data({ menu: { items: ITEMS, combos: [plate] } }), {
    at: NOON_WED,
    locationId: "loc-panda",
    mealsRemaining: 1
  });
  const rec = result.recommendations[0];
  assert.equal(rec?.combo?.id, "c-px-6");
  assert.deepEqual(
    rec?.items.filter((i) => i.combo_part !== null).map((i) => [i.meal_id, i.quantity, i.combo_part]),
    [
      ["px-orange", 2, "entree"],
      ["px-rice", 0.5, "base"],
      ["px-greens", 0.5, "base"]
    ]
  );
  const extra = rec?.items.filter((i) => i.combo_part === null) ?? [];
  assert.ok(extra.every((i) => i.meal_role === "side"), "only a side can be added to a combo here");
  assert.equal(rec?.nutrition.calories, 1285 + extra.length * 200);
});

test("fixed combos give the same output for the same or reordered inputs", async () => {
  const reordered = {
    ...SANDWICH_MEAL,
    contents: {
      ...(SANDWICH_MEAL.contents as ComboContents),
      components: [
        { meal: "cfa-sandwich", servings: 1 },
        { slot: "side" as const, choices: ["cfa-fries", "cfa-fruit"], default: "cfa-fries" },
        { slot: "drink" as const, choices: ["cfa-tea"], default: "cfa-tea" }
      ]
    }
  };
  const first = await recommend(cfaData(), { at: NOON_WED, limit: 10 });
  const second = await recommend(
    cfaData([reordered], { menu: { items: [...CFA_ITEMS].reverse(), combos: [reordered] } }),
    { at: NOON_WED, limit: 10 }
  );
  assert.deepEqual(second, first);
});

test("each request uses the latest saved target, balance and today's spending", async () => {
  const fit = item("fit", "Subway", [750, 40, 95, 25], { price: 12, locationId: "loc-sub" });
  const cheap = item("cheap", "Subway", [700, 36, 88, 23], { price: 4, locationId: "loc-sub" });
  const run = (profile: RecommendationData["profile"], spent: number) =>
    recommend(
      data({
        profile,
        locations: [location("loc-sub", "Subway", allDay)],
        menu: { items: [fit, cheap], combos: [] },
        todayLogs: [{ price: spent, calories: 500, protein_g: 20, carbs_g: 60, fat_g: 20 }]
      }),
      { at: NOON_WED, limit: 1, mealsRemaining: 2 }
    );
  const pick = async (profile: RecommendationData["profile"], spent: number) =>
    (await run(profile, spent)).recommendations[0]?.items.map((i) => i.meal_id);

  assert.deepEqual(await pick({ dining_dollars_balance: 100, daily_spending_target: 30 }, 5), ["fit"]);
  // A lower daily target, then more spending today, then a smaller balance each change the pick.
  assert.deepEqual(await pick({ dining_dollars_balance: 100, daily_spending_target: 10 }, 5), ["cheap"]);
  assert.deepEqual(await pick({ dining_dollars_balance: 100, daily_spending_target: 30 }, 25), ["cheap"]);
  assert.deepEqual(await pick({ dining_dollars_balance: 8, daily_spending_target: null }, 5), ["cheap"]);
  // With no target, nothing is ever labeled over budget.
  const noTarget = await run({ dining_dollars_balance: 100, daily_spending_target: null }, 50);
  assert.equal(noTarget.recommendations[0]?.over_budget_by, 0);
});
