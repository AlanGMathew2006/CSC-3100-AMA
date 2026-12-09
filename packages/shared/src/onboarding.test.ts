import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addExcludedFood, toggleAllergen } from "./avoidance.js";
import { EMPTY_BUDGET_PERIOD } from "./budget-period.js";
import {
  changedGoals,
  DEFAULT_ONBOARDING_VALUES,
  goalValues,
  ONBOARDING_STEPS,
  onboardingInput,
  onboardingReview,
  onboardingStepLabel,
  onboardingStepProblem,
  validateGoalEdits,
  validateOnboarding,
  validateProfileMoney,
} from "./onboarding.js";

const good = { ...DEFAULT_ONBOARDING_VALUES, balance: "500", target: "25.5" };

describe("validateOnboarding", () => {
  it("accepts the defaults with a balance and a target", () => {
    assert.equal(validateOnboarding(good), null);
  });

  it("flags blank, negative or non-numeric fields", () => {
    assert.deepEqual(validateOnboarding(DEFAULT_ONBOARDING_VALUES), {
      field: "balance",
      message: "Enter a number of 0 or more in every field.",
    });
    assert.equal(validateOnboarding({ ...good, fat: "-1" })?.field, "fat");
    assert.equal(validateOnboarding({ ...good, target: "abc" })?.field, "target");
  });

  it("requires whole numbers for nutrition goals but not for money", () => {
    assert.deepEqual(validateOnboarding({ ...good, protein: "99.5" }), {
      field: "protein",
      message: "Enter whole numbers for your nutrition goals.",
    });
  });
});

describe("onboardingStepProblem", () => {
  const spring = { termId: "spring-2027", start: "2027-01-25", end: "2027-05-25" };

  it("numbers the steps, Review included", () => {
    assert.equal(ONBOARDING_STEPS.length, 6);
    assert.equal(onboardingStepLabel("budget"), "Step 1 of 6");
    assert.equal(onboardingStepLabel("review"), "Step 6 of 6");
  });

  it("blocks the first step on the balance but not on the later daily target", () => {
    const blank = DEFAULT_ONBOARDING_VALUES;
    assert.deepEqual(onboardingStepProblem("budget", blank, EMPTY_BUDGET_PERIOD), {
      kind: "plan",
      step: "budget",
      field: "balance",
      message: "Enter a number of 0 or more in every field.",
    });
    assert.equal(onboardingStepProblem("budget", { ...blank, balance: "400" }, EMPTY_BUDGET_PERIOD), null);
    assert.equal(
      onboardingStepProblem("spending", { ...blank, balance: "400" }, EMPTY_BUDGET_PERIOD)?.field,
      "target",
    );
  });

  it("checks the Dining Dollars period on the first step, with the same messages", () => {
    const values = { ...DEFAULT_ONBOARDING_VALUES, balance: "400" };
    assert.deepEqual(onboardingStepProblem("budget", values, { ...EMPTY_BUDGET_PERIOD, start: "2027-02-01" }), {
      kind: "period",
      step: "budget",
      field: "end",
      message: "Enter both a start and an end date for your Dining Dollars period.",
    });
    assert.equal(onboardingStepProblem("budget", values, spring), null);
  });

  it("asks for whole-number targets on the nutrition step only", () => {
    const values = { ...good, protein: "99.5" };
    assert.equal(onboardingStepProblem("spending", values, EMPTY_BUDGET_PERIOD), null);
    assert.deepEqual(onboardingStepProblem("nutrition", values, EMPTY_BUDGET_PERIOD), {
      kind: "plan",
      step: "nutrition",
      field: "protein",
      message: "Enter whole numbers for your nutrition goals.",
    });
  });

  it("on Review reports the same first problem as the single form, with its step", () => {
    assert.equal(onboardingStepProblem("review", good, spring), null);
    const problem = onboardingStepProblem("review", { ...good, target: "" }, { ...spring, end: "" });
    assert.equal(problem?.step, "spending");
    assert.equal(problem?.field, "target");
    assert.equal(onboardingStepProblem("review", good, { ...spring, end: "" })?.step, "budget");
  });
});

describe("onboardingReview", () => {
  const none = { nutritionPriorities: [], dietaryRestrictions: [], preferredLocations: [], allergens: [], excludedFoods: [] };

  it("summarizes each step's answers", () => {
    const review = onboardingReview(
      { ...good, balance: "400", target: "25" },
      { termId: "spring-2027", start: "2027-01-25", end: "2027-05-25" },
      {
        nutritionPriorities: ["High protein"],
        dietaryRestrictions: ["Vegetarian"],
        preferredLocations: ["loc-1", "gone"],
        allergens: ["peanut", "tree_nut"],
        excludedFoods: ["mushroom"],
      },
      [{ id: "loc-1", name: "Chick-fil-A (1901 Marketplace)" }],
    );
    assert.deepEqual(review, [
      { step: "budget", title: "Your Dining Dollars", lines: ["Balance: $400.00", "Spring 2027: Jan 25, 2027 – May 25, 2027"] },
      { step: "spending", title: "Daily spending", lines: ["Daily target: $25.00"] },
      {
        step: "nutrition",
        title: "Nutrition",
        lines: ["2000 cal, 100 g protein, 250 g carbs, 70 g fat", "Priorities: High protein"],
      },
      { step: "avoid", title: "What you avoid", lines: ["Vegetarian, Peanut, Tree nuts, mushroom"] },
      { step: "locations", title: "Where you eat", lines: ["Chick-fil-A (1901 Marketplace), gone"] },
    ]);
  });

  it("says when optional answers were skipped, and labels typed dates as custom", () => {
    const review = onboardingReview(good, { termId: "", start: "2027-02-01", end: "2027-03-01" }, none, []);
    assert.deepEqual(review[0]?.lines, ["Balance: $500.00", "Custom dates: Feb 1, 2027 – Mar 1, 2027"]);
    assert.deepEqual(review[2]?.lines[1], "Priorities: none chosen");
    assert.deepEqual(review[3]?.lines, ["Nothing to avoid"]);
    assert.deepEqual(review[4]?.lines, ["No preferred locations"]);
    assert.deepEqual(onboardingReview(good, EMPTY_BUDGET_PERIOD, none, [])[0]?.lines[1], "No term or dates chosen");
  });
});

