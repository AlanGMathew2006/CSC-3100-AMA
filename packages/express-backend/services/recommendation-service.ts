import type { SupabaseClient } from "@supabase/supabase-js";
import highsModule from "highs";
import {
  diningClock,
  getOpenStatus,
  isBuildYourOwnCombo,
  isMealAllowed,
  macroMatch,
  MACROS,
  servingWindowStatus,
  startOfDiningDay,
  type ComboSlot,
  type DietaryPreferences,
  type Macro,
  type MacroValues,
  type MealRole,
  type MealTargetsResponse,
  type MenuCombo,
  type MenuItem,
  type OpenStatus,
  type Recommendation,
  type RecommendationItem,
  type RecommendationsResponse,
  type SkippedLocation,
  type WeeklyHours
} from "@csc-3100-ama/shared";
import { getMenu } from "./menu-service.js";
import {
  getGoals,
  getPreferences,
  getProfile,
  listMealLogs
} from "./user-service.js";
import { fromDatabaseError } from "./http-error.js";

// Meal recommender (US-03/US-05/US-07): a small mixed-integer "diet problem" per dining location,
// solved with HiGHS. Deterministic and explainable; no AI services are involved.
// See the "Recommendation algorithm" section in CONTEXT.md.

// ---------- Targets and budget for the next meal ----------

const round = (value: number, places: number) =>
  Math.round(value * 10 ** places) / 10 ** places;

// Before 11:00 -> 3 meals left today, before 16:00 -> 2, otherwise 1 (Los Angeles time).
export function defaultMealsRemaining(at: Date): number {
  const { minute } = diningClock(at);
  if (minute < 11 * 60) return 3;
  if (minute < 16 * 60) return 2;
  return 1;
}

export interface LoggedMeal {
  price: number | null;
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
}

// remaining = goal - eaten today (floored at 0); target = remaining / meals left.
// Macros with no goal stay null. A log with an unknown value adds nothing for that macro.
export function mealTargets(
  goals: MacroValues | null,
  todayLogs: LoggedMeal[],
  mealsRemaining: number
): { targets: MacroValues; remaining: MacroValues } {
  const targets: MacroValues = {};
  const remaining: MacroValues = {};
  for (const macro of MACROS) {
    const goal = goals?.[macro];
    if (goal == null) {
      targets[macro] = null;
      remaining[macro] = null;
      continue;
    }
    const eaten = todayLogs.reduce(
      (sum, log) => sum + Number(log[macro] ?? 0),
      0
    );
    const left = Math.max(0, Number(goal) - eaten);
    remaining[macro] = round(left, 1);
    targets[macro] = round(left / mealsRemaining, 1);
  }
  return { targets, remaining };
}

// B = min(balance, daily target - spent today); just the balance when there is no daily target.
export function mealBudget(
  balance: number,
  dailyTarget: number | null,
  spentToday: number
): number {
  const budget =
    dailyTarget == null
      ? balance
      : Math.min(balance, dailyTarget - spentToday);
  return round(budget, 2);
}

export interface ObjectiveWeights {
  under: Record<Macro, number>;
  over: Record<Macro, number>;
  lambda: number; // weight of cost / budget
  overBudget: number; // weight of spending past today's daily target / that target
}

// Defaults wu = wo = 1, lambda = 0.1 and overBudget = 1 (going a whole daily target over weighs as
// much as missing a macro entirely); nutrition_priorities from onboarding adjust them.
export function objectiveWeights(priorities: string[]): ObjectiveWeights {
  const ones = () =>
    Object.fromEntries(MACROS.map((m) => [m, 1])) as Record<Macro, number>;
  const weights: ObjectiveWeights = {
    under: ones(),
    over: ones(),
    lambda: 0.1,
    overBudget: 1
  };
  if (priorities.includes("High protein")) {
    weights.under.protein_g = 3;
    weights.over.protein_g = 0.2;
  }
  if (priorities.includes("Lower calorie")) weights.over.calories = 3;
  if (priorities.includes("Budget-friendly")) {
    weights.lambda = 0.5;
    weights.overBudget = 3;
  }
  // "Balanced" keeps the defaults.
  return weights;
}

