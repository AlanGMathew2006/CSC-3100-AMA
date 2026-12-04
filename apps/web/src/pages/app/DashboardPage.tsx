import { useEffect, useMemo, useState } from "react";
import { nutrientUnavailable, type MenuItem, type Recommendation } from "@csc-3100-ama/shared";
import { useAuth } from "../../auth";
import { BottomNav, type AppTab } from "../../components/BottomNav";
import { BrandHeader } from "../../components/BrandHeader";
import { MacroMatchSummary, macroScoreText } from "../../components/MacroMatch";
import { MealCard } from "../../components/MealCard";
import { useDashboard } from "../../hooks/useDashboard";
import { useMenu } from "../../hooks/useMenu";
import { useRecommendations } from "../../hooks/useRecommendations";
import { useSavedMeals } from "../../hooks/useSavedMeals";
import { fetchPreferences } from "../../lib/api";
import { errorMessage } from "../../lib/errors";
import {
  NO_RECOMMENDATION_ACTIONS,
  NO_RECOMMENDATION_MESSAGES,
  recommendationAsMenuItem,
  recommendationLog,
  recommendationParts,
} from "../../lib/recommendations";
import type { UserPreferences } from "../../types/dashboard";
import { NutritionSheet } from "./NutritionSheet";

type NutrientKey = "protein_g" | "carbs_g" | "fat_g" | "fiber_g";

