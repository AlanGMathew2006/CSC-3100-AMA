import { useEffect, useMemo, useState } from "react";
import {
  diningDollarsView,
  displayName as userDisplayName,
  errorMessage,
  firstName,
  greeting,
  maxDailyCalories,
  money,
  NO_RECOMMENDATION_ACTIONS,
  NO_RECOMMENDATION_MESSAGES,
  nutrientUnavailable,
  nutritionHeading,
  nutritionRingSegments,
  nutritionView,
  recommendationEntries,
  recommendationLog,
  weeklyBarPercent,
  weeklyDays,
  type MealLog,
  type MenuItem,
  type NutrientKey,
  type Recommendation,
  type RecommendationEntry,
  type UserPreferences,
} from "@csc-3100-ama/shared";
import { useAuth } from "../../auth/AuthProvider";
import { BottomNav, type NavigateTo } from "../../components/BottomNav";
import { BrandHeader } from "../../components/BrandHeader";
import { InitialsAvatar } from "../../components/InitialsAvatar";
import { MacroMatchSummary } from "../../components/MacroMatch";
import { MealCard } from "../../components/MealCard";
import { NotificationCenter } from "../../components/NotificationCenter";
import { RecommendationOptions } from "../../components/RecommendationOptions";
import { useDashboard } from "../../hooks/useDashboard";
import { useMenu } from "../../hooks/useMenu";
import { useRecommendations } from "../../hooks/useRecommendations";
import { useSavedMeals } from "../../hooks/useSavedMeals";
import type { ShowToast } from "../../hooks/useToast";
import { fetchPreferences } from "../../lib/api";
import { NutritionRing } from "../../components/NutritionRing";
import { NutritionSheet } from "../../components/NutritionSheet";
import { TodaysMeals } from "../../components/TodaysMeals";

