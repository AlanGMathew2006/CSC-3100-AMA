import {
  ALLERGEN_SAVE_FAILED_MESSAGE,
  DEFAULT_ONBOARDING_VALUES,
  EMPTY_BUDGET_PERIOD,
  ONBOARDING_STEPS,
  ONBOARDING_WELCOME,
  addExcludedFood,
  budgetPeriodInput,
  localIsoDate,
  DIETARY_OPTIONS,
  HALAL_FRIENDLY_NOTE,
  NUTRITION_PRIORITIES,
  errorMessage,
  onboardingInput,
  onboardingReview,
  onboardingStepIndex,
  onboardingStepLabel,
  onboardingStepProblem,
  toggleValue,
  type BudgetPeriodField,
  type OnboardingFieldName,
  type OnboardingProblem,
  type OnboardingStepId,
  type OnboardingValues,
} from "@csc-3100-ama/shared";
import { useEffect, useState } from "react";
import { AccessibilityInfo, BackHandler, Pressable, StyleSheet, View } from "react-native";
import { AuthPage, IntroBlock } from "../components/AuthLayout";
import { AvoidancePicker } from "../components/AvoidancePicker";
import { BudgetPeriodFields, BudgetSuggestion } from "../components/BudgetPeriodFields";
import { ChoiceChip, ChoiceGroup, ChoiceList } from "../components/Choice";
import { Field, FormMessage, Helper, LinkText, PrimaryButton } from "../components/FormFields";
import { Icon } from "../components/Icon";
import { Text } from "../components/Text";
import { useLoad } from "../hooks/useAsync";
import { api } from "../lib/api";
import { radii, useStyles, useTheme, type Palette } from "../theme";

type Step = "welcome" | OnboardingStepId;

