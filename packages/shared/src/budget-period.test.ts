import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BUDGET_PERIOD_ERRORS,
  CAL_POLY_TERMS,
  CUSTOM_TERM,
  applyTerm,
  budgetPeriodInput,
  budgetPeriodProblem,
  budgetPeriodValues,
  chargedToday,
  chooseTerm,
  dayNumber,
  datesEditedFromTerm,
  formatDateRange,
  formatIsoDate,
  localIsoDate,
  suggestDailyBudget,
  termLabel,
  termOptions,
  validateBudgetPeriod,
} from "./budget-period.js";

const fall = CAL_POLY_TERMS.find((t) => t.id === "fall-2026")!;
const spring = CAL_POLY_TERMS.find((t) => t.id === "spring-2027")!;

describe("Cal Poly terms", () => {
  it("are real dates in order, with unique ids, from the Registrar calendars", () => {
    assert.equal(new Set(CAL_POLY_TERMS.map((t) => t.id)).size, CAL_POLY_TERMS.length);
    for (const term of CAL_POLY_TERMS) {
      assert.equal(validateBudgetPeriod(applyTerm(term)), null, term.id);
    }
    assert.deepEqual([fall.start, fall.end], ["2026-08-24", "2026-12-22"]);
    assert.deepEqual([spring.start, spring.end], ["2027-01-25", "2027-05-25"]);
  });

  it("labels terms, custom dates, and a saved id that is no longer listed", () => {
    assert.equal(termLabel("spring-2027"), "Spring 2027");
    assert.equal(termLabel(CUSTOM_TERM), "Custom dates");
    assert.equal(termLabel("winter-2026"), "winter-2026");
  });

  it("lists terms not over yet with their status, keeps an ended saved term, and ends with Custom dates", () => {
    const options = termOptions("2026-12-07");
    assert.equal(options[0]?.label, "Fall 2026 (in progress)");
    assert.equal(options[1]?.label, "Spring 2027");
    assert.deepEqual(options.at(-1), { value: CUSTOM_TERM, label: "Custom dates" });
    const later = termOptions("2027-01-10", "fall-2026");
    assert.equal(later[0]?.label, "Fall 2026 (ended)");
    assert.ok(!termOptions("2027-01-10").some((o) => o.value === "fall-2026"));
  });
});

describe("calendar dates", () => {
  it("reads only real YYYY-MM-DD dates", () => {
    assert.equal(dayNumber("1970-01-02"), 1);
    assert.equal(dayNumber("2028-02-29"), dayNumber("2028-02-28")! + 1); // leap day
    for (const bad of ["2027-02-29", "2026-13-01", "2026-12-32", "12/07/2026", "2026-1-5", "", "tomorrow"]) {
      assert.equal(dayNumber(bad), null, bad);
    }
  });

  it("uses the device's calendar day and never shifts a date by time zone", () => {
    // 11:30 pm local stays the same calendar date (no UTC conversion).
    assert.equal(localIsoDate(new Date(2026, 11, 7, 23, 30)), "2026-12-07");
    assert.equal(localIsoDate(new Date(2027, 0, 1, 0, 5)), "2027-01-01");
    assert.equal(formatIsoDate("2027-01-25"), "Jan 25, 2027");
    assert.equal(formatIsoDate("2026-12-22"), "Dec 22, 2026");
    assert.equal(formatDateRange("2027-01-25", "2027-05-25"), "Jan 25, 2027 – May 25, 2027");
  });
});

