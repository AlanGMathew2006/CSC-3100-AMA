import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildYourOwnPicks,
  emptyMenuText,
  exploreCombos,
  exploreFilterGroups,
  exploreItems,
  exploreLocationList,
  exploreLocations,
  filtersButtonText,
  fixedComboPicks,
  locationMenu,
  lowerCostAlternative,
  mealCountText,
  NO_EXPLORE_FILTERS,
  recentChoiceLabel,
  savedMenuItems,
  savedToastText,
  servingsLabel,
  showsCombos,
  sortMeals,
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
  const base = { search: "", filters: NO_EXPLORE_FILTERS, openNow: false, sort: "name" as const, targets: null };
  it("searches name, category and restaurant", () => {
    assert.deepEqual(exploreItems(MENU, { ...base, search: "veggie" }).map((i) => i.id), ["Veggie Delite"]);
    assert.equal(exploreItems(MENU, { ...base, search: "SUBWAY" }).length, 3);
  });
  it("sorts by price, protein and calories, apart from the filters, with unknowns last", () => {
    assert.deepEqual(exploreItems(MENU, { ...base, sort: "price" }).map((i) => i.id), ["Veggie Delite", "Turkey", "Free sauce"]);
    assert.equal(exploreItems(MENU, { ...base, sort: "protein" })[0].id, "Turkey");
    assert.equal(exploreItems(MENU, { ...base, sort: "calories" })[0].id, "Veggie Delite");
    assert.deepEqual(exploreItems(MENU, base).map((i) => i.id), ["Free sauce", "Turkey", "Veggie Delite"]);
  });
  it("puts the best Macro Match first, and falls back to A–Z without targets", () => {
    const targets = { calories: 300, protein_g: 10, carbs_g: 40, fat_g: 10 };
    assert.equal(exploreItems(MENU, { ...base, sort: "best", targets })[0].id, "Veggie Delite");
    assert.deepEqual(
      exploreItems(MENU, { ...base, sort: "best" }).map((i) => i.id),
      exploreItems(MENU, base).map((i) => i.id),
    );
  });
  it("combines filters", () => {
    const filters = (over: Partial<typeof NO_EXPLORE_FILTERS>) => ({ ...base, filters: { ...NO_EXPLORE_FILTERS, ...over } });
    assert.deepEqual(exploreItems(MENU, filters({ price: "price:10" })).map((i) => i.id), ["Turkey", "Veggie Delite"]);
    assert.deepEqual(exploreItems(MENU, filters({ protein: "protein:30" })).map((i) => i.id), ["Turkey"]);
    assert.deepEqual(exploreItems(MENU, filters({ diet: "diet:vegetarian" })).map((i) => i.id), ["Veggie Delite"]);
    assert.equal(exploreItems(MENU, filters({ location: "location:loc-a" })).length, 2);
    // Under $10 at Library with 20g+ protein: only Turkey has both.
    assert.deepEqual(
      exploreItems(MENU, filters({ location: "location:loc-a", price: "price:10", protein: "protein:20" })).map((i) => i.id),
      ["Turkey"],
    );
    assert.deepEqual(exploreItems(MENU, filters({ price: "price:10", diet: "diet:vegan" })), []);
  });
  it("keeps only open locations for Open now, but items with unknown hours stay", () => {
    const menu = [item("A", {}, 8, "closed"), item("B", {}, 8, "open"), item("C", {}, 8, "unknown")];
    assert.deepEqual(exploreItems(menu, { ...base, openNow: true }).map((i) => i.id).sort(), ["B", "C"]);
  });
  it("sorts a list on its own, keeping ties in A–Z order", () => {
    const tied = [item("b", { protein_g: 20 }), item("a", { protein_g: 20 }), item("c", { protein_g: null })];
    assert.deepEqual(sortMeals(tied, "protein", null).map((i) => i.id), ["a", "b", "c"]);
  });
});

describe("filters and combos", () => {
  it("offers the same filter choices as before, Diet without a Dietary sort", () => {
    const groups = exploreFilterGroups([["loc-a", "Library"]]);
    assert.deepEqual(groups.map((group) => group.label), ["Location", "Price", "Protein", "Calories", "Diet"]);
    assert.deepEqual(groups[0].options[1], ["location:loc-a", "Library"]);
    assert.deepEqual(groups[1].options[0], ["", "Any price"]);
    assert.equal(groups[4].options.length, 4);
  });
  it("counts the filters that are on", () => {
    assert.equal(filtersButtonText(NO_EXPLORE_FILTERS), "Filters");
    assert.equal(filtersButtonText({ ...NO_EXPLORE_FILTERS, price: "price:10", diet: "diet:vegan" }), "Filters · 2");
  });
  it("matches combos by search, location and Open now", () => {
    const combo = (id: string, over: Partial<MenuCombo>) =>
      ({ id, name: id, restaurant: "Panda Express", description: null, price: 11, ...over }) as MenuCombo;
    const where = (location_id: string) => [{ location_id, location_name: location_id, campus_area: null, open_status: "open" as const, availability: "available" as const }];
    const combos = [
      combo("Plate", { locations: where("loc-p") }),
      combo("Bowl", { locations: where("loc-q"), description: "One entree" }),
      combo("Breakfast meal", { restaurant: "Chick-fil-A", availability: "not_now", locations: where("loc-p") }),
    ];
    const query = { search: "", filters: NO_EXPLORE_FILTERS, openNow: false };
    assert.equal(exploreCombos(combos, query).length, 3);
    assert.deepEqual(exploreCombos(combos, { ...query, search: "entree" }).map((c) => c.id), ["Bowl"]);
    assert.deepEqual(exploreCombos(combos, { ...query, search: "panda" }).map((c) => c.id), ["Plate", "Bowl"]);
    assert.deepEqual(
      exploreCombos(combos, { ...query, filters: { ...NO_EXPLORE_FILTERS, location: "location:loc-p" } }).map((c) => c.id),
      ["Plate", "Breakfast meal"],
    );
    assert.deepEqual(exploreCombos(combos, { ...query, openNow: true }).map((c) => c.id), ["Plate", "Bowl"]);
  });
  it("shows combos on the Meals tab only while searching or filtering by location", () => {
    assert.equal(showsCombos("", NO_EXPLORE_FILTERS), false);
    assert.equal(showsCombos("  ", { ...NO_EXPLORE_FILTERS, price: "price:10" }), false);
    assert.equal(showsCombos("plate", NO_EXPLORE_FILTERS), true);
    assert.equal(showsCombos("", { ...NO_EXPLORE_FILTERS, location: "location:loc-a" }), true);
  });
  it("counts meals", () => {
    assert.equal(mealCountText(1), "1 meal");
    assert.equal(mealCountText(24), "24 meals");
  });
});

