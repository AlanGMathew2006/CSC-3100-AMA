// The student's Dining Dollars period (a Cal Poly term or their own dates) and the daily budget it
// suggests. Used by onboarding and Profile on web and mobile, and by the API to validate saves.
//
// Dates are calendar dates ("YYYY-MM-DD") with no time of day or time zone: they are compared as
// day numbers, never through `new Date("YYYY-MM-DD")` (which is UTC midnight and shows as the day
// before in California). "Today" is the device's local calendar date.

// ---------- Cal Poly terms ----------

export interface CalPolyTerm {
  id: string;
  label: string;
  start: string; // first day of classes
  end: string; // official "End of term"
}

// From the Office of the Registrar's academic calendars (San Luis Obispo campus), checked
// 2026-12-07:
//   https://registrar.calpoly.edu/academic-calendar-2026-2027 ("REVISED - July 8, 2026")
//   https://registrar.calpoly.edu/academic-calendar-2027-2028 ("Approved November 4, 2026")
// Each term runs from "classes begin" to "End of term" (finals and grading days included). Solano
// sessions and the half/5-week sessions are left out; students on those pick "Custom dates".
// To update: add the next year's terms from the Registrar's page, keep ids stable (saved profiles
// store the id), and update the checked date. Saved dates never change when this list does.
export const CAL_POLY_TERMS_CHECKED = "2026-12-07";
export const CAL_POLY_TERMS: readonly CalPolyTerm[] = [
  { id: "fall-2026", label: "Fall 2026", start: "2026-08-24", end: "2026-12-22" },
  { id: "spring-2027", label: "Spring 2027", start: "2027-01-25", end: "2027-05-25" },
  { id: "summer-2027", label: "Summer 2027", start: "2027-06-01", end: "2027-08-11" },
  { id: "fall-2027", label: "Fall 2027", start: "2027-08-23", end: "2027-12-21" },
  { id: "spring-2028", label: "Spring 2028", start: "2028-01-10", end: "2028-05-09" },
  { id: "summer-2028", label: "Summer 2028", start: "2028-05-15", end: "2028-08-15" },
];

export const CUSTOM_TERM = "custom";
export const CUSTOM_TERM_LABEL = "Custom dates";

export const findTerm = (id: string) => CAL_POLY_TERMS.find((term) => term.id === id) ?? null;

// A saved id no longer in the list (an old term) still shows, by its id.
export function termLabel(id: string): string {
  if (id === CUSTOM_TERM) return CUSTOM_TERM_LABEL;
  return findTerm(id)?.label ?? id;
}

// ---------- Calendar dates ----------

const DAY_MS = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Days since 1970-01-01 for a real "YYYY-MM-DD" date; null for anything else (2027-02-30 too).
export function dayNumber(text: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const ms = Date.UTC(year, month - 1, day);
  const date = new Date(ms);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return ms / DAY_MS;
}

const pad = (n: number) => String(n).padStart(2, "0");

