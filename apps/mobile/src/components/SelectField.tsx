import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { appColumn, radii, useStyles, type Palette } from "../theme";
import { Text } from "./Text";

export interface SelectOption {
  value: string;
  label: string;
}

// The web's <select> (.filter-select-wrap): a gold-bordered box that opens a list of choices. On
// iPhone the list is a bottom sheet. `hideLabel` keeps the label for screen readers only.
export function SelectField({
  label,
  value,
  options,
  placeholder,
  onChange,
  hideLabel = false,
}: {
  label: string;
  value: string;
  options: SelectOption[];
  placeholder?: string;
  onChange: (value: string) => void;
  hideLabel?: boolean;
}) {
  const styles = useStyles(makeStyles);
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);
  const shown = selected?.label ?? placeholder ?? options[0]?.label ?? "";
  // The web <select> lists its placeholder as the first option ("Choose a base").
  const all = placeholder != null ? [{ value: "", label: placeholder }, ...options] : options;

  return (
    <View style={styles.wrap}>
      {!hideLabel && <Text style={styles.label}>{label}</Text>}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityValue={{ text: shown }}
        style={styles.box}
        onPress={() => setOpen(true)}>
        <Text style={styles.value} numberOfLines={1}>
          {shown}
        </Text>
        <Text style={styles.chevron}>⌄</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityLabel="Close choices" style={styles.backdrop} onPress={() => setOpen(false)} />
        <SafeAreaView edges={["bottom"]} style={styles.sheet}>
          <Text accessibilityRole="header" style={styles.sheetTitle}>
            {label}
          </Text>
          <ScrollView style={styles.list}>
            {all.map((option) => {
              const active = option.value === value;
              return (
                <Pressable
                  key={option.value || "__none"}
                  accessibilityRole="menuitem"
                  accessibilityLabel={option.label}
                  accessibilityState={{ selected: active }}
                  style={styles.row}
                  onPress={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}>
                  <Text style={[styles.rowText, active && styles.rowActive]}>{option.label}</Text>
                  {active && <Text style={styles.rowActive}>✓</Text>}
                </Pressable>
              );
            })}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const makeStyles = (p: Palette) =>
  StyleSheet.create({
    wrap: { gap: 6 },
    label: { fontSize: 12, color: p.fieldHelper },
    box: {
      minHeight: 38,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      paddingHorizontal: 12,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: radii.field,
      backgroundColor: p.surface,
    },
    value: { flex: 1, fontSize: 12, color: p.heading },
    chevron: { fontSize: 14, color: p.muted },
    backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)" },
    sheet: {
      ...appColumn,
      maxHeight: "60%",
      paddingTop: 14,
      paddingHorizontal: 20,
      borderTopLeftRadius: radii.card,
      borderTopRightRadius: radii.card,
      backgroundColor: p.pageBg,
    },
    sheetTitle: { marginBottom: 6, fontSize: 14, fontWeight: "800", color: p.heading },
    list: { flexGrow: 0 },
    row: {
      minHeight: 44,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      borderBottomWidth: 1,
      borderBottomColor: p.emptyBorder,
    },
    rowText: { flexShrink: 1, fontSize: 14, color: p.text },
    rowActive: { fontWeight: "700", color: p.heading },
  });
