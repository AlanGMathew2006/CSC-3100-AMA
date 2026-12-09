import { servingLabel, servingStatusText, type MenuCombo } from "@csc-3100-ama/shared";

// A combo (Panda plate, Chick-fil-A meal...) in Explore's lists: where, name, serving time and
// price. It opens the combo's page, where its parts are chosen.
export function ComboCard({ combo, onSelect }: { combo: MenuCombo; onSelect: () => void }) {
  const place = combo.locations?.[0];
  const serving = servingLabel(combo);
  const status = servingStatusText(combo.serving_windows, combo.availability);
  return (
    <button type="button" className="combo-card combo-card--button" onClick={onSelect}>
      <div>
        <span className="meal-label">
          {place ? `${combo.restaurant} · ${place.campus_area ?? place.location_name}` : combo.restaurant}
        </span>
        <strong>{combo.name}</strong>
        {serving && (
          <span className="meal-label">
            {serving}
            {status && ` · ${status}`}
          </span>
        )}
        {combo.description && <span>{combo.description}</span>}
      </div>
      <b>${combo.price.toFixed(2)}</b>
    </button>
  );
}
