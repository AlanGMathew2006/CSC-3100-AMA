import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nutritionRingSegments, nutritionView, ringLegendText } from "./dashboard.js";
import type { DashboardData } from "./dashboard-types.js";

const zero = { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0, spent: 0 };
const log = { name: "Turkey", calories: 280, protein_g: 18 };
const data: DashboardData = {
  profile: null,
  goals: { calories: 2000, protein_g: 80, carbs_g: 240, fat_g: 90, fiber_g: null },
  today: { ...zero, calories: 280, protein_g: 18 },
  week: { ...zero, calories: 280, protein_g: 18 },
  recent_logs: [log],
  week_logs: [log],
};

describe("nutrients no logged meal lists", () => {
  it("read unavailable on the summary tiles, daily and weekly", () => {
    for (const view of ["daily", "weekly"] as const) {
      const text = Object.fromEntries(nutritionView(data, view).macros.map((m) => [m.key, m.text]));
      assert.equal(text.fiber_g, "unavailable");
      assert.equal(text.carbs_g, "unavailable");
      assert.match(text.protein_g, /^18 \/ /);
    }
  });

  it("read unavailable in the ring legend", () => {
    assert.deepEqual(nutritionRingSegments(data, "daily").map(ringLegendText), [
      "Protein · 72 kcal",
      "Carbs · unavailable",
      "Fat · unavailable",
    ]);
  });

  it("stay 0 when nothing has been logged", () => {
    const empty = { ...data, today: zero, recent_logs: [] };
    assert.equal(nutritionView(empty, "daily").macros[3].text, "0g · no goal");
    assert.equal(ringLegendText(nutritionRingSegments(empty, "daily")[1]), "Carbs · 0 kcal");
  });
});
