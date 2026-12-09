import { locationMenu, type ExploreSort as Sort, type MenuCombo, type MenuItem } from "@csc-3100-ama/shared";
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { BackHeader } from "../components/BackHeader";
import { ComboCard } from "../components/ComboCard";
import { ExploreMealCard } from "../components/ExploreMealCard";
import { ExploreSort } from "../components/ExploreSort";
import { Helper, LinkText } from "../components/FormFields";
import { OpenBadge } from "../components/MealCard";
import { Page } from "../components/Page";
import { tabContent } from "../components/PageTitle";
import { Text } from "../components/Text";
import { useMenu } from "../hooks/useMenu";
import { useQuickAdd } from "../hooks/useQuickAdd";
import { useMealTargets } from "../hooks/useRecommendations";
import { useSavedMeals } from "../hooks/useSavedMeals";
import { useStyles, type Palette } from "../theme";

// One location's page, opened from Explore's Locations tab (LocationPage on the web): its combos
// first, then its items by category, each with this location's price; "+" logs here right away.
export function LocationScreen({
  locationId,
  onBack,
  onSelectMeal,
  onSelectCombo,
  refreshKey = 0,
}: {
  locationId: string;
  onBack: () => void;
  onSelectMeal: (item: MenuItem) => void;
  onSelectCombo: (combo: MenuCombo) => void;
  refreshKey?: number;
}) {
  const styles = useStyles(makeStyles);
  const { menu, loading, error, reload } = useMenu(refreshKey);
  const saved = useSavedMeals(refreshKey);
  const quickAdd = useQuickAdd(onSelectMeal);
  const mealTargets = useMealTargets(refreshKey);
  const targets = mealTargets.data?.targets ?? null;
  const [sort, setSort] = useState<Sort>("best");
  const page = useMemo(
    () => (menu ? locationMenu(menu.items, menu.combos, locationId, { sort, targets }) : null),
    [locationId, menu, sort, targets],
  );

  return (
    <Page tabs contentStyle={tabContent}>
      <BackHeader title={page?.location.name ?? "Location"} label="Back to locations" onBack={onBack} />
      {error ? (
        <Helper tone="error">
          {error} <LinkText label="Retry" onPress={() => void reload()} />
        </Helper>
      ) : null}
      {saved.error ? <Helper tone="error">{saved.error}</Helper> : null}
      {quickAdd.error ? <Helper tone="error">{quickAdd.error}</Helper> : null}

      {loading && !menu ? (
        <Helper tone="muted">Loading meals…</Helper>
      ) : !page ? (
        error ? null : <Text style={styles.empty}>{"This location isn't on the menu right now."}</Text>
      ) : (
        <>
          <View style={styles.status}>
            <OpenBadge status={page.location.status} />
          </View>
          <ExploreSort value={sort} onChange={setSort} />
          {page.combos.length > 0 && (
            <View style={styles.section}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>
                Plates &amp; combos
              </Text>
              {page.combos.map((combo) => (
                <ComboCard key={combo.id} combo={combo} onSelect={() => onSelectCombo(combo)} />
              ))}
            </View>
          )}
          {page.groups.map((group) => (
            <View key={group.category} style={styles.section}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>
                {group.category}
              </Text>
              {group.items.map((item) => (
                <ExploreMealCard
                  key={item.id}
                  item={item}
                  targets={targets}
                  saved={saved}
                  quickAdd={quickAdd}
                  onSelect={() => onSelectMeal(item)}
                />
              ))}
            </View>
          ))}
        </>
      )}
    </Page>
  );
}

const makeStyles = (p: Palette) =>
  StyleSheet.create({
    status: { flexDirection: "row" },
    section: { gap: 10 },
    sectionTitle: { fontSize: 12, fontWeight: "800", color: p.heading },
    empty: { fontSize: 13, lineHeight: 20, color: p.muted },
  });