// ---------- Model building (pure; testable without the solver) ----------

type Nutrition = Record<Macro, number>;

// Roles the optimizer may use on their own. Desserts and sauces are never recommended.
export const RECOMMENDABLE_ROLES = ["main", "side", "drink"] as const;
export type RecommendableRole = (typeof RECOMMENDABLE_ROLES)[number];

export interface StandaloneOption {
  id: string;
  name: string;
  price: number;
  nutrition: Nutrition;
  role: RecommendableRole;
}

export interface ComponentOption {
  id: string;
  name: string;
  part: "base" | "entree";
  nutrition: Nutrition;
}

export interface ComboOption {
  id: string;
  name: string;
  price: number;
  base_count: number;
  entree_count: number;
}

// One choice for a fixed combo's side or drink slot (included in the combo price).
export interface SlotChoiceOption {
  id: string;
  name: string;
  nutrition: Nutrition;
  role: MealRole;
}

// A fixed-content combo (Panda #1-#6 Plates, Chick-fil-A meals): fixed parts plus slots where
// exactly one choice is picked.
export interface FixedComboOption {
  id: string;
  name: string;
  price: number;
  parts: {
    id: string;
    name: string;
    servings: number;
    nutrition: Nutrition;
    role: MealRole;
    part: "base" | "entree";
  }[];
  slots: { slot: ComboSlot; choices: SlotChoiceOption[] }[];
}

export interface ModelInput {
  standalone: StandaloneOption[];
  components: ComponentOption[];
  combos: ComboOption[];
  fixedCombos?: FixedComboOption[];
  targets: MacroValues;
  // Hard limit on the meal's cost: the tracked Dining Dollars balance.
  budget: number;
  weights: ObjectiveWeights;
  // What the cost term divides by (default `budget`).
  costScale?: number;
  // Today's daily target, as a soft limit: `left` is the target minus what was spent today (may be
  // 0 or less); spending past it is penalized per `scale` (the daily target) but still allowed.
  daily?: { left: number; scale: number } | null;
}

export type ModelVariable =
  | { kind: "item"; option: StandaloneOption }
  | { kind: "combo"; option: ComboOption }
  | { kind: "component"; option: ComponentOption }
  | { kind: "fixed_combo"; option: FixedComboOption }
  | { kind: "slot_choice"; option: SlotChoiceOption; slot: ComboSlot };

export interface BuiltModel {
  lp: string;
  variables: Record<string, ModelVariable>; // LP variable name -> meal / combo
}

export const MAX_MAIN_QUANTITY = 2; // e.g. two of the same taco
export const MAX_OTHER_QUANTITY = 1; // sides and drinks
export const MAX_MAINS = 2; // mains + combos
export const MAX_ITEMS = 4;

const byId = <T extends { id: string }>(list: T[]) =>
  [...list].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

// Fixed decimal text, so the LP string never uses exponent notation.
const num = (value: number) => String(round(value, 6));

// [[3, "x0"], [-1, "y0"]] -> "3 x0 - 1 y0"; zero coefficients are dropped.
function linear(terms: [number, string][]): string {
  return terms
    .map(([coef, name]) => [round(coef, 6), name] as const)
    .filter(([coef]) => coef !== 0)
    .map(
      ([coef, name], i) =>
        `${coef < 0 ? "- " : i === 0 ? "" : "+ "}${num(Math.abs(coef))} ${name}`
    )
    .join(" ");
}

// Fixed parts' nutrition, each times its servings.
const fixedNutrition = (combo: FixedComboOption): Nutrition =>
  Object.fromEntries(
    MACROS.map((m) => [
      m,
      combo.parts.reduce((sum, part) => sum + part.nutrition[m] * part.servings, 0)
    ])
  ) as Nutrition;

