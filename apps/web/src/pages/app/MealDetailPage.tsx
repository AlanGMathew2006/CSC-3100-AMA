import { useState } from "react";
import { macroMatch, type MenuItem } from "@csc-3100-ama/shared";
import { MacroMatchSummary } from "../../components/MacroMatch";
import { useMealTargets } from "../../hooks/useRecommendations";
import { allergenLabel } from "../../lib/allergens";
import { listedLocation } from "../../lib/locations";
import { servingLabel, servingStatusText } from "../../lib/serving";
import { BottomNav, type AppTab } from "../../components/BottomNav";
import { BrandHeader } from "../../components/BrandHeader";
import { cheapestOffering, mealPrice } from "../../components/MealCard";
import { useLogMeal } from "../../hooks/useLogMeal";
import { useMenu } from "../../hooks/useMenu";
import { formatAmount } from "../../lib/format";
import { defaultLogLocation, logLocations, mealLogFromItem, priceText, unpricedLogNote } from "../../lib/mealLog";
import { useSavedMeals } from "../../hooks/useSavedMeals";

export function MealDetailPage({
  item,
  onBack,
  onSelectMeal,
  onNavigate,
  onToast,
}: {
  item: MenuItem;
  onBack: () => void;
  onSelectMeal: (item: MenuItem) => void;
  onNavigate: (tab: AppTab) => void;
  onToast: (message: string) => void;
}) {
  const { menu, error: menuError } = useMenu();
  const savedMeals = useSavedMeals();
  const mealTargets = useMealTargets();
  const log = useLogMeal();
  const saved = savedMeals.isSaved(item.id);
  // Where the item is logged from; defaults to a location serving it now.
  const locations = logLocations(item);
  const [pickedLocationId, setPickedLocationId] = useState<string | null>(null);
  const logLocation =
    locations.find((location) => location.location_id === pickedLocationId) ??
    defaultLogLocation(locations);
  const price = mealPrice(item);
  const offering = cheapestOffering(item);
  // For unpriced items this is the restaurant's location (e.g. 1901 Marketplace), not "Chick-fil-A".
  const listed = listedLocation(item);
  const picture = item.name.toLowerCase().includes("chicken rice bowl")
    ? "/assets/figma/chicken-rice-bowl.jpg"
    : null;
  // Only a known, lower price counts: unpriced and free items can't be called "lower-cost".
  const alternatives = (menu?.items ?? [])
    .filter((candidate) => {
      const candidatePrice = mealPrice(candidate);
      return candidate.id !== item.id && price != null && candidatePrice != null && candidatePrice < price;
    })
    .sort((a, b) => (mealPrice(a) ?? Infinity) - (mealPrice(b) ?? Infinity));
  const alternative =
    alternatives.find((candidate) => /greek yogurt parfait/i.test(candidate.name)) ??
    alternatives[0];

  async function toggle(itemToToggle: MenuItem) {
    const result = await savedMeals.toggle(itemToToggle.id);
    if (result === null) onToast("Couldn't update saved meals");
    else onToast(result ? "Meal saved to your plans" : "Meal removed from saved plans");
  }

  async function handleAdd() {
    if (await log.addMeal(mealLogFromItem(item, logLocation?.location_id))) {
      onToast("Added to today");
    }
  }

  return (
    <div className="page-shell page-shell--dashboard">
      <BrandHeader />
      <main className="app-content detail-content">
        {savedMeals.error && <p className="field-helper error" role="alert">{savedMeals.error}</p>}
        {menuError && <p className="field-helper error" role="alert">{menuError}</p>}
        <div className="detail-heading">
          <button type="button" className="back-button" onClick={onBack}>
            <img src="/assets/figma/back.svg" alt="" />
            <span>Meal Details</span>
          </button>
        </div>

        <div className="detail-body">
          <div className="detail-hero-wrap">
            {picture ? (
              <img className="detail-hero-image" src={picture} alt={item.name} />
            ) : (
              <div className="detail-hero-placeholder" aria-hidden="true">
                <span>{item.restaurant}</span>
              </div>
            )}
            <span className="detail-venue-chip">
              {listed.label}
            </span>
            <button
              type="button"
              className={`bookmark-button detail-bookmark detail-bookmark--hero${saved ? " bookmark-button--saved" : ""}`}
              aria-label={saved ? "Remove from saved meals" : "Save meal"}
              aria-pressed={saved}
              onClick={() => void toggle(item)}
            >
              <img
                className="bookmark-icon--outline"
                src="/assets/figma/bookmark.svg"
                alt=""
                aria-hidden="true"
              />
              <img
                className="bookmark-icon--filled"
                src="/assets/figma/bookmark-saved.svg"
                alt=""
                aria-hidden="true"
              />
            </button>
          </div>

          <div className="detail-title-row">
            <div>
              <h1>{item.name}</h1>
              <p className="detail-location">
                <span /> {listed.label}
              </p>
              {servingLabel(item) && (
                <p className="field-helper">
                  {servingLabel(item)}
                  {servingStatusText(item.serving_windows, listed.availability ?? undefined) &&
                    ` · ${servingStatusText(item.serving_windows, listed.availability ?? undefined)}`}
                </p>
              )}
            </div>
            <strong className={price == null ? "detail-price-note" : undefined}>{priceText(item, price)}</strong>
          </div>

          <div className="detail-nutrition-grid">
            {(
              [
                ["Calories", item.calories, ""],
                ["Protein", item.protein_g, "g"],
                ["Carbs", item.carbs_g, "g"],
                ["Fat", item.fat_g, "g"],
              ] as const
            ).map(([label, amount, unit]) => (
              <div className="detail-nutrition" key={label}>
                <strong>{formatAmount(amount, unit)}</strong>
                <span>{label}</span>
              </div>
            ))}
          </div>

          <section className="goal-fit-card">
            <h2>Why this fits your goals</h2>
            <p><span aria-hidden="true">✓</span> Nutrition information is shown so you can compare this meal with your daily goals.</p>
            <p><span aria-hidden="true">✓</span> {price != null
              ? `Priced at $${price.toFixed(2)} at ${offering?.location_name ?? item.restaurant}.`
              : item.free_with_meal
                ? "Free with a meal, not sold on its own."
                : "Price is not currently available."}</p>
            {item.serving && <p><span aria-hidden="true">✓</span> Serving: {item.serving}</p>}
          </section>

          <section className="goal-fit-card" aria-labelledby="macro-match-heading">
            <h2 id="macro-match-heading">Fit for your next meal</h2>
            {mealTargets.data ? (
              <MacroMatchSummary match={macroMatch(item, mealTargets.data.targets)} />
            ) : (
              <p>{mealTargets.loading ? "Checking your targets…" : "Macro Match unavailable"}</p>
            )}
          </section>

          <section className="goal-fit-card" aria-labelledby="allergen-heading">
            <h2 id="allergen-heading">Allergens</h2>
            {item.allergens_verified ? (
              <>
                <p>
                  {item.allergens?.length
                    ? `Contains: ${item.allergens.map(allergenLabel).join(", ")}`
                    : "No major allergens listed by the restaurant."}
                </p>
                {item.tags?.includes("contains_pork") && <p>Contains pork</p>}
                <p className="field-helper">
                  From the restaurant&apos;s published allergen info. Shared kitchens may cause cross-contact.
                </p>
              </>
            ) : (
              <p>Allergen info unavailable</p>
            )}
          </section>

          {locations.length > 1 && (
            <label className="filter-select-wrap">
              <span className="field-helper">Where are you eating it?</span>
              <select
                value={logLocation?.location_id ?? ""}
                onChange={(event) => setPickedLocationId(event.target.value)}
              >
                {locations.map((location) => (
                  <option key={location.location_id} value={location.location_id}>
                    {location.campus_area ?? location.location_name}
                    {` · ${location.price == null && !item.free_with_meal ? "price unavailable" : priceText(item, location.price).toLowerCase()}`}
                    {location.availability === "not_now" ? " · not served now" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="detail-actions">
            <button type="button" className="secondary-button" onClick={() => void toggle(item)}>
              {saved ? "Saved" : "Save meal"}
            </button>
            <button
              type="button"
              className="primary-button"
              disabled={log.logging}
              onClick={() => void handleAdd()}
            >
              {log.logging ? "Adding…" : "Add to Today"}
            </button>
          </div>
          {log.error && <p className="field-helper error" role="alert">{log.error}</p>}
          {logLocation?.price == null && <p className="field-helper">{unpricedLogNote(item)}</p>}

          <section className="detail-alternatives">
            <h2>Lower-cost alternative nearby</h2>
            {alternative ? (
              <button
                type="button"
                className="detail-alternative-card"
                onClick={() => onSelectMeal(alternative)}
              >
                {/greek yogurt parfait/i.test(alternative.name) ? (
                  <img src="/assets/figma/greek-yogurt-parfait.jpg" alt="" />
                ) : (
                  <span className="alternative-placeholder" aria-hidden="true" />
                )}
                <span>
                  <strong>{alternative.name}</strong>
                  <small>
                    {alternative.restaurant} ·{" "}
                    {alternative.calories == null ? "calories unavailable" : `${formatAmount(alternative.calories)} cal`}{" "}
                    · lower-cost option
                  </small>
                </span>
                <b>{priceText(alternative, mealPrice(alternative))}</b>
              </button>
            ) : (
              <p className="empty-card">No lower-cost alternative is available right now.</p>
            )}
          </section>
        </div>
      </main>
      <BottomNav active="explore" onNavigate={onNavigate} />
    </div>
  );
}
