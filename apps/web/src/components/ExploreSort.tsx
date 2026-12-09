import { EXPLORE_SORTS, type ExploreSort as Sort } from "@csc-3100-ama/shared";

// Explore's sort, apart from its filters (Meals tab and location pages).
export function ExploreSort({ value, onChange }: { value: Sort; onChange: (sort: Sort) => void }) {
  return (
    <label className="explore-sort">
      <span className="visually-hidden">Sort meals</span>
      <select value={value} onChange={(event) => onChange(event.target.value as Sort)}>
        {EXPLORE_SORTS.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
