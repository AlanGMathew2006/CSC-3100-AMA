// Logic of the Explore, meal detail, combo detail and Saved pages, shared by the web and iOS apps.
import type { ComboPick } from "./mealLog.js";
import { mealPrice } from "./menu.js";
import { keepOpenOfferings, type OpenStatus } from "./hours.js";
import type { MenuCombo, MenuItem, SavedMeal } from "./index.js";

export const EXPLORE_FILTERS = ["Location", "Price", "Protein", "Calories", "Dietary"] as const;
export type ExploreFilter = (typeof EXPLORE_FILTERS)[number];

type PlaceRef = { location_id: string; location_name: string; campus_area: string | null; open_status: OpenStatus };
const placesOf = (item: MenuItem): PlaceRef[] => [...item.offerings, ...(item.restaurant_locations ?? [])];

// Locations that sell something on the menu, by id and name. The campus area alone isn't enough:
// two restaurants share each one.
export function exploreLocations(items: MenuItem[]): [string, string][] {
  const byId = new Map<string, string>();
  for (const item of items) {
    for (const place of placesOf(item)) byId.set(place.location_id, place.location_name);
  }
  return [...byId.entries()].sort((a, b) => a[1].localeCompare(b[1]));
}

// Open status comes from the server when the menu loads; filtering on the device avoids a refetch.
export function locationStatuses(items: MenuItem[]): { name: string; status: OpenStatus }[] {
  const byId = new Map<string, { name: string; status: OpenStatus }>();
  for (const item of items) {
    for (const place of placesOf(item)) {
      byId.set(place.location_id, { name: place.location_name, status: place.open_status });
    }
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// Shown under "Open now" when some locations have no hours yet.
export function unknownHoursNote(statuses: { status: OpenStatus }[]): string | null {
  const unknown = statuses.filter((location) => location.status === "unknown").length;
  if (unknown === 0) return null;
  return unknown === statuses.length
    ? "Hours aren't available for any location yet, so every meal is still shown."
    : `Hours aren't available for ${unknown} location${unknown === 1 ? "" : "s"}, so their meals are still shown.`;
}

// "Open now" also hides combos that aren't served now (e.g. breakfast meals after 10:30).
export const visibleCombos = (combos: MenuCombo[], openNow: boolean) =>
  combos.filter((combo) => !openNow || combo.availability !== "not_now");

export function exploreItems(
  menuItems: MenuItem[],
  { search, filter, selection, openNow }: { search: string; filter: ExploreFilter; selection: string; openNow: boolean },
): MenuItem[] {
  const text = search.trim().toLowerCase();
  const available = openNow ? keepOpenOfferings(menuItems) : menuItems;
  const filtered = available.filter((item) => {
    if (!`${item.name} ${item.category} ${item.restaurant}`.toLowerCase().includes(text)) return false;
    if (!selection) return true;
    if (selection.startsWith("location:")) {
      return placesOf(item).some((place) => place.location_id === selection.slice("location:".length));
    }
    if (selection === "price:10") return (mealPrice(item) ?? Infinity) < 10;
    if (selection === "price:12") return (mealPrice(item) ?? Infinity) <= 12;
    if (selection === "protein:20") return (item.protein_g ?? 0) >= 20;
    if (selection === "protein:30") return (item.protein_g ?? 0) >= 30;
    if (selection === "calories:500") return (item.calories ?? Infinity) <= 500;
    if (selection === "calories:600") return (item.calories ?? Infinity) <= 600;
    if (selection.startsWith("diet:")) {
      const diet = selection.slice("diet:".length);
      return item.tags?.some((tag) => tag.toLowerCase().replace(/_/g, "-").includes(diet)) ?? false;
    }
    return true;
  });
  return [...filtered].sort((a, b) => {
    if (filter === "Price") return (mealPrice(a) ?? Infinity) - (mealPrice(b) ?? Infinity);
    if (filter === "Protein") return (b.protein_g ?? -1) - (a.protein_g ?? -1);
    if (filter === "Calories") return (a.calories ?? Infinity) - (b.calories ?? Infinity);
    if (filter === "Dietary") {
      const score = (item: MenuItem) =>
        /tofu|vegan|vegetarian|veggie|salad/i.test(`${item.name} ${item.category}`) ? 1 : 0;
      return score(b) - score(a);
    }
    return a.restaurant.localeCompare(b.restaurant);
  });
}

// The choices of the filter dropdown: [value, label] pairs, the first one clears the filter.
export function exploreFilterOptions(filter: ExploreFilter, locations: [string, string][]): [string, string][] {
  if (filter === "Location") {
    return [["", "All locations"], ...locations.map(([id, label]): [string, string] => [`location:${id}`, label])];
  }
  if (filter === "Price") return [["", "Any price"], ["price:10", "Under $10"], ["price:12", "Under $12"]];
  if (filter === "Protein") return [["", "Any protein"], ["protein:20", "20g or more"], ["protein:30", "30g or more"]];
  if (filter === "Calories") return [["", "Any calories"], ["calories:500", "500 or fewer"], ["calories:600", "600 or fewer"]];
  return [["", "Any diet"], ["diet:vegetarian", "Vegetarian"], ["diet:vegan", "Vegan"], ["diet:gluten-free", "Gluten-free"]];
}

export const emptyMenuText = (search: string) =>
  search ? `No meals match “${search}”.` : "No meals are available right now.";

export const savedToastText = (nowSaved: boolean | null) =>
  nowSaved === null
    ? "Couldn't update saved meals"
    : nowSaved
      ? "Meal saved to your plans"
      : "Meal removed from saved plans";

// The cheaper item shown under a meal's details (a Greek yogurt parfait when there is one). Both
// prices must be known: unpriced and free items can't be called "lower-cost".
export function lowerCostAlternative(item: MenuItem, menuItems: MenuItem[]): MenuItem | undefined {
  const price = mealPrice(item);
  const alternatives = menuItems
    .filter((candidate) => {
      const candidatePrice = mealPrice(candidate);
      return candidate.id !== item.id && price != null && candidatePrice != null && candidatePrice < price;
    })
    .sort((a, b) => (mealPrice(a) ?? Infinity) - (mealPrice(b) ?? Infinity));
  return alternatives.find((candidate) => /greek yogurt parfait/i.test(candidate.name)) ?? alternatives[0];
}

// The saved meals as menu items: the menu's own item when it is still listed, else a bare one.
export function savedMenuItems(saved: SavedMeal[], menuItems: MenuItem[]): MenuItem[] {
  return saved.flatMap((entry) => {
    if (!entry.meal?.id) return [];
    const matched = menuItems.find((item) => item.id === entry.meal?.id);
    if (matched) return [matched];
    return [
      {
        ...entry.meal,
        restaurant: "Campus dining",
        category: "Saved meal",
        serving: null,
        meal_component: null,
        offerings: [],
      } satisfies MenuItem,
    ];
  });
}

// "Today, 12:15 PM", "Yesterday, 6:30 PM" or "Nov 3, 12:15 PM".
export function recentChoiceLabel(date: string | undefined, now: Date = new Date(), locale?: string): string {
  if (!date) return "Recently";
  const current = new Date(date);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const dayLabel =
    current.toDateString() === now.toDateString()
      ? "Today"
      : current.toDateString() === yesterday.toDateString()
        ? "Yesterday"
        : current.toLocaleDateString(locale, { month: "short", day: "numeric" });
  return `${dayLabel}, ${current.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" })}`;
}

// The start of the "Recent Choices" window: 14 days ago.
export function recentChoicesFrom(now: Date = new Date()): string {
  const from = new Date(now);
  from.setDate(from.getDate() - 14);
  return from.toISOString();
}

// Build-your-own combo (Panda bowl, plate): a base (or two halves) plus the entrees.
export function buildYourOwnPicks(
  base: MenuItem | undefined,
  secondBase: MenuItem | undefined,
  entrees: (MenuItem | undefined)[],
): ComboPick[] | null {
  if (!base || !entrees.every(Boolean)) return null;
  return [
    ...(secondBase
      ? [
          { item: base, servings: 0.5 },
          { item: secondBase, servings: 0.5 },
        ]
      : [{ item: base, servings: 1 }]),
    ...entrees.flatMap((item) => (item ? [{ item, servings: 1 }] : [])),
  ];
}

// "½ Fried Rice", "2× Teriyaki Chicken", "Chow Mein".
export const servingsLabel = (servings: number, name: string) =>
  servings === 0.5 ? `½ ${name}` : servings === 1 ? name : `${servings}× ${name}`;

// A fixed combo can be logged with nutrition only when every part is on the menu.
export function fixedComboPicks(parts: { item?: MenuItem | null; servings: number }[]): ComboPick[] | null {
  if (!parts.length || !parts.every((part) => part.item)) return null;
  return parts.flatMap((part) => (part.item ? [{ item: part.item, servings: part.servings }] : []));
}