describe("validateBudgetPeriod", () => {
  const values = (start: string, end: string, termId = CUSTOM_TERM) => ({ termId, start, end });

  it("allows leaving the period blank, and accepts a valid range or a single day", () => {
    assert.equal(validateBudgetPeriod({ termId: "", start: "", end: "" }), null);
    assert.equal(validateBudgetPeriod(values("2027-01-25", "2027-05-25")), null);
    assert.equal(validateBudgetPeriod(values("2027-03-01", "2027-03-01")), null);
  });

  it("rejects missing, invalid, reversed, out-of-range and too-long periods", () => {
    assert.deepEqual(validateBudgetPeriod(values("", "")), { field: "start", message: BUDGET_PERIOD_ERRORS.missing });
    assert.deepEqual(validateBudgetPeriod(values("2027-01-25", "")), { field: "end", message: BUDGET_PERIOD_ERRORS.missing });
    assert.deepEqual(validateBudgetPeriod(values("2027-02-30", "2027-05-25")), { field: "start", message: BUDGET_PERIOD_ERRORS.invalid });
    assert.deepEqual(validateBudgetPeriod(values("2027-01-25", "5/25/2027")), { field: "end", message: BUDGET_PERIOD_ERRORS.invalid });
    assert.deepEqual(validateBudgetPeriod(values("2027-05-25", "2027-01-25")), { field: "end", message: BUDGET_PERIOD_ERRORS.reversed });
    assert.deepEqual(validateBudgetPeriod(values("2024-12-31", "2025-03-01")), { field: "start", message: BUDGET_PERIOD_ERRORS.range });
    assert.deepEqual(validateBudgetPeriod(values("2035-12-01", "2036-01-01")), { field: "end", message: BUDGET_PERIOD_ERRORS.range });
    assert.deepEqual(validateBudgetPeriod(values("2027-01-01", "2028-01-03")), { field: "end", message: BUDGET_PERIOD_ERRORS.tooLong });
    assert.deepEqual(validateBudgetPeriod(values("2027-01-01", "2027-02-01", "Fall 2026")), { field: "term", message: BUDGET_PERIOD_ERRORS.term });
  });

  it("saves typed dates without a term as custom dates, and blank as all null", () => {
    assert.deepEqual(budgetPeriodInput({ termId: "", start: "2027-01-04", end: "2027-03-19" }), {
      budget_term_id: CUSTOM_TERM,
      budget_start_date: "2027-01-04",
      budget_end_date: "2027-03-19",
    });
    assert.deepEqual(budgetPeriodInput({ termId: "", start: " ", end: "" }), {
      budget_term_id: null,
      budget_start_date: null,
      budget_end_date: null,
    });
    assert.deepEqual(budgetPeriodValues(null), { termId: "", start: "", end: "" });
  });

  it("checks API bodies: all three fields together, all null to clear", () => {
    assert.equal(budgetPeriodProblem({ daily_spending_target: 20 }), null);
    assert.equal(budgetPeriodProblem({ budget_term_id: null, budget_start_date: null, budget_end_date: null }), null);
    assert.equal(budgetPeriodProblem({ budget_term_id: "spring-2027", budget_start_date: "2027-01-25", budget_end_date: "2027-05-25" }), null);
    assert.match(budgetPeriodProblem({ budget_start_date: "2027-01-25" })!, /go together/);
    assert.match(budgetPeriodProblem({ budget_term_id: "x", budget_start_date: 5, budget_end_date: "2027-05-25" })!, /strings/);
    assert.equal(
      budgetPeriodProblem({ budget_term_id: "custom", budget_start_date: "2027-05-25", budget_end_date: "2027-01-25" }),
      BUDGET_PERIOD_ERRORS.reversed,
    );
  });
});

describe("chooseTerm", () => {
  it("prefills a term's dates when nothing was typed", () => {
    assert.deepEqual(chooseTerm({ termId: "", start: "", end: "" }, "spring-2027"), {
      values: { termId: "spring-2027", start: "2027-01-25", end: "2027-05-25" },
      replace: null,
    });
  });

  it("switches between terms whose dates weren't edited", () => {
    const result = chooseTerm(applyTerm(fall), "spring-2027");
    assert.deepEqual(result.values, applyTerm(spring));
    assert.equal(result.replace, null);
  });

  it("asks before replacing dates the student edited or typed, and changes nothing yet", () => {
    const edited = { termId: "fall-2026", start: "2026-08-24", end: "2026-12-11" };
    assert.equal(datesEditedFromTerm(edited), true);
    const result = chooseTerm(edited, "spring-2027");
    assert.deepEqual(result.values, edited);
    assert.equal(result.replace?.id, "spring-2027");
    const typed = { termId: CUSTOM_TERM, start: "2027-01-04", end: "2027-03-19" };
    assert.deepEqual(chooseTerm(typed, "spring-2027").values, typed);
  });

  it("keeps the dates when switching to Custom dates", () => {
    assert.deepEqual(chooseTerm(applyTerm(fall), CUSTOM_TERM).values, {
      termId: CUSTOM_TERM,
      start: fall.start,
      end: fall.end,
    });
    assert.equal(datesEditedFromTerm(applyTerm(fall)), false);
  });
});

