import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildYourOwnPicks,
  emptyMenuText,
  exploreFilterOptions,
  exploreItems,
  exploreLocations,
  fixedComboPicks,
  locationStatuses,
  lowerCostAlternative,
  recentChoiceLabel,
  savedMenuItems,
  savedToastText,
  servingsLabel,
  unknownHoursNote,
  visibleCombos,
} from "./explore.js";
import type { MenuCombo, MenuItem } from "./index.js";

function item(id: string, over: Partial<MenuItem> = {}, price: number | null = 8, status: "open" | "closed" | "unknown" = "open"): MenuItem {
  return {
    id,
    name: id,
    restaurant: "Subway",
    category: "Subs",
    serving: null,
    calories: 400,
    protein_g: 25,
    carbs_g: 40,
    fat_g: 10,
    meal_component: null,
    offerings:
      price == null
        ? []
        : [
            {
              location_id: "loc-a",
              location_name: "Subway (Library)",
              campus_area: "Library",
              price,
              service_date: "2026-11-01",
              open_status: status,
              availability: status === "closed" ? "not_now" : status === "open" ? "available" : "unknown",
            },
          ],
    ...over,
  };
}

const MENU = [
  item("Turkey", { protein_g: 30, calories: 450 }, 9),
  item("Veggie Delite", { protein_g: 10, calories: 300, tags: ["vegetarian"] }, 6),
  item("Free sauce", { free_with_meal: true }, null),
];

describe("exploreItems", () => {
  const base = { search: "", filter: "Location" as const, selection: "", openNow: false };
  it("searches name, category and restaurant", () => {
    assert.deepEqual(exploreItems(MENU, { ...base, search: "veggie" }).map((i) => i.id), ["Veggie Delite"]);
    assert.equal(exploreItems(MENU, { ...base, search: "SUBWAY" }).length, 3);
  });
  it("sorts by price, protein and calories", () => {
    assert.equal(exploreItems(MENU, { ...base, filter: "Price" })[0].id, "Veggie Delite");
    assert.equal(exploreItems(MENU, { ...base, filter: "Protein" })[0].id, "Turkey");
    assert.equal(exploreItems(MENU, { ...base, filter: "Calories" })[0].id, "Veggie Delite");
  });
  it("applies the selected filter", () => {
    assert.deepEqual(exploreItems(MENU, { ...base, selection: "price:10" }).map((i) => i.id), ["Turkey", "Veggie Delite"]);
    assert.deepEqual(exploreItems(MENU, { ...base, selection: "protein:30" }).map((i) => i.id), ["Turkey"]);
    assert.deepEqual(exploreItems(MENU, { ...base, selection: "diet:vegetarian" }).map((i) => i.id), ["Veggie Delite"]);
    assert.equal(exploreItems(MENU, { ...base, selection: "location:loc-a" }).length, 2);
  });
  it("keeps only open locations for Open now, but items with unknown hours stay", () => {
    const menu = [item("A", {}, 8, "closed"), item("B", {}, 8, "open"), item("C", {}, 8, "unknown")];
    assert.deepEqual(exploreItems(menu, { ...base, openNow: true }).map((i) => i.id).sort(), ["B", "C"]);
  });
});

describe("locations and hours", () => {
  it("lists locations by campus area and statuses by name", () => {
    assert.deepEqual(exploreLocations(MENU), [["loc-a", "Subway (Library)"]]);
    assert.deepEqual(locationStatuses(MENU), [{ name: "Subway (Library)", status: "open" }]);
  });
  it("explains unknown hours", () => {
    assert.equal(unknownHoursNote([{ status: "open" }]), null);
    assert.match(unknownHoursNote([{ status: "unknown" }])!, /any location yet/);
    assert.match(unknownHoursNote([{ status: "unknown" }, { status: "open" }])!, /1 location, so/);
  });
  it("offers the right filter choices", () => {
    assert.deepEqual(exploreFilterOptions("Price", [])[0], ["", "Any price"]);
    assert.deepEqual(exploreFilterOptions("Location", [["loc-a", "Library"]])[1], ["location:loc-a", "Library"]);
    assert.equal(exploreFilterOptions("Dietary", []).length, 4);
  });
  it("hides combos not served now when Open now is on", () => {
    const combos = [{ id: "1", availability: "not_now" }, { id: "2", availability: "available" }] as MenuCombo[];
    assert.equal(visibleCombos(combos, true).length, 1);
    assert.equal(visibleCombos(combos, false).length, 2);
  });
});

