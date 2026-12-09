import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EMPTY_PREFERENCES } from "./onboarding.js";
import {
  DISPLAY_NAME_ERRORS,
  displayNameProblem,
  dollarsSummary,
  loadProfileValues,
  profileSectionChanged,
  profileSectionSave,
  profileSectionSummary,
  profileValues,
  sendProfileSection,
  type ProfileValues,
} from "./profile-sections.js";

// Mock data only.
const loaded: ProfileValues = {
  name: "Test Student",
  money: { balance: "412.5", target: "25" },
  period: { termId: "", start: "", end: "" },
  goals: { calories: "2000", protein: "100", carbs: "250", fat: "70" },
  preferences: {
    ...EMPTY_PREFERENCES,
    nutrition_priorities: ["Balanced"],
    allergens: ["peanut"],
    excluded_foods: ["olives"],
    preferred_location_ids: ["loc-1"],
  },
};
const edit = (changes: Partial<ProfileValues>): ProfileValues => ({ ...loaded, ...changes });
const prefs = (changes: Partial<ProfileValues["preferences"]>) =>
  edit({ preferences: { ...loaded.preferences, ...changes } });

describe("displayNameProblem", () => {
  it("accepts a trimmed name of 1 to 60 characters", () => {
    assert.equal(displayNameProblem("Alan Mathew"), null);
    assert.equal(displayNameProblem("  Émile  "), null);
    assert.equal(displayNameProblem("x".repeat(60)), null);
  });

  it("rejects blanks, non-text, overlong names and control characters", () => {
    assert.equal(displayNameProblem("   "), DISPLAY_NAME_ERRORS.required);
    assert.equal(displayNameProblem(42), DISPLAY_NAME_ERRORS.required);
    assert.equal(displayNameProblem(null), DISPLAY_NAME_ERRORS.required);
    assert.equal(displayNameProblem("x".repeat(61)), DISPLAY_NAME_ERRORS.tooLong);
    assert.equal(displayNameProblem("Alan\nMathew"), DISPLAY_NAME_ERRORS.invalid);
  });
});

describe("profileSectionSave", () => {
  it("sends only a changed, trimmed name", () => {
    assert.deepEqual(profileSectionSave("name", loaded, edit({ name: "  Alan  " })), {
      ok: true,
      request: { profile: { display_name: "Alan" } },
    });
    assert.deepEqual(profileSectionSave("name", loaded, edit({ name: " Test Student " })), { ok: true, request: {} });
    assert.deepEqual(profileSectionSave("name", loaded, edit({ name: "" })), {
      ok: false,
      message: DISPLAY_NAME_ERRORS.required,
    });
  });

  it("sends only the money fields and period that changed, with the Profile checks", () => {
    assert.deepEqual(profileSectionSave("dollars", loaded, edit({ money: { balance: "412.5", target: "20" } })), {
      ok: true,
      request: { profile: { daily_spending_target: 20 } },
    });
    const spring = { termId: "spring-2027", start: "2027-01-25", end: "2027-05-25" };
    assert.deepEqual(profileSectionSave("dollars", loaded, edit({ period: spring })), {
      ok: true,
      request: {
        profile: { budget_term_id: "spring-2027", budget_start_date: "2027-01-25", budget_end_date: "2027-05-25" },
      },
    });
    assert.deepEqual(profileSectionSave("dollars", loaded, edit({ money: { balance: "412.5", target: "" } })), {
      ok: false,
      message: "Enter a valid non-negative daily target.",
    });
    assert.deepEqual(profileSectionSave("dollars", loaded, edit({ period: { ...spring, end: "" } })), {
      ok: false,
      message: "Enter both a start and an end date for your Dining Dollars period.",
      periodField: "end",
    });
  });

  it("sends only the changed nutrition targets", () => {
    assert.deepEqual(profileSectionSave("nutrition", loaded, edit({ goals: { ...loaded.goals, protein: "120" } })), {
      ok: true,
      request: { goals: { protein_g: 120 } },
    });
    assert.deepEqual(profileSectionSave("nutrition", loaded, edit({ goals: { ...loaded.goals, fat: "7.5" } })), {
      ok: false,
      message: "Enter whole numbers for your nutrition goals.",
    });
  });

  it("sends only the section's own preference fields, so other sections stay as saved", () => {
    assert.deepEqual(profileSectionSave("diet", loaded, prefs({ dietary_restrictions: ["Vegan"], allergens: [] })), {
      ok: true,
      request: { preferences: { nutrition_priorities: ["Balanced"], dietary_restrictions: ["Vegan"] } },
    });
    assert.deepEqual(profileSectionSave("avoid", loaded, prefs({ excluded_foods: [] })), {
      ok: true,
      request: { preferences: { allergens: ["peanut"], excluded_foods: [] } },
    });
    assert.deepEqual(profileSectionSave("locations", loaded, prefs({ preferred_location_ids: [] })), {
      ok: true,
      request: { preferences: { preferred_location_ids: [] } },
    });
    assert.deepEqual(profileSectionSave("diet", loaded, loaded), { ok: true, request: {} });
  });

  it("checks and sends the reminder fields together", () => {
    const reminders = prefs({ meal_reminder_days: ["mon"], lunch_reminder: "12:30" });
    assert.deepEqual(profileSectionSave("reminders", loaded, reminders), {
      ok: true,
      request: {
        preferences: { meal_reminder_days: ["mon"], breakfast_reminder: null, lunch_reminder: "12:30", dinner_reminder: null },
      },
    });
    const noDays = profileSectionSave("reminders", loaded, prefs({ lunch_reminder: "12:30" }));
    assert.equal(noDays.ok, false);
  });
});

