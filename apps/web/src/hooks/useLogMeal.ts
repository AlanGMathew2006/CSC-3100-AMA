import { submitMealLog, type MealLog, type MealLogInput } from "@csc-3100-ama/shared";
import { useState } from "react";
import { logMeal } from "../lib/api";

// Logs one meal to today. The dashboard reloads its data whenever it opens, so a log added
// from Explore shows up there next time. `onError` also gets the message (e.g. for a toast, where
// the page's error text may be scrolled out of view).
export function useLogMeal({ onError }: { onError?: (message: string) => void } = {}) {
  const [logging, setLogging] = useState(false);
  const [error, setError] = useState("");

  // The saved log (for Undo), or null when it failed.
  async function addMeal(meal: MealLogInput): Promise<MealLog | null> {
    setLogging(true);
    const result = await submitMealLog(meal, logMeal);
    setError(result.ok ? "" : result.error);
    setLogging(false);
    if (!result.ok) onError?.(result.error);
    return result.ok ? result.log : null;
  }

  return { logging, error, addMeal };
}
