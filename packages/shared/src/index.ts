// Shared utilities and types used across apps/packages.
import type { ComboContents } from "./combos.js";
import type { ItemAvailability, OpenStatus, ServingWindows } from "./hours.js";

export * from "./combos.js";
export * from "./dietary.js";
export * from "./hours.js";
export * from "./macro-match.js";
export * from "./recommendations.js";
export * from "./validation.js";
export * from "./nutrients.js";
export * from "./profile-money.js";
export * from "./profile-sections.js";

// What part of a meal an item is (meals.meal_role, from data/meal_roles.json).
export const MEAL_ROLES = ["main", "side", "drink", "dessert", "sauce"] as const;
export type MealRole = (typeof MEAL_ROLES)[number];

export interface OnboardingInput {
  dining_dollars_balance: number;
  daily_spending_target: number;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  nutrition_priorities?: string[];
  dietary_restrictions?: string[];
  preferred_location_ids?: string[];
  // Optional Dining Dollars period (see budget-period.ts); all three or none.
  budget_term_id?: string | null;
  budget_start_date?: string | null;
  budget_end_date?: string | null;
}

// ---------- Menu (GET /api/menu) ----------
export interface MenuOffering {
  location_id: string;
  location_name: string;
  campus_area: string | null;
  price: number;
  service_date: string;
  // From the location's hours at request time; "unknown" when hours have not been collected.
  open_status: OpenStatus;
  // Location hours AND the item's serving window (e.g. breakfast) at request time.
  availability: ItemAvailability;
}

// A dining location an item without its own offering is sold at (same restaurant), with its status.
export interface MenuLocationStatus {
  location_id: string;
  location_name: string;
  campus_area: string | null;
  open_status: OpenStatus;
  availability: ItemAvailability;
}

export interface MenuItem {
  id: string;
  name: string;
  restaurant: string;
  category: string;
  serving: string | null;
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  meal_component: "base" | "entree" | null;
  tags?: string[];
  // Only meaningful when allergens_verified is true; otherwise show "Allergen info unavailable".
  allergens?: string[];
  allergens_verified?: boolean;
  serving_windows?: ServingWindows;
  meal_role?: MealRole | null;
  // Sauces, fortune cookies etc. that come free with a meal (data/menu_items.csv free_with_meal).
  // They have no standalone price and are never recommended on their own.
  free_with_meal?: boolean;
  // Latest price at each location; empty when the item has no standalone price (combo only).
  offerings: MenuOffering[];
  // Only for items with no offerings: the restaurant's locations, best availability first,
  // and the item's availability across them (location hours + serving window).
  restaurant_locations?: MenuLocationStatus[];
  availability?: ItemAvailability;
}

export interface MenuCombo {
  id: string;
  restaurant: string;
  name: string;
  description: string | null;
  base_count: number | null;
  entree_count: number | null;
  price: number;
  serving_windows?: ServingWindows;
  // Fixed-content combos only (Panda #1-#6, Chick-fil-A and Taco Bell meals); null for
  // build-your-own combos.
  contents?: ComboContents | null;
  // Across the restaurant's locations: available if any is serving it now.
  availability?: ItemAvailability;
  locations?: MenuLocationStatus[];
}

export interface MenuResponse {
  items: MenuItem[];
  combos: MenuCombo[];
}

// ---------- Profile (GET /api/profile) ----------
export interface Profile {
  id: string;
  display_name: string | null;
  dining_dollars_balance: number;
  daily_spending_target: number | null;
  onboarding_completed: boolean;
  // The student's Dining Dollars period: a term id (or "custom") and the dates they saved, as
  // "YYYY-MM-DD". Null until chosen.
  budget_term_id?: string | null;
  budget_start_date?: string | null;
  budget_end_date?: string | null;
}

export * from "./allergens.js";
export * from "./budget-period.js";
export * from "./api-client.js";
export * from "./avoidance.js";
export * from "./dashboard.js";
export * from "./dashboard-types.js";
export * from "./errors.js";
export * from "./format.js";
export * from "./locations.js";
export * from "./macro-labels.js";
export * from "./mealLog.js";
export * from "./notifications.js";
export * from "./menu.js";
export * from "./onboarding.js";
export * from "./recommendation-helpers.js";
export * from "./serving.js";
export * from "./auth-errors.js";
export * from "./email-confirmation.js";
export * from "./recovery.js";
export * from "./explore.js";