// Builds the goal-programming MILP for one location as CPLEX LP text.
// Returns null when no meal is possible (every meal needs a main or a combo).
export function buildModel(input: ModelInput): BuiltModel | null {
  const standalone = byId(input.standalone);
  const components = input.combos.length ? byId(input.components) : [];
  const combos = components.length ? byId(input.combos) : [];
  const fixedCombos = byId(input.fixedCombos ?? []).map((combo) => ({
    ...combo,
    slots: combo.slots.map((slot) => ({ ...slot, choices: byId(slot.choices) }))
  }));
  if (
    !standalone.some((o) => o.role === "main") &&
    combos.length === 0 &&
    fixedCombos.length === 0
  )
    return null;

  const variables: Record<string, ModelVariable> = {};
  const x = standalone.map((option, i) => {
    variables[`x${i}`] = { kind: "item", option };
    return `x${i}`;
  });
  const y = combos.map((option, i) => {
    variables[`y${i}`] = { kind: "combo", option };
    return `y${i}`;
  });
  const z = components.map((option, i) => {
    variables[`z${i}`] = { kind: "component", option };
    return `z${i}`;
  });
  // w_m = 1 when fixed combo m is picked; s_{m,k,j} = 1 when choice j fills its slot k.
  const w = fixedCombos.map((option, i) => {
    variables[`w${i}`] = { kind: "fixed_combo", option };
    return `w${i}`;
  });
  const s = fixedCombos.flatMap((combo, i) =>
    combo.slots.flatMap((slot, k) =>
      slot.choices.map((option, j) => {
        const name = `s${i}_${k}_${j}`;
        variables[name] = { kind: "slot_choice", option, slot: slot.slot };
        return { name, combo: i, slotIndex: k, slot: slot.slot, option };
      })
    )
  );
  const fixed = fixedCombos.map(fixedNutrition);

  const budget = input.budget;
  const objective: [number, string][] = [];
  const constraints: string[] = [];

  for (const macro of MACROS) {
    const target = input.targets[macro];
    if (target == null) continue; // no goal for this macro
    const scale = Math.max(target, 1);
    // A target of 0 only penalizes going over.
    const under = target === 0 ? 0 : input.weights.under[macro];
    objective.push([under / scale, `under_${macro}`]);
    objective.push([input.weights.over[macro] / scale, `over_${macro}`]);
    const terms: [number, string][] = [
      ...standalone.map((o, i): [number, string] => [o.nutrition[macro], x[i] as string]),
      ...components.map((o, i): [number, string] => [o.nutrition[macro], z[i] as string]),
      ...fixed.map((n, i): [number, string] => [n[macro], w[i] as string]),
      ...s.map((v): [number, string] => [v.option.nutrition[macro], v.name]),
      [-1, `over_${macro}`],
      [1, `under_${macro}`]
    ];
    constraints.push(`macro_${macro}: ${linear(terms)} = ${num(target)}`);
  }

  // Cost term keeps the result from being just the cheapest meal (CONTEXT.md rule 5).
  const costTerms: [number, string][] = [
    ...standalone.map((o, i): [number, string] => [o.price, x[i] as string]),
    ...combos.map((o, i): [number, string] => [o.price, y[i] as string]),
    ...fixedCombos.map((o, i): [number, string] => [o.price, w[i] as string])
  ];
  const costScale = input.costScale ?? budget;
  for (const [price, name] of costTerms) {
    objective.push([(input.weights.lambda * price) / costScale, name]);
  }
  constraints.push(`budget: ${linear(costTerms)} <= ${num(budget)}`);
  // Spending past today's target ranks a meal lower instead of hiding it.
  if (input.daily) {
    objective.push([input.weights.overBudget / Math.max(input.daily.scale, 1), "over_budget"]);
    constraints.push(
      `daily_budget: ${linear([...costTerms, [-1, "over_budget"]])} <= ${num(input.daily.left)}`
    );
  }

  // At most one combo of any kind per meal.
  if (y.length || w.length) {
    constraints.push(
      `one_combo: ${linear([...y, ...w].map((name): [number, string] => [1, name]))} <= 1`
    );
  }
  if (combos.length) {
    for (const part of ["base", "entree"] as const) {
      const count = (c: ComboOption) =>
        part === "base" ? c.base_count : c.entree_count;
      const terms: [number, string][] = [
        ...components.flatMap((o, i): [number, string][] =>
          o.part === part ? [[1, z[i] as string]] : []
        ),
        ...combos.map((c, i): [number, string] => [-count(c), y[i] as string])
      ];
      if (terms.some(([coef]) => coef !== 0)) {
        constraints.push(`${part}s: ${linear(terms)} = 0`);
      }
    }
  }

  // A picked fixed combo fills each of its slots with exactly one choice.
  fixedCombos.forEach((combo, i) =>
    combo.slots.forEach((slot, k) => {
      const terms: [number, string][] = [
        ...s
          .filter((v) => v.combo === i && v.slotIndex === k)
          .map((v): [number, string] => [1, v.name]),
        [-1, w[i] as string]
      ];
      constraints.push(`slot_${w[i]}_${slot.slot}: ${linear(terms)} = 0`);
    })
  );

  // Every meal has 1-2 mains (a combo counts as one), at most one side and one drink. A fixed
  // combo's side and drink slots count as its side and drink.
  const ofRole = (role: RecommendableRole) => [
    ...standalone.flatMap((o, i): [number, string][] =>
      o.role === role ? [[1, x[i] as string]] : []
    ),
    ...s.flatMap((v): [number, string][] => (v.slot === role ? [[1, v.name]] : []))
  ];
  const mains = [
    ...ofRole("main"),
    ...[...y, ...w].map((name): [number, string] => [1, name])
  ];
  constraints.push(`min_mains: ${linear(mains)} >= 1`);
  constraints.push(`max_mains: ${linear(mains)} <= ${MAX_MAINS}`);
  for (const role of ["side", "drink"] as const) {
    const terms = ofRole(role);
    if (terms.length) constraints.push(`max_${role}s: ${linear(terms)} <= 1`);
  }
  const counted = [...x, ...y, ...w].map((name): [number, string] => [1, name]);
  constraints.push(`max_items: ${linear(counted)} <= ${MAX_ITEMS}`);

  const maxParts = Math.max(
    0,
    ...combos.map((c) => Math.max(c.base_count, c.entree_count))
  );
  const bounds = [
    ...x.map(
      (name, i) =>
        ` 0 <= ${name} <= ${standalone[i]?.role === "main" ? MAX_MAIN_QUANTITY : MAX_OTHER_QUANTITY}`
    ),
    ...z.map((name) => ` 0 <= ${name} <= ${maxParts}`)
  ];

  const lines = [
    "Minimize",
    ` obj: ${linear(objective) || `0 ${x[0] ?? y[0] ?? w[0]}`}`,
    "Subject To",
    ...constraints.map((c) => ` ${c}`),
    "Bounds",
    ...bounds,
    ...(x.length || z.length ? ["Generals", ` ${[...x, ...z].join(" ")}`] : []),
    ...(y.length || w.length
      ? ["Binaries", ` ${[...y, ...w, ...s.map((v) => v.name)].join(" ")}`]
      : []),
    "End"
  ];
  return { lp: lines.join("\n"), variables };
}

