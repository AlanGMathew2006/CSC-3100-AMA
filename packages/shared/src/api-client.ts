// The Express API client used by the web and mobile apps. Each app passes in its own
// pieces (API URL, Supabase session access, fetch), so this file has no Supabase or platform code.
// Bearer token from the session, one refresh-and-retry on a 401, and a local sign-out
// when the retry also gets a 401 or the session can't be refreshed.
import type {
  DashboardData,
  DiningLocation,
  Goals,
  GoalsInput,
  MealLog,
  MealLogInput,
  ProfileInput,
  SavedMeal,
  UserPreferences,
} from "./dashboard-types.js";
import { dashboardQuery, recommendationQuery, type RecommendationParams } from "./dashboard.js";
import type { MenuResponse, OnboardingInput, Profile } from "./index.js";
import type { NotificationsResponse } from "./notifications.js";
import type { MealTargetsResponse, RecommendationsResponse } from "./recommendations.js";

export interface ApiDeps {
  baseUrl: string;
  getAccessToken: () => Promise<string | null>;
  // Returns the new access token, or null when the session can't be refreshed.
  refreshAccessToken: () => Promise<string | null>;
  // Ends the local session only. Throws if that fails.
  signOutLocal: () => Promise<void>;
  fetchImpl?: typeof fetch;
}

export const API_ERRORS = {
  signedOut: "You are signed out. Please log in again.",
  unreachable: "Can't reach the PolyProvision server. Try again.",
  expired: "Your session expired. Please log in again.",
  failed: "Request failed",
} as const;

export function createApiClient(deps: ApiDeps) {
  // Looked up per call so a fetch mocked or replaced after start-up is still used.
  const doFetch: typeof fetch = (input, init) => (deps.fetchImpl ?? fetch)(input, init);

  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    let token = await deps.getAccessToken();
    if (!token) throw new Error(API_ERRORS.signedOut);

    const send = async (accessToken: string): Promise<Response> => {
      try {
        return await doFetch(`${deps.baseUrl}${path}`, {
          ...init,
          headers: {
            "Content-Type": "application/json",
            ...init.headers,
            Authorization: `Bearer ${accessToken}`,
          },
        });
      } catch {
        throw new Error(API_ERRORS.unreachable);
      }
    };

    const expireSession = async (): Promise<never> => {
      await deps.signOutLocal();
      throw new Error(API_ERRORS.expired);
    };

    let response = await send(token);
    if (response.status === 401) {
      token = await deps.refreshAccessToken();
      if (!token) return expireSession();
      response = await send(token);
      if (response.status === 401) return expireSession();
    }

    if (response.status === 204) return undefined as T;
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error((body as { error?: string }).error ?? API_ERRORS.failed);
    }
    return body as T;
  }

  const json = (method: string, body: unknown): RequestInit => ({
    method,
    body: JSON.stringify(body),
  });

  return {
    fetchDashboard: () => request<DashboardData>(`/api/dashboard${dashboardQuery()}`),
    fetchMealLogs: (from?: string) =>
      request<MealLog[]>(`/api/meal-logs${from ? `?${new URLSearchParams({ from })}` : ""}`),
    logMeal: (meal: MealLogInput) => request<unknown>("/api/meal-logs", json("POST", meal)),
    // Removes one of today's logs and refunds the Dining Dollars it charged (see removeMealLog).
    deleteMealLog: (logId: string) =>
      request<{ refunded: number }>(`/api/meal-logs/${encodeURIComponent(logId)}`, { method: "DELETE" }),
    fetchProfile: () => request<Profile | null>("/api/profile"),
    updateProfile: (fields: ProfileInput) => request<Profile>("/api/profile", json("PATCH", fields)),
    fetchGoals: () => request<Goals | null>("/api/goals"),
    saveGoals: (goals: GoalsInput) => request<Goals>("/api/goals", json("PUT", goals)),
    completeOnboarding: (input: OnboardingInput) =>
      request<void>("/api/onboarding/complete", json("POST", input)),
    fetchMenu: () => request<MenuResponse>("/api/menu"),
    fetchRecommendations: (params: RecommendationParams = {}) =>
      request<RecommendationsResponse>(`/api/recommendations${recommendationQuery(params)}`),
    fetchMealTargets: (params: Pick<RecommendationParams, "mealsRemaining"> = {}) =>
      request<MealTargetsResponse>(`/api/meal-targets${recommendationQuery(params)}`),
    fetchPreferences: () => request<UserPreferences | null>("/api/preferences"),
    updatePreferences: (fields: Partial<UserPreferences>) =>
      request<UserPreferences>("/api/preferences", json("PUT", fields)),
    fetchLocations: () => request<DiningLocation[]>("/api/locations"),
    // Checks the pace warning and meal reminders for now in this time zone (creating any that are
    // new, never twice), then lists the active notifications.
    fetchNotifications: (timeZone: string) =>
      request<NotificationsResponse>(`/api/notifications?${new URLSearchParams({ tz: timeZone })}`),
    updateNotification: (id: string, change: { read?: true; dismissed?: true }) =>
      request<void>(`/api/notifications/${encodeURIComponent(id)}`, json("PATCH", change)),
    fetchSavedMeals: () => request<SavedMeal[]>("/api/saved-meals"),
    saveMeal: (mealId: string) =>
      request<unknown>(`/api/saved-meals/${encodeURIComponent(mealId)}`, { method: "PUT" }),
    unsaveMeal: (mealId: string) =>
      request<void>(`/api/saved-meals/${encodeURIComponent(mealId)}`, { method: "DELETE" }),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
