import { useMemo, useState } from "react";
import {
  EXPLORE_FILTERS,
  type ExploreFilter,
  emptyMenuText,
  exploreFilterOptions,
  exploreItems,
  exploreLocations,
  locationStatuses,
  macroMatch,
  savedToastText,
  type MenuCombo,
  type MenuItem,
  unknownHoursNote,
  visibleCombos,
  logLocations,
  mealLogFromItem,
  unpricedLogNote,
  servingLabel,
  servingStatusText,
} from "@csc-3100-ama/shared";
import { BottomNav, type AppTab } from "../../components/BottomNav";
import { BrandHeader } from "../../components/BrandHeader";
import { MealCard, OpenBadge } from "../../components/MealCard";
import { useMenu } from "../../hooks/useMenu";
import { useLogMeal } from "../../hooks/useLogMeal";
import { useMealTargets } from "../../hooks/useRecommendations";
import { useSavedMeals } from "../../hooks/useSavedMeals";

export function MenuPage({
  onNavigate,
  onSelectMeal,
  onSelectCombo,
  onToast,
}: {
  onNavigate: (tab: AppTab) => void;
  onSelectMeal: (item: MenuItem) => void;
  onSelectCombo: (combo: MenuCombo) => void;
  onToast: (message: string) => void;
}) {
  const { menu, loading, error, reload } = useMenu();
  const saved = useSavedMeals();
  const log = useLogMeal({ onError: (message) => onToast(`Couldn't add to today: ${message}`) });
  const mealTargets = useMealTargets();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ExploreFilter>("Location");
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterSelection, setFilterSelection] = useState("");
  const [openNow, setOpenNow] = useState(false);
  const search = query.trim().toLowerCase();

  const menuItems = useMemo(() => menu?.items ?? [], [menu]);
  const locations = useMemo(() => exploreLocations(menuItems), [menuItems]);
  const locationStatusList = useMemo(() => locationStatuses(menuItems), [menuItems]);
  const hoursNote = unknownHoursNote(locationStatusList);
  const combos = visibleCombos(menu?.combos ?? [], openNow);
  const items = useMemo(
    () => exploreItems(menuItems, { search, filter, selection: filterSelection, openNow }),
    [filter, filterSelection, menuItems, openNow, search],
  );
  const filterOptions = useMemo(() => exploreFilterOptions(filter, locations), [filter, locations]);

  async function handleToggle(item: MenuItem) {
    onToast(savedToastText(await saved.toggle(item.id)));
  }

  // Sold at one place: log it right away. Otherwise open the details so the user picks where.
  async function handleAdd(item: MenuItem) {
    const locations = logLocations(item);
    if (locations.length !== 1) {
      onSelectMeal(item);
      return;
    }
    const location = locations[0];
    if (await log.addMeal(mealLogFromItem(item, location?.location_id))) {
      onToast(location?.price == null ? `Added to today. ${unpricedLogNote(item)}.` : "Added to today");
    }
  }

  return (
    <div className="page-shell page-shell--dashboard">
      <BrandHeader />
      <main className="app-content explore-content">
        <h1>Explore Meals</h1>
        {error && (
          <p className="field-helper error" role="alert">
            {error}{" "}
            <button type="button" className="link-button" onClick={() => void reload()}>
              Retry
            </button>
          </p>
        )}
        {saved.error && <p className="field-helper error" role="alert">{saved.error}</p>}
        {log.error && <p className="field-helper error" role="alert">{log.error}</p>}

        <label className="explore-search">
          <img src="/assets/figma/search.svg" alt="" aria-hidden="true" />
          <span className="visually-hidden">Search meals or locations</span>
          <input
            type="search"
            placeholder="Search meals or locations"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>

        <div className="explore-filters" role="group" aria-label="Sort meals">
          {EXPLORE_FILTERS.map((option) => (
            <button
              key={option}
              type="button"
              className={`choice-chip${filter === option ? " choice-chip--selected" : ""}`}
              aria-pressed={filter === option}
              onClick={() => {
                if (filter !== option) setFilterSelection("");
                setFilter(option);
                setFilterOpen(filter === option ? !filterOpen : true);
              }}
            >
              {option}
            </button>
          ))}
        </div>
        <div className="explore-filters" role="group" aria-label="Availability">
          <button
            type="button"
            className={`choice-chip${openNow ? " choice-chip--selected" : ""}`}
            aria-pressed={openNow}
            onClick={() => setOpenNow((current) => !current)}
          >
            Open now
          </button>
        </div>
        {openNow && hoursNote && (
          <p className="field-helper" role="status">{hoursNote}</p>
        )}
        {filterOpen && (
          <label className="filter-select-wrap">
            <span className="visually-hidden">Choose a {filter.toLowerCase()} filter</span>
            <select
              value={filterSelection}
              onChange={(event) => setFilterSelection(event.target.value)}
            >
              {filterOptions.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
        )}

        {loading && !menu ? (
          <p className="field-helper success" role="status">Loading meals…</p>
        ) : items.length ? (
          <ul className="explore-meal-list">
            {items.map((item) => (
              <li key={item.id}>
                <MealCard
                  item={item}
                  showOpenStatus
                  macroScore={
                    mealTargets.data ? macroMatch(item, mealTargets.data.targets).score : undefined
                  }
                  saved={saved.isSaved(item.id)}
                  onSelect={() => onSelectMeal(item)}
                  onToggleSaved={() => void handleToggle(item)}
                  onAdd={() => void handleAdd(item)}
                  adding={log.logging}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty-card">
            {emptyMenuText(query.trim())}
          </p>
        )}

        {locationStatusList.length > 0 && (
          <section className="combo-section" aria-labelledby="location-hours-heading">
            <h2 id="location-hours-heading">Dining Locations</h2>
            {locationStatusList.map((location) => (
              <article className="combo-card" key={location.name}>
                <strong>{location.name}</strong>
                <OpenBadge status={location.status} />
              </article>
            ))}
          </section>
        )}

        {combos.length > 0 && (
          <section className="combo-section">
            <h2>Combos &amp; Meals</h2>
            {combos.map((combo) => (
              <button
                type="button"
                className="combo-card combo-card--button"
                key={combo.id}
                onClick={() => onSelectCombo(combo)}
              >
                <div>
                  <span className="meal-label">
                    {combo.locations?.[0]
                      ? `${combo.restaurant} · ${combo.locations[0].campus_area ?? combo.locations[0].location_name}`
                      : combo.restaurant}
                  </span>
                  <strong>{combo.name}</strong>
                  {servingLabel(combo) && (
                    <span className="meal-label">
                      {servingLabel(combo)}
                      {servingStatusText(combo.serving_windows, combo.availability) &&
                        ` · ${servingStatusText(combo.serving_windows, combo.availability)}`}
                    </span>
                  )}
                  {combo.description && <span>{combo.description}</span>}
                </div>
                <b>${combo.price.toFixed(2)}</b>
              </button>
            ))}
          </section>
        )}
      </main>
      <BottomNav active="explore" onNavigate={onNavigate} />
    </div>
  );
}