// ---------- Solving ----------

// highs ships CommonJS-style types, so under NodeNext its default import is typed as the module
// namespace. At runtime the ESM build's default export is the loader function itself.
const loadHighs = highsModule as unknown as typeof highsModule.default;

// Loaded once per process; the WebAssembly module is reused for every solve.
const highsReady = loadHighs();

export interface ModelSolution {
  status: string;
  objective: number;
  values: Record<string, number>; // rounded integer value per model variable
}

export async function solveModel(model: BuiltModel): Promise<ModelSolution> {
  const highs = await highsReady;
  const result = highs.solve(model.lp, {
    output_flag: false,
    mip_rel_gap: 1e-6
  });
  if (result.Status !== "Optimal") {
    return { status: result.Status, objective: Infinity, values: {} };
  }
  const values: Record<string, number> = {};
  for (const name of Object.keys(model.variables)) {
    values[name] = Math.round(result.Columns[name]?.Primal ?? 0);
  }
  return {
    status: result.Status,
    objective: round(result.ObjectiveValue, 6),
    values
  };
}

// ---------- Recommending ----------

export interface LocationRecord {
  id: string;
  name: string;
  restaurant: string | null;
  campus_area: string | null;
  accepts_dining_dollars: boolean;
  hours: WeeklyHours | null;
}

