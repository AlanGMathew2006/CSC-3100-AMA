import { money, removeLogPrompt, type MealLog, type RemoveLogResult } from "@csc-3100-ama/shared";
import { useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { radii, useStyles, type Palette } from "../theme";
import { Helper, PrimaryButton, SecondaryButton } from "./FormFields";
import { Text } from "./Text";

const logDetails = (log: MealLog) =>
  [
    log.location_name,
    log.price ? money(Number(log.price)) : null,
    log.calories != null ? `${Math.round(Number(log.calories))} kcal` : null,
  ]
    .filter(Boolean)
    .join(" · ");

// Today's logged meals on the Home tab, each with Remove for a meal added by mistake (TodaysMeals on
// the web). Remove asks first; while the request is out the buttons are disabled and a second tap
// is ignored. On success the dialog closes and `onRemoved` gets the message.
export function TodaysMeals({
  logs,
  onRemove,
  onRemoved,
}: {
  logs: MealLog[];
  onRemove: (log: MealLog) => Promise<RemoveLogResult>;
  onRemoved: (message: string) => void;
}) {
  const styles = useStyles(makeStyles);
  const [pending, setPending] = useState<MealLog | null>(null);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);

  const close = () => {
    if (inFlight.current) return;
    setPending(null);
    setError("");
  };

  async function confirm() {
    if (!pending || inFlight.current) return;
    inFlight.current = true;
    setRemoving(true);
    setError("");
    const result = await onRemove(pending);
    inFlight.current = false;
    setRemoving(false);
    if (result.ok) {
      setPending(null);
      onRemoved(result.message);
    } else {
      setError(result.error);
    }
  }

  const prompt = pending ? removeLogPrompt(pending) : null;

  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.heading}>
        {"Today's meals"}
      </Text>
      {logs.length === 0 ? (
        <Text style={styles.empty}>Nothing logged today yet.</Text>
      ) : (
        logs.map((log) => (
          <View key={log.id} style={styles.row}>
            <View style={styles.rowText}>
              <Text style={styles.name}>{log.name}</Text>
              {logDetails(log) ? <Text style={styles.details}>{logDetails(log)}</Text> : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remove ${log.name}`}
              hitSlop={8}
              onPress={() => setPending(log)}>
              <Text style={styles.remove}>Remove</Text>
            </Pressable>
          </View>
        ))
      )}
      {pending && prompt && (
        <Modal transparent animationType="fade" visible onRequestClose={close}>
          <View style={styles.backdrop}>
            <View style={styles.dialog} accessibilityViewIsModal>
              <Text accessibilityRole="header" style={styles.title}>
                {prompt.title}
              </Text>
              <Text style={styles.detail}>{prompt.detail}</Text>
              {error ? <Helper tone="error">{error}</Helper> : null}
              <View style={styles.actions}>
                <View style={styles.action}>
                  <SecondaryButton label="Cancel" onPress={close} disabled={removing} minHeight={44} fontSize={14} />
                </View>
                <View style={styles.action}>
                  <PrimaryButton
                    label={removing ? "Removing…" : "Remove"}
                    onPress={() => void confirm()}
                    disabled={removing}
                    minHeight={44}
                    fontSize={14}
                  />
                </View>
              </View>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}

// The dialog is white in both themes, like the nutrition sheet.
const makeStyles = (p: Palette) =>
  StyleSheet.create({
    section: { gap: 8 },
    heading: {
      fontSize: 11,
      lineHeight: 13,
      fontWeight: "800",
      letterSpacing: 0.385,
      textTransform: "uppercase",
      color: p.mode === "dark" ? p.muted : p.heading,
    },
    empty: { fontSize: 12, color: p.muted },
    row: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 13,
      backgroundColor: p.surface,
    },
    rowText: { flex: 1, minWidth: 0, gap: 2 },
    name: { fontSize: 13, fontWeight: "700", color: p.text },
    details: { fontSize: 11, color: p.muted },
    remove: { fontSize: 11, fontWeight: "700", color: p.link },
    backdrop: { flex: 1, justifyContent: "center", padding: 16, backgroundColor: "rgba(15, 19, 17, 0.85)" },
    dialog: { gap: 12, padding: 24, borderRadius: radii.card, backgroundColor: "#ffffff" },
    title: { fontSize: 16, fontWeight: "700", color: "#154734" },
    detail: { fontSize: 13, lineHeight: 19.5, color: "#24302b" },
    actions: { flexDirection: "row", gap: 10 },
    action: { flex: 1 },
  });
