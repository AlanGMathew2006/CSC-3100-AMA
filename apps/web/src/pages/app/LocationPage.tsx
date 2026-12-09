import {
  locationMenu,
  type ExploreSort as Sort,
  type MacroValues,
  type MenuCombo,
  type MenuItem,
} from "@csc-3100-ama/shared";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ComboCard } from "../../components/ComboCard";
import { ExploreSort } from "../../components/ExploreSort";
import { OpenBadge } from "../../components/MealCard";

// One location's page inside Explore: its combos first, then its items by category, each with
// this location's price. `renderMeal` is Explore's meal card, so Save and + work the same here.
export function LocationPage({
  locationId,
  items,
  combos,
  targets,
  renderMeal,
  onSelectCombo,
  onBack,
}: {
  locationId: string;
  items: MenuItem[];
  combos: MenuCombo[];
  targets: MacroValues | null;
  renderMeal: (item: MenuItem) => ReactNode;
  onSelectCombo: (combo: MenuCombo) => void;
  onBack: () => void;
}) {
  const [sort, setSort] = useState<Sort>("best");
  const heading = useRef<HTMLHeadingElement>(null);
  const page = useMemo(
    () => locationMenu(items, combos, locationId, { sort, targets }),
    [combos, items, locationId, sort, targets],
  );

  useEffect(() => heading.current?.focus(), []);

  return (
    <>
      <div className="profile-section-heading location-heading">
        <button type="button" className="back-button" aria-label="Back to locations" onClick={onBack}>
          <img src="/assets/figma/back.svg" alt="" />
        </button>
        <h1 ref={heading} tabIndex={-1}>
          {page?.location.name ?? "Location"}
        </h1>
        {page && <OpenBadge status={page.location.status} />}
      </div>

      {!page ? (
        <p className="empty-card">{"This location isn't on the menu right now."}</p>
      ) : (
        <>
          <ExploreSort value={sort} onChange={setSort} />
          {page.combos.length > 0 && (
            <section className="combo-section" aria-labelledby="location-combos">
              <h2 id="location-combos">Plates &amp; combos</h2>
              {page.combos.map((combo) => (
                <ComboCard key={combo.id} combo={combo} onSelect={() => onSelectCombo(combo)} />
              ))}
            </section>
          )}
          {page.groups.map((group) => (
            <section key={group.category} className="combo-section" aria-label={group.category}>
              <h2>{group.category}</h2>
              <ul className="explore-meal-list">
                {group.items.map((item) => (
                  <li key={item.id}>{renderMeal(item)}</li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </>
  );
}
