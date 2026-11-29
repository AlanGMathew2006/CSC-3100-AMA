import {
  buildYourOwnPicks,
  comboLog,
  comboNutrition,
  comboParts,
  fixedComboPicks,
  formatAmount,
  isBuildYourOwnCombo,
  servingLabel,
  servingStatusText,
  servingsLabel,
  sumMacros,
  type ComboSlot,
  type MenuCombo,
  type MenuItem,
  type SlotPicks,
} from "@csc-3100-ama/shared";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { BackHeader } from "../components/BackHeader";
import { GoalCard, GoalLine, NutritionGrid } from "../components/DetailParts";
import { Helper, PrimaryButton, SecondaryButton } from "../components/FormFields";
import { OpenBadge } from "../components/MealCard";
import { Page } from "../components/Page";
import { tabContent } from "../components/PageTitle";
import { SelectField } from "../components/SelectField";
import { Text } from "../components/Text";
import { useToast } from "../components/Toast";
import { useLogMeal } from "../hooks/useLogMeal";
import { useMenu } from "../hooks/useMenu";
import { useStyles, type Palette } from "../theme";

const money = (amount: number) => `$${amount.toFixed(2)}`;
const SLOT_LABELS: Record<ComboSlot, string> = { side: "Side", drink: "Drink" };
const byName = (a: MenuItem, b: MenuItem) => a.name.localeCompare(b.name);
const asOptions = (items: MenuItem[]) => items.map((item) => ({ value: item.id, label: item.name }));

