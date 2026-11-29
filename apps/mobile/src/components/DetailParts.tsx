import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { radii, useStyles, type Palette } from "../theme";
import { Text } from "./Text";

// The four nutrition tiles (.detail-nutrition-grid). `values` are already formatted.
export function NutritionGrid({ values }: { values: { label: string; value: string }[] }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.grid}>
      {values.map(({ label, value }) => (
        <View key={label} style={styles.tile} accessible accessibilityLabel={`${label}: ${value}`}>
          <Text style={styles.value}>{value}</Text>
          <Text style={styles.label}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

// The mint card with an uppercase heading (.goal-fit-card).
export function GoalCard({ title, children }: { title: string; children: ReactNode }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.cardHeading}>
        {title}
      </Text>
      {children}
    </View>
  );
}

// One line in a goal card; `check` puts the green ✓ before it.
export function GoalLine({ children, check = false }: { children: ReactNode; check?: boolean }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.line}>
      {check && <Text style={styles.check}>✓</Text>}
      <Text style={styles.lineText}>{children}</Text>
    </View>
  );
}

const makeStyles = (p: Palette) =>
  StyleSheet.create({
    grid: { flexDirection: "row", gap: 8 },
    tile: {
      flex: 1,
      alignItems: "center",
      gap: 3,
      paddingVertical: 10,
      paddingHorizontal: 4,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: radii.tile,
      backgroundColor: p.surface,
    },
    value: { fontSize: 14, fontWeight: "700", color: p.mode === "dark" ? p.text : p.text },
    label: { fontSize: 9, textTransform: "uppercase", color: p.muted },
    card: {
      padding: 15,
      borderWidth: 1,
      borderColor: p.goalFitBorder,
      borderRadius: radii.card,
      backgroundColor: p.goalFitBg,
    },
    cardHeading: {
      marginBottom: 9,
      fontSize: 12,
      fontWeight: "700",
      textTransform: "uppercase",
      color: p.goalFitHeading,
    },
    line: { flexDirection: "row", gap: 8, marginTop: 7 },
    check: { fontSize: 12, fontWeight: "800", color: p.goalFitCheck },
    lineText: { flex: 1, fontSize: 12, lineHeight: 17, color: p.goalFitText },
  });
