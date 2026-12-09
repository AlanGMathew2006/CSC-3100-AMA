import type { DayKey } from "./hours.js";
// Shapes of the dashboard, meal-log, goals and preferences API payloads, shared by the web and
// mobile apps. The Profile type lives in index.ts.
import type { Profile } from "./index.js";

export interface Goals {
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
}

export interface Totals {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  spent: number;
}

export interface DashboardData {
  profile: Profile | null;
  goals: Goals | null;
  today: Totals;
  week: Totals;
  recent_logs?: MealLog[];
  week_logs?: MealLog[];
}

export interface MealLogInput {
  meal_id?: string;
  location_id?: string;
  name: string;
  location_name?: string;
  price?: number;
  calories?: number;
  protein_g?: number;
  carbs_g?: number;
  fat_g?: number;
  eaten_at?: string;
}

// A saved log as the API returns it. dining_dollars_charged is what logging it took off the
// Dining Dollars balance (0 at a location that doesn't take them); null for a log made before
// charges were recorded, which is removed without a refund.
export interface MealLog extends MealLogInput {
  id: string;
  dining_dollars_charged?: number | null;
}

export interface ProfileInput {
  display_name?: string;
  dining_dollars_balance?: number;
  daily_spending_target?: number;
  onboarding_completed?: boolean;
  budget_term_id?: string | null;
  budget_start_date?: string | null;
  budget_end_date?: string | null;
}

export interface GoalsInput {
  calories?: number;
  protein_g?: number;
  carbs_g?: number;
  fat_g?: number;
}

export interface UserPreferences {
  dietary_restrictions: string[];
  allergens: string[];
  cuisine_preferences: string[];
  preferred_location_ids: string[];
  excluded_foods: string[];
  nutrition_priorities: string[];
  budget_alerts_enabled: boolean;
  theme: "light" | "dark";
  // Meal reminders (notifications.ts): local times, or null for none, on the chosen days.
  meal_reminder_days: DayKey[];
  breakfast_reminder: string | null;
  lunch_reminder: string | null;
  dinner_reminder: string | null;
}

export interface DiningLocation {
  id: string;
  name: string;
  restaurant: string | null;
  campus_area: string | null;
}

export interface SavedMeal {
  created_at: string;
  meal: {
    id: string;
    name: string;
    calories: number | null;
    protein_g: number | null;
    carbs_g: number | null;
    fat_g: number | null;
  } | null;
}
