import {
  RECOMMENDATION_SORTS,
  sortRecommendations,
  type RecommendationEntry,
  type RecommendationSort,
} from "@csc-3100-ama/shared";
import { useEffect, useId, useRef, useState } from "react";
import { MealCard } from "./MealCard";

// Home's "More options" after the top pick: a row of meal cards, each with the card's own + (add to
// today) and save, and a sort that only reorders them here. The cards come from the recommendations
// the server sent; when those change (after a meal is added) the row goes back to its start.
export function RecommendationOptions({
  entries,
  isSaved,
  disabled,
  onOpen,
  onAdd,
  onToggleSaved,
}: {
  entries: RecommendationEntry[];
  isSaved: (id: string) => boolean;
  // Every + is disabled while a meal is being added.
  disabled: boolean;
  onOpen: (entry: RecommendationEntry) => void;
  onAdd: (entry: RecommendationEntry) => void;
  onToggleSaved: (entry: RecommendationEntry) => void;
}) {
  const [sort, setSort] = useState<RecommendationSort>("best");
  const row = useRef<HTMLDivElement>(null);
  const headingId = useId();
  const sorted = sortRecommendations(entries, sort);

  useEffect(() => {
    if (row.current) row.current.scrollLeft = 0;
  }, [entries]);

  return (
    <section className="recommend-options" aria-labelledby={headingId}>
      <div className="recommend-options-header">
        <h2 id={headingId}>
          More options <span className="recommend-options-count">{entries.length}</span>
        </h2>
        <label className="recommend-sort">
          <span className="visually-hidden">Sort more options</span>
          <select value={sort} onChange={(event) => setSort(event.target.value as RecommendationSort)}>
            {RECOMMENDATION_SORTS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="recommend-options-row" ref={row}>
        {sorted.map((entry) => (
          <div className="recommend-option" key={entry.rec.location.id}>
            <MealCard
              item={entry.item}
              saved={isSaved(entry.item.id)}
              hideBookmark={!entry.single}
              macroScore={entry.rec.macro_match.score}
              onAdd={() => onAdd(entry)}
              adding={disabled}
              onSelect={() => onOpen(entry)}
              onToggleSaved={() => onToggleSaved(entry)}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