// OnboardingPage on the web: the same steps, fields, validation, copy and API calls
// (POST /api/onboarding/complete, then PUT /api/preferences for allergens and avoided foods).
export function OnboardingScreen({ onComplete }: { onComplete: () => void }) {
  const styles = useStyles(makeStyles);
  const { palette } = useTheme();
  const [values, setValues] = useState<OnboardingValues>(DEFAULT_ONBOARDING_VALUES);
  const [errorField, setErrorField] = useState<OnboardingFieldName | null>(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const locations = useLoad(api.fetchLocations);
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

  const set = (name: OnboardingFieldName) => (value: string) =>
    setValues((current) => ({ ...current, [name]: value }));

  function show(next: Step) {
    setStep(next);
    if (next !== "welcome") {
      const shown = ONBOARDING_STEPS[onboardingStepIndex(next)];
      AccessibilityInfo.announceForAccessibility(`${onboardingStepLabel(next)}: ${shown.title}`);
    }
  }

  function goTo(next: Step) {
    setError("");
    setErrorField(null);
    setPeriodErrorField(null);
    show(next);
  }

  function showProblem(problem: OnboardingProblem) {
    if (problem.step !== step) show(problem.step);
    setError(problem.message);
    setErrorField(problem.kind === "plan" ? problem.field : null);
    setPeriodErrorField(problem.kind === "period" ? problem.field : null);
  }

  function goNext() {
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

  // Returns false on the welcome card, so Android's back button leaves the app as usual there.
  function goBack(): boolean {
    if (step === "welcome") return false;
    const index = onboardingStepIndex(step);
    goTo(index === 0 ? "welcome" : ONBOARDING_STEPS[index - 1].id);
    return true;
  }

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", goBack);
    return () => subscription.remove();
  });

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
      await api.completeOnboarding({
        ...onboardingInput(values, { nutritionPriorities, dietaryRestrictions, preferredLocations }),
        ...budgetPeriodInput(period),
      });
      // The onboarding endpoint doesn't take these, so they go through the preferences endpoint.
      if (allergens.length > 0 || excludedFoods.length > 0) {
        try {
          await api.updatePreferences({ allergens, excluded_foods: excludedFoods });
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

  const choice = (label: string, selected: boolean, onPress: () => void) => (
    <ChoiceChip key={label} label={label} selected={selected} onPress={onPress} />
  );

  const today = localIsoDate(new Date());
  const locationList = locations.data ?? [];

  if (step === "welcome") {
    return (
      <AuthPage gap={20} top={16}>
        <Icon name="sandwich" color={palette.heading} size={40} />
        <IntroBlock title={ONBOARDING_WELCOME.title}>{ONBOARDING_WELCOME.intro}</IntroBlock>
        <View style={styles.bottom}>
          <PrimaryButton label={ONBOARDING_WELCOME.action} onPress={goNext} minHeight={STEP_BUTTON} />
        </View>
      </AuthPage>
    );
  }

  const shown = ONBOARDING_STEPS[onboardingStepIndex(step)];
  const progress = ((onboardingStepIndex(step) + 1) / ONBOARDING_STEPS.length) * 100;

  return (
    // A new page per step, so each one starts scrolled to the top.
    <AuthPage key={step} gap={14} top={16}>
      <IntroBlock title="Set Your Plan" />

      <View style={styles.form}>
        <View style={styles.stepHeader}>
          <Text style={styles.stepCount}>{onboardingStepLabel(shown.id)}</Text>
          <View style={styles.progressTrack} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <View style={[styles.progressFill, { width: `${progress}%` }]} />
          </View>
          <Text accessibilityRole="header" style={styles.stepTitle}>
            {shown.title}
          </Text>
          <Text style={styles.stepIntro}>{shown.intro}</Text>
        </View>

        {step === "budget" && (
          <>
            <BudgetPeriodFields
              values={period}
              onChange={setPeriod}
              today={today}
              invalidField={periodErrorField}
            />
            <Field
              compact
              label="Dining Dollar Balance"
              value={values.balance}
              onChangeText={set("balance")}
              keyboardType="decimal-pad"
              prefix="$"
              invalid={errorField === "balance"}
            />
          </>
        )}

        {step === "spending" && (
          <>
            <Field
              compact
              label="Daily Spending Target"
              value={values.target}
              onChangeText={set("target")}
              keyboardType="decimal-pad"
              prefix="$"
              invalid={errorField === "target"}
            />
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
            <ChoiceGroup title="Nutrition Priorities" legend="form">
              <ChoiceList>
                {NUTRITION_PRIORITIES.map((priority) =>
                  choice(priority, nutritionPriorities.includes(priority), () =>
                    setNutritionPriorities((current) => toggleValue(priority, current)),
                  ),
                )}
              </ChoiceList>
            </ChoiceGroup>
            <View style={styles.goalsGrid}>
              <View style={styles.cell}>
                <Field
                  compact
                  label="Daily calories"
                  value={values.calories}
                  onChangeText={set("calories")}
                  keyboardType="number-pad"
                  invalid={errorField === "calories"}
                />
              </View>
              <View style={styles.cell}>
                <Field
                  compact
                  label="Daily protein (g)"
                  value={values.protein}
                  onChangeText={set("protein")}
                  keyboardType="number-pad"
                  invalid={errorField === "protein"}
                />
              </View>
              <View style={styles.cell}>
                <Field
                  compact
                  label="Daily carbs (g)"
                  value={values.carbs}
                  onChangeText={set("carbs")}
                  keyboardType="number-pad"
                  invalid={errorField === "carbs"}
                />
              </View>
              <View style={styles.cell}>
                <Field
                  compact
                  label="Daily fat (g)"
                  value={values.fat}
                  onChangeText={set("fat")}
                  keyboardType="number-pad"
                  invalid={errorField === "fat"}
                />
              </View>
            </View>
          </>
        )}

        {step === "avoid" && (
          <>
            <ChoiceGroup title="Dietary Preferences" legend="form">
              <ChoiceList>
                {DIETARY_OPTIONS.map((diet) =>
                  choice(diet, dietaryRestrictions.includes(diet), () =>
                    setDietaryRestrictions((current) => toggleValue(diet, current)),
                  ),
                )}
              </ChoiceList>
              {dietaryRestrictions.includes("Halal-friendly") && <Helper>{HALAL_FRIENDLY_NOTE}</Helper>}
            </ChoiceGroup>

            <AvoidancePicker
              legend="form"
              inputHeight={42}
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
          <ChoiceGroup title="Preferred Dining Locations" legend="form">
            {locations.error ? (
              <Helper tone="error">
                {locations.error} <LinkText label="Retry" onPress={() => void locations.reload()} />
              </Helper>
            ) : locationList.length === 0 ? (
              <Helper tone="muted">No dining locations are available yet.</Helper>
            ) : (
              <ChoiceList>
                {locationList.map((location) => {
                  return (
                    <ChoiceChip
                      key={location.id}
                      label={location.name}
                      selected={preferredLocations.includes(location.id)}
                      onPress={() => setPreferredLocations((current) => toggleValue(location.id, current))}
                    />
                  );
                })}
              </ChoiceList>
            )}
          </ChoiceGroup>
        )}

        {step === "review" && (
          <View style={styles.review}>
            {onboardingReview(
              values,
              period,
              { nutritionPriorities, dietaryRestrictions, preferredLocations, allergens, excludedFoods },
              locationList,
            ).map((entry) => (
              <View key={entry.step} style={styles.reviewItem}>
                <View style={styles.reviewCopy}>
                  <Text style={styles.reviewTitle}>{entry.title}</Text>
                  {entry.lines.map((line) => (
                    <Text key={line} style={styles.reviewLine}>
                      {line}
                    </Text>
                  ))}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Edit ${entry.title}`}
                  hitSlop={10}
                  style={styles.edit}
                  onPress={() => goTo(entry.step)}>
                  <Text style={styles.editText}>Edit</Text>
                </Pressable>
              </View>
            ))}
          </View>
        )}

        <FormMessage error={error} />

        <View style={styles.nav}>
          <StepButton direction="back" onPress={goBack} />
          {step === "review" ? (
            <View style={styles.submit}>
              <PrimaryButton
                label={submitting ? "Saving…" : "See my recommendations"}
                onPress={goNext}
                disabled={submitting}
                minHeight={STEP_BUTTON}
              />
            </View>
          ) : (
            <StepButton direction="next" onPress={goNext} />
          )}
        </View>
      </View>
    </AuthPage>
  );
}

const STEP_BUTTON = 56;

// Back and Next: equal circles with arrows (.step-button on the web).
function StepButton({ direction, onPress }: { direction: "back" | "next"; onPress: () => void }) {
  const styles = useStyles(makeStyles);
  const { palette } = useTheme();
  const next = direction === "next";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={next ? "Next" : "Back"}
      onPress={onPress}
      style={({ pressed }) => [styles.stepButton, next ? styles.stepNext : styles.stepBack, pressed && styles.pressed]}>
      <Icon
        name={next ? "arrowRight" : "arrowLeft"}
        color={next ? palette.onGreen : palette.mode === "dark" ? palette.muted : palette.green}
        size={22}
      />
    </Pressable>
  );
}

const makeStyles = (p: Palette) =>
  StyleSheet.create({
    // The page's scroll content fills the screen, so a short step keeps its buttons at the bottom.
    form: { flexGrow: 1, gap: 14 },
    bottom: { marginTop: "auto" },
    stepHeader: { gap: 6 },
    stepCount: { fontSize: 12, fontWeight: "700", color: p.muted },
    progressTrack: { height: 6, overflow: "hidden", borderRadius: radii.pill, backgroundColor: p.track },
    progressFill: { height: "100%", borderRadius: radii.pill, backgroundColor: p.heading },
    stepTitle: { marginTop: 2, fontSize: 22, lineHeight: 26, fontWeight: "800", color: p.heading },
    stepIntro: { fontSize: 14, lineHeight: 21, color: p.muted },
    goalsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
    cell: { flex: 1, minWidth: 130 },
    review: { gap: 10 },
    reviewItem: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 12,
      paddingVertical: 12,
      paddingHorizontal: 14,
      borderWidth: 1,
      borderColor: p.inputBorder,
      borderRadius: 12,
      backgroundColor: p.surface,
    },
    reviewCopy: { flex: 1, minWidth: 0, gap: 4 },
    reviewTitle: { fontSize: 14, fontWeight: "700", color: p.heading },
    reviewLine: { fontSize: 13, lineHeight: 18, color: p.text },
    edit: { minHeight: 44, minWidth: 44, alignItems: "flex-end" },
    editText: { fontSize: 14, fontWeight: "700", color: p.heading, textDecorationLine: "underline" },
    nav: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      marginTop: "auto",
      paddingTop: 4,
    },
    submit: { flex: 1 },
    stepButton: {
      width: STEP_BUTTON,
      height: STEP_BUTTON,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: p.green,
      borderRadius: STEP_BUTTON / 2,
    },
    // Back follows SecondaryButton, Next follows PrimaryButton, in light and dark mode.
    stepBack: {
      borderColor: p.mode === "dark" ? p.border : p.green,
      backgroundColor: p.mode === "dark" ? p.surface : "transparent",
    },
    stepNext: { backgroundColor: p.green },
    pressed: { opacity: 0.85 },
  });