describe("locations and hours", () => {
  it("lists locations by id and name", () => {
    assert.deepEqual(exploreLocations(MENU), [["loc-a", "Subway (Library)"]]);
  });
  it("explains unknown hours", () => {
    assert.equal(unknownHoursNote([{ status: "open" }]), null);
    assert.match(unknownHoursNote([{ status: "unknown" }])!, /any location yet/);
    assert.match(unknownHoursNote([{ status: "unknown" }, { status: "open" }])!, /1 location, so/);
  });
  it("hides combos not served now when Open now is on", () => {
    const combos = [{ id: "1", availability: "not_now" }, { id: "2", availability: "available" }] as MenuCombo[];
    assert.equal(visibleCombos(combos, true).length, 1);
    assert.equal(visibleCombos(combos, false).length, 2);
  });
});

describe("Locations tab and location pages", () => {
  const panda = (id: string, category: string, over: Partial<MenuItem> = {}): MenuItem =>
    item(id, {
      restaurant: "Panda Express",
      category,
      offerings: [
        { location_id: "loc-p", location_name: "Panda (1901)", campus_area: "1901 Marketplace", price: 6, service_date: "2026-11-01", open_status: "open", availability: "available" },
        { location_id: "loc-q", location_name: "Panda (UU)", campus_area: "University Union", price: 7, service_date: "2026-11-01", open_status: "closed", availability: "not_now" },
      ],
      ...over,
    });
  const comboOnly = item("Orange Chicken", {
    restaurant: "Panda Express",
    category: "Entrees",
    offerings: [],
    restaurant_locations: [
      { location_id: "loc-p", location_name: "Panda (1901)", campus_area: "1901 Marketplace", open_status: "open", availability: "available" },
      { location_id: "loc-q", location_name: "Panda (UU)", campus_area: "University Union", open_status: "closed", availability: "not_now" },
    ],
  });
  const menu = [...MENU, panda("Chow Mein", "Sides", { protein_g: 9 }), panda("Fried Rice", "Sides", { protein_g: 11 }), comboOnly];
  const plate = { id: "plate", name: "Plate", restaurant: "Panda Express", description: null, price: 11.3, locations: comboOnly.restaurant_locations!.slice(0, 1) } as MenuCombo;

  it("lists each location with its status and how many meals it has, narrowed by search", () => {
    assert.deepEqual(
      exploreLocationList(menu).map((l) => [l.name, l.status, l.meal_count]),
      [["Panda (1901)", "open", 3], ["Panda (UU)", "closed", 3], ["Subway (Library)", "open", 2]],
    );
    assert.deepEqual(exploreLocationList(menu, "1901").map((l) => l.id), ["loc-p"]);
    assert.deepEqual(exploreLocationList(menu, "subway").map((l) => l.id), ["loc-a"]);
  });
  it("groups a location's items by category with its own prices, combos first", () => {
    const page = locationMenu(menu, [plate], "loc-q", { sort: "protein", targets: null })!;
    assert.equal(page.location.name, "Panda (UU)");
    assert.deepEqual(page.combos, []);
    assert.deepEqual(page.groups.map((group) => [group.category, group.items.map((i) => i.id)]), [
      ["Sides", ["Fried Rice", "Chow Mein"]],
      ["Entrees", ["Orange Chicken"]],
    ]);
    // Only this location's price and status remain, so the card and Add to Today use them.
    assert.deepEqual(page.groups[0].items[0].offerings.map((o) => [o.location_id, o.price]), [["loc-q", 7]]);
    assert.deepEqual(page.groups[1].items[0].restaurant_locations!.map((l) => l.location_id), ["loc-q"]);
    assert.deepEqual(locationMenu(menu, [plate], "loc-p", { sort: "name", targets: null })!.combos, [plate]);
  });
  it("has no page for a location that isn't on the menu", () => {
    assert.equal(locationMenu(menu, [plate], "gone", { sort: "name", targets: null }), null);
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
      { created_at: "", meal: { id: "Turkey", name: "Turkey", calories: 1, protein_g: 1, carbs_g: 1, fat_g: 1 } },
      { created_at: "", meal: { id: "gone", name: "Gone", calories: 1, protein_g: 1, carbs_g: 1, fat_g: 1 } },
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
