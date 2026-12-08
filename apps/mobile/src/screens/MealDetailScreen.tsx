import {
  allergenLabel,
  cheapestOffering,
  defaultLogLocation,
  formatAmount,
  listedLocation,
  logLocations,
  lowerCostAlternative,
  macroMatch,
  mealLogFromItem,
  mealPrice,
  priceText,
  savedToastText,
  servingLabel,
  servingStatusText,
  unpricedLogNote,
  type MenuItem,
} from "@csc-3100-ama/shared";
import { useState } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { BackHeader } from "../components/BackHeader";
import { GoalCard, GoalLine, NutritionGrid } from "../components/DetailParts";
import { Helper, PrimaryButton, SecondaryButton } from "../components/FormFields";
import { GradientBox } from "../components/GradientBox";
import { MacroMatchSummary } from "../components/MacroMatchSummary";
import { BookmarkIcon } from "../components/MealCard";
import { Page } from "../components/Page";
import { tabContent } from "../components/PageTitle";
import { SelectField } from "../components/SelectField";
import { Text } from "../components/Text";
import { useToast } from "../components/Toast";
import { useLogMeal } from "../hooks/useLogMeal";
import { useMenu } from "../hooks/useMenu";
import { useMealTargets } from "../hooks/useRecommendations";
import { useSavedMeals } from "../hooks/useSavedMeals";
import { radii, useStyles, type Palette } from "../theme";

const CHICKEN_RICE_BOWL = require("../../assets/images/chicken-rice-bowl.jpg");
const GREEK_YOGURT_PARFAIT = require("../../assets/images/greek-yogurt-parfait.jpg");