export interface RecommendationData {
  profile: {
    dining_dollars_balance: number | null;
    daily_spending_target: number | null;
  } | null;
  goals: MacroValues | null;
  preferences:
    | (DietaryPreferences & {
        preferred_location_ids?: string[] | null;
        nutrition_priorities?: string[] | null;
      })
    | null;
  todayLogs: LoggedMeal[];
  locations: LocationRecord[];
  menu: { items: MenuItem[]; combos: MenuCombo[] };
}

export interface RecommendationOptions {
  at: Date;
  limit?: number;
  locationId?: string;
  mealsRemaining?: number;
}

const fullNutrition = (item: MenuItem): Nutrition | null =>
  MACROS.every((m) => item[m] != null)
    ? (Object.fromEntries(
        MACROS.map((m) => [m, Number(item[m])])
      ) as Nutrition)
    : null;

// Combos come in two kinds. Build-your-own (isBuildYourOwnCombo in shared: Bowl / Plate / Bigger
// Plate) are filled from the restaurant's base and entree servings. Fixed-content combos (Panda
// #1-#6 Plates, Chick-fil-A meals) use their contents from data/combo_contents.json, and only when
// those are verified; Taco Bell combos and Panda #4 are not verified yet, so they are never used.
// Every fixed part and slot choice must pass the same filters as a standalone item.
function fixedComboOption(
  combo: MenuCombo,
  allowed: Map<string, MenuItem>
): FixedComboOption | null {
  const contents = combo.contents;
  if (!contents?.verified || isBuildYourOwnCombo(combo)) return null;
  const parts: FixedComboOption["parts"] = [];
  const slots: FixedComboOption["slots"] = [];
  for (const component of contents.components) {
    if ("meal" in component) {
      const item = allowed.get(component.meal);
      const nutrition = item && fullNutrition(item);
      if (!item || !nutrition) return null; // a part is filtered out or has unknown nutrition
      parts.push({
        id: item.id,
        name: item.name,
        servings: component.servings,
        nutrition,
        role: item.meal_role ?? "main",
        part: item.meal_component ?? "entree"
      });
      continue;
    }
    // An unavailable choice is dropped; a slot with no choice left makes the combo ineligible.
    const choices = component.choices.flatMap((id): SlotChoiceOption[] => {
      const item = allowed.get(id);
      const nutrition = item && fullNutrition(item);
      return item && nutrition
        ? [{ id: item.id, name: item.name, nutrition, role: item.meal_role ?? component.slot }]
        : [];
    });
    if (choices.length === 0) return null;
    slots.push({ slot: component.slot, choices });
  }
  return { id: combo.id, name: combo.name, price: Number(combo.price), parts, slots };
}

export function computeMealTargets(
  data: RecommendationData,
  options: RecommendationOptions
): MealTargetsResponse {
  const mealsRemaining =
    options.mealsRemaining ?? defaultMealsRemaining(options.at);
  const { targets, remaining } = mealTargets(
    data.goals,
    data.todayLogs,
    mealsRemaining
  );
  const spentToday = round(
    data.todayLogs.reduce((sum, log) => sum + Number(log.price ?? 0), 0),
    2
  );
  return {
    targets,
    remaining,
    meals_remaining: mealsRemaining,
    budget: mealBudget(
      Number(data.profile?.dining_dollars_balance ?? 0),
      data.profile?.daily_spending_target == null
        ? null
        : Number(data.profile.daily_spending_target),
      spentToday
    ),
    spent_today: spentToday
  };
}

const money = (value: number) => `$${value.toFixed(2)}`;