const money = (amount: number) => `$${amount.toFixed(2)}`;

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function DashboardPage({
  onNavigate,
  onSelectMeal,
  onSelectRecommendation,
  onToast,
}: {
  onNavigate: (tab: AppTab) => void;
  onSelectMeal: (item: MenuItem) => void;
  onSelectRecommendation: (rec: Recommendation) => void;
  onToast: (message: string) => void;
}) {
  const { user } = useAuth();
  const { data, error, logging, reload, addMeal } = useDashboard();
  const menu = useMenu();
  // The hero pick plus up to 3 more for "Best options".
  const recs = useRecommendations({ limit: 4 });
  const saved = useSavedMeals();
  const [view, setView] = useState<"daily" | "weekly">("daily");
  const [selectedNutrient, setSelectedNutrient] = useState<NutrientKey | null>(null);
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);
  const [preferencesError, setPreferencesError] = useState("");

  useEffect(() => {
    let active = true;
    void fetchPreferences()
      .then((savedPreferences) => {
        if (!active) return;
        setPreferences(savedPreferences);
        if (savedPreferences) {
          document.documentElement.dataset.theme = savedPreferences.theme;
        }
      })
      .catch((err: unknown) => {
        if (active) setPreferencesError(errorMessage(err));
      });
    return () => {
      active = false;
    };
  }, []);

  const days = view === "daily" ? 1 : 7;
  const totals = data ? (view === "daily" ? data.today : data.week) : null;
  const goalFor = (value: number | null | undefined) =>
    value == null ? null : value * days;
  const caloriesGoal = goalFor(data?.goals?.calories);
  const caloriesEaten = Math.round(totals?.calories ?? 0);
  const caloriesRemaining =
    caloriesGoal == null ? null : Math.max(caloriesGoal - caloriesEaten, 0);
  const macros = [
    { key: "protein_g" as const, label: "Protein", eaten: totals?.protein_g, goal: goalFor(data?.goals?.protein_g), color: "protein" },
    { key: "carbs_g" as const, label: "Carbs", eaten: totals?.carbs_g, goal: goalFor(data?.goals?.carbs_g), color: "carbs" },
    { key: "fat_g" as const, label: "Fat", eaten: totals?.fat_g, goal: goalFor(data?.goals?.fat_g), color: "fat" },
    { key: "fiber_g" as const, label: "Fiber", eaten: totals?.fiber_g, goal: goalFor(data?.goals?.fiber_g), color: "fiber" },
  ];
  const periodLogs = view === "daily" ? data?.recent_logs : data?.week_logs;
  const balance = data?.profile?.dining_dollars_balance ?? 0;
  const dailyTarget = data?.profile?.daily_spending_target ?? null;
  const spentToday = data?.today.spent ?? 0;
  const spentWeek = data?.week.spent ?? 0;
  const weeklyBudget = dailyTarget == null ? null : dailyTarget * 7;
  const budgetPercent =
    dailyTarget && dailyTarget > 0
      ? Math.min((spentToday / dailyTarget) * 100, 100)
      : 0;
  const metadata = user?.user_metadata ?? {};
  const displayName =
    data?.profile?.display_name ||
    metadata.display_name ||
    metadata.full_name ||
    metadata.name ||
    user?.email?.split("@")[0] ||
    "Student";

  // Ranked by the optimizer (GET /api/recommendations); each is shown through the existing MealCard.
  // `item` is the whole recommendation for display. A single-item recommendation opens and saves
  // that meal; a multi-item one opens the recommendation view and has no bookmark. They show even
  // if the menu hasn't loaded; then `meal` is missing and the card opens the recommendation view.
  const recommendations = useMemo(
    () =>
      (recs.data?.recommendations ?? []).flatMap((rec) => {
        const items = menu.menu?.items ?? [];
        const item = recommendationAsMenuItem(rec, items);
        const meal = item ? items.find((candidate) => candidate.id === item.id) : undefined;
        const single = !rec.combo && rec.items.length === 1;
        // The card title is shortened to 2 items; list them all when some are hidden.
        const parts = recommendationParts(rec);
        const includes = parts.length > 2 ? `Includes: ${parts.join(" + ")}` : null;
        return item ? [{ rec, item, meal, single: single && Boolean(meal), includes }] : [];
      }),
    [recs.data, menu.menu],
  );
  const emptyReason = recs.loading ? null : recs.data?.reason ?? null;
  const openRecommendation = ({ rec, meal, single }: (typeof recommendations)[number]) =>
    single && meal ? onSelectMeal(meal) : onSelectRecommendation(rec);
  const weeklyDays = useMemo(() => {
    const today = new Date();
    const mondayOffset = (today.getDay() + 6) % 7;
    const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - mondayOffset);
    const labels = ["M", "T", "W", "T", "F", "S", "S"];
    return labels.map((label, index) => {
      const day = new Date(monday);
      day.setDate(monday.getDate() + index);
      const calories = (data?.week_logs ?? [])
        .filter((log) => {
          if (!log.eaten_at) return false;
          const eaten = new Date(log.eaten_at);
          return eaten.getFullYear() === day.getFullYear() &&
            eaten.getMonth() === day.getMonth() &&
            eaten.getDate() === day.getDate();
        })
        .reduce((sum, log) => sum + (log.calories ?? 0), 0);
      return { label, calories };
    });
  }, [data?.week_logs]);
  const maxDailyCalories = Math.max(
    caloriesGoal == null ? 1 : caloriesGoal / days,
    ...weeklyDays.map((day) => day.calories),
    1,
  );

  async function handleAddMeal({ rec }: { rec: Recommendation }) {
    if (await addMeal(recommendationLog(rec))) {
      onToast("Meal added to today");
      void recs.reload();
    }
  }

  async function toggleSaved(item: MenuItem) {
    const result = await saved.toggle(item.id);
    if (result !== null) {
      onToast(result ? "Meal saved to your plans" : "Meal removed from saved plans");
    } else {
      onToast("Couldn't update saved meals");
    }
  }

  return (
    <div className="page-shell page-shell--dashboard">
      <BrandHeader />
      <main className="app-content dashboard-content">
        <header className="user-header">
          <div className="profile-pill">
            <img
              className="avatar"
              src={`/assets/figma/dashboard-${view}-avatar.jpg`}
              alt=""
            />
            <div className="profile-copy">
              <span className="profile-greeting">{greeting()},</span>
              <strong>{displayName}</strong>
            </div>
          </div>
          <button type="button" className="alert-button" aria-label="Notifications">
            <img src="/assets/figma/bell-dot.svg" alt="" aria-hidden="true" />
          </button>
        </header>

        {error && (
          <p className="field-helper error" role="alert">
            {error}{" "}
            <button type="button" className="link-button" onClick={() => void reload()}>
              Retry
            </button>
          </p>
        )}
        {menu.error && <p className="field-helper error" role="alert">{menu.error}</p>}
        {recs.error && (
          <p className="field-helper error" role="alert">
            {recs.error}{" "}
            <button type="button" className="link-button" onClick={() => void recs.reload()}>
              Retry
            </button>
          </p>
        )}
        {saved.error && <p className="field-helper error" role="alert">{saved.error}</p>}
        {preferencesError && <p className="field-helper error" role="alert">{preferencesError}</p>}
        <div className="toggle-pill" aria-label="Daily or weekly view">
          {(["daily", "weekly"] as const).map((option) => (
            <button
              key={option}
              type="button"
              className={`toggle-option${view === option ? " toggle-option--active" : ""}`}
              aria-pressed={view === option}
              onClick={() => setView(option)}
            >
              {option === "daily" ? "Daily" : "Weekly"}
            </button>
          ))}
        </div>

        <h2 className="section-header">
          {view === "daily" ? "Today's Nutrition" : "This Week's Nutrition"}
        </h2>

        <section className={`nutrition-card${view === "weekly" ? " nutrition-card--weekly" : ""}`}>
          <div className="nutrition-chart" aria-label="Nutrition summary">
            <div className="chart-center">
              <strong>
                {view === "weekly" && caloriesGoal != null
                  ? Math.round(caloriesEaten / 7).toLocaleString()
                  : (caloriesRemaining ?? caloriesEaten).toLocaleString()}
              </strong>
              <span>
                {view === "weekly" ? "Weekly average" : caloriesRemaining == null ? "Calories Logged" : "Calories Remaining"}
              </span>
              <small>
                {caloriesGoal == null
                  ? "No calorie goal set"
                  : `${caloriesEaten.toLocaleString()} / ${caloriesGoal.toLocaleString()} kcal`}
              </small>
            </div>
          </div>
          <div className="legend-list">
            {macros.map((macro) => (
              <div className="legend-item" key={macro.key}>
                <span className={`legend-dot legend-dot--${macro.color}`} />
                {macro.label}
              </div>
            ))}
          </div>
          {view === "weekly" && (
            <div className="weekly-chart" aria-label="Calories logged each day this week">
              {weeklyDays.map((day, index) => (
                <div className="weekly-bar-column" key={`${day.label}-${index}`}>
                  <span className="weekly-bar-track">
                    <i style={{ height: `${Math.max((day.calories / maxDailyCalories) * 100, day.calories ? 8 : 0)}%` }} />
                  </span>
                  <small>{day.label}</small>
                </div>
              ))}
            </div>
          )}
        </section>

        <h2 className="section-header">Nutrient Summary</h2>
        <div className="summary-row">
          {macros.map((macro) => (
            <button
              type="button"
              className="summary-box"
              key={macro.key}
              onClick={() => setSelectedNutrient(macro.key)}
            >
              <span className="summary-title">
                <span className={`legend-dot legend-dot--${macro.color}`} />
                {macro.label}
              </span>
              <strong className="summary-value">
                {nutrientUnavailable(periodLogs, macro.key)
                  ? "unavailable"
                  : macro.goal == null
                  ? `${Math.round(macro.eaten ?? 0)}g · no goal`
                  : `${Math.round(macro.eaten ?? 0)} / ${macro.goal}g`}
              </strong>
              <span className="summary-progress">
                <i style={{ width: `${macro.goal ? Math.min(((macro.eaten ?? 0) / macro.goal) * 100, 100) : 0}%` }} />
              </span>
            </button>
          ))}
        </div>

        <section className="dollars-card">
          <span className="dollars-eyebrow">Dining Dollars</span>
          <div className="dollars-header">
            <strong className="dollar-value">{money(balance)}</strong>
            <span className="remaining-label">remaining</span>
          </div>
          <div className="dollars-meta">
            <span>{dailyTarget == null ? money(spentToday) : `${money(spentToday)} of ${money(dailyTarget)} target spent today`}</span>
            {preferences?.budget_alerts_enabled && dailyTarget != null && (
              <span className="tag">
                {spentToday > dailyTarget
                  ? "Over target"
                  : spentToday >= dailyTarget * 0.8
                    ? "Near target"
                    : "On track"}
              </span>
            )}
          </div>
          <div className="progress-track">
            <span className="progress-bar" style={{ width: `${budgetPercent}%` }} />
          </div>
          <p className="budget-copy">Spent this week: {money(spentWeek)}</p>
          {weeklyBudget != null && (
            <>
              <p className="budget-copy">Recommended weekly budget: {money(weeklyBudget)}</p>
              <p className="budget-copy budget-copy--bold">
                {spentWeek <= weeklyBudget
                  ? `You're ${money(weeklyBudget - spentWeek)} under your weekly budget.`
                  : `You're ${money(spentWeek - weeklyBudget)} over your weekly budget.`}
              </p>
            </>
          )}
        </section>

        {recs.loading && recommendations.length === 0 && (
          <p className="field-helper success" role="status">Loading meal recommendations…</p>
        )}
        {emptyReason && (
          <div className="empty-card">
            <p>{NO_RECOMMENDATION_MESSAGES[emptyReason]}</p>
            <button
              type="button"
              className="link-button"
              onClick={() => onNavigate(NO_RECOMMENDATION_ACTIONS[emptyReason][1])}
            >
              {NO_RECOMMENDATION_ACTIONS[emptyReason][0]}
            </button>
          </div>
        )}
        {recommendations[0] && (
          <>
            <section className="recommend-card">
              <h2>What should I eat next?</h2>
              <MealCard
                item={recommendations[0].item}
                saved={saved.isSaved(recommendations[0].item.id)}
                hideBookmark={!recommendations[0].single}
                onSelect={() => openRecommendation(recommendations[0])}
                onToggleSaved={() => void toggleSaved(recommendations[0].item)}
              />
              {recommendations[0].includes && (
                <p className="recommend-explanation">{recommendations[0].includes}</p>
              )}
              <p className="recommend-explanation">{recommendations[0].rec.explanation}</p>
              <MacroMatchSummary match={recommendations[0].rec.macro_match} />
              <div className="meal-actions">
                <button type="button" className="text-link" onClick={() => openRecommendation(recommendations[0])}>
                  View Meal
                </button>
                <button
                  type="button"
                  className="action-button"
                  disabled={logging}
                  onClick={() => void handleAddMeal(recommendations[0])}
                >
                  {logging ? "Adding…" : "Add to Today"}
                </button>
              </div>
            </section>
            {recommendations.length > 1 && (
            <section className="recommend-options">
              <h2>Best options for you today</h2>
              {/* The hero pick is shown above, so this lists the next best options. */}
              {recommendations.slice(1).map((entry) => (
                <div key={entry.rec.location.id}>
                  <MealCard
                    item={entry.item}
                    saved={saved.isSaved(entry.item.id)}
                    hideBookmark={!entry.single}
                    onSelect={() => openRecommendation(entry)}
                    onToggleSaved={() => void toggleSaved(entry.item)}
                  />
                  {entry.includes && <p className="recommend-explanation">{entry.includes}</p>}
                  <p className="recommend-explanation">
                    {macroScoreText(entry.rec.macro_match.score)} · {entry.rec.explanation}
                  </p>
                </div>
              ))}
            </section>
            )}
          </>
        )}
      </main>
      <BottomNav active="home" onNavigate={onNavigate} />
      {selectedNutrient && (
        <NutritionSheet
          nutrient={selectedNutrient}
          consumed={
            nutrientUnavailable(data?.recent_logs, selectedNutrient)
              ? null
              : data?.today[selectedNutrient] ?? 0
          }
          goal={data?.goals?.[selectedNutrient] ?? null}
          recentLogs={data?.recent_logs ?? []}
          onClose={() => setSelectedNutrient(null)}
        />
      )}
    </div>
  );
}
