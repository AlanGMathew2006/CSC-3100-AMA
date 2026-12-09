import { NO_EXPLORE_FILTERS, type ExploreFilters, type ExploreSort } from "@csc-3100-ama/shared";

// Where Explore is: its tab, search, sort, filters and open location page. App keeps it, so Back
// from a meal or combo returns to the same place (the mobile stack keeps its screen the same way).
export interface ExploreView {
  tab: "meals" | "locations";
  query: string;
  sort: ExploreSort;
  filters: ExploreFilters;
  filtersOpen: boolean;
  openNow: boolean;
  locationId: string | null;
}

export const EXPLORE_START: ExploreView = {
  tab: "meals",
  query: "",
  sort: "best",
  filters: NO_EXPLORE_FILTERS,
  filtersOpen: false,
  openNow: false,
  locationId: null,
};