// One plain-English line built from the Macro Match result. It leads with the macro the user cares
// about most: protein for "High protein", calories for "Lower calorie", the overall match for
// "Balanced", and protein otherwise.
export function explain(
  match: Recommendation["macro_match"],
  totalPrice: number,
  budget: number,
  priorities: string[] = []
): string {
  const protein = match.breakdown.protein_g.pct_of_target;
  const calories = match.breakdown.calories.pct_of_target;
  const highProtein = priorities.includes("High protein");
  const lowerCalorie = priorities.includes("Lower calorie");
  const proteinLine = `Covers ${protein}% of your remaining protein for this meal`;
  const calorieLine = `Uses ${calories}% of your remaining calories for this meal`;

  let nutrition: string;
  if (highProtein && lowerCalorie && protein != null && calories != null) {
    nutrition = `Covers ${protein}% of your remaining protein with ${calories}% of your remaining calories`;
  } else if (lowerCalorie && calories != null) {
    nutrition = calorieLine;
  } else if (!highProtein && priorities.includes("Balanced") && match.score != null) {
    nutrition = `Balances your macros for this meal (Macro Match ${match.score})`;
  } else if (protein != null) {
    nutrition = proteinLine;
  } else if (calories != null) {
    nutrition = calorieLine;
  } else {
    nutrition = "Fits your dietary filters";
  }

  const left = round(budget - totalPrice, 2);
  const spend =
    left > 0
      ? `stays ${money(left)} under today's budget`
      : left === 0
        ? "uses the rest of today's budget"
        : `is ${money(-left)} over today's budget`;
  return `${nutrition} and ${spend}.`;
}

// Main item first: mains and entrees, then the combo base, sides, drinks; then larger
// quantity, more calories, and name, so titles lead with what the meal is.
const ROLE_ORDER = { main: 0, side: 2, drink: 3, dessert: 4, sauce: 5 } as const;
const itemRank = (item: RecommendationItem) =>
  item.combo_part === "base" ? 1 : ROLE_ORDER[item.meal_role];

function toRecommendation(
  location: LocationRecord & { open_status: OpenStatus },
  model: BuiltModel,
  solution: ModelSolution,
  targets: MacroValues,
  budget: number,
  priorities: string[]
): Recommendation {
  const items: RecommendationItem[] = [];
  const calories = new Map<RecommendationItem, number>(); // for ordering only
  let combo: Recommendation["combo"] = null;
  let totalPrice = 0;
  const nutrition = Object.fromEntries(
    MACROS.map((m) => [m, 0])
  ) as Nutrition;

  for (const [name, variable] of Object.entries(model.variables)) {
    const quantity = solution.values[name] ?? 0;
    if (quantity <= 0) continue;
    if (variable.kind === "combo" || variable.kind === "fixed_combo") {
      combo = {
        id: variable.option.id,
        name: variable.option.name,
        price: variable.option.price
      };
      totalPrice += variable.option.price;
      if (variable.kind === "combo") continue;
      // Fixed parts are listed like build-your-own parts: priced "in combo".
      for (const part of variable.option.parts) {
        for (const macro of MACROS)
          nutrition[macro] += part.nutrition[macro] * part.servings;
        items.push({
          meal_id: part.id,
          name: part.name,
          quantity: part.servings,
          unit_price: null,
          combo_part: part.part,
          meal_role: part.role
        });
        calories.set(items[items.length - 1] as RecommendationItem, part.nutrition.calories * part.servings);
      }
      continue;
    }
    if (variable.kind === "slot_choice") {
      const { option } = variable;
      for (const macro of MACROS) nutrition[macro] += option.nutrition[macro] * quantity;
      items.push({
        meal_id: option.id,
        name: option.name,
        quantity,
        unit_price: null,
        combo_part: variable.slot,
        meal_role: option.role
      });
      calories.set(items[items.length - 1] as RecommendationItem, option.nutrition.calories * quantity);
      continue;
    }
    const { option } = variable;
    for (const macro of MACROS)
      nutrition[macro] += option.nutrition[macro] * quantity;
    if (variable.kind === "item") totalPrice += variable.option.price * quantity;
    items.push({
      meal_id: option.id,
      name: option.name,
      quantity,
      unit_price: variable.kind === "item" ? variable.option.price : null,
      combo_part: variable.kind === "component" ? variable.option.part : null,
      meal_role: variable.kind === "item" ? variable.option.role : "main"
    });
    calories.set(items[items.length - 1] as RecommendationItem, option.nutrition.calories * quantity);
  }
  items.sort(
    (a, b) =>
      itemRank(a) - itemRank(b) ||
      b.quantity - a.quantity ||
      (calories.get(b) ?? 0) - (calories.get(a) ?? 0) ||
      a.name.localeCompare(b.name)
  );

  const totals = Object.fromEntries(
    MACROS.map((m) => [m, round(nutrition[m], 1)])
  ) as Nutrition;
  const total = round(totalPrice, 2);
  const match = macroMatch(totals, targets);
  return {
    location: {
      id: location.id,
      name: location.name,
      campus_area: location.campus_area,
      open_status: location.open_status
    },
    combo,
    items,
    total_price: total,
    nutrition: totals,
    targets,
    macro_match: match,
    explanation: explain(match, total, budget, priorities),
    over_budget_by: Math.max(round(total - budget, 2), 0),
    objective: solution.objective
  };
}