describe("onboardingInput", () => {
  it("builds the request body", () => {
    assert.deepEqual(
      onboardingInput(good, {
        nutritionPriorities: ["Balanced"],
        dietaryRestrictions: [],
        preferredLocations: ["loc-1"],
      }),
      {
        dining_dollars_balance: 500,
        daily_spending_target: 25.5,
        calories: 2000,
        protein_g: 100,
        carbs_g: 250,
        fat_g: 70,
        nutrition_priorities: ["Balanced"],
        dietary_restrictions: [],
        preferred_location_ids: ["loc-1"],
      },
    );
  });
});

describe("validateProfileMoney", () => {
  it("returns the message for the first bad field", () => {
    assert.equal(validateProfileMoney("10", "5"), null);
    assert.equal(validateProfileMoney("-1", "5"), "Enter a valid non-negative Dining Dollars balance.");
    assert.equal(validateProfileMoney("10", "x"), "Enter a valid non-negative daily target.");
  });

  it("rejects a cleared field instead of saving it as $0", () => {
    assert.equal(validateProfileMoney("", "5"), "Enter a valid non-negative Dining Dollars balance.");
    assert.equal(validateProfileMoney("10", "  "), "Enter a valid non-negative daily target.");
  });

  it("only checks the fields that changed when given the loaded values", () => {
    // A profile that never had a daily target can still save its other settings.
    const loaded = { balance: "276.38", target: "" };
    assert.equal(validateProfileMoney("276.38", "", loaded), null);
    assert.equal(validateProfileMoney("300", "", loaded), null);
    // ...but clearing a target that was set is still an error.
    assert.equal(
      validateProfileMoney("276.38", "", { balance: "276.38", target: "20" }),
      "Enter a valid non-negative daily target.",
    );
  });
});

describe("nutrition targets on the Profile page", () => {
  const saved = goalValues({ calories: 2000, protein_g: 100, carbs_g: 250, fat_g: 70 });

  it("shows the saved goals, and a goal that was never set as an empty field", () => {
    assert.deepEqual(saved, { calories: "2000", protein: "100", carbs: "250", fat: "70" });
    assert.deepEqual(goalValues({ calories: 1800, protein_g: null }), {
      calories: "1800",
      protein: "",
      carbs: "",
      fat: "",
    });
    assert.deepEqual(goalValues(null), { calories: "", protein: "", carbs: "", fat: "" });
  });

  it("sends only the changed goals, as numbers in the user_goals columns", () => {
    assert.deepEqual(changedGoals(saved, saved), {});
    assert.deepEqual(changedGoals(saved, { ...saved, protein: "150", fat: " 60 " }), {
      protein_g: 150,
      fat_g: 60,
    });
  });

  it("uses the onboarding rules: whole numbers of 0 or more", () => {
    assert.equal(validateGoalEdits(saved, saved), null);
    assert.equal(validateGoalEdits(saved, { ...saved, calories: "0" }), null);
    assert.deepEqual(validateGoalEdits(saved, { ...saved, protein: "-5" }), {
      field: "protein",
      message: "Enter a number of 0 or more for each nutrition target.",
    });
    assert.equal(validateGoalEdits(saved, { ...saved, carbs: "abc" })?.field, "carbs");
    assert.deepEqual(validateGoalEdits(saved, { ...saved, fat: "70.5" }), {
      field: "fat",
      message: "Enter whole numbers for your nutrition goals.",
    });
  });

  it("doesn't allow clearing a goal, but leaves a goal that was never set alone", () => {
    assert.equal(validateGoalEdits(saved, { ...saved, calories: "" })?.field, "calories");
    const partial = goalValues({ calories: 2000 });
    assert.equal(validateGoalEdits(partial, partial), null);
    assert.equal(validateGoalEdits(partial, { ...partial, calories: "2200" }), null);
    assert.deepEqual(changedGoals(partial, { ...partial, calories: "2200" }), { calories: 2200 });
  });
});

describe("allergen and avoided-food lists", () => {
  it("toggles allergen codes and treats older names as selected", () => {
    assert.deepEqual(toggleAllergen([], "milk"), ["milk"]);
    assert.deepEqual(toggleAllergen(["Nuts", "milk"], "tree_nut"), ["milk"]);
  });

  it("adds trimmed foods once, ignoring case", () => {
    assert.deepEqual(addExcludedFood([], "  Mushroom "), ["Mushroom"]);
    const list = ["Mushroom"];
    assert.equal(addExcludedFood(list, "mushroom"), list);
    assert.equal(addExcludedFood(list, "   "), list);
  });
});
