import { servingLabel, servingStatusText, type MenuCombo } from "@csc-3100-ama/shared";
import { Pressable, StyleSheet, View } from "react-native";
import { radii, useStyles, type Palette } from "../theme";
import { Text } from "./Text";

// A combo (Panda plate, Chick-fil-A meal...) in Explore's lists, as ComboCard on the web: where,
// name, serving time and price. It opens the combo's page, where its parts are chosen.
export function ComboCard({ combo, onSelect }: { combo: MenuCombo; onSelect: () => void }) {
  const styles = useStyles(makeStyles);
  const serving = servingLabel(combo);
  const status = servingStatusText(combo.serving_windows, combo.availability);
  const place = combo.locations?.[0];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${combo.name}, $${combo.price.toFixed(2)}`}
      style={styles.card}
      onPress={onSelect}>
      <View style={styles.copy}>
        <Text style={styles.label}>
          {place ? `${combo.restaurant} · ${place.campus_area ?? place.location_name}` : combo.restaurant}
        </Text>
        <Text style={styles.name}>{combo.name}</Text>
        {serving && (
          <Text style={styles.label}>
            {serving}
            {status && ` · ${status}`}
          </Text>
        )}
        {combo.description && <Text style={styles.description}>{combo.description}</Text>}
      </View>
      <Text style={styles.name}>${combo.price.toFixed(2)}</Text>
    </Pressable>
  );
}

const makeStyles = (p: Palette) =>
  StyleSheet.create({
    card: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      padding: 12,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: radii.panel,
      backgroundColor: p.surface,
    },
    copy: { flex: 1, minWidth: 0, gap: 3 },
    name: { flexShrink: 1, fontSize: 13, fontWeight: "700", color: p.heading },
    description: { fontSize: 11, color: p.muted },
    label: { fontSize: 12, letterSpacing: 0.48, textTransform: "uppercase", color: p.muted },
  });
