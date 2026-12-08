import { initials } from "@csc-3100-ama/shared";
import { StyleSheet, View } from "react-native";
import { useStyles, type Palette } from "../theme";
import { Text } from "./Text";

// A circle with the user's initials, in place of a profile photo (InitialsAvatar on the web). The
// name is always shown next to it, so screen readers skip the circle.
export function InitialsAvatar({ name, size = "small" }: { name: string; size?: "small" | "large" }) {
  const styles = useStyles(makeStyles);
  return (
    <View
      testID="initials-avatar"
      style={[styles.circle, size === "large" ? styles.large : styles.small]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <Text style={[styles.text, size === "large" ? styles.largeText : styles.smallText]} maxFontSizeMultiplier={1}>
        {initials(name)}
      </Text>
    </View>
  );
}

const makeStyles = (p: Palette) =>
  StyleSheet.create({
    // Gold with dark green letters, the same in light and dark mode (about 5:1 or better).
    circle: { alignItems: "center", justifyContent: "center", backgroundColor: p.gold },
    small: { width: 34, height: 34, borderRadius: 17 },
    large: { width: 48, height: 48, borderRadius: 24 },
    text: { fontWeight: "800", color: p.green, letterSpacing: 0.3 },
    smallText: { fontSize: 13 },
    largeText: { fontSize: 17 },
  });