// The calendar date of `at` on this device ("today" for the student).
export const localIsoDate = (at: Date) =>
  `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;

// "Jan 25, 2027" (no Intl, so it reads the same on web and mobile).
export function formatIsoDate(text: string): string {
  const days = dayNumber(text);
  if (days == null) return text;
  const date = new Date(days * DAY_MS);
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
}

// "Jan 25, 2027 – May 25, 2027"
export const formatDateRange = (start: string, end: string) => `${formatIsoDate(start)} – ${formatIsoDate(end)}`;

// ---------- The period the student enters ----------

export interface BudgetPeriodValues {
  termId: string; // "" (not chosen), a term id or CUSTOM_TERM
  start: string; // "" or "YYYY-MM-DD" as typed
  end: string;
}

export interface BudgetPeriodInput {
  budget_term_id: string | null;
  budget_start_date: string | null;
  budget_end_date: string | null;
}

export const EMPTY_BUDGET_PERIOD: BudgetPeriodValues = { termId: "", start: "", end: "" };

export const BUDGET_DATE_MIN = "2025-01-01";
export const BUDGET_DATE_MAX = "2035-12-31";
export const BUDGET_PERIOD_MAX_DAYS = 366;

export const BUDGET_PERIOD_ERRORS = {
  missing: "Enter both a start and an end date for your Dining Dollars period.",
  invalid: "Enter real dates as YYYY-MM-DD.",
  range: "Dates must be between 2025 and 2035.",
  reversed: "The start date must be on or before the end date.",
  tooLong: "A Dining Dollars period can be at most a year long.",
  term: "Choose a term from the list.",
} as const;

// The error to show, or null. Leaving everything blank is fine: the period is optional.
export type BudgetPeriodField = "term" | "start" | "end";

export function validateBudgetPeriod(
  values: BudgetPeriodValues,
): { field: BudgetPeriodField; message: string } | null {
  const start = values.start.trim();
  const end = values.end.trim();
  if (!values.termId && !start && !end) return null;
  if (values.termId && values.termId !== CUSTOM_TERM && !/^[a-z0-9-]{1,40}$/.test(values.termId)) {
    return { field: "term", message: BUDGET_PERIOD_ERRORS.term };
  }
  if (!start || !end) return { field: start ? "end" : "start", message: BUDGET_PERIOD_ERRORS.missing };
  const from = dayNumber(start);
  const to = dayNumber(end);
  if (from == null) return { field: "start", message: BUDGET_PERIOD_ERRORS.invalid };
  if (to == null) return { field: "end", message: BUDGET_PERIOD_ERRORS.invalid };
  const min = dayNumber(BUDGET_DATE_MIN) as number;
  const max = dayNumber(BUDGET_DATE_MAX) as number;
  if (from < min || from > max) return { field: "start", message: BUDGET_PERIOD_ERRORS.range };
  if (to < min || to > max) return { field: "end", message: BUDGET_PERIOD_ERRORS.range };
  if (from > to) return { field: "end", message: BUDGET_PERIOD_ERRORS.reversed };
  if (to - from > BUDGET_PERIOD_MAX_DAYS) return { field: "end", message: BUDGET_PERIOD_ERRORS.tooLong };
  return null;
}

// What to save. Dates typed without choosing a term are saved as custom dates.
export function budgetPeriodInput(values: BudgetPeriodValues): BudgetPeriodInput {
  const start = values.start.trim();
  const end = values.end.trim();
  if (!start && !end && !values.termId) {
    return { budget_term_id: null, budget_start_date: null, budget_end_date: null };
  }
  return { budget_term_id: values.termId || CUSTOM_TERM, budget_start_date: start, budget_end_date: end };
}

export function budgetPeriodValues(
  profile: Partial<BudgetPeriodInput> | null | undefined,
): BudgetPeriodValues {
  return {
    termId: profile?.budget_term_id ?? "",
    start: profile?.budget_start_date ?? "",
    end: profile?.budget_end_date ?? "",
  };
}

export const sameBudgetPeriod = (a: BudgetPeriodValues, b: BudgetPeriodValues) =>
  a.termId === b.termId && a.start.trim() === b.start.trim() && a.end.trim() === b.end.trim();

// For the API: an error message for a body's period fields, or null. The three go together: all
// null clears the period.
export function budgetPeriodProblem(body: unknown): string | null {
  const record = (body ?? {}) as Record<string, unknown>;
  const keys = ["budget_term_id", "budget_start_date", "budget_end_date"] as const;
  const present = keys.filter((key) => record[key] !== undefined);
  if (present.length === 0) return null;
  if (present.length !== keys.length) return "budget_term_id, budget_start_date and budget_end_date go together";
  if (keys.every((key) => record[key] === null)) return null;
  if (!keys.every((key) => typeof record[key] === "string")) {
    return "budget_term_id, budget_start_date and budget_end_date must be strings or all null";
  }
  const problem = validateBudgetPeriod({
    termId: record.budget_term_id as string,
    start: record.budget_start_date as string,
    end: record.budget_end_date as string,
  });
  return problem ? problem.message : null;
}

// True when a listed term is chosen but its dates were changed from the official ones.
export function datesEditedFromTerm(values: BudgetPeriodValues): boolean {
  const term = findTerm(values.termId);
  return term != null && (values.start.trim() !== term.start || values.end.trim() !== term.end);
}

// Choosing a term in the list. A listed term fills its dates, unless that would replace dates the
// student typed or edited: then nothing changes yet and `replace` asks first (never discarding
// typed dates silently). "Custom dates" keeps the dates as they are.
export function chooseTerm(
  values: BudgetPeriodValues,
  termId: string,
): { values: BudgetPeriodValues; replace: CalPolyTerm | null } {
  const term = findTerm(termId);
  if (!term) return { values: { ...values, termId }, replace: null };
  const start = values.start.trim();
  const end = values.end.trim();
  const current = findTerm(values.termId);
  const untouched = (!start && !end) || (current != null && start === current.start && end === current.end);
  if (untouched || (start === term.start && end === term.end)) {
    return { values: { termId, start: term.start, end: term.end }, replace: null };
  }
  return { values, replace: term };
}

export const applyTerm = (term: CalPolyTerm): BudgetPeriodValues => ({
  termId: term.id,
  start: term.start,
  end: term.end,
});

// The term list: terms not over yet, the saved one even if it is, then "Custom dates". Labels say
// when a term is under way or over.
export function termOptions(today: string, selected = ""): { value: string; label: string }[] {
  const now = dayNumber(today) ?? 0;
  const terms = CAL_POLY_TERMS.filter((term) => (dayNumber(term.end) ?? 0) >= now || term.id === selected);
  const options = terms.map((term) => {
    const from = dayNumber(term.start) ?? 0;
    const to = dayNumber(term.end) ?? 0;
    const status = now > to ? " (ended)" : now >= from ? " (in progress)" : "";
    return { value: term.id, label: `${term.label}${status}` };
  });
  if (selected && selected !== CUSTOM_TERM && !findTerm(selected)) {
    options.push({ value: selected, label: selected });
  }
  return [...options, { value: CUSTOM_TERM, label: CUSTOM_TERM_LABEL }];
}

// ---------- Suggested daily budget ----------

export const BUDGET_SOURCE_NOTE =
  "Based on the balance you track in PolyProvision, not your official Cal Poly account.";

export type BudgetSuggestion =
  | { kind: "setup"; message: string }
  | { kind: "ended"; message: string }
  | { kind: "ok"; daily: number; days: number; upcoming: boolean; message: string };

// Dining Dollars charged by today's logs (logs from before charges were recorded count as 0).
export const chargedToday = (logs: { dining_dollars_charged?: number | null }[] = []) =>
  logs.reduce((sum, log) => sum + Number(log.dining_dollars_charged ?? 0), 0);

// daily = (balance + Dining Dollars charged today) / days left, rounded down to the cent.
// Days left count today and the end date: from max(today, start) through end, inclusive, so a
// one-day period or the last day is 1 day (never 0 or negative). Today's charges are added back
// because today is one of the days, so the suggestion stays the same all day as meals are logged;
// before the period starts they aren't (today isn't in it). After the end date there is no
// suggestion. A missing or invalid balance or dates gives the setup message instead of a number.
export function suggestDailyBudget({
  balance,
  start,
  end,
  today,
  spentToday = 0,
}: {
  balance: number | null;
  start: string;
  end: string;
  today: string;
  spentToday?: number;
}): BudgetSuggestion {
  if (balance == null || !Number.isFinite(balance) || balance < 0) {
    return { kind: "setup", message: "Enter your Dining Dollars balance to get a suggested daily budget." };
  }
  const from = dayNumber(start);
  const to = dayNumber(end);
  const now = dayNumber(today);
  if (from == null || to == null || now == null || from > to) {
    return { kind: "setup", message: "Choose your term or dates to get a suggested daily budget." };
  }
  if (now > to) {
    return {
      kind: "ended",
      message: `Your Dining Dollars period ended on ${formatIsoDate(end)}. Choose your next term or new dates to get a suggestion.`,
    };
  }
  const upcoming = now < from;
  const days = to - Math.max(now, from) + 1;
  const funds = balance + (upcoming ? 0 : Math.max(spentToday, 0));
  const daily = Math.floor((funds / days) * 100 + 1e-9) / 100;
  const amount = `$${daily.toFixed(2)}/day`;
  const message = upcoming
    ? `${amount}: $${funds.toFixed(2)} over the ${days} days from ${formatIsoDate(start)} to ${formatIsoDate(end)}.`
    : days === 1
      ? `${amount}: $${funds.toFixed(2)} for today, the last day of your period.`
      : `${amount}: $${funds.toFixed(2)} over the ${days} days left, today through ${formatIsoDate(end)}.`;
  return { kind: "ok", daily, days, upcoming, message };
}