// A combo from Explore's "Combos & Meals": ComboDetailPage on the web. A Bowl / Plate / Bigger
// Plate lets the user pick the base(s) and entrees; a fixed combo with verified contents lists
// them and lets the user change its side/drink. Either is logged as one entry at the combo price.
export function ComboDetailScreen({ combo, onBack }: { combo: MenuCombo; onBack: () => void }) {
  const styles = useStyles(makeStyles);
  const toast = useToast();
  const { menu, error: menuError } = useMenu();
  const log = useLogMeal();
  const buildYourOwn = isBuildYourOwnCombo(combo);
  const menuItems = menu?.items ?? [];
  const parts = menuItems.filter((item) => item.restaurant === combo.restaurant);
  const bases = parts.filter((item) => item.meal_component === "base").sort(byName);
  const entrees = parts.filter((item) => item.meal_component === "entree").sort(byName);
  const entreeCount = Number(combo.entree_count ?? 0);

  const [baseId, setBaseId] = useState("");
  const [secondBaseId, setSecondBaseId] = useState(""); // "" = a full serving of one base
  const [entreeIds, setEntreeIds] = useState<string[]>(() => Array(entreeCount).fill(""));
  const [slotPicks, setSlotPicks] = useState<SlotPicks>({});
  const verified = !buildYourOwn && combo.contents?.verified === true;
  const fixedParts = verified ? comboParts(combo, menuItems, slotPicks) : [];
  // Every part must be in the menu to show or log its nutrition.
  const fixedPicks = fixedComboPicks(fixedParts);

  const find = (id: string) => parts.find((item) => item.id === id);
  const picks = buildYourOwnPicks(find(baseId), find(secondBaseId), entreeIds.map(find));
  const complete = picks !== null;
  const totals = buildYourOwn
    ? picks
      ? sumMacros(picks)
      : null
    : verified
      ? comboNutrition(combo, menuItems, slotPicks)
      : null;
  const place = combo.locations?.[0];
  const serving = servingLabel(combo);
  const servingStatus = servingStatusText(combo.serving_windows, combo.availability);

  async function handleAdd() {
    if (await log.addMeal(comboLog(combo, buildYourOwn ? picks : fixedPicks))) {
      toast("Added to today");
      onBack();
    }
  }

  return (
    <Page tabs contentStyle={tabContent}>
      {menuError ? <Helper tone="error">{menuError}</Helper> : null}
      <BackHeader title="Combo Details" onBack={onBack} />

      <View style={styles.body}>
        <View style={styles.titleRow}>
          <View style={styles.titleCopy}>
            <Text accessibilityRole="header" style={styles.title}>
              {combo.name}
            </Text>
            <View style={styles.location}>
              <View style={styles.dot} />
              <Text style={styles.locationText}>{place ? (place.campus_area ?? place.location_name) : combo.restaurant}</Text>
            </View>
            {place && <OpenBadge status={place.open_status} />}
            {serving && (
              <Helper>
                {serving}
                {servingStatus && ` · ${servingStatus}`}
              </Helper>
            )}
          </View>
          <Text style={styles.price}>{money(Number(combo.price))}</Text>
        </View>
        {combo.description ? <Helper>{combo.description}</Helper> : null}

        {buildYourOwn ? (
          <GoalCard title={`Build your ${combo.name.toLowerCase()}`}>
            <View style={styles.selects}>
              <SelectField label="Base" value={baseId} options={asOptions(bases)} placeholder="Choose a base" onChange={setBaseId} />
              <SelectField
                label="Half and half (optional)"
                value={secondBaseId}
                options={asOptions(bases.filter((option) => option.id !== baseId))}
                placeholder="No, a full serving"
                onChange={setSecondBaseId}
              />
              {entreeIds.map((id, index) => (
                <SelectField
                  key={index}
                  label={entreeCount > 1 ? `Entree ${index + 1}` : "Entree"}
                  value={id}
                  options={asOptions(entrees)}
                  placeholder="Choose an entree"
                  onChange={(next) => setEntreeIds((current) => current.map((old, i) => (i === index ? next : old)))}
                />
              ))}
            </View>
          </GoalCard>
        ) : verified ? (
          <GoalCard title="What's in this combo">
            {fixedParts.map((part, index) => {
              const component = combo.contents?.components[index];
              const name = part.item?.name ?? "Item unavailable";
              if (component && "slot" in component && component.choices.length > 1) {
                const slot = component.slot;
                return (
                  <View key={slot} style={styles.selects}>
                    <SelectField
                      label={SLOT_LABELS[slot]}
                      value={part.meal_id}
                      options={asOptions(
                        component.choices.flatMap((id) => {
                          const choice = menuItems.find((item) => item.id === id);
                          return choice ? [choice] : [];
                        }),
                      )}
                      placeholder="Choose one"
                      onChange={(id) => setSlotPicks((current) => ({ ...current, [slot]: id }))}
                    />
                  </View>
                );
              }
              return (
                <GoalLine key={`${part.meal_id}-${index}`} check>
                  {part.slot ? `${SLOT_LABELS[part.slot]}: ${name}` : servingsLabel(part.servings, name)}
                </GoalLine>
              );
            })}
            <GoalLine>Source: {combo.contents?.source}</GoalLine>
          </GoalCard>
        ) : (
          <GoalCard title="What's in this combo">
            <GoalLine>Contents unverified</GoalLine>
            {combo.contents?.notes ? <GoalLine>{combo.contents.notes}</GoalLine> : null}
            <GoalLine>
              You can still log it. Its nutrition is unavailable, so it won&apos;t count toward your macros.
            </GoalLine>
          </GoalCard>
        )}

        {(buildYourOwn || verified) && (
          <NutritionGrid
            values={[
              { label: "Calories", value: totals ? formatAmount(totals.calories) : "—" },
              { label: "Protein", value: totals ? formatAmount(totals.protein_g, "g") : "—" },
              { label: "Carbs", value: totals ? formatAmount(totals.carbs_g, "g") : "—" },
              { label: "Fat", value: totals ? formatAmount(totals.fat_g, "g") : "—" },
            ]}
          />
        )}
        {buildYourOwn && !complete ? (
          <Helper>Choose a base and {entreeCount > 1 ? `${entreeCount} entrees` : "an entree"} to see the totals.</Helper>
        ) : null}

        <View style={styles.actions}>
          <View style={styles.actionCell}>
            <SecondaryButton label="Back" onPress={onBack} minHeight={46} fontSize={12} filled />
          </View>
          <View style={styles.actionCell}>
            <PrimaryButton
              label={log.logging ? "Adding…" : "Add to Today"}
              onPress={() => void handleAdd()}
              disabled={log.logging || (buildYourOwn && !complete)}
              minHeight={46}
              fontSize={12}
            />
          </View>
        </View>
        {log.error ? <Helper tone="error">{log.error}</Helper> : null}
      </View>
    </Page>
  );
}

const makeStyles = (p: Palette) =>
  StyleSheet.create({
    body: { gap: 14 },
    titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
    titleCopy: { flex: 1, minWidth: 0, gap: 3 },
    title: { fontSize: 21, lineHeight: 27, fontWeight: "700", color: p.heading },
    location: { flexDirection: "row", alignItems: "center", gap: 5 },
    dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: p.detailDot },
    locationText: { flexShrink: 1, fontSize: 11, color: p.muted },
    price: { flexShrink: 0, fontSize: 22, fontWeight: "700", color: p.heading },
    selects: { gap: 10, marginTop: 4 },
    actions: { flexDirection: "row", gap: 10 },
    actionCell: { flex: 1 },
  });
