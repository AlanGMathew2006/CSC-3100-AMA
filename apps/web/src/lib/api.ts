import { createApiClient } from "@csc-3100-ama/shared";
import { requireSupabase } from "./supabase";

// The request and endpoint logic lives in packages/shared (also used by the mobile app);
// this file wires it to the browser's Supabase session.
const API_URL =
  (import.meta.env.VITE_API_URL as string | undefined) ??
  "http://localhost:8000";

const api = createApiClient({
  baseUrl: API_URL,
  async getAccessToken() {
    const { data } = await requireSupabase().auth.getSession();
    return data.session?.access_token ?? null;
  },
  async refreshAccessToken() {
    const { data, error } = await requireSupabase().auth.refreshSession();
    return error || !data.session ? null : data.session.access_token;
  },
  async signOutLocal() {
    const { error } = await requireSupabase().auth.signOut({ scope: "local" });
    if (error) throw error;
  },
});

export const {
  fetchDashboard,
  fetchMealLogs,
  logMeal,
  deleteMealLog,
  fetchProfile,
  updateProfile,
  fetchGoals,
  saveGoals,
  completeOnboarding,
  fetchMenu,
  fetchRecommendations,
  fetchMealTargets,
  fetchPreferences,
  updatePreferences,
  fetchLocations,
  fetchNotifications,
  updateNotification,
  fetchSavedMeals,
  saveMeal,
  unsaveMeal,
} = api;
