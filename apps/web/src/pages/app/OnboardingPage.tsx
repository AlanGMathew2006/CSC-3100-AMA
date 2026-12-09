import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  addExcludedFood,
  ALLERGEN_SAVE_FAILED_MESSAGE,
  budgetPeriodInput,
  DEFAULT_ONBOARDING_VALUES,
  EMPTY_BUDGET_PERIOD,
  localIsoDate,
  DIETARY_OPTIONS,
  errorMessage,
  HALAL_FRIENDLY_NOTE,
  NUTRITION_PRIORITIES as PRIORITIES,
  ONBOARDING_STEPS,
  ONBOARDING_WELCOME,
  onboardingInput,
  onboardingReview,
  onboardingStepIndex,
  onboardingStepLabel,
  onboardingStepProblem,
  toggleValue,
  type BudgetPeriodField,
  type DiningLocation,
  type OnboardingFieldName as FieldName,
  type OnboardingProblem,
  type OnboardingStepId,
  type OnboardingValues,
} from "@csc-3100-ama/shared";
import { AvoidancePicker } from "../../components/AvoidancePicker";
import { BudgetPeriodFields, BudgetSuggestion } from "../../components/BudgetPeriodFields";
import { BrandHeader } from "../../components/BrandHeader";
import { Field, FormMessage } from "../../components/FormFields";
import { completeOnboarding, fetchLocations, updatePreferences } from "../../lib/api";

type OnboardingPageProps = {
  onComplete: () => void;
};

type Step = "welcome" | OnboardingStepId;