export async function recommend(
  data: RecommendationData,
  options: RecommendationOptions
): Promise<RecommendationsResponse> {
  const base = computeMealTargets(data, options);
  const empty = (
    reason: RecommendationsResponse["reason"],
    skipped: SkippedLocation[] = []
  ): RecommendationsResponse => ({
    ...base,
    recommendations: [],
    reason,
    skipped
  });
  // The tracked balance is a hard limit; today's daily target only ranks (see buildModel).
  const balance = Number(data.profile?.dining_dollars_balance ?? 0);
  if (balance <= 0) return empty("no_balance");
  const dailyTarget =
    data.profile?.daily_spending_target == null
      ? null
      : Number(data.profile.daily_spending_target);
  const dailyLeft =
    dailyTarget == null ? null : round(dailyTarget - base.spent_today, 2);
  // Kept as before while money is left today; past the target, cost is scaled by the target.
  const costScale =
    base.budget > 0 ? base.budget : Math.max(dailyTarget ?? balance, 1);
  // "Today's budget" in explanations: min(balance, what's left of the target) as before, or what's
  // left of the target (0 or less) once it's used up, so a meal past it reads "$X over".
  const shownBudget =
    dailyLeft == null ? balance : dailyLeft > 0 ? Math.min(balance, dailyLeft) : dailyLeft;

  const prefs = data.preferences ?? {};
  const priorities = prefs.nutrition_priorities ?? [];
  const weights = objectiveWeights(priorities);
  const preferred = new Set(prefs.preferred_location_ids ?? []);
  const skipped: SkippedLocation[] = [];
  const skip = (location: LocationRecord, reason: string) =>
    skipped.push({
      location_id: location.id,
      location_name: location.name,
      reason
    });

  const candidates = [...data.locations]
    .sort((a, b) => a.name.localeCompare(b.name))
    .filter((location) =>
      options.locationId
        ? location.id === options.locationId
        : preferred.size === 0 || preferred.has(location.id)
    )
    .map((location) => ({
      ...location,
      open_status: getOpenStatus(location.hours, options.at)
    }))
    .filter((location) => {
      if (location.open_status === "closed") {
        skip(location, "Closed right now");
        return false;
      }
      if (!location.accepts_dining_dollars) {
        skip(location, "Doesn't take Dining Dollars");
        return false;
      }
      return true;
    });
  if (candidates.length === 0)
    return empty("no_eligible_locations", skipped);

  // Only items being served right now: a breakfast item after its window, or one whose serving
  // time is unknown (e.g. Subway breakfast), is never recommended. Locations here are already open
  // (or have unknown hours, see above), so the item's own window decides.
  const servedNow = (windows: MenuItem["serving_windows"]) =>
    servingWindowStatus(windows, options.at) === "open";
  const allowed = data.menu.items.filter(
    (item) => isMealAllowed(item, prefs) && servedNow(item.serving_windows)
  );
  const allowedById = new Map(allowed.map((item) => [item.id, item]));
  const recommendations: Recommendation[] = [];

  for (const location of candidates) {
    const standalone: StandaloneOption[] = allowed.flatMap((item) => {
      const offering = item.offerings.find(
        (o) => o.location_id === location.id
      );
      const nutrition = fullNutrition(item);
      // Desserts, sauces, items without a role, and free-with-a-meal extras (even if a price is
      // added later) are never recommended on their own.
      const role = (RECOMMENDABLE_ROLES as readonly string[]).includes(item.meal_role ?? "")
        ? (item.meal_role as RecommendableRole)
        : null;
      return offering && nutrition && role && !item.meal_component && !item.free_with_meal
        ? [{ id: item.id, name: item.name, price: Number(offering.price), nutrition, role }]
        : [];
    });
    const components: ComponentOption[] = allowed.flatMap((item) => {
      const nutrition = fullNutrition(item);
      return item.meal_component &&
        item.restaurant === location.restaurant &&
        nutrition
        ? [{ id: item.id, name: item.name, part: item.meal_component, nutrition }]
        : [];
    });
    const combos: ComboOption[] = data.menu.combos
      .filter(
        (c) =>
          c.restaurant === location.restaurant &&
          isBuildYourOwnCombo(c) &&
          servedNow(c.serving_windows)
      )
      .map((c) => ({
        id: c.id,
        name: c.name,
        price: Number(c.price),
        base_count: Number(c.base_count),
        entree_count: Number(c.entree_count)
      }))
      // A combo is only possible if the filters leave a base and an entree to put in it.
      .filter(
        (c) =>
          (c.base_count === 0 || components.some((o) => o.part === "base")) &&
          (c.entree_count === 0 || components.some((o) => o.part === "entree"))
      );

    const fixedCombos = data.menu.combos
      .filter(
        (c) =>
          c.restaurant === location.restaurant && servedNow(c.serving_windows)
      )
      .flatMap((c) => fixedComboOption(c, allowedById) ?? []);

    const model = buildModel({
      standalone,
      components,
      combos,
      fixedCombos,
      targets: base.targets,
      budget: balance,
      costScale,
      daily:
        dailyTarget == null || dailyLeft == null
          ? null
          : { left: dailyLeft, scale: dailyTarget },
      weights
    });
    if (!model) {
      skip(location, "No priced main dish or combo with nutrition info matches your filters");
      continue;
    }
    const solution = await solveModel(model);
    if (solution.status !== "Optimal") {
      skip(
        location,
        solution.status === "Infeasible"
          ? "Nothing here fits your budget"
          : `Solver stopped: ${solution.status}`
      );
      continue;
    }
    recommendations.push(
      toRecommendation(location, model, solution, base.targets, shownBudget, priorities)
    );
  }

  // Ties: objective, then cost, then location name.
  recommendations.sort(
    (a, b) =>
      a.objective - b.objective ||
      a.total_price - b.total_price ||
      a.location.name.localeCompare(b.location.name)
  );
  const limit = options.limit ?? 3;
  const top = recommendations.slice(0, limit);
  return top.length
    ? { ...base, recommendations: top, reason: null, skipped }
    : empty("no_feasible_meals", skipped);
}

