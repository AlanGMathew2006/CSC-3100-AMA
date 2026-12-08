import { StyleSheet, Switch, View } from "react-native";
import { useStyles, useTheme, type Palette } from "../theme";
import { Text } from "./Text";

// An on/off setting row on Profile (Budget alerts, Dark mode), as SettingSwitch on the web: the
// title and an optional line of detail on the left, the switch on the right.
export function SettingSwitch({
  label,
  detail,
  value,
  disabled = false,
  onValueChange,
}: {
  label: string;
  detail?: string;
  value: boolean;
  disabled?: boolean;
  onValueChange: (value: boolean) => void;
}) {
  const styles = useStyles(makeStyles);
  const { palette } = useTheme();
  return (
    <View style={styles.row}>
      <View style={styles.copy}>
        <Text style={styles.title}>{label}</Text>
        {detail ? <Text style={styles.detail}>{detail}</Text> : null}
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        disabled={disabled}
        onValueChange={onValueChange}
        trackColor={{ true: palette.mode === "dark" ? "#2e7d62" : "#154734" }}
      />
    </View>
  );
}

const makeStyles = (p: Palette) =>
  StyleSheet.create({
    // A row in Profile's flat list: no box, a thin line under it.
    row: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      paddingVertical: 12,
      paddingHorizontal: 2,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: p.divider,
    },
    copy: { flex: 1, gap: 3 },
    title: { fontSize: 13, fontWeight: "700", color: p.heading },
    detail: { fontSize: 10, color: p.muted },
  });
