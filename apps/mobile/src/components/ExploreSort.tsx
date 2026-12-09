import { EXPLORE_SORTS, type ExploreSort as Sort } from "@csc-3100-ama/shared";
import { SelectField } from "./SelectField";

const OPTIONS = EXPLORE_SORTS.map((option) => ({ value: option.id, label: option.label }));

// Explore's sort, apart from its filters (Meals tab and location pages); ExploreSort on the web.
export function ExploreSort({ value, onChange }: { value: Sort; onChange: (sort: Sort) => void }) {
  return <SelectField label="Sort meals" hideLabel value={value} options={OPTIONS} onChange={(next) => onChange(next as Sort)} />;
}
