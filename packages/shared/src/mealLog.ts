import { sumMacros } from "./combos.js";
import type { MealLog, MealLogInput } from "./dashboard-types.js";
import { money } from "./dashboard.js";
import { errorMessage } from "./errors.js";
import type { ItemAvailability, OpenStatus } from "./hours.js";
import type { MenuCombo, MenuItem } from "./index.js";

// A place an item can be logged from, with its price there (null = no price at that location).
export interface LogLocation {
  location_id: string;
  location_name: string;
  campus_area: string | null;
  price: number | null;
  open_status: OpenStatus;
  availability: ItemAvailability;
}

// Every location with a price, or for an item with no price anywhere (unpriced, Panda combo-only)
// its restaurant's locations, unpriced.
export function logLocations(item: MenuItem): LogLocation[] {
  if (item.offerings.length) {
    return item.offerings.map((offering) => ({
      location_id: offering.location_id,
      location_name: offering.location_name,
      campus_area: offering.campus_area,
      price: offering.price,
      open_status: offering.open_status,
      availability: offering.availability,
    }));
  }
  return (item.restaurant_locations ?? []).map((location) => ({ ...location, price: null }));
}

const AVAILABILITY_RANK: Record<ItemAvailability, number> = { available: 0, unknown: 1, not_now: 2 };

// The first location serving the item now, then one with unknown hours, then anything.
export function defaultLogLocation(locations: LogLocation[]): LogLocation | null {
  return locations.reduce<LogLocation | null>(
    (best, location) =>
      best == null || AVAILABILITY_RANK[location.availability] < AVAILABILITY_RANK[best.availability]
        ? location
        : best,
    null,
  );
}

const macro = (value: number | null | undefined) => (value == null ? undefined : Number(value));

// One item logged at one location. The price comes from that location's offering; an item with
// no price there is logged without one (not counted toward spending). Unknown macros stay
// undefined, never 0.
export function mealLogFromItem(item: MenuItem, locationId?: string): MealLogInput {
  const location = logLocations(item).find((l) => l.location_id === locationId);
  return {
    meal_id: item.id,
    location_id: location?.location_id,
    name: item.name,
    location_name: location?.location_name,
    price: location?.price ?? undefined,
    calories: macro(item.calories),
    protein_g: macro(item.protein_g),
    carbs_g: macro(item.carbs_g),
    fat_g: macro(item.fat_g),
  };
}

export const UNPRICED_LOG_NOTE = "Price unavailable, not counted toward spending";
export const FREE_WITH_MEAL = "Free with a meal";
export const FREE_WITH_MEAL_LOG_NOTE = "Free with a meal, not counted toward spending";

export const COMBO_ONLY = "Combo only";

// What to show where a price would go: the price, "Free with a meal" for sauces etc. that come
// with a meal (data/menu_items.csv free_with_meal), "Combo only" for Panda bases and entrees
// (priced through a Bowl or Plate), or "Price unavailable".
export function priceText(
  item: Pick<MenuItem, "free_with_meal"> & Partial<Pick<MenuItem, "meal_component">>,
  price: number | null | undefined,
): string {
  if (price != null) return `$${price.toFixed(2)}`;
  if (item.free_with_meal) return FREE_WITH_MEAL;
  return item.meal_component ? COMBO_ONLY : "Price unavailable";
}

// The note under Add to Today (and in the toast) when the item is logged without a price.
export const unpricedLogNote = (item: Pick<MenuItem, "free_with_meal">) =>
  item.free_with_meal ? FREE_WITH_MEAL_LOG_NOTE : UNPRICED_LOG_NOTE;

// A meal card's "+": an item sold at one place is logged there right away; otherwise there's no
// quick location (null) and its details open so the user picks where.
export function quickAddLocation(item: MenuItem): LogLocation | null {
  const locations = logLocations(item);
  return locations.length === 1 ? locations[0] : null;
}

// The message after a quick add.
export const quickAddedText = (item: MenuItem, location: LogLocation) =>
  location.price == null ? `Added to today. ${unpricedLogNote(item)}.` : "Added to today";

export interface ComboPick {
  item: MenuItem;
  servings: number; // 0.5 for each half of a half-and-half base
}

