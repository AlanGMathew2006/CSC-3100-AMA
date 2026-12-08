import {
  errorMessage,
  removeMealLog,
  type DashboardData,
  type MealLog,
  type MealLogInput,
  type RemoveLogResult,
} from "@csc-3100-ama/shared";
import { useCallback, useEffect, useState } from "react";
import { deleteMealLog, fetchDashboard } from "../lib/api";
import { useLogMeal } from "./useLogMeal";

export function useDashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");
  const log = useLogMeal();

  const reload = useCallback(async () => {
    try {
      setData(await fetchDashboard());
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  // The saved log (for Undo), or null when it failed.
  async function addMeal(meal: MealLogInput): Promise<MealLog | null> {
    const saved = await log.addMeal(meal);
    if (saved) await reload();
    return saved;
  }

  // Removes a log added by mistake, then reloads the totals (also when it was already removed).
  async function removeLog(meal: MealLog): Promise<RemoveLogResult> {
    const result = await removeMealLog(meal, deleteMealLog);
    if (result.ok) await reload();
    return result;
  }

  return { data, error: error || log.error, logging: log.logging, reload, addMeal, removeLog };
}