describe("profileSectionChanged", () => {
  it("notices unsaved edits in the section only", () => {
    assert.equal(profileSectionChanged("name", loaded, edit({ name: "Test Student " })), false);
    assert.equal(profileSectionChanged("name", loaded, edit({ name: "Alan" })), true);
    assert.equal(profileSectionChanged("dollars", loaded, edit({ money: { balance: "400", target: "25" } })), true);
    assert.equal(profileSectionChanged("nutrition", loaded, edit({ money: { balance: "400", target: "25" } })), false);
    assert.equal(profileSectionChanged("avoid", loaded, prefs({ allergens: [] })), true);
    assert.equal(profileSectionChanged("diet", loaded, prefs({ allergens: [] })), false);
  });
});

describe("profileSectionSummary", () => {
  const locations = [{ id: "loc-1", name: "Chick-fil-A (1901 Marketplace)" }];

  it("shows each section's current value on its row", () => {
    const values = {
      ...prefs({ meal_reminder_days: ["mon", "tue"], lunch_reminder: "12:30", dinner_reminder: "18:00" }),
      period: { termId: "spring-2027", start: "2027-01-25", end: "2027-05-25" },
    };
    assert.equal(profileSectionSummary("name", values, locations), "Test Student");
    assert.equal(profileSectionSummary("dollars", values, locations), "Spring 2027, $412.50 left, $25.00/day");
    assert.equal(profileSectionSummary("nutrition", values, locations), "2000 cal, 100 g protein");
    assert.equal(profileSectionSummary("diet", values, locations), "Balanced");
    assert.equal(profileSectionSummary("avoid", values, locations), "Peanut, 1 food");
    assert.equal(profileSectionSummary("locations", values, locations), "Chick-fil-A (1901 Marketplace)");
    assert.equal(profileSectionSummary("reminders", values, locations), "Lunch 12:30 PM, Dinner 6:00 PM on 2 days");
  });

  it("says when a section is empty", () => {
    const empty = edit({
      money: { balance: "", target: "" },
      goals: { calories: "", protein: "", carbs: "", fat: "" },
      preferences: EMPTY_PREFERENCES,
    });
    assert.equal(dollarsSummary(empty), "No balance set, no daily target");
    assert.equal(profileSectionSummary("nutrition", empty, []), "Not set");
    assert.equal(profileSectionSummary("diet", empty, []), "None chosen");
    assert.equal(profileSectionSummary("avoid", empty, []), "Nothing to avoid");
    assert.equal(profileSectionSummary("locations", empty, []), "No preferred locations");
    assert.equal(profileSectionSummary("reminders", empty, []), "Off");
  });
});

describe("profileValues and sendProfileSection", () => {
  const profile = {
    id: "u1",
    display_name: null,
    dining_dollars_balance: 412.5,
    daily_spending_target: 25,
    onboarding_completed: true,
  } as unknown as Parameters<typeof profileValues>[1];

  it("builds the section values from what was loaded", () => {
    const values = profileValues("Test Student", profile, { calories: 2000, protein_g: 100 }, { allergens: ["milk"] });
    assert.deepEqual(values.money, { balance: "412.5", target: "25" });
    assert.deepEqual(values.period, { termId: "", start: "", end: "" });
    assert.deepEqual(values.goals, { calories: "2000", protein: "100", carbs: "", fat: "" });
    assert.deepEqual(values.preferences, { ...EMPTY_PREFERENCES, allergens: ["milk"] });
    assert.equal(profileValues("Test Student", profile, null, null).preferences.theme, "light");
  });

  it("loads the server's current profile, falling back to the signed-in one", async () => {
    const client = (current: unknown) => ({
      fetchPreferences: async () => ({ theme: "dark" }) as never,
      fetchProfile: async () => current as never,
      fetchGoals: async () => null,
    });
    const user = { email: "student@example.com", user_metadata: { full_name: "Sign Up Name" } };
    const fresh = await loadProfileValues(client({ ...profile, dining_dollars_balance: 389 }), profile, user);
    assert.equal(fresh.money.balance, "389");
    assert.equal(fresh.name, "Sign Up Name");
    assert.equal(fresh.preferences.theme, "dark");
    const fallback = await loadProfileValues(client(null), { ...profile, display_name: "Saved Name" }, user);
    assert.equal(fallback.money.balance, "412.5");
    assert.equal(fallback.name, "Saved Name");
  });

  it("calls only the endpoints the request needs and keeps what the server saved", async () => {
    const calls: string[] = [];
    const client = {
      updateProfile: async (fields: object) => {
        calls.push(`profile ${JSON.stringify(fields)}`);
        return { ...profile, display_name: "Alan", dining_dollars_balance: 400 } as never;
      },
      saveGoals: async () => {
        calls.push("goals");
        return {} as never;
      },
      updatePreferences: async (fields: object) => {
        calls.push(`preferences ${JSON.stringify(fields)}`);
        return { allergens: [] } as never;
      },
    };
    const saved = await sendProfileSection({ profile: { display_name: "Alan" } }, loaded, client);
    assert.deepEqual(calls, ['profile {"display_name":"Alan"}']);
    assert.equal(saved.name, "Alan");
    // The server's balance (a meal may have been logged meanwhile) replaces the loaded one.
    assert.deepEqual(saved.money, { balance: "400", target: "25" });
    assert.deepEqual(saved.preferences, loaded.preferences);

    calls.length = 0;
    const afterPreferences = await sendProfileSection({ preferences: { allergens: [] } }, loaded, client);
    assert.deepEqual(calls, ['preferences {"allergens":[]}']);
    assert.deepEqual(afterPreferences.preferences.allergens, []);
    assert.deepEqual(afterPreferences.preferences.excluded_foods, ["olives"]);
    assert.equal(afterPreferences.money, loaded.money);
  });
});
