// Logic of the Explore, meal detail, combo detail and Saved pages, shared by the web and iOS apps.
import type { ComboPick } from "./mealLog.js";
import { mealPrice } from "./menu.js";
import { keepOpenOfferings, type OpenStatus } from "./hours.js";
import { macroMatch, type MacroValues } from "./macro-match.js";
import type { MenuCombo, MenuItem, SavedMeal } from "./index.js";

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

// ---------- Filters: any of them together, each "" (any) or one of its options ----------

export const EXPLORE_FILTER_KEYS = ["location", "price", "protein", "calories", "diet"] as const;
export type ExploreFilterKey = (typeof EXPLORE_FILTER_KEYS)[number];
export type ExploreFilters = Record<ExploreFilterKey, string>;
export const NO_EXPLORE_FILTERS: ExploreFilters = { location: "", price: "", protein: "", calories: "", diet: "" };

export interface ExploreFilterGroup {
  key: ExploreFilterKey;
  label: string;
  // [value, label] pairs; the first one ("") means any.
  options: [string, string][];
}

// The Filters panel: one dropdown per filter, with the same choices Explore has always had.
export function exploreFilterGroups(locations: [string, string][]): ExploreFilterGroup[] {
  return [
    {
      key: "location",
      label: "Location",
      options: [["", "All locations"], ...locations.map(([id, label]): [string, string] => [`location:${id}`, label])],
    },
    { key: "price", label: "Price", options: [["", "Any price"], ["price:10", "Under $10"], ["price:12", "Under $12"]] },
    { key: "protein", label: "Protein", options: [["", "Any protein"], ["protein:20", "20g or more"], ["protein:30", "30g or more"]] },
    { key: "calories", label: "Calories", options: [["", "Any calories"], ["calories:500", "500 or fewer"], ["calories:600", "600 or fewer"]] },
    {
      key: "diet",
      label: "Diet",
      options: [["", "Any diet"], ["diet:vegetarian", "Vegetarian"], ["diet:vegan", "Vegan"], ["diet:gluten-free", "Gluten-free"]],
    },
  ];
}

export const activeFilterCount = (filters: ExploreFilters) => EXPLORE_FILTER_KEYS.filter((key) => filters[key]).length;

// "Filters" or "Filters · 2".
export const filtersButtonText = (filters: ExploreFilters) => {
  const count = activeFilterCount(filters);
  return count ? `Filters · ${count}` : "Filters";
};

// The location id of a location filter ("location:<id>"), or null.
const filterLocationId = (filters: ExploreFilters) =>
  filters.location.startsWith("location:") ? filters.location.slice("location:".length) : null;

function matchesFilter(item: MenuItem, value: string): boolean {
  if (!value) return true;
  if (value.startsWith("location:")) {
    return placesOf(item).some((place) => place.location_id === value.slice("location:".length));
  }
  if (value === "price:10") return (mealPrice(item) ?? Infinity) < 10;
  if (value === "price:12") return (mealPrice(item) ?? Infinity) <= 12;
  if (value === "protein:20") return (item.protein_g ?? 0) >= 20;
  if (value === "protein:30") return (item.protein_g ?? 0) >= 30;
  if (value === "calories:500") return (item.calories ?? Infinity) <= 500;
  if (value === "calories:600") return (item.calories ?? Infinity) <= 600;
  if (value.startsWith("diet:")) {
    const diet = value.slice("diet:".length);
    return item.tags?.some((tag) => tag.toLowerCase().replace(/_/g, "-").includes(diet)) ?? false;
  }
  return true;
}

const matchesSearch = (text: string, ...fields: (string | null | undefined)[]) =>
  fields.join(" ").toLowerCase().includes(text.trim().toLowerCase());

// ---------- Sort, separate from the filters ----------

export const EXPLORE_SORTS = [
  { id: "best", label: "Best match" },
  { id: "price", label: "Lowest price" },
  { id: "protein", label: "Most protein" },
  { id: "calories", label: "Fewest calories" },
  { id: "name", label: "A–Z" },
] as const;
export type ExploreSort = (typeof EXPLORE_SORTS)[number]["id"];

