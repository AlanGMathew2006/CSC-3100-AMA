import { Pressable, StyleSheet, View } from "react-native";
import { backShadow, useStyles, useTheme, type Palette } from "../theme";
import { Icon } from "./Icon";
import { Text } from "./Text";

// The round back button with the page name (.detail-heading > .back-button). `label` is what a
// screen reader says for it, when that isn't the page name.
export function BackHeader({ title, label = title, onBack }: { title: string; label?: string; onBack: () => void }) {
  const styles = useStyles(makeStyles);
  const { palette } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} style={styles.back} onPress={onBack}>
      <View style={styles.circle}>
        <Icon name="back" color={palette.backIcon} size={18} />
      </View>
      <Text style={styles.text}>{title}</Text>
    </Pressable>
  );
}

const makeStyles = (p: Palette) =>
  StyleSheet.create({
    back: { flexDirection: "row", alignItems: "center", gap: 12 },
    circle: {
      width: 36,
      height: 36,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 18,
      backgroundColor: p.backCircle,
      ...backShadow,
    },
    text: { fontSize: 17, fontWeight: "800", color: p.heading },
  });