describe("texts", () => {
  it("builds empty and toast texts", () => {
    assert.equal(emptyMenuText("pizza"), "No meals match “pizza”.");
    assert.equal(emptyMenuText(""), "No meals are available right now.");
    assert.equal(savedToastText(true), "Meal saved to your plans");
    assert.equal(savedToastText(false), "Meal removed from saved plans");
    assert.equal(savedToastText(null), "Couldn't update saved meals");
  });
  it("labels servings", () => {
    assert.equal(servingsLabel(0.5, "Fried Rice"), "½ Fried Rice");
    assert.equal(servingsLabel(1, "Chow Mein"), "Chow Mein");
    assert.equal(servingsLabel(2, "Teriyaki"), "2× Teriyaki");
  });
  it("labels recent choices", () => {
    const now = new Date(2026, 10, 20, 15, 0);
    assert.match(recentChoiceLabel(new Date(2026, 10, 20, 12, 15).toISOString(), now, "en-US"), /^Today, 12:15/);
    assert.match(recentChoiceLabel(new Date(2026, 10, 19, 18, 30).toISOString(), now, "en-US"), /^Yesterday, 6:30/);
    assert.match(recentChoiceLabel(new Date(2026, 10, 3, 9, 5).toISOString(), now, "en-US"), /^Nov 3, 9:05/);
    assert.equal(recentChoiceLabel(undefined), "Recently");
  });
});

describe("meal helpers", () => {
  it("finds a cheaper alternative, preferring a Greek yogurt parfait", () => {
    const parfait = item("Greek Yogurt Parfait", {}, 5);
    assert.equal(lowerCostAlternative(MENU[0], [...MENU, parfait])?.id, "Greek Yogurt Parfait");
    assert.equal(lowerCostAlternative(MENU[0], MENU)?.id, "Veggie Delite");
    assert.equal(lowerCostAlternative(MENU[1], [MENU[1]]), undefined);
  });
  it("only calls a meal lower-cost when both prices are known", () => {
    const unpriced = item("Unpriced", {}, null);
    assert.equal(lowerCostAlternative(unpriced, MENU), undefined);
    const cheapest = item("Cookie", {}, 0.5);
    assert.equal(lowerCostAlternative(cheapest, [cheapest, unpriced, ...MENU]), undefined);
  });
  it("uses the menu item for a saved meal, or a bare one when it left the menu", () => {
    const saved = [
      { created_at: "", meal: { id: "Turkey", name: "Turkey", calories: 1, protein_g: 1, carbs_g: 1, fat_g: 1, fiber_g: null } },
      { created_at: "", meal: { id: "gone", name: "Gone", calories: 1, protein_g: 1, carbs_g: 1, fat_g: 1, fiber_g: null } },
      { created_at: "", meal: null },
    ];
    const items = savedMenuItems(saved, MENU);
    assert.equal(items.length, 2);
    assert.equal(items[0], MENU[0]);
    assert.equal(items[1].restaurant, "Campus dining");
  });
  it("needs a base and every entree for a build-your-own combo", () => {
    const [a, b, c] = MENU;
    assert.equal(buildYourOwnPicks(undefined, undefined, [a]), null);
    assert.equal(buildYourOwnPicks(a, undefined, [b, undefined]), null);
    assert.deepEqual(buildYourOwnPicks(a, undefined, [b]), [{ item: a, servings: 1 }, { item: b, servings: 1 }]);
    assert.deepEqual(buildYourOwnPicks(a, b, [c]), [
      { item: a, servings: 0.5 },
      { item: b, servings: 0.5 },
      { item: c, servings: 1 },
    ]);
  });
  it("logs a fixed combo's nutrition only when every part is on the menu", () => {
    assert.equal(fixedComboPicks([]), null);
    assert.equal(fixedComboPicks([{ item: MENU[0], servings: 1 }, { item: undefined, servings: 1 }]), null);
    assert.equal(fixedComboPicks([{ item: MENU[0], servings: 1 }])?.length, 1);
  });
});
