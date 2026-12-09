import { macroMatch, savedToastText, type MacroValues, type MenuItem } from "@csc-3100-ama/shared";
import type { useQuickAdd } from "../hooks/useQuickAdd";
import type { useSavedMeals } from "../hooks/useSavedMeals";
import { MealCard } from "./MealCard";
import { useToast } from "./Toast";

// A meal in Explore and on its location pages: open status, Macro Match against the next meal's
// targets (when they loaded), Save and "+".
export function ExploreMealCard({
  item,
  targets,
  saved,
  quickAdd,
  onSelect,
}: {
  item: MenuItem;
  targets: MacroValues | null;
  saved: ReturnType<typeof useSavedMeals>;
  quickAdd: ReturnType<typeof useQuickAdd>;
  onSelect: () => void;
}) {
  const toast = useToast();
  return (
    <MealCard
      item={item}
      showOpenStatus
      macroScore={targets ? macroMatch(item, targets).score : undefined}
      saved={saved.isSaved(item.id)}
      onSelect={onSelect}
      onToggleSaved={() => void saved.toggle(item.id).then((result) => toast(savedToastText(result)))}
      onAdd={() => void quickAdd.add(item)}
      adding={quickAdd.logging}
    />
  );
}