// "Plate: Chow Mein + Orange Chicken + Broccoli Beef" in the order picked; the same item picked
// twice shows as "2× Orange Chicken". Half-and-half bases are listed by name.
export function comboLogName(comboName: string, picks: ComboPick[]): string {
  const merged = new Map<string, { name: string; servings: number }>();
  for (const { item, servings } of picks) {
    const current = merged.get(item.id);
    if (current) current.servings += servings;
    else merged.set(item.id, { name: item.name, servings });
  }
  const parts = [...merged.values()].map(({ name, servings }) =>
    servings >= 2 ? `${servings}× ${name}` : name,
  );
  return parts.length ? `${comboName}: ${parts.join(" + ")}` : comboName;
}

// A combo is logged as one entry at the combo price, at the restaurant's best location. Without
// picks (contents unknown) only the name and price are logged; nutrition stays unavailable.
export function comboLog(combo: MenuCombo, picks: ComboPick[] | null): MealLogInput {
  const location = combo.locations?.[0];
  const totals = picks ? sumMacros(picks) : null;
  return {
    location_id: location?.location_id,
    name: picks ? comboLogName(combo.name, picks) : combo.name,
    location_name: location?.location_name,
    price: Number(combo.price),
    calories: totals?.calories ?? undefined,
    protein_g: totals?.protein_g ?? undefined,
    carbs_g: totals?.carbs_g ?? undefined,
    fat_g: totals?.fat_g ?? undefined,
  };
}

export type SubmitLogResult = { ok: true; log: MealLog } | { ok: false; error: string };

// Sends one log; returns the saved log (which Undo removes) or the error message to show.
export async function submitMealLog(
  meal: MealLogInput,
  send: (meal: MealLogInput) => Promise<MealLog>,
): Promise<SubmitLogResult> {
  try {
    return { ok: true, log: await send(meal) };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

// ---------- Removing a log added by mistake ----------

export const MEAL_LOG_NOT_FOUND = "Meal log not found";

// The confirmation shown before removing a log: what changes, and what happens to the balance.
export function removeLogPrompt(log: MealLog): { title: string; detail: string } {
  const charged = log.dining_dollars_charged == null ? null : Number(log.dining_dollars_charged);
  const balance =
    charged == null
      ? "Your Dining Dollars balance won't change: this meal was logged before refunds were tracked. You can correct your balance on Profile."
      : charged > 0
        ? `The ${money(charged)} in Dining Dollars it used goes back to your balance, unless you've edited your balance since logging it.`
        : "Your Dining Dollars balance won't change: no Dining Dollars were charged for it.";
  return {
    title: `Remove ${log.name}?`,
    detail: `It will no longer count toward today's nutrition and spending. ${balance}`,
  };
}

export type RemoveLogResult = { ok: true; message: string } | { ok: false; error: string };

// Sends one delete; returns the message to show. A log that's already gone (a retry after a lost
// response, or removed in another tab) counts as removed, and the caller reloads either way.
export async function removeMealLog(
  log: MealLog,
  send: (logId: string) => Promise<{ refunded: number }>,
): Promise<RemoveLogResult> {
  try {
    const { refunded } = await send(log.id);
    const charged = Number(log.dining_dollars_charged ?? 0);
    const refund =
      refunded > 0
        ? ` ${money(refunded)} returned to your Dining Dollars.`
        : charged > 0
          ? " Your balance wasn't changed because you edited it after logging this meal."
          : "";
    return { ok: true, message: `Removed ${log.name}.${refund}` };
  } catch (err) {
    const error = errorMessage(err);
    if (error === MEAL_LOG_NOT_FOUND) return { ok: true, message: "That meal was already removed." };
    return { ok: false, error };
  }
}

// ---------- Today's meals on Home ----------

// Today's meals shows this many (the newest) until "Show all".
export const TODAYS_MEALS_SHOWN = 3;

// What today's logs cost in all, for the section header (a log without a price adds nothing).
export const loggedTotal = (logs: MealLog[]): number =>
  logs.reduce((total, log) => total + (Number(log.price) || 0), 0);

// "12:40 PM" in the device's time zone; empty when the log has no time.
export function logTime(log: MealLog): string {
  const when = log.eaten_at ? new Date(log.eaten_at) : null;
  return when && !Number.isNaN(when.getTime())
    ? when.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    : "";
}
