import { useId, useMemo } from "react";
import {
  NO_EXPLORE_FILTERS,
  activeFilterCount,
  emptyMenuText,
  exploreCombos,
  exploreFilterGroups,
  exploreItems,
  exploreLocationList,
  exploreLocations,
  filtersButtonText,
  macroMatch,
  mealCountText,
  savedToastText,
  showsCombos,
  unknownHoursNote,
  type MenuCombo,
  type MenuItem,
} from "@csc-3100-ama/shared";
import { BottomNav, type AppTab } from "../../components/BottomNav";
import { BrandHeader } from "../../components/BrandHeader";
import { ComboCard } from "../../components/ComboCard";
import { ExploreSort } from "../../components/ExploreSort";
import { MealCard, OpenBadge } from "../../components/MealCard";
import { useMenu } from "../../hooks/useMenu";
import { useQuickAdd } from "../../hooks/useQuickAdd";
import { useMealTargets } from "../../hooks/useRecommendations";
import { useSavedMeals } from "../../hooks/useSavedMeals";
import { LocationPage } from "./LocationPage";
import type { ExploreView } from "./exploreView";

// Explore: a Meals tab (search, sort, filters together, Open now) and a Locations tab whose rows
// open each location's page.
export function MenuPage({
  view,
  onViewChange,
  onNavigate,
  onSelectMeal,
  onSelectCombo,
  onToast,
}: {
  view: ExploreView;
  onViewChange: (view: ExploreView) => void;
  onNavigate: (tab: AppTab) => void;
  onSelectMeal: (item: MenuItem) => void;
  onSelectCombo: (combo: MenuCombo) => void;
  onToast: (message: string) => void;
}) {
  const { menu, loading, error, reload } = useMenu();
  const saved = useSavedMeals();
  const quickAdd = useQuickAdd({ onToast, onSelectMeal });
  const mealTargets = useMealTargets();
  const { tab, query, sort, filters, filtersOpen, openNow, locationId } = view;
  const change = (patch: Partial<ExploreView>) => onViewChange({ ...view, ...patch });
  const ids = useId();

  const menuItems = useMemo(() => menu?.items ?? [], [menu]);
  const menuCombos = useMemo(() => menu?.combos ?? [], [menu]);
  const targets = mealTargets.data?.targets ?? null;
  const allLocations = useMemo(() => exploreLocationList(menuItems), [menuItems]);
  const locations = useMemo(() => exploreLocationList(menuItems, query), [menuItems, query]);
  const filterGroups = useMemo(() => exploreFilterGroups(exploreLocations(menuItems)), [menuItems]);
  const hoursNote = unknownHoursNote(allLocations);
  const items = useMemo(
    () => exploreItems(menuItems, { search: query, filters, openNow, sort, targets }),
    [filters, menuItems, openNow, query, sort, targets],
  );
  const combos = showsCombos(query, filters) ? exploreCombos(menuCombos, { search: query, filters, openNow }) : [];

  async function handleToggle(item: MenuItem) {
    onToast(savedToastText(await saved.toggle(item.id)));
  }

  const mealCard = (item: MenuItem) => (
    <MealCard
      item={item}
      showOpenStatus
      macroScore={targets ? macroMatch(item, targets).score : undefined}
      saved={saved.isSaved(item.id)}
      onSelect={() => onSelectMeal(item)}
      onToggleSaved={() => void handleToggle(item)}
      onAdd={() => void quickAdd.add(item)}
      adding={quickAdd.logging}
    />
  );

  return (
    <div className="page-shell page-shell--dashboard">
      <BrandHeader />
      <main className="app-content explore-content">
        {!locationId && <h1>Explore Meals</h1>}
        {error && (
          <p className="field-helper error" role="alert">
            {error}{" "}
            <button type="button" className="link-button" onClick={() => void reload()}>
              Retry
            </button>
          </p>
        )}
        {saved.error && <p className="field-helper error" role="alert">{saved.error}</p>}
        {quickAdd.error && <p className="field-helper error" role="alert">{quickAdd.error}</p>}

        {locationId ? (
          <LocationPage
            locationId={locationId}
            items={menuItems}
            combos={menuCombos}
            targets={targets}
            renderMeal={mealCard}
            onSelectCombo={onSelectCombo}
            onBack={() => change({ locationId: null })}
          />
        ) : (
          <>
            <div className="toggle-pill explore-tabs" role="tablist" aria-label="Explore">
              {(["meals", "locations"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  role="tab"
                  id={`${ids}-${option}-tab`}
                  aria-controls={`${ids}-${option}`}
                  aria-selected={tab === option}
                  className={`toggle-option${tab === option ? " toggle-option--active" : ""}`}
                  onClick={() => change({ tab: option })}
                >
                  {option === "meals" ? "Meals" : "Locations"}
                </button>
              ))}
            </div>

            <label className="explore-search">
              <img src="/assets/figma/search.svg" alt="" aria-hidden="true" />
              <span className="visually-hidden">Search meals or locations</span>
              <input
                type="search"
                placeholder="Search meals or locations"
                value={query}
                onChange={(event) => change({ query: event.target.value })}
              />
            </label>

            {tab === "meals" ? (
              <div className="explore-panel" role="tabpanel" id={`${ids}-meals`} aria-labelledby={`${ids}-meals-tab`}>
                <div className="explore-filters">
                  <ExploreSort value={sort} onChange={(next) => change({ sort: next })} />
                  <button
                    type="button"
                    className={`choice-chip${filtersOpen ? " choice-chip--selected" : ""}`}
                    aria-expanded={filtersOpen}
                    aria-controls={`${ids}-filters`}
                    onClick={() => change({ filtersOpen: !filtersOpen })}
                  >
                    {filtersButtonText(filters)}
                  </button>
                  <button
                    type="button"
                    className={`choice-chip${openNow ? " choice-chip--selected" : ""}`}
                    aria-pressed={openNow}
                    onClick={() => change({ openNow: !openNow })}
                  >
                    Open now
                  </button>
                </div>
                {filtersOpen && (
                  <div className="explore-filter-panel" id={`${ids}-filters`}>
                    {filterGroups.map((group) => (
                      <label key={group.key} className="filter-select-wrap">
                        <span>{group.label}</span>
                        <select
                          value={filters[group.key]}
                          onChange={(event) => change({ filters: { ...filters, [group.key]: event.target.value } })}
                        >
                          {group.options.map(([value, label]) => (
                            <option key={value} value={value}>{label}</option>
                          ))}
                        </select>
                      </label>
                    ))}
                    <button
                      type="button"
                      className="link-button"
                      disabled={activeFilterCount(filters) === 0}
                      onClick={() => change({ filters: NO_EXPLORE_FILTERS })}
                    >
                      Clear filters
                    </button>
                  </div>
                )}
                {openNow && hoursNote && (
                  <p className="field-helper" role="status">{hoursNote}</p>
                )}

                {loading && !menu ? (
                  <p className="field-helper success" role="status">Loading meals…</p>
                ) : (
                  <>
                    <p className="explore-count" role="status">{mealCountText(items.length)}</p>
                    {combos.length > 0 && (
                      <section className="combo-section" aria-labelledby={`${ids}-combos`}>
                        <h2 id={`${ids}-combos`}>Plates &amp; combos</h2>
                        {combos.map((combo) => (
                          <ComboCard key={combo.id} combo={combo} onSelect={() => onSelectCombo(combo)} />
                        ))}
                      </section>
                    )}
                    {items.length ? (
                      <ul className="explore-meal-list">
                        {items.map((item) => (
                          <li key={item.id}>{mealCard(item)}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="empty-card">{emptyMenuText(query.trim())}</p>
                    )}
                  </>
                )}
              </div>
            ) : (
              <div
                className="explore-panel"
                role="tabpanel"
                id={`${ids}-locations`}
                aria-labelledby={`${ids}-locations-tab`}
              >
                {loading && !menu ? (
                  <p className="field-helper success" role="status">Loading locations…</p>
                ) : locations.length ? (
                  <ul className="explore-location-list">
                    {locations.map((location) => (
                      <li key={location.id}>
                        <button type="button" className="profile-row" onClick={() => change({ locationId: location.id })}>
                          <span>
                            <strong>{location.name}</strong>
                            <small>{mealCountText(location.meal_count)}</small>
                          </span>
                          <OpenBadge status={location.status} />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="empty-card">
                    {query.trim() ? `No locations match “${query.trim()}”.` : "No locations are available right now."}
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </main>
      <BottomNav active="explore" onNavigate={onNavigate} />
    </div>
  );
}