export function DashboardPage({
  onNavigate,
  onSelectMeal,
  onSelectRecommendation,
  onToast,
}: {
  onNavigate: NavigateTo;
  onSelectMeal: (item: MenuItem) => void;
  onSelectRecommendation: (rec: Recommendation) => void;
  onToast: ShowToast;
}) {
  const { user } = useAuth();
  const { data, error, logging, reload, addMeal, removeLog } = useDashboard();
  const menu = useMenu();
  // The hero pick plus up to 3 more for "Best options".
  const recs = useRecommendations({ limit: 4 });
  const saved = useSavedMeals();
  const [view, setView] = useState<"daily" | "weekly">("daily");
  const [selectedNutrient, setSelectedNutrient] = useState<NutrientKey | null>(null);
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);
  const [preferencesError, setPreferencesError] = useState("");
  // The pick being added, so only its button says "Adding…".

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

  const nutrition = nutritionView(data, view);
  const { caloriesGoal, macros } = nutrition;
  const dollars = diningDollarsView(data, preferences);
  const displayName = userDisplayName(data?.profile, user);

  // Ranked by the optimizer (GET /api/recommendations); each is shown through the existing MealCard.
  // `item` is the whole recommendation for display. A single-item recommendation opens and saves
  // that meal; a multi-item one opens the recommendation view and has no bookmark. They show even
  // if the menu hasn't loaded; then `meal` is missing and the card opens the recommendation view.
  const recommendations = useMemo(
    () => recommendationEntries(recs.data?.recommendations ?? [], menu.menu?.items ?? []),
    [recs.data, menu.menu],
  );
  // After the top pick; a new list only when the picks change (the row then scrolls back to its start).
  const moreOptions = useMemo(() => recommendations.slice(1), [recommendations]);
  const emptyReason = recs.loading ? null : recs.data?.reason ?? null;
  const openRecommendation = ({ rec, meal, single }: (typeof recommendations)[number]) =>
    single && meal ? onSelectMeal(meal) : onSelectRecommendation(rec);
  const weekDays = useMemo(() => weeklyDays(data?.week_logs, new Date()), [data?.week_logs]);
  const maxDaily = maxDailyCalories(weekDays, caloriesGoal, view === "daily" ? 1 : 7);

  // Adds a pick to today; the message offers Undo, which removes that log with the same delete and
  // refund as Today's meals.
  async function handleAddMeal(entry: RecommendationEntry) {
    const log = await addMeal(recommendationLog(entry.rec));
    if (!log) return;
    onToast("Meal added to today", { label: "Undo", onPress: () => void undoAdd(log) });
    void recs.reload();
  }

  async function undoAdd(log: MealLog) {
    const result = await removeLog(log);
    onToast(result.ok ? result.message : result.error);
    if (result.ok) void recs.reload();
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
            <InitialsAvatar name={displayName} />
            <div className="profile-copy">
              <span className="profile-greeting">{greeting(new Date().getHours())},</span>
              <strong>{firstName(displayName)}</strong>
            </div>
          </div>
          {/* Re-checked whenever Home's data reloads (opening Home, logging or removing a meal). */}
          <NotificationCenter refreshKey={data} onNavigate={onNavigate} />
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
          {nutritionHeading(view)}
        </h2>

        <section className={`nutrition-card${view === "weekly" ? " nutrition-card--weekly" : ""}`}>
          <NutritionRing
            value={nutrition.centerValue}
            label={nutrition.centerLabel}
            detail={nutrition.centerDetail}
            segments={nutritionRingSegments(data, view)}
          />
          {view === "weekly" && (
            <div className="weekly-chart" aria-label="Calories logged each day this week">
              {weekDays.map((day, index) => (
                <div className="weekly-bar-column" key={`${day.label}-${index}`}>
                  <span className="weekly-bar-track">
                    <i style={{ height: `${weeklyBarPercent(day.calories, maxDaily)}%` }} />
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
              <strong className="summary-value">{macro.text}</strong>
              <span className="summary-progress">
                <i style={{ width: `${macro.percent}%`, background: `var(--macro-${macro.color})` }} />
              </span>
            </button>
          ))}
        </div>

        <section className="dollars-card">
          <span className="dollars-eyebrow">Dining Dollars</span>
          <div className="dollars-header">
            <strong className="dollar-value">{money(dollars.balance)}</strong>
            <span className="remaining-label">remaining</span>
          </div>
          <div className="dollars-meta">
            <span>{dollars.spentText}</span>
            {dollars.tag && <span className="tag">{dollars.tag}</span>}
          </div>
          <div className="progress-track">
            <span className="progress-bar" style={{ width: `${dollars.budgetPercent}%` }} />
          </div>
          <p className="budget-copy">{dollars.weekSpentText}</p>
          {dollars.weeklyBudgetText && (
            <>
              <p className="budget-copy">{dollars.weeklyBudgetText}</p>
              <p className="budget-copy budget-copy--bold">{dollars.weeklyStatusText}</p>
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
                macroScore={recommendations[0].rec.macro_match.score}
                onAdd={() => void handleAddMeal(recommendations[0])}
                adding={logging}
                onSelect={() => openRecommendation(recommendations[0])}
                onToggleSaved={() => void toggleSaved(recommendations[0].item)}
              />
              {recommendations[0].includes && (
                <p className="recommend-explanation">{recommendations[0].includes}</p>
              )}
              <p className="recommend-explanation">{recommendations[0].rec.explanation}</p>
              {/* The score is on the card's pill; this is how it adds up. */}
              <MacroMatchSummary match={recommendations[0].rec.macro_match} showScore={false} />
            </section>
            {moreOptions.length > 0 && (
              <RecommendationOptions
                entries={moreOptions}
                isSaved={saved.isSaved}
                disabled={logging}
                onOpen={openRecommendation}
                onAdd={(entry) => void handleAddMeal(entry)}
                onToggleSaved={(entry) => void toggleSaved(entry.item)}
              />
            )}
          </>
        )}

        <TodaysMeals
          logs={data?.recent_logs ?? []}
          onRemove={removeLog}
          onRemoved={(message) => {
            onToast(message);
            // Spending and nutrition left for today changed, so the picks may too.
            void recs.reload();
          }}
        />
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
