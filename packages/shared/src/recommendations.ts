// Response types for GET /api/recommendations and GET /api/meal-targets.
import type { OpenStatus } from "./hours.js";
import type { MealRole } from "./index.js";
import type { MacroMatchResult, MacroValues } from "./macro-match.js";

export interface MealTargetsResponse {
  // Per-meal targets: what is left of today's goals, split over the meals left today.
  // A macro is null when the user has no goal for it.
  targets: MacroValues;
  remaining: MacroValues;
  meals_remaining: number;
  // Dining Dollars available for this meal: min(balance, daily target - spent today).
  budget: number;
  spent_today: number;
}

export interface RecommendationItem {
  meal_id: string;
  name: string;
  quantity: number;
  // Standalone price each; null for parts of a combo (the combo carries the price).
  unit_price: number | null;
  // Which part of the combo this is; side and drink are a fixed combo's slot picks.
  combo_part: "base" | "entree" | "side" | "drink" | null;
  meal_role: MealRole;
}

export interface Recommendation {
  location: {
    id: string;
    name: string;
    campus_area: string | null;
    open_status: OpenStatus;
  };
  combo: { id: string; name: string; price: number } | null;
  items: RecommendationItem[];
  total_price: number;
  nutrition: MacroValues;
  targets: MacroValues;
  macro_match: MacroMatchResult;
  explanation: string;
  // How far the meal goes past what's left of today's daily target (0 or missing: within it).
  // Such meals still show, ranked lower.
  over_budget_by?: number;
  objective: number;
}

export type RecommendationsReason =
  | "no_balance"
  // No longer returned: past the daily target, meals still show, ranked lower and labeled.
  | "over_daily_budget"
  | "no_eligible_locations"
  | "no_feasible_meals";

export interface SkippedLocation {
  location_id: string;
  location_name: string;
  reason: string;
}

export interface RecommendationsResponse extends MealTargetsResponse {
  recommendations: Recommendation[];
  // Set when recommendations is empty, so the UI can explain why.
  reason: RecommendationsReason | null;
  skipped: SkippedLocation[];
}
