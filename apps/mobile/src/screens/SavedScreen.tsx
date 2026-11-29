import {
  recentChoiceLabel,
  recentChoicesFrom,
  savedMenuItems,
  type MealLogInput,
  type MenuItem,
} from "@csc-3100-ama/shared";
import { useCallback } from "react";
import { StyleSheet, View } from "react-native";
import { Helper, LinkText } from "../components/FormFields";
import { Icon } from "../components/Icon";
import { MealCard } from "../components/MealCard";
import { Page } from "../components/Page";
import { PageTitle, tabContent } from "../components/PageTitle";
import { Text } from "../components/Text";
import { useToast } from "../components/Toast";
import { useLoad } from "../hooks/useAsync";
import { useMenu } from "../hooks/useMenu";
import { useSavedMeals } from "../hooks/useSavedMeals";
import { api } from "../lib/api";
import { radii, useStyles, useTheme, type Palette } from "../theme";

// The Saved tab: SavedMealsPage on the web.
export function SavedScreen({
  onSelectMeal,
  refreshKey = 0,
}: {
  onSelectMeal: (item: MenuItem) => void;
  refreshKey?: number;
}) {
  const styles = useStyles(makeStyles);
  const { palette } = useTheme();
  const toast = useToast();
  const { menu, loading: menuLoading, error: menuError, reload: reloadMenu } = useMenu(refreshKey);
  const saved = useSavedMeals(refreshKey);
  const loadRecent = useCallback(() => api.fetchMealLogs(recentChoicesFrom()), []);
  const recent = useLoad(loadRecent, true, refreshKey);
  const recentChoices: MealLogInput[] = recent.data ?? [];
  const recentError = recent.error;
  const loadRecentChoices = () => void recent.reload();

  const savedItems = savedMenuItems(saved.meals, menu?.items ?? []);

  async function handleUnsave(item: MenuItem) {
    if ((await saved.toggle(item.id)) === false) toast("Meal removed from saved plans");
  }

  return (
    <Page tabs contentStyle={tabContent}>
      <PageTitle>Saved Plans</PageTitle>
      {saved.error ? (
        <Helper tone="error">
          {saved.error} <LinkText label="Retry" onPress={() => void saved.reload()} />
        </Helper>
      ) : null}
      {menuError ? (
        <Helper tone="error">
          {menuError} <LinkText label="Retry" onPress={() => void reloadMenu()} />
        </Helper>
      ) : null}
      {recentError ? (
        <Helper tone="error">
          {recentError} <LinkText label="Retry" onPress={loadRecentChoices} />
        </Helper>
      ) : null}

      <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          Your Saved Meals ({savedItems.length})
        </Text>
        {saved.loading || menuLoading ? (
          <Helper tone="muted">Loading saved meals…</Helper>
        ) : savedItems.length === 0 ? (
          <Text style={styles.empty}>No saved meals yet. Explore the menu and bookmark a meal.</Text>
        ) : (
          <View style={styles.list}>
            {savedItems.map((item) => (
              <MealCard
                key={item.id}
                item={item}
                saved
                onSelect={() => onSelectMeal(item)}
                onToggleSaved={() => void handleUnsave(item)}
              />
            ))}
          </View>
        )}
      </View>

      {savedItems.length > 0 && (
        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            Provision Insights
          </Text>
          <View style={styles.insight}>
            <View style={styles.insightHeading}>
              <View style={styles.insightIcon}>
                <Icon name="protein" color={palette.mode === "dark" ? "#55c995" : palette.heading} size={16} />
              </View>
              <Text style={styles.insightTitle}>High-value favorites</Text>
            </View>
            <Text style={styles.insightText}>
              Your saved meals are ready whenever you need a quick option. Compare nutrition and price before your
              next meal.
            </Text>
            <View style={styles.meter}>
              <Text style={styles.meterLabel}>Dining Dollars plan</Text>
              <View style={styles.meterTrack}>
                <View style={styles.meterFill} />
              </View>
            </View>
          </View>
        </View>
      )}

      <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          Recent Choices
        </Text>
        {!recentError && recentChoices.length === 0 ? (
          <Text style={styles.empty}>Your logged meals will appear here.</Text>
        ) : (
          <View style={styles.list}>
            {recentChoices.slice(0, 4).map((choice, index) => (
              <View key={`${choice.name}-${choice.eaten_at ?? index}`} style={styles.recent}>
                <View style={styles.recentCopy}>
                  <Text style={styles.recentName}>{choice.name}</Text>
                  <Text style={styles.recentMeta}>
                    {choice.location_name ?? "Campus dining"} · {recentChoiceLabel(choice.eaten_at)}
                  </Text>
                </View>
                <Text style={styles.recentPrice}>${(choice.price ?? 0).toFixed(2)}</Text>
              </View>
            ))}
          </View>
        )}
      </View>
    </Page>
  );
}

const makeStyles = (p: Palette) =>
  StyleSheet.create({
    section: { gap: 10 },
    sectionTitle: {
      fontSize: 11,
      lineHeight: 13,
      fontWeight: "800",
      letterSpacing: 0.385,
      textTransform: "uppercase",
      color: p.muted,
    },
    list: { gap: 10 },
    empty: {
      padding: 18,
      borderWidth: 1,
      borderColor: p.emptyBorder,
      borderRadius: radii.panel,
      backgroundColor: p.surface,
      fontSize: 13,
      lineHeight: 20,
      color: p.muted,
    },
    insight: {
      padding: 16,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: radii.card,
      backgroundColor: p.surface,
    },
    insightHeading: { flexDirection: "row", alignItems: "center", gap: 8 },
    insightIcon: {
      width: 28,
      height: 28,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 14,
      backgroundColor: p.mint,
    },
    insightTitle: { fontSize: 13, fontWeight: "700", color: p.heading },
    insightText: { marginVertical: 10, fontSize: 12, lineHeight: 18, color: p.muted },
    meter: { flexDirection: "row", alignItems: "center", gap: 12 },
    meterLabel: { fontSize: 10, fontWeight: "700", color: p.heading },
    meterTrack: { flex: 1, height: 7, overflow: "hidden", borderRadius: 99, backgroundColor: p.mint },
    meterFill: { width: "75%", height: "100%", borderRadius: 99, backgroundColor: p.heading },
    recent: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      padding: 12,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 13,
      backgroundColor: p.surface,
    },
    recentCopy: { flex: 1, minWidth: 0, gap: 3 },
    recentName: { fontSize: 13, fontWeight: "700", color: p.heading },
    recentMeta: { fontSize: 10, color: p.muted },
    recentPrice: { fontSize: 13, fontWeight: "700", color: p.heading },
  });
