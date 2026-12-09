import {
  NO_EXPLORE_FILTERS,
  activeFilterCount,
  emptyMenuText,
  exploreCombos,
  exploreFilterGroups,
  exploreItems,
  exploreLocationList,
  exploreLocations,
  filtersButtonText,
  mealCountText,
  showsCombos,
  unknownHoursNote,
  type ExploreFilters,
  type ExploreSort as Sort,
  type MenuCombo,
  type MenuItem,
} from "@csc-3100-ama/shared";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { ChoiceChip } from "../components/Choice";
import { ComboCard } from "../components/ComboCard";
import { ExploreMealCard } from "../components/ExploreMealCard";
import { ExploreSort } from "../components/ExploreSort";
import { Helper, LinkText } from "../components/FormFields";
import { Icon } from "../components/Icon";
import { OpenBadge } from "../components/MealCard";
import { Page } from "../components/Page";
import { PageTitle, tabContent } from "../components/PageTitle";
import { SegmentedControl } from "../components/SegmentedControl";
import { SelectField } from "../components/SelectField";
import { Text, TextInput } from "../components/Text";
import { useMenu } from "../hooks/useMenu";
import { useQuickAdd } from "../hooks/useQuickAdd";
import { useMealTargets } from "../hooks/useRecommendations";
import { useSavedMeals } from "../hooks/useSavedMeals";
import { radii, useStyles, useTheme, type Palette } from "../theme";

type ExploreTab = "meals" | "locations";

// The Explore tab (MenuPage on the web): a Meals tab (search, sort, filters together, Open now)
// and a Locations tab whose rows open each location's page.
export function ExploreScreen({
  onSelectMeal,
  onSelectCombo,
  onSelectLocation,
  refreshKey = 0,
}: {
  onSelectMeal: (item: MenuItem) => void;
  onSelectCombo: (combo: MenuCombo) => void;
  onSelectLocation: (locationId: string) => void;
  refreshKey?: number;
}) {
  const styles = useStyles(makeStyles);
  const { palette } = useTheme();
  const { menu, loading, error, reload } = useMenu(refreshKey);
  const saved = useSavedMeals(refreshKey);
  const quickAdd = useQuickAdd(onSelectMeal);
  const mealTargets = useMealTargets(refreshKey);
  const [tab, setTab] = useState<ExploreTab>("meals");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("best");
  const [filters, setFilters] = useState<ExploreFilters>(NO_EXPLORE_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [openNow, setOpenNow] = useState(false);

  const menuItems = useMemo(() => menu?.items ?? [], [menu]);
  const targets = mealTargets.data?.targets ?? null;
  const allLocations = useMemo(() => exploreLocationList(menuItems), [menuItems]);
  const locations = useMemo(() => exploreLocationList(menuItems, query), [menuItems, query]);
  const filterGroups = useMemo(() => exploreFilterGroups(exploreLocations(menuItems)), [menuItems]);
  const hoursNote = unknownHoursNote(allLocations);
  const items = useMemo(
    () => exploreItems(menuItems, { search: query, filters, openNow, sort, targets }),
    [filters, menuItems, openNow, query, sort, targets],
  );
  const combos = showsCombos(query, filters)
    ? exploreCombos(menu?.combos ?? [], { search: query, filters, openNow })
    : [];

  return (
    <Page tabs contentStyle={tabContent}>
      <PageTitle>Explore Meals</PageTitle>
      {error ? (
        <Helper tone="error">
          {error} <LinkText label="Retry" onPress={() => void reload()} />
        </Helper>
      ) : null}
      {saved.error ? <Helper tone="error">{saved.error}</Helper> : null}
      {quickAdd.error ? <Helper tone="error">{quickAdd.error}</Helper> : null}

      <SegmentedControl
        label="Explore"
        role="tab"
        options={[
          { value: "meals", label: "Meals" },
          { value: "locations", label: "Locations" },
        ]}
        value={tab}
        onChange={setTab}
      />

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

      {tab === "meals" ? (
        <>
          <View style={styles.controls}>
            <View style={styles.sort}>
              <ExploreSort value={sort} onChange={setSort} />
            </View>
            <ChoiceChip
              label={filtersButtonText(filters)}
              selected={filtersOpen}
              onPress={() => setFiltersOpen((open) => !open)}
            />
            <ChoiceChip label="Open now" selected={openNow} onPress={() => setOpenNow((current) => !current)} />
          </View>
          {filtersOpen && (
            <View style={styles.filterPanel}>
              {filterGroups.map((group) => (
                <SelectField
                  key={group.key}
                  label={group.label}
                  value={filters[group.key]}
                  options={group.options.map(([value, label]) => ({ value, label }))}
                  onChange={(value) => setFilters((current) => ({ ...current, [group.key]: value }))}
                />
              ))}
              {activeFilterCount(filters) > 0 && (
                <LinkText label="Clear filters" onPress={() => setFilters(NO_EXPLORE_FILTERS)} />
              )}
            </View>
          )}
          {openNow && hoursNote ? <Helper>{hoursNote}</Helper> : null}

          {loading && !menu ? (
            <Helper tone="muted">Loading meals…</Helper>
          ) : (
            <>
              <Text accessibilityLiveRegion="polite" style={styles.count}>
                {mealCountText(items.length)}
              </Text>
              {combos.length > 0 && (
                <View style={styles.section}>
                  <Text accessibilityRole="header" style={styles.sectionTitle}>
                    Plates &amp; combos
                  </Text>
                  {combos.map((combo) => (
                    <ComboCard key={combo.id} combo={combo} onSelect={() => onSelectCombo(combo)} />
                  ))}
                </View>
              )}
              {items.length ? (
                <View style={styles.list}>
                  {items.map((item) => (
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
              ) : (
                <Text style={styles.empty}>{emptyMenuText(query.trim())}</Text>
              )}
            </>
          )}
        </>
      ) : loading && !menu ? (
        <Helper tone="muted">Loading locations…</Helper>
      ) : locations.length ? (
        <View style={styles.locations}>
          {locations.map((location) => (
            <Pressable
              key={location.id}
              accessibilityRole="button"
              accessibilityLabel={`${location.name}, ${mealCountText(location.meal_count)}`}
              style={styles.locationRow}
              onPress={() => onSelectLocation(location.id)}>
              <View style={styles.locationCopy}>
                <Text style={styles.locationName}>{location.name}</Text>
                <Text style={styles.locationCount}>{mealCountText(location.meal_count)}</Text>
              </View>
              <OpenBadge status={location.status} />
              <Icon name="chevronRight" color={palette.muted} size={18} />
            </Pressable>
          ))}
        </View>
      ) : (
        <Text style={styles.empty}>
          {query.trim() ? `No locations match “${query.trim()}”.` : "No locations are available right now."}
        </Text>
      )}
    </Page>
  );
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
    controls: { flexDirection: "row", alignItems: "center", gap: 8 },
    sort: { width: 140 },
    filterPanel: {
      gap: 10,
      padding: 12,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: radii.panel,
      backgroundColor: p.surface,
    },
    count: { fontSize: 11, fontWeight: "700", color: p.muted },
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
    // Flat rows with a thin line between them, like Profile's lists.
    locations: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.divider },
    locationRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: 12,
      paddingHorizontal: 2,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: p.divider,
    },
    locationCopy: { flex: 1, minWidth: 0, gap: 3 },
    locationName: { fontSize: 13, fontWeight: "700", color: p.heading },
    locationCount: { fontSize: 11, color: p.muted },
  });