// One menu item: MealDetailPage on the web.
export function MealDetailScreen({
  item,
  onBack,
  onSelectMeal,
  refreshKey = 0,
}: {
  item: MenuItem;
  onBack: () => void;
  onSelectMeal: (item: MenuItem) => void;
  // Changes when the screen comes back into view, e.g. after new targets were saved on Profile.
  refreshKey?: number;
}) {
  const styles = useStyles(makeStyles);
  const toast = useToast();
  const { menu, error: menuError } = useMenu();
  const savedMeals = useSavedMeals();
  const mealTargets = useMealTargets(refreshKey);
  const log = useLogMeal();
  const saved = savedMeals.isSaved(item.id);
  // Where the item is logged from; defaults to a location serving it now.
  const locations = logLocations(item);
  const [pickedLocationId, setPickedLocationId] = useState<string | null>(null);
  const logLocation =
    locations.find((location) => location.location_id === pickedLocationId) ?? defaultLogLocation(locations);
  const price = mealPrice(item);
  const offering = cheapestOffering(item);
  const listed = listedLocation(item);
  const picture = item.name.toLowerCase().includes("chicken rice bowl") ? CHICKEN_RICE_BOWL : null;
  const alternative = lowerCostAlternative(item, menu?.items ?? []);
  const serving = servingLabel(item);
  const servingStatus = servingStatusText(item.serving_windows, listed.availability ?? undefined);

  async function toggle() {
    toast(savedToastText(await savedMeals.toggle(item.id)));
  }

  async function handleAdd() {
    if (await log.addMeal(mealLogFromItem(item, logLocation?.location_id))) toast("Added to today");
  }

  return (
    <Page tabs contentStyle={tabContent}>
      {savedMeals.error ? <Helper tone="error">{savedMeals.error}</Helper> : null}
      {menuError ? <Helper tone="error">{menuError}</Helper> : null}
      <BackHeader title="Meal Details" onBack={onBack} />

      <View style={styles.body}>
        <View>
          {picture ? (
            <Image accessibilityLabel={item.name} source={picture} style={styles.hero} />
          ) : (
            <View style={[styles.hero, styles.heroPlaceholder]} accessibilityElementsHidden>
              <Text style={styles.heroText}>{item.restaurant}</Text>
            </View>
          )}
          <View style={styles.chip}>
            <Text style={styles.chipText} numberOfLines={1}>
              {listed.label}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={saved ? "Remove from saved meals" : "Save meal"}
            accessibilityState={{ selected: saved }}
            style={styles.heroBookmark}
            onPress={() => void toggle()}>
            <BookmarkIcon saved={saved} size={18} />
          </Pressable>
        </View>

        <View style={styles.titleRow}>
          <View style={styles.titleCopy}>
            <Text accessibilityRole="header" style={styles.title}>
              {item.name}
            </Text>
            <View style={styles.location}>
              <View style={styles.dot} />
              <Text style={styles.locationText}>{listed.label}</Text>
            </View>
            {serving && (
              <Helper>
                {serving}
                {servingStatus && ` · ${servingStatus}`}
              </Helper>
            )}
          </View>
          <Text style={[styles.price, price == null && styles.priceNote]}>{priceText(item, price)}</Text>
        </View>

        <NutritionGrid
          values={[
            { label: "Calories", value: formatAmount(item.calories) },
            { label: "Protein", value: formatAmount(item.protein_g, "g") },
            { label: "Carbs", value: formatAmount(item.carbs_g, "g") },
            { label: "Fat", value: formatAmount(item.fat_g, "g") },
          ]}
        />

        <GoalCard title="Why this fits your goals">
          <GoalLine check>
            Nutrition information is shown so you can compare this meal with your daily goals.
          </GoalLine>
          <GoalLine check>
            {price != null
              ? `Priced at $${price.toFixed(2)} at ${offering?.location_name ?? item.restaurant}.`
              : item.free_with_meal
                ? "Free with a meal, not sold on its own."
                : "Price is not currently available."}
          </GoalLine>
          {item.serving ? <GoalLine check>Serving: {item.serving}</GoalLine> : null}
        </GoalCard>

        <GoalCard title="Fit for your next meal">
          {mealTargets.data ? (
            <MacroMatchSummary match={macroMatch(item, mealTargets.data.targets)} tone="card" />
          ) : (
            <GoalLine>{mealTargets.loading ? "Checking your targets…" : "Macro Match unavailable"}</GoalLine>
          )}
        </GoalCard>

        <GoalCard title="Allergens">
          {item.allergens_verified ? (
            <>
              <GoalLine>
                {item.allergens?.length
                  ? `Contains: ${item.allergens.map(allergenLabel).join(", ")}`
                  : "No major allergens listed by the restaurant."}
              </GoalLine>
              {item.tags?.includes("contains_pork") && <GoalLine>Contains pork</GoalLine>}
              <GoalLine>
                From the restaurant&apos;s published allergen info. Shared kitchens may cause cross-contact.
              </GoalLine>
            </>
          ) : (
            <GoalLine>Allergen info unavailable</GoalLine>
          )}
        </GoalCard>

        {locations.length > 1 && (
          <SelectField
            label="Where are you eating it?"
            value={logLocation?.location_id ?? ""}
            onChange={setPickedLocationId}
            options={locations.map((location) => ({
              value: location.location_id,
              label:
                `${location.campus_area ?? location.location_name}` +
                ` · ${location.price == null && !item.free_with_meal ? "price unavailable" : priceText(item, location.price).toLowerCase()}` +
                (location.availability === "not_now" ? " · not served now" : ""),
            }))}
          />
        )}
        <View style={styles.actions}>
          <View style={styles.actionCell}>
            <SecondaryButton
              label={saved ? "Saved" : "Save meal"}
              onPress={() => void toggle()}
              minHeight={46}
              fontSize={12}
              filled
            />
          </View>
          <View style={styles.actionCell}>
            <PrimaryButton
              label={log.logging ? "Adding…" : "Add to Today"}
              onPress={() => void handleAdd()}
              disabled={log.logging}
              minHeight={46}
              fontSize={12}
            />
          </View>
        </View>
        {log.error ? <Helper tone="error">{log.error}</Helper> : null}
        {logLocation?.price == null ? <Helper>{unpricedLogNote(item)}</Helper> : null}

        <View style={styles.alternatives}>
          <Text accessibilityRole="header" style={styles.altHeading}>
            Lower-cost alternative nearby
          </Text>
          {alternative ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${alternative.name}, ${priceText(alternative, mealPrice(alternative))}`}
              style={styles.altCard}
              onPress={() => onSelectMeal(alternative)}>
              {/greek yogurt parfait/i.test(alternative.name) ? (
                <Image source={GREEK_YOGURT_PARFAIT} style={styles.altImage} />
              ) : (
                <GradientBox size={48} radius={8} />
              )}
              <View style={styles.altCopy}>
                <Text style={styles.altName}>{alternative.name}</Text>
                <Text style={styles.altMeta}>
                  {alternative.restaurant} ·{" "}
                  {alternative.calories == null ? "calories unavailable" : `${formatAmount(alternative.calories)} cal`} ·
                  lower-cost option
                </Text>
              </View>
              <Text style={styles.altPrice}>{priceText(alternative, mealPrice(alternative))}</Text>
            </Pressable>
          ) : (
            <Text style={styles.empty}>No lower-cost alternative is available right now.</Text>
          )}
        </View>
      </View>
    </Page>
  );
}

const makeStyles = (p: Palette) =>
  StyleSheet.create({
    body: { gap: 14 },
    hero: { width: "100%", height: 180, borderRadius: radii.cardLarge },
    heroPlaceholder: { alignItems: "center", justifyContent: "center", backgroundColor: p.placeholderFrom },
    heroText: { fontSize: 14, fontWeight: "700", color: p.heading },
    chip: {
      position: "absolute",
      top: 12,
      left: 12,
      maxWidth: "75%",
      paddingVertical: 6,
      paddingHorizontal: 10,
      borderRadius: radii.small,
      backgroundColor: "#e5b73b",
    },
    chipText: { fontSize: 11, fontWeight: "700", textTransform: "uppercase", color: "#0d1512" },
    heroBookmark: {
      position: "absolute",
      top: 12,
      right: 12,
      width: 32,
      height: 32,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: p.inputBorder,
      borderRadius: 16,
      backgroundColor: p.surface,
    },
    titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
    titleCopy: { flex: 1, minWidth: 0 },
    title: { fontSize: 21, lineHeight: 27, fontWeight: "700", color: p.heading },
    location: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 3 },
    dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: p.detailDot },
    locationText: { flexShrink: 1, fontSize: 11, color: p.muted },
    price: { flexShrink: 0, fontSize: 22, fontWeight: "700", color: p.heading },
    priceNote: { maxWidth: "40%", fontSize: 14, textAlign: "right" },
    actions: { flexDirection: "row", gap: 10 },
    actionCell: { flex: 1 },
    alternatives: { gap: 10 },
    altHeading: {
      fontSize: 11,
      lineHeight: 13,
      fontWeight: "800",
      letterSpacing: 0.385,
      textTransform: "uppercase",
      color: p.muted,
    },
    altCard: {
      minHeight: 72,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      padding: 9,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: radii.tile,
      backgroundColor: p.surface,
    },
    altImage: { width: 48, height: 48, borderRadius: 8 },
    altCopy: { flex: 1, minWidth: 0, gap: 3 },
    altName: { fontSize: 12, fontWeight: "700", color: p.heading },
    altMeta: { fontSize: 9, color: p.muted },
    altPrice: { fontSize: 13, fontWeight: "700", color: p.heading },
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
  });
