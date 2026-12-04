import {
  EXPLORE_FILTERS,
  emptyMenuText,
  exploreFilterOptions,
  exploreItems,
  exploreLocations,
  locationStatuses,
  logLocations,
  macroMatch,
  mealLogFromItem,
  savedToastText,
  servingLabel,
  servingStatusText,
  unknownHoursNote,
  unpricedLogNote,
  visibleCombos,
  type ExploreFilter,
  type MenuCombo,
  type MenuItem,
} from "@csc-3100-ama/shared";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { ChoiceChip } from "../components/Choice";
import { Helper, LinkText } from "../components/FormFields";
import { Icon } from "../components/Icon";
import { MealCard, OpenBadge } from "../components/MealCard";
import { Page } from "../components/Page";
import { PageTitle, tabContent } from "../components/PageTitle";
import { SelectField } from "../components/SelectField";
import { Text, TextInput } from "../components/Text";
import { useToast } from "../components/Toast";
import { useLogMeal } from "../hooks/useLogMeal";
import { useMenu } from "../hooks/useMenu";
import { useMealTargets } from "../hooks/useRecommendations";
import { useSavedMeals } from "../hooks/useSavedMeals";
import { radii, useStyles, useTheme, type Palette } from "../theme";

// The Explore tab: MenuPage on the web.
export function ExploreScreen({
  onSelectMeal,
  onSelectCombo,
  refreshKey = 0,
}: {
  onSelectMeal: (item: MenuItem) => void;
  onSelectCombo: (combo: MenuCombo) => void;
  refreshKey?: number;
}) {
  const styles = useStyles(makeStyles);
  const { palette } = useTheme();
  const toast = useToast();
  const { data: menu, loading, error, reload } = useMenuState(refreshKey);
  const saved = useSavedMeals(refreshKey);
  const log = useLogMeal({ onError: (message) => toast(`Couldn't add to today: ${message}`) });
  const mealTargets = useMealTargets(refreshKey);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ExploreFilter>("Location");
  const [filterOpen, setFilterOpen] = useState(false);
  const [selection, setSelection] = useState("");
  const [openNow, setOpenNow] = useState(false);
  const search = query.trim().toLowerCase();

  const menuItems = menu?.items ?? [];
  const locations = useMemo(() => exploreLocations(menuItems), [menu]); // eslint-disable-line react-hooks/exhaustive-deps
  const statuses = useMemo(() => locationStatuses(menuItems), [menu]); // eslint-disable-line react-hooks/exhaustive-deps
  const hoursNote = unknownHoursNote(statuses);
  const combos = visibleCombos(menu?.combos ?? [], openNow);
  const items = useMemo(
    () => exploreItems(menuItems, { search, filter, selection, openNow }),
    [menu, search, filter, selection, openNow], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const options = useMemo(
    () => exploreFilterOptions(filter, locations).map(([value, label]) => ({ value, label })),
    [filter, locations],
  );

  async function handleToggle(item: MenuItem) {
    toast(savedToastText(await saved.toggle(item.id)));
  }

  // Sold at one place: log it right away. Otherwise open the details so the user picks where.
  async function handleAdd(item: MenuItem) {
    const where = logLocations(item);
    if (where.length !== 1) {
      onSelectMeal(item);
      return;
    }
    const location = where[0];
    if (await log.addMeal(mealLogFromItem(item, location?.location_id))) {
      toast(location?.price == null ? `Added to today. ${unpricedLogNote(item)}.` : "Added to today");
    }
  }

  return (
    <Page tabs contentStyle={tabContent}>
      <PageTitle>Explore Meals</PageTitle>
      {error ? (
        <Helper tone="error">
          {error} <LinkText label="Retry" onPress={() => void reload()} />
        </Helper>
      ) : null}
      {saved.error ? <Helper tone="error">{saved.error}</Helper> : null}
      {log.error ? <Helper tone="error">{log.error}</Helper> : null}

      <View style={styles.search}>
        <Icon name="search" color={palette.iconMuted} size={18} />
        <TextInput
          accessibilityLabel="Search meals or locations"
          placeholder="Search meals or locations"
          placeholderTextColor={palette.muted}
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          returnKeyType="search"
          style={styles.searchInput}
        />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {EXPLORE_FILTERS.map((option) => (
          <ChoiceChip
            key={option}
            label={option}
            selected={filter === option}
            onPress={() => {
              if (filter !== option) setSelection("");
              setFilter(option);
              setFilterOpen(filter === option ? !filterOpen : true);
            }}
          />
        ))}
      </ScrollView>
      <View style={styles.chips}>
        <ChoiceChip label="Open now" selected={openNow} onPress={() => setOpenNow((current) => !current)} />
      </View>
      {openNow && hoursNote ? <Helper>{hoursNote}</Helper> : null}
      {filterOpen && (
        <SelectField
          label={`Choose a ${filter.toLowerCase()} filter`}
          hideLabel
          value={selection}
          options={options}
          onChange={setSelection}
        />
      )}

      {loading && !menu ? (
        <Helper tone="muted">Loading meals…</Helper>
      ) : items.length ? (
        <View style={styles.list}>
          {items.map((item) => (
            <MealCard
              key={item.id}
              item={item}
              showOpenStatus
              macroScore={mealTargets.data ? macroMatch(item, mealTargets.data.targets).score : undefined}
              saved={saved.isSaved(item.id)}
              onSelect={() => onSelectMeal(item)}
              onToggleSaved={() => void handleToggle(item)}
              onAdd={() => void handleAdd(item)}
              adding={log.logging}
            />
          ))}
        </View>
      ) : (
        <Text style={styles.empty}>{emptyMenuText(query.trim())}</Text>
      )}

      {statuses.length > 0 && (
        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            Dining Locations
          </Text>
          {statuses.map((location) => (
            <View key={location.name} style={styles.comboCard}>
              <Text style={styles.comboName}>{location.name}</Text>
              <OpenBadge status={location.status} />
            </View>
          ))}
        </View>
      )}

      {combos.length > 0 && (
        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            Combos &amp; Meals
          </Text>
          {combos.map((combo) => {
            const serving = servingLabel(combo);
            const status = servingStatusText(combo.serving_windows, combo.availability);
            const place = combo.locations?.[0];
            return (
              <Pressable
                key={combo.id}
                accessibilityRole="button"
                accessibilityLabel={`${combo.name}, $${combo.price.toFixed(2)}`}
                style={styles.comboCard}
                onPress={() => onSelectCombo(combo)}>
                <View style={styles.comboCopy}>
                  <Text style={styles.label}>
                    {place ? `${combo.restaurant} · ${place.campus_area ?? place.location_name}` : combo.restaurant}
                  </Text>
                  <Text style={styles.comboName}>{combo.name}</Text>
                  {serving && (
                    <Text style={styles.label}>
                      {serving}
                      {status && ` · ${status}`}
                    </Text>
                  )}
                  {combo.description && <Text style={styles.comboDescription}>{combo.description}</Text>}
                </View>
                <Text style={styles.comboName}>${combo.price.toFixed(2)}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </Page>
  );
}

// useMenu names its data `menu`; the screen wants the same shape the other hooks use.
function useMenuState(refreshKey: number) {
  const { menu, loading, error, reload } = useMenu(refreshKey);
  return { data: menu, loading, error, reload };
}

const makeStyles = (p: Palette) =>
  StyleSheet.create({
    search: {
      height: 46,
      flexDirection: "row",
      alignItems: "center",
      gap: 9,
      paddingHorizontal: 13,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 14,
      backgroundColor: p.surface,
    },
    searchInput: { flex: 1, fontSize: 13, color: p.text },
    chips: { flexDirection: "row", gap: 8 },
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
    section: { gap: 8 },
    sectionTitle: { fontSize: 12, fontWeight: "800", color: p.heading },
    comboCard: {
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
    comboCopy: { flex: 1, minWidth: 0, gap: 3 },
    comboName: { flexShrink: 1, fontSize: 13, fontWeight: "700", color: p.heading },
    comboDescription: { fontSize: 11, color: p.muted },
    label: {
      fontSize: 12,
      letterSpacing: 0.48,
      textTransform: "uppercase",
      color: p.muted,
    },
  });
