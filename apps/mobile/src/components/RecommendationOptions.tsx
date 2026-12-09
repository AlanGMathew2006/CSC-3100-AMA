import {
  RECOMMENDATION_SORTS,
  sortRecommendations,
  type RecommendationEntry,
  type RecommendationSort,
} from "@csc-3100-ama/shared";
import { useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, useWindowDimensions, View, type ScrollViewInstance } from "react-native";
import { spacing, useStyles, type Palette } from "../theme";
import { MealCard } from "./MealCard";
import { SelectField } from "./SelectField";
import { Text } from "./Text";

const GAP = 10;

// Home's "More options" after the top pick (RecommendationOptions on the web): a row of meal cards
// about 80% of the screen wide so the next one peeks in, each with the card's own + (add to today)
// and save, and a sort that only reorders them here. The cards come from the recommendations the
// server sent; when those change (after a meal is added) the row goes back to its start.
export function RecommendationOptions({
  entries,
  isSaved,
  disabled,
  onOpen,
  onAdd,
  onToggleSaved,
}: {
  entries: RecommendationEntry[];
  isSaved: (id: string) => boolean;
  // Every + is disabled while a meal is being added.
  disabled: boolean;
  onOpen: (entry: RecommendationEntry) => void;
  onAdd: (entry: RecommendationEntry) => void;
  onToggleSaved: (entry: RecommendationEntry) => void;
}) {
  const styles = useStyles(makeStyles);
  const { width } = useWindowDimensions();
  const [sort, setSort] = useState<RecommendationSort>("best");
  const row = useRef<ScrollViewInstance>(null);
  const cardWidth = Math.round((width - spacing.gutter * 2) * 0.8);
  const sorted = sortRecommendations(entries, sort);

  useEffect(() => {
    row.current?.scrollTo({ x: 0, animated: false });
  }, [entries]);

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.heading}>
          More options <Text style={styles.count}>{` ${entries.length} `}</Text>
        </Text>
        <View style={styles.sort}>
          <SelectField
            label="Sort more options"
            hideLabel
            value={sort}
            options={RECOMMENDATION_SORTS.map((option) => ({ value: option.id, label: option.label }))}
            onChange={(value) => setSort(value as RecommendationSort)}
          />
        </View>
      </View>
      <ScrollView
        ref={row}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={cardWidth + GAP}
        decelerationRate="fast"
        // Full width, so the cards scroll under the page's side padding.
        style={styles.row}
        contentContainerStyle={styles.rowContent}>
        {sorted.map((entry) => (
          <View key={entry.rec.location.id} style={[styles.option, { width: cardWidth }]}>
            <MealCard
              item={entry.item}
              saved={isSaved(entry.item.id)}
              hideBookmark={!entry.single}
              macroScore={entry.rec.macro_match.score}
              onAdd={() => onAdd(entry)}
              adding={disabled}
              onSelect={() => onOpen(entry)}
              onToggleSaved={() => onToggleSaved(entry)}
            />
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const makeStyles = (p: Palette) =>
  StyleSheet.create({
    // A thin line above, between the top pick and these.
    section: { gap: 8, paddingTop: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.divider },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
    // Home's recommendHeading, and its Add to Today button below.
    heading: {
      fontSize: 11,
      lineHeight: 13,
      fontWeight: "800",
      letterSpacing: 0.385,
      textTransform: "uppercase",
      color: p.mode === "dark" ? p.muted : p.heading,
    },
    count: { fontSize: 11, fontWeight: "800", color: p.muted },
    sort: { width: 140 },
    row: { marginHorizontal: -spacing.gutter },
    rowContent: { gap: GAP, paddingHorizontal: spacing.gutter, paddingBottom: 4 },
    option: { flexDirection: "column" },
  });
