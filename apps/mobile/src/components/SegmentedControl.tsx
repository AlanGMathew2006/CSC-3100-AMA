import { Pressable, StyleSheet, View } from "react-native";
import { radii, useStyles, type Palette } from "../theme";
import { Text } from "./Text";

// A pill of options with one selected (.toggle-pill on the web): Home's Daily/Weekly (buttons)
// and Explore's Meals/Locations (tabs).
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  role = "button",
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  role?: "button" | "tab";
}) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.toggle} accessibilityLabel={label} accessibilityRole={role === "tab" ? "tablist" : undefined}>
      {options.map((option) => (
        <Pressable
          key={option.value}
          accessibilityRole={role}
          accessibilityState={{ selected: value === option.value }}
          style={[styles.option, value === option.value && styles.active]}
          onPress={() => onChange(option.value)}>
          <Text style={[styles.text, value === option.value && styles.activeText]}>{option.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const makeStyles = (p: Palette) =>
  StyleSheet.create({
    toggle: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      padding: 2,
      borderWidth: 1,
      borderColor: p.chipBorder,
      borderRadius: radii.pill,
      backgroundColor: p.chipBg,
    },
    option: { flex: 1, alignItems: "center", paddingVertical: 7, paddingHorizontal: 12, borderRadius: radii.pill },
    active: { backgroundColor: p.selectedBg },
    text: { fontSize: 11, fontWeight: "700", color: p.mode === "dark" ? p.muted : p.text },
    activeText: { color: p.mode === "dark" ? p.selectedText : "#ffffff" },
  });
