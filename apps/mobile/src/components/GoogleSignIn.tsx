import { StyleSheet, View } from "react-native";
import { useStyles } from "../theme";
import { SecondaryButton } from "./FormFields";
import { Text } from "./Text";

// The "or" divider and "Continue with Google" button under the log in / sign up button
// (.divider-row and GoogleButton on the web).
export function GoogleSignIn({ onPress, loading }: { onPress: () => void; loading: boolean }) {
  const styles = useStyles(makeStyles);
  return (
    <>
      <View style={styles.divider} accessibilityLabel="Continue with Google">
        <View style={styles.line} />
        <Text style={styles.or}>or</Text>
        <View style={styles.line} />
      </View>
      <SecondaryButton
        label={loading ? "Opening Google…" : "Continue with Google"}
        onPress={onPress}
        disabled={loading}
      />
    </>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    divider: { flexDirection: "row", alignItems: "center", gap: 14 },
    line: { flex: 1, height: 1, backgroundColor: "rgba(21, 71, 52, 0.18)" },
    or: { fontSize: 14, fontWeight: "700", color: "#5d6865" },
  });
