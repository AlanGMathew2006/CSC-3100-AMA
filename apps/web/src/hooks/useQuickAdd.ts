import { mealLogFromItem, quickAddedText, quickAddLocation, type MenuItem } from "@csc-3100-ama/shared";
import { useLogMeal } from "./useLogMeal";

// A meal card's "+" (Explore and its location pages): an item sold at one place is logged there
// right away with a message; otherwise its details open so the user picks where.
export function useQuickAdd({
  onToast,
  onSelectMeal,
}: {
  onToast: (message: string) => void;
  onSelectMeal: (item: MenuItem) => void;
}) {
  const log = useLogMeal({ onError: (message) => onToast(`Couldn't add to today: ${message}`) });

  async function add(item: MenuItem) {
    const location = quickAddLocation(item);
    if (!location) {
      onSelectMeal(item);
      return;
    }
    if (await log.addMeal(mealLogFromItem(item, location.location_id))) onToast(quickAddedText(item, location));
  }

  return { add, logging: log.logging, error: log.error };
}
