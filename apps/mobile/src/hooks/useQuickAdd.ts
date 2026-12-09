import { mealLogFromItem, quickAddedText, quickAddLocation, type MenuItem } from "@csc-3100-ama/shared";
import { useToast } from "../components/Toast";
import { useLogMeal } from "./useLogMeal";

// A meal card's "+" (Explore and its location pages), as useQuickAdd on the web: an item sold at
// one place is logged there right away with a message; otherwise its details open to pick where.
export function useQuickAdd(onSelectMeal: (item: MenuItem) => void) {
  const toast = useToast();
  const log = useLogMeal({ onError: (message) => toast(`Couldn't add to today: ${message}`) });

  async function add(item: MenuItem) {
    const location = quickAddLocation(item);
    if (!location) {
      onSelectMeal(item);
      return;
    }
    if (await log.addMeal(mealLogFromItem(item, location.location_id))) toast(quickAddedText(item, location));
  }

  return { add, logging: log.logging, error: log.error };
}
