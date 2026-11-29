import { errorMessage, type SavedMeal } from "@csc-3100-ama/shared";
import { useCallback, useMemo, useState } from "react";
import { api } from "../lib/api";
import { useLoad } from "./useAsync";

// Saved meals (GET/PUT/DELETE /api/saved-meals); same behavior as the web useSavedMeals.
// toggle() resolves true when the meal is now saved, false when it was removed, null on failure.
export function useSavedMeals(refreshKey = 0) {
  const loaded = useLoad(api.fetchSavedMeals, true, refreshKey);
  // After a toggle the list is replaced until the next load brings fresh data.
  const [changed, setChanged] = useState<{ base: SavedMeal[] | null; meals: SavedMeal[] } | null>(null);
  const [toggleError, setToggleError] = useState("");
  const meals = useMemo(
    () => (changed && changed.base === loaded.data ? changed.meals : (loaded.data ?? [])),
    [changed, loaded.data],
  );

  const toggle = useCallback(
    async (mealId: string) => {
      const wasSaved = meals.some((entry) => entry.meal?.id === mealId);
      try {
        let next: SavedMeal[];
        if (wasSaved) {
          await api.unsaveMeal(mealId);
          next = meals.filter((entry) => entry.meal?.id !== mealId);
        } else {
          await api.saveMeal(mealId);
          next = await api.fetchSavedMeals();
        }
        setChanged({ base: loaded.data, meals: next });
        setToggleError("");
        return !wasSaved;
      } catch (err) {
        setToggleError(errorMessage(err));
        return null;
      }
    },
    [meals, loaded.data],
  );

  return {
    meals,
    loading: loaded.loading && !loaded.loaded,
    error: toggleError || loaded.error,
    reload: loaded.reload,
    toggle,
    isSaved: (mealId: string) => meals.some((entry) => entry.meal?.id === mealId),
  };
}
