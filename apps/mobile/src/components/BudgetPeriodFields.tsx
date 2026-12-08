import {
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
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { radii, useStyles, type Palette } from "../theme";
import { Field, Helper, LinkButton, SecondaryButton } from "./FormFields";
import { SelectField } from "./SelectField";
import { Text, TextInput } from "./Text";

const range = (start: string, end: string) => `${formatIsoDate(start)} – ${formatIsoDate(end)}`;

type DateKey = "start" | "end";

// The Dining Dollars period on onboarding and Profile (BudgetPeriodFields on the web): a Cal Poly
// term that fills editable dates, or custom dates. It sits above the balance and daily target
// fields; BudgetSuggestion goes below them. Dates are typed as YYYY-MM-DD (no date-picker
// dependency). Choosing a term never replaces typed or edited dates without asking. The
// "profile" variant matches Profile's compact Balance / Daily Target boxes.
export function BudgetPeriodFields({
  values,
  onChange,
  today,
  invalidField = null,
  variant = "onboarding",
}: {
  values: BudgetPeriodValues;
  onChange: (values: BudgetPeriodValues) => void;
  today: string;
  invalidField?: "term" | "start" | "end" | null;
  variant?: "onboarding" | "profile";
}) {
  const styles = useStyles(makeStyles);
  const [replace, setReplace] = useState<CalPolyTerm | null>(null);
  const term = findTerm(values.termId);

  const pickTerm = (termId: string) => {
    if (!termId) return;
    const result = chooseTerm(values, termId);
    setReplace(result.replace);
    if (!result.replace) onChange(result.values);
  };
  const setDate = (key: DateKey) => (value: string) =>
    // Dates typed without a term are custom dates.
    onChange({ ...values, termId: values.termId || "custom", [key]: value });

  const dateField = (key: DateKey, label: string) =>
    variant === "profile" ? (
      <View style={styles.metric}>
        <Text style={styles.metricLabel}>{label}</Text>
        <View style={[styles.box42, invalidField === key && styles.invalid]}>
          <TextInput
            accessibilityLabel={label}
            value={values[key]}
            onChangeText={setDate(key)}
            placeholder="YYYY-MM-DD"
            keyboardType="numbers-and-punctuation"
            maxLength={10}
            style={styles.input42}
          />
        </View>
      </View>
    ) : (
      <View style={styles.cell}>
        <Field
          compact
          label={label}
          value={values[key]}
          onChangeText={setDate(key)}
          placeholder="YYYY-MM-DD"
          keyboardType="numbers-and-punctuation"
          maxLength={10}
          invalid={invalidField === key}
        />
      </View>
    );

  return (
    <View style={styles.group}>
      <Text
        accessibilityRole="header"
        style={variant === "profile" ? styles.legendCaps : styles.legendForm}>
        Dining Dollars period
      </Text>
      <SelectField
        label="Term"
        value={values.termId}
        options={termOptions(today, values.termId)}
        placeholder={values.termId ? undefined : "Choose a term (optional)"}
        onChange={pickTerm}
      />
      {replace && (
        <View style={styles.box}>
          <Text style={styles.text}>
            {`Replace your dates (${range(values.start, values.end)}) with ${replace.label}'s dates (${range(replace.start, replace.end)})?`}
          </Text>
          <View style={styles.row}>
            <View style={styles.cell}>
              <SecondaryButton
                label={`Use ${replace.label} dates`}
                minHeight={40}
                fontSize={13}
                onPress={() => {
                  onChange(applyTerm(replace));
                  setReplace(null);
                }}
              />
            </View>
            <View style={styles.cell}>
              <SecondaryButton label="Keep my dates" minHeight={40} fontSize={13} onPress={() => setReplace(null)} />
            </View>
          </View>
        </View>
      )}
      <View style={styles.row}>
        {dateField("start", "Start date")}
        {dateField("end", "End date")}
      </View>
      {datesEditedFromTerm(values) && term && (
        <Helper tone="muted">
          Edited from the official {term.label} dates ({range(term.start, term.end)}).
        </Helper>
      )}
    </View>
  );
}

// The daily budget the period and balance suggest, recomputed on every render so it appears or
// changes as soon as a term, date or balance changes (nothing has to be saved first). "Use" copies
// it into the daily target field; the form still has to be saved.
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
  const styles = useStyles(makeStyles);
  const suggestion = suggestDailyBudget({
    balance: balance.trim() === "" ? null : Number(balance),
    start: values.start,
    end: values.end,
    today,
    spentToday,
  });
  const daily = suggestion.kind === "ok" ? suggestion.daily.toFixed(2) : null;

  return (
    <View style={styles.box} accessibilityLiveRegion="polite">
      {daily ? (
        <>
          <Text style={styles.heading}>Suggested daily budget: ${daily}</Text>
          <Text style={styles.text}>{suggestion.message}</Text>
          <Text style={styles.note}>{BUDGET_SOURCE_NOTE}</Text>
          {target.trim() === "" || Number(target) !== Number(daily) ? (
            <LinkButton label={`Use $${daily} as my daily target`} fontSize={13} underline onPress={() => onUseSuggestion(daily)} />
          ) : (
            <Text style={styles.text}>Your daily target matches the suggestion.</Text>
          )}
        </>
      ) : (
        <Text style={styles.text}>{suggestion.message}</Text>
      )}
    </View>
  );
}

const makeStyles = (p: Palette) =>
  StyleSheet.create({
    group: { gap: 10 },
    // ChoiceGroup's two legend looks, without its fixed bottom margin (the gap spaces it).
    legendCaps: { fontSize: 11, fontWeight: "800", letterSpacing: 0.275, textTransform: "uppercase", color: p.muted },
    legendForm: { fontSize: 13, fontWeight: "800", color: p.mode === "dark" ? p.muted : p.text },
    box: {
      gap: 6,
      paddingVertical: 12,
      paddingHorizontal: 14,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: radii.panel,
      backgroundColor: p.surface,
    },
    heading: { fontSize: 14, fontWeight: "700", color: p.mode === "dark" ? p.text : p.heading },
    text: { fontSize: 12, lineHeight: 17, color: p.text },
    note: { fontSize: 11, lineHeight: 15, color: p.muted },
    row: { flexDirection: "row", gap: 10 },
    cell: { flex: 1 },
    // Profile's .metric / .currency boxes.
    metric: { flex: 1, gap: 6 },
    metricLabel: { fontSize: 11, fontWeight: "700", color: p.text },
    box42: {
      height: 42,
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 10,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: radii.field,
      backgroundColor: p.surface,
    },
    invalid: { borderWidth: 2, borderColor: p.error, backgroundColor: p.errorBg },
    input42: { flex: 1, minWidth: 0, fontSize: 14, fontWeight: "700", color: p.inputText },
  });
