import type { Macro, MacroMatchResult, MacroStatus } from "./macro-match.js";

// Display text for the Macro Match summary, shared by the web and mobile apps.
export const MACRO_LABELS: Record<Macro, [string, string]> = {
  calories: ["Calories", ""],
  protein_g: ["Protein", "g"],
  carbs_g: ["Carbs", "g"],
  fat_g: ["Fat", "g"],
};

export const MACRO_STATUS_TEXT: Record<MacroStatus, string> = {
  under: "Under",
  on_target: "On target",
  over: "Over",
  unavailable: "Unavailable",
};

export const macroScoreText = (score: number | null) =>
  score == null ? "Macro Match unavailable" : `Macro Match ${score}`;

// How the Macro Match pill on a meal card is colored: green from 80, amber from 60, grey below
// that or when the score is unknown. The text always says the score, so color isn't the only cue.
export type MacroScoreBand = "high" | "mid" | "low";
export function macroScoreBand(score: number | null): MacroScoreBand {
  if (score == null || score < 60) return "low";
  return score >= 80 ? "high" : "mid";
}

// "120g / 150g", or "unavailable" when the value or its target is unknown.
export function macroRowAmount(
  breakdown: MacroMatchResult["breakdown"][Macro],
  unit: string,
): string {
  const { actual, target } = breakdown;
  return actual == null || target == null
    ? "unavailable"
    : `${Math.round(actual)}${unit} / ${Math.round(target)}${unit}`;
}
