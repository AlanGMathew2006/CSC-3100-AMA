import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addExcludedFood, toggleAllergen } from "./avoidance.js";
import {
  changedGoals,
  DEFAULT_ONBOARDING_VALUES,
  goalValues,
  onboardingInput,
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