// ---------- Loading (Supabase) ----------

export async function loadRecommendationData(
  db: SupabaseClient,
  userId: string,
  at: Date
): Promise<RecommendationData> {
  const [profile, goals, preferences, todayLogs, locations, menu] =
    await Promise.all([
      getProfile(db, userId),
      getGoals(db, userId),
      getPreferences(db, userId),
      listMealLogs(db, userId, { from: startOfDiningDay(at).toISOString() }),
      db
        .from("dining_locations")
        .select("id, name, restaurant, campus_area, accepts_dining_dollars, hours")
        .order("name"),
      getMenu(db, { at })
    ]);
  if (locations.error) throw fromDatabaseError(locations.error);
  return {
    profile: profile as RecommendationData["profile"],
    goals: goals as MacroValues | null,
    preferences: preferences as RecommendationData["preferences"],
    todayLogs: todayLogs as unknown as LoggedMeal[],
    locations: locations.data as LocationRecord[],
    menu
  };
}

export async function getRecommendations(
  db: SupabaseClient,
  userId: string,
  options: RecommendationOptions
) {
  return recommend(
    await loadRecommendationData(db, userId, options.at),
    options
  );
}

export async function getMealTargets(
  db: SupabaseClient,
  userId: string,
  options: RecommendationOptions
) {
  return computeMealTargets(
    await loadRecommendationData(db, userId, options.at),
    options
  );
}