export function OnboardingPage({ onComplete }: OnboardingPageProps) {
  const [values, setValues] = useState<OnboardingValues>(DEFAULT_ONBOARDING_VALUES);
  const [errorField, setErrorField] = useState<FieldName | null>(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [locations, setLocations] = useState<DiningLocation[]>([]);
  const [locationError, setLocationError] = useState("");
  const [nutritionPriorities, setNutritionPriorities] = useState<string[]>([]);
  const [dietaryRestrictions, setDietaryRestrictions] = useState<string[]>([]);
  const [preferredLocations, setPreferredLocations] = useState<string[]>([]);
  const [allergens, setAllergens] = useState<string[]>([]);
  const [excludedFoods, setExcludedFoods] = useState<string[]>([]);
  const [foodDraft, setFoodDraft] = useState("");
  // Optional: a term or custom dates for the suggested daily budget.
  const [period, setPeriod] = useState(EMPTY_BUDGET_PERIOD);
  const [periodErrorField, setPeriodErrorField] = useState<BudgetPeriodField | null>(null);
  const [step, setStep] = useState<Step>("welcome");
  const formRef = useRef<HTMLFormElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const stepCountId = useId();

  const loadLocations = useCallback(() => {
    setLocationError("");
    void fetchLocations()
      .then(setLocations)
      .catch((err: unknown) => setLocationError(errorMessage(err)));
  }, []);

  useEffect(loadLocations, [loadLocations]);

  // After moving between steps, start at the new step's heading; a problem's field takes focus instead.
  useEffect(() => {
    if (moved.current) headingRef.current?.focus();
  }, [step]);

  useEffect(() => {
    if (errorField || periodErrorField) {
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    }
  }, [errorField, periodErrorField, step]);

  const set = (name: FieldName) => (value: string) =>
    setValues((current) => ({ ...current, [name]: value }));

  function goTo(next: Step) {
    setError("");
    setErrorField(null);
    setPeriodErrorField(null);
    moved.current = true;
    setStep(next);
  }

  function showProblem(problem: OnboardingProblem) {
    moved.current = true;
    setStep(problem.step);
    setError(problem.message);
    setErrorField(problem.kind === "plan" ? problem.field : null);
    setPeriodErrorField(problem.kind === "period" ? problem.field : null);
  }

  // Enter and "Next" move forward; only Review sends the plan.
  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (step === "welcome") {
      goTo(ONBOARDING_STEPS[0].id);
      return;
    }
    if (step === "review") {
      void submitPlan();
      return;
    }
    const problem = onboardingStepProblem(step, values, period);
    if (problem) {
      showProblem(problem);
      return;
    }
    // A food typed but not added with "Add" is added rather than lost.
    if (step === "avoid" && foodDraft.trim()) {
      setExcludedFoods((current) => addExcludedFood(current, foodDraft));
      setFoodDraft("");
    }
    goTo(ONBOARDING_STEPS[onboardingStepIndex(step) + 1].id);
  }

  function goBack() {
    if (step === "welcome") return;
    const index = onboardingStepIndex(step);
    goTo(index === 0 ? "welcome" : ONBOARDING_STEPS[index - 1].id);
  }

  async function submitPlan() {
    const problem = onboardingStepProblem("review", values, period);
    if (problem) {
      showProblem(problem);
      return;
    }

    setError("");
    setErrorField(null);
    setPeriodErrorField(null);
    setSubmitting(true);
    try {
      await completeOnboarding({
        ...onboardingInput(values, { nutritionPriorities, dietaryRestrictions, preferredLocations }),
        ...budgetPeriodInput(period),
      });
      // The onboarding endpoint doesn't take these, so they go through the preferences endpoint.
      if (allergens.length > 0 || excludedFoods.length > 0) {
        try {
          await updatePreferences({ allergens, excluded_foods: excludedFoods });
        } catch {
          setError(ALLERGEN_SAVE_FAILED_MESSAGE);
          return;
        }
      }
      onComplete();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  const choice = (
    label: string,
    selected: boolean,
    onClick: () => void,
  ) => (
    <button
      key={label}
      type="button"
      className={`choice-chip${selected ? " choice-chip--selected" : ""}`}
      aria-pressed={selected}
      onClick={onClick}
    >
      {label}
    </button>
  );

  const today = localIsoDate(new Date());

  if (step === "welcome") {
    return (
      <div className="page-shell page-shell--onboarding">
        <BrandHeader />
        <form className="auth-content onboarding-content" onSubmit={handleSubmit} noValidate>
          <div className="onboarding-welcome">
            <img className="onboarding-welcome-icon" src="/assets/figma/sandwich.svg" alt="" aria-hidden="true" />
            <div className="intro-block">
              <h1>{ONBOARDING_WELCOME.title}</h1>
              <p>{ONBOARDING_WELCOME.intro}</p>
            </div>
            <button type="submit" className="primary-button">
              {ONBOARDING_WELCOME.action}
            </button>
          </div>
        </form>
      </div>
    );
  }

  const shown = ONBOARDING_STEPS[onboardingStepIndex(step)];
  const progress = ((onboardingStepIndex(step) + 1) / ONBOARDING_STEPS.length) * 100;

  return (
    <div className="page-shell page-shell--onboarding">
      <BrandHeader />

      <form ref={formRef} className="auth-content onboarding-content" onSubmit={handleSubmit} noValidate>
        <div className="intro-block">
          <h1>Set Your Plan</h1>
        </div>

        <div className="onboarding-form">
          <div className="onboarding-step-header">
            <p id={stepCountId} className="onboarding-step-count">
              {onboardingStepLabel(shown.id)}
            </p>
            <div className="onboarding-progress" aria-hidden="true">
              <span style={{ width: `${progress}%` }} />
            </div>
            <h2 ref={headingRef} tabIndex={-1} aria-describedby={stepCountId}>
              {shown.title}
            </h2>
            <p className="onboarding-step-intro">{shown.intro}</p>
          </div>

          {step === "budget" && (
            <>
              <BudgetPeriodFields
                values={period}
                onChange={setPeriod}
                today={today}
                invalidField={periodErrorField}
              />
              <Field label="Dining Dollar Balance" value={values.balance} onChange={set("balance")} inputMode="decimal" prefix="$" invalid={errorField === "balance"} />
            </>
          )}

          {step === "spending" && (
            <>
              <Field label="Daily Spending Target" value={values.target} onChange={set("target")} inputMode="decimal" prefix="$" invalid={errorField === "target"} />
              <BudgetSuggestion
                values={period}
                balance={values.balance}
                target={values.target}
                onUseSuggestion={set("target")}
                today={today}
              />
            </>
          )}

          {step === "nutrition" && (
            <>
              <fieldset className="choice-group">
                <legend>Nutrition Priorities</legend>
                <div className="choice-list">
                  {PRIORITIES.map((priority) =>
                    choice(priority, nutritionPriorities.includes(priority), () =>
                      setNutritionPriorities((current) => toggleValue(priority, current)),
                    ),
                  )}
                </div>
              </fieldset>
              <div className="metric-input-grid">
                <Field label="Daily calories" value={values.calories} onChange={set("calories")} inputMode="numeric" invalid={errorField === "calories"} />
                <Field label="Daily protein (g)" value={values.protein} onChange={set("protein")} inputMode="numeric" invalid={errorField === "protein"} />
                <Field label="Daily carbs (g)" value={values.carbs} onChange={set("carbs")} inputMode="numeric" invalid={errorField === "carbs"} />
                <Field label="Daily fat (g)" value={values.fat} onChange={set("fat")} inputMode="numeric" invalid={errorField === "fat"} />
              </div>
            </>
          )}

          {step === "avoid" && (
            <>
              <fieldset className="choice-group">
                <legend>Dietary Preferences</legend>
                <div className="choice-list">
                  {DIETARY_OPTIONS.map((diet) =>
                    choice(diet, dietaryRestrictions.includes(diet), () =>
                      setDietaryRestrictions((current) => toggleValue(diet, current)),
                    ),
                  )}
                </div>
                {dietaryRestrictions.includes("Halal-friendly") && (
                  <p className="field-helper">{HALAL_FRIENDLY_NOTE}</p>
                )}
              </fieldset>

              <AvoidancePicker
                allergens={allergens}
                excludedFoods={excludedFoods}
                onAllergensChange={setAllergens}
                onExcludedFoodsChange={setExcludedFoods}
                draft={foodDraft}
                onDraftChange={setFoodDraft}
              />
            </>
          )}

          {step === "locations" && (
            <fieldset className="choice-group">
              <legend>Preferred Dining Locations</legend>
              {locationError ? (
                <p className="field-helper error" role="alert">
                  {locationError}{" "}
                  <button type="button" className="link-button" onClick={loadLocations}>
                    Retry
                  </button>
                </p>
              ) : locations.length === 0 ? (
                <p className="field-helper success">No dining locations are available yet.</p>
              ) : (
                <div className="choice-list">
                  {locations.map((location) => {
                    return choice(
                      location.name,
                      preferredLocations.includes(location.id),
                      () => setPreferredLocations((current) => toggleValue(location.id, current)),
                    );
                  })}
                </div>
              )}
            </fieldset>
          )}

          {step === "review" && (
            <ul className="onboarding-review">
              {onboardingReview(
                values,
                period,
                { nutritionPriorities, dietaryRestrictions, preferredLocations, allergens, excludedFoods },
                locations,
              ).map((entry) => (
                <li key={entry.step}>
                  <div>
                    <strong>{entry.title}</strong>
                    {entry.lines.map((line) => (
                      <p key={line}>{line}</p>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="link-button"
                    aria-label={`Edit ${entry.title}`}
                    onClick={() => goTo(entry.step)}
                  >
                    Edit
                  </button>
                </li>
              ))}
            </ul>
          )}

          <FormMessage error={error} />

          <div className="onboarding-nav">
            <button type="button" className="step-button step-button--back" aria-label="Back" onClick={goBack}>
              <StepArrow direction="left" />
            </button>
            {step === "review" ? (
              <button type="submit" className="primary-button" disabled={submitting}>
                {submitting ? "Saving…" : "See my recommendations"}
              </button>
            ) : (
              <button type="submit" className="step-button step-button--next" aria-label="Next">
                <StepArrow direction="right" />
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}

// Drawn inline so the arrow takes the button's text color (white on the filled Next button).
function StepArrow({ direction }: { direction: "left" | "right" }) {
  const d = direction === "left" ? "M14.25 9H3.75M8.25 4.5L3.75 9L8.25 13.5" : "M3.75 9H14.25M9.75 4.5L14.25 9L9.75 13.5";
  return (
    <svg width="22" height="22" viewBox="0 0 18 18" fill="none" aria-hidden="true" focusable="false">
      <path d={d} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
