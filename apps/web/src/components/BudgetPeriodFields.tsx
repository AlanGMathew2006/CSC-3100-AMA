import {
  BUDGET_DATE_MAX,
  BUDGET_DATE_MIN,
  BUDGET_SOURCE_NOTE,
  applyTerm,
  chooseTerm,
  datesEditedFromTerm,
  findTerm,
  formatIsoDate,
  suggestDailyBudget,
  termOptions,
  type BudgetPeriodValues,
  type CalPolyTerm,
} from "@csc-3100-ama/shared";
import { useState, type ReactNode } from "react";

const range = (start: string, end: string) => `${formatIsoDate(start)} – ${formatIsoDate(end)}`;

type Variant = "onboarding" | "profile";
type InvalidField = "term" | "start" | "end" | null;

// One labeled control in the form's own style: the onboarding .input-shell, or Profile's compact
// .currency-input (the same boxes as Balance and Daily Target).
function Control({
  variant,
  label,
  invalid,
  children,
}: {
  variant: Variant;
  label: string;
  invalid: boolean;
  children: ReactNode;
}) {
  if (variant === "profile") {
    return (
      <label>
        {label}
        <span className={`currency-input${invalid ? " currency-input--error" : ""}`}>{children}</span>
      </label>
    );
  }
  return (
    <label className="field-group">
      <span className="field-label">{label}</span>
      <span className={`input-shell${invalid ? " input-shell--error" : ""}`}>{children}</span>
    </label>
  );
}

// The Dining Dollars period (onboarding and Profile), shown above Balance and Daily Target: a Cal
// Poly term that fills editable dates, or custom dates. Choosing a term never replaces typed or
// edited dates without asking. The suggestion is BudgetSuggestion, under the money fields.
export function BudgetPeriodFields({
  values,
  onChange,
  today,
  variant = "onboarding",
  invalidField = null,
}: {
  values: BudgetPeriodValues;
  onChange: (values: BudgetPeriodValues) => void;
  today: string;
  variant?: Variant;
  invalidField?: InvalidField;
}) {
  const [replace, setReplace] = useState<CalPolyTerm | null>(null);
  const term = findTerm(values.termId);
  const inputClass = variant === "profile" ? undefined : "input-control";
  const grid = variant === "profile" ? "profile-metrics" : "metric-input-grid";

  const pickTerm = (termId: string) => {
    const result = chooseTerm(values, termId);
    setReplace(result.replace);
    if (!result.replace) onChange(result.values);
  };
  const setDate = (key: "start" | "end") => (value: string) =>
    // Dates typed without a term are custom dates.
    onChange({ ...values, termId: values.termId || "custom", [key]: value });
  const dateInput = (key: "start" | "end") => (
    <input
      className={inputClass}
      type="date"
      min={BUDGET_DATE_MIN}
      max={BUDGET_DATE_MAX}
      value={values[key]}
      aria-invalid={invalidField === key}
      onChange={(event) => setDate(key)(event.target.value)}
    />
  );

  return (
    <fieldset className={`choice-group budget-period budget-period--${variant}`}>
      <legend>Dining Dollars period</legend>
      <div className={`${grid} budget-period-term`}>
        <Control variant={variant} label="Term" invalid={invalidField === "term"}>
          <select
            className={inputClass}
            value={replace ? replace.id : values.termId}
            aria-invalid={invalidField === "term"}
            onChange={(event) => pickTerm(event.target.value)}
          >
            {!values.termId && <option value="">Choose a term (optional)</option>}
            {termOptions(today, values.termId).map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </Control>
      </div>

      {replace && (
        <div className="budget-replace" role="group" aria-label="Replace your dates?">
          <p>
            {`Replace your dates (${range(values.start, values.end)}) with ${replace.label}'s dates (${range(replace.start, replace.end)})?`}
          </p>
          <div className="budget-replace-actions">
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                onChange(applyTerm(replace));
                setReplace(null);
              }}
            >
              Use {replace.label} dates
            </button>
            <button type="button" className="secondary-button" onClick={() => setReplace(null)}>
              Keep my dates
            </button>
          </div>
        </div>
      )}

      <div className={grid}>
        <Control variant={variant} label="Start date" invalid={invalidField === "start"}>
          {dateInput("start")}
        </Control>
        <Control variant={variant} label="End date" invalid={invalidField === "end"}>
          {dateInput("end")}
        </Control>
      </div>
      {datesEditedFromTerm(values) && term && (
        <p className="field-helper budget-period-note">
          Edited from the official {term.label} dates ({range(term.start, term.end)}).
        </p>
      )}
    </fieldset>
  );
}

// The suggested daily budget, shown right under Balance and Daily Target. It is worked out on every
// render from the period and the balance as typed, so it updates as soon as either changes.
// "Use" copies it into the Daily Target field; nothing is saved until the form is.
export function BudgetSuggestion({
  values,
  balance,
  target,
  onUseSuggestion,
  today,
  spentToday = 0,
}: {
  values: BudgetPeriodValues;
  balance: string;
  target: string;
  onUseSuggestion: (daily: string) => void;
  today: string;
  spentToday?: number;
}) {
  const suggestion = suggestDailyBudget({
    balance: balance.trim() === "" ? null : Number(balance),
    start: values.start,
    end: values.end,
    today,
    spentToday,
  });
  const daily = suggestion.kind === "ok" ? suggestion.daily.toFixed(2) : null;

  return (
    <div className="budget-suggestion" role="status">
      {daily ? (
        <>
          <strong>Suggested daily budget: ${daily}</strong>
          <span>{suggestion.message}</span>
          <span className="budget-suggestion-note">{BUDGET_SOURCE_NOTE}</span>
          {target.trim() === "" || Number(target) !== Number(daily) ? (
            <button type="button" className="link-button" onClick={() => onUseSuggestion(daily)}>
              Use ${daily} as my daily target
            </button>
          ) : (
            <span>Your daily target matches the suggestion.</span>
          )}
        </>
      ) : (
        <span>{suggestion.message}</span>
      )}
    </div>
  );
}