// Unknown values go last whatever the direction; ties keep A–Z order.
export function sortMeals(items: MenuItem[], sort: ExploreSort, targets: MacroValues | null): MenuItem[] {
  const value = (item: MenuItem): number | null => {
    if (sort === "price") return mealPrice(item);
    if (sort === "protein") return item.protein_g == null ? null : -item.protein_g;
    if (sort === "calories") return item.calories;
    // Best match is the Macro Match against the next meal's targets, highest first; without
    // targets (they didn't load) it falls back to A–Z.
    if (sort === "best" && targets) {
      const score = macroMatch(item, targets).score;
      return score == null ? null : -score;
    }
    return 0;
  };
  return items
    .map((item) => ({ item, value: value(item) }))
    .sort((a, b) => {
      if (a.value !== b.value) {
        if (a.value == null) return 1;
        if (b.value == null) return -1;
        return a.value - b.value;
      }
      return a.item.name.localeCompare(b.item.name);
    })
    .map(({ item }) => item);
}

export interface ExploreQuery {
  search: string;
  filters: ExploreFilters;
  openNow: boolean;
  sort: ExploreSort;
  targets: MacroValues | null;
}

// The Meals tab: every filter together, then the sort.
export function exploreItems(menuItems: MenuItem[], { search, filters, openNow, sort, targets }: ExploreQuery): MenuItem[] {
  const available = openNow ? keepOpenOfferings(menuItems) : menuItems;
  const filtered = available.filter(
    (item) =>
      matchesSearch(search, item.name, item.category, item.restaurant) &&
      EXPLORE_FILTER_KEYS.every((key) => matchesFilter(item, filters[key])),
  );
  return sortMeals(filtered, sort, targets);
}

// Combos follow search, the location filter and Open now. Their nutrition depends on the parts
// chosen, so the other filters don't apply to them.
export function exploreCombos(
  combos: MenuCombo[],
  { search, filters, openNow }: Pick<ExploreQuery, "search" | "filters" | "openNow">,
): MenuCombo[] {
  const locationId = filterLocationId(filters);
  return visibleCombos(combos, openNow).filter(
    (combo) =>
      matchesSearch(search, combo.name, combo.restaurant, combo.description) &&
      (!locationId || (combo.locations ?? []).some((location) => location.location_id === locationId)),
  );
}

// The Meals tab lists combos only while it's narrowed: by a search or a location.
export const showsCombos = (search: string, filters: ExploreFilters) => Boolean(search.trim() || filters.location);

export const mealCountText = (count: number) => `${count} meal${count === 1 ? "" : "s"}`;

// ---------- Locations tab and a location's own page ----------

export interface ExploreLocation {
  id: string;
  name: string;
  campus_area: string | null;
  status: OpenStatus;
  meal_count: number;
}

// The Locations tab: every location that sells something, by name, narrowed by the search. Open
// status comes from the server when the menu loads; filtering on the device avoids a refetch.
export function exploreLocationList(items: MenuItem[], search = ""): ExploreLocation[] {
  const byId = new Map<string, ExploreLocation>();
  for (const item of items) {
    for (const place of placesOf(item)) {
      const location = byId.get(place.location_id) ?? {
        id: place.location_id,
        name: place.location_name,
        campus_area: place.campus_area,
        status: place.open_status,
        meal_count: 0,
      };
      location.meal_count += 1;
      byId.set(place.location_id, location);
    }
  }
  return [...byId.values()]
    .filter((location) => matchesSearch(search, location.name, location.campus_area))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export interface LocationMenu {
  location: ExploreLocation;
  // First: ordering a combo is the main way to eat at most places that have them.
  combos: MenuCombo[];
  // The location's items by category (in menu order), each sorted.
  groups: { category: string; items: MenuItem[] }[];
}

// One location's page. Each item keeps only this location, so its card, price and Add to Today
// are this location's (Add logs here right away).
export function locationMenu(
  items: MenuItem[],
  combos: MenuCombo[],
  locationId: string,
  { sort, targets }: Pick<ExploreQuery, "sort" | "targets">,
): LocationMenu | null {
  const location = exploreLocationList(items).find((entry) => entry.id === locationId);
  if (!location) return null;
  const here = items.flatMap((item): MenuItem[] => {
    const offerings = item.offerings.filter((offering) => offering.location_id === locationId);
    if (offerings.length) return [{ ...item, offerings }];
    const places = (item.restaurant_locations ?? []).filter((place) => place.location_id === locationId);
    return !item.offerings.length && places.length ? [{ ...item, restaurant_locations: places }] : [];
  });
  const byCategory = new Map<string, MenuItem[]>();
  for (const item of here) byCategory.set(item.category, [...(byCategory.get(item.category) ?? []), item]);
  return {
    location,
    combos: combos.filter((combo) => (combo.locations ?? []).some((place) => place.location_id === locationId)),
    groups: [...byCategory.entries()].map(([category, list]) => ({ category, items: sortMeals(list, sort, targets) })),
  };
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