describe("suggestDailyBudget", () => {
  const period = { start: "2027-01-25", end: "2027-05-25" }; // 121 days, both ends included

  it("before the period: the balance over every day of it", () => {
    const result = suggestDailyBudget({ balance: 605, ...period, today: "2027-01-10", spentToday: 12 });
    assert.deepEqual(result, {
      kind: "ok",
      daily: 5,
      days: 121,
      upcoming: true,
      message: "$5.00/day: $605.00 over the 121 days from Jan 25, 2027 to May 25, 2027.",
    });
  });

  it("on the first day, counts today and the end date", () => {
    const result = suggestDailyBudget({ balance: 605, ...period, today: "2027-01-25" });
    assert.equal(result.kind === "ok" && result.days, 121);
  });

  it("in progress: adds back today's charges so logging a meal doesn't change today's number", () => {
    const before = suggestDailyBudget({ balance: 300, ...period, today: "2027-04-26", spentToday: 0 });
    const after = suggestDailyBudget({ balance: 290, ...period, today: "2027-04-26", spentToday: 10 });
    assert.ok(before.kind === "ok" && after.kind === "ok");
    assert.equal(before.days, 30); // Apr 26 - May 25
    assert.equal(before.daily, 10);
    assert.equal(after.daily, 10);
    assert.equal(before.message, "$10.00/day: $300.00 over the 30 days left, today through May 25, 2027.");
  });

  it("on the last day (and a one-day period) it's 1 day, never 0", () => {
    const last = suggestDailyBudget({ balance: 7.5, ...period, today: "2027-05-25" });
    assert.deepEqual(last.kind === "ok" && [last.days, last.daily, last.message], [
      1,
      7.5,
      "$7.50/day: $7.50 for today, the last day of your period.",
    ]);
    const single = suggestDailyBudget({ balance: 20, start: "2027-03-01", end: "2027-03-01", today: "2027-02-01" });
    assert.equal(single.kind === "ok" && single.days, 1);
  });

  it("rounds down to the cent, and a $0 balance suggests $0.00", () => {
    const result = suggestDailyBudget({ balance: 100, ...period, today: "2027-05-23" }); // 3 days
    assert.equal(result.kind === "ok" && result.daily, 33.33);
    const zero = suggestDailyBudget({ balance: 0, ...period, today: "2027-05-23" });
    assert.equal(zero.kind === "ok" && zero.daily, 0);
  });

  it("after the period: no number, asks for the next term", () => {
    assert.deepEqual(suggestDailyBudget({ balance: 50, ...period, today: "2027-05-26" }), {
      kind: "ended",
      message: "Your Dining Dollars period ended on May 25, 2027. Choose your next term or new dates to get a suggestion.",
    });
  });

  it("without a balance or dates: a setup message instead of a number", () => {
    for (const balance of [null, Number.NaN, -1]) {
      assert.equal(suggestDailyBudget({ balance, ...period, today: "2027-02-01" }).kind, "setup");
    }
    for (const dates of [{ start: "", end: "" }, { start: "2027-05-25", end: "2027-01-25" }, { start: "2027-02-30", end: "2027-05-25" }]) {
      assert.deepEqual(suggestDailyBudget({ balance: 100, ...dates, today: "2027-02-01" }), {
        kind: "setup",
        message: "Choose your term or dates to get a suggested daily budget.",
      });
    }
  });

  it("after a meal log is deleted: unchanged with a refund, lower without one, higher for an earlier day's log", () => {
    const daily = (balance: number, logs: { dining_dollars_charged?: number | null }[]) => {
      const result = suggestDailyBudget({ balance, ...period, today: "2027-04-26", spentToday: chargedToday(logs) });
      return result.kind === "ok" ? result.daily : null;
    };
    const bowl = { dining_dollars_charged: 10 };
    assert.equal(daily(290, [bowl]), 10); // logged today: $300 at the start of today / 30 days
    // Deleted with the $10 refunded: the balance and today's charges both go back to before the meal.
    assert.equal(daily(300, []), 10);
    // Deleted without a refund (balance typed since): the typed $290 was the real balance, so today's
    // money is $290.
    assert.equal(daily(290, []), 9.66);
    // Yesterday's $10 log isn't in today's charges: $9.66 before deleting it; refunded, $10.00 after.
    assert.equal(daily(290, []), 9.66);
    assert.equal(daily(300, []), 10);
    // A log that charged nothing (another location, or before charges were recorded) changes nothing.
    assert.equal(daily(290, [bowl, { dining_dollars_charged: 0 }, {}]), daily(290, [bowl]));
  });

  it("sums today's Dining Dollar charges, counting old logs as 0", () => {
    assert.equal(chargedToday([{ dining_dollars_charged: 4.5 }, { dining_dollars_charged: null }, {}]), 4.5);
    assert.equal(chargedToday(), 0);
  });
});
