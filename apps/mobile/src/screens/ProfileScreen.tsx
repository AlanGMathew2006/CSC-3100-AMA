import {
  chargedToday,
  dollarsSummary,
  errorMessage,
  loadProfileValues,
  profileSectionSummary,
  profileSectionTitle,
  type Profile,
  type ProfileSectionId,
  type ProfileValues,
  type UserPreferences,
} from "@csc-3100-ama/shared";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Switch, View } from "react-native";
import { useAuth } from "../auth/AuthProvider";
import { Helper, LinkText } from "../components/FormFields";
import { Icon } from "../components/Icon";
import { InitialsAvatar } from "../components/InitialsAvatar";
import { Page } from "../components/Page";
import { PageTitle, tabContent } from "../components/PageTitle";
import { Text } from "../components/Text";
import { useToast } from "../components/Toast";
import { useLoad } from "../hooks/useAsync";
import { api } from "../lib/api";
import { radii, useStyles, useTheme, type Palette } from "../theme";
import { ProfileSectionScreen } from "./ProfileSectionScreen";

// The list's groups; each row opens its section (ProfileSectionScreen).
const GROUPS: [heading: string, sections: ProfileSectionId[]][] = [
  ["Account", ["name"]],
  ["Budget", ["dollars"]],
  ["Food", ["nutrition", "diet", "avoid", "locations"]],
];

type InstantSetting = Pick<UserPreferences, "budget_alerts_enabled" | "theme">;

// Today's meal logs (from local midnight), for the suggested daily budget.
function loadTodaysLogs() {
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  return api.fetchMealLogs(midnight.toISOString());
}

// The Profile tab (ProfilePage on the web): a summary card, then a list of sections that each open
// on their own (ProfileSectionScreen) with their own Save. Budget alerts and Theme save as soon as
// they change. `requestedSection` opens one directly (a notification's "Review budget settings").
export function ProfileScreen({
  profile,
  refreshKey = 0,
  requestedSection,
  onProfileChanged,
}: {
  profile: Profile;
  refreshKey?: number;
  requestedSection?: ProfileSectionId;
  onProfileChanged: () => void;
}) {
  const styles = useStyles(makeStyles);
  const { palette, setMode } = useTheme();
  const { user, signOut } = useAuth();
  const showToast = useToast();
  const [values, setValues] = useState<ProfileValues | null>(null);
  const [loadError, setLoadError] = useState("");
  // Bumped by Retry to load again.
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [section, setSection] = useState<ProfileSectionId | null>(requestedSection ?? null);
  const [lastRequest, setLastRequest] = useState(requestedSection);
  const locations = useLoad(api.fetchLocations, true, refreshKey);
  // Only for the suggestion: Dining Dollars charged today are added back (0 if this fails).
  const todaysLogs = useLoad(loadTodaysLogs, true, refreshKey);
  const [settingError, setSettingError] = useState("");
  const [savingSetting, setSavingSetting] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  // A new request (the tab is already open) shows that section.
  if (requestedSection !== lastRequest) {
    setLastRequest(requestedSection);
    if (requestedSection) setSection(requestedSection);
  }

  // Loaded when the tab opens and each time it comes back into view (meals logged elsewhere change
  // the balance); after a failed reload the values already shown stay.
  useEffect(() => {
    let active = true;
    void loadProfileValues(api, profile, user)
      .then((loaded) => {
        if (!active) return;
        setValues(loaded);
        setLoadError("");
      })
      .catch((err: unknown) => {
        if (active) setLoadError(errorMessage(err));
      });
    return () => {
      active = false;
    };
    // `profile` and `user` only fill in when the server has no profile; a save keeps `values` current.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey, loadAttempt]);

  const theme = values?.preferences.theme;
  useEffect(() => {
    if (theme) setMode(theme);
  }, [theme, setMode]);

  async function saveSetting(changes: Partial<InstantSetting>) {
    if (!values || savingSetting) return;
    const { budget_alerts_enabled, theme: savedTheme } = values.preferences;
    setSettingError("");
    setSavingSetting(true);
    setValues({ ...values, preferences: { ...values.preferences, ...changes } });
    try {
      await api.updatePreferences(changes);
    } catch (err) {
      setValues(
        (current) =>
          current && { ...current, preferences: { ...current.preferences, budget_alerts_enabled, theme: savedTheme } },
      );
      setSettingError(errorMessage(err));
    } finally {
      setSavingSetting(false);
    }
  }

  function handleSaved(saved: ProfileValues, message: string) {
    setValues(saved);
    setSection(null);
    showToast(message);
    onProfileChanged();
  }

  async function handleSignOut() {
    setLogoutError("");
    try {
      await signOut();
    } catch (err) {
      setLogoutError(errorMessage(err));
    }
  }

  if (values && section) {
    return (
      <ProfileSectionScreen
        key={section}
        section={section}
        values={values}
        locations={locations.data ?? []}
        locationError={locations.error}
        onRetryLocations={() => void locations.reload()}
        spentToday={chargedToday(todaysLogs.data ?? [])}
        onBack={() => setSection(null)}
        onSaved={handleSaved}
      />
    );
  }

  const row = (id: ProfileSectionId) => (
    <Pressable
      key={id}
      accessibilityRole="button"
      accessibilityLabel={`${profileSectionTitle(id)}, ${values ? profileSectionSummary(id, values, locations.data ?? []) : ""}`}
      style={styles.row}
      onPress={() => setSection(id)}>
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle}>{profileSectionTitle(id)}</Text>
        <Text style={styles.rowSummary} numberOfLines={1}>
          {values ? profileSectionSummary(id, values, locations.data ?? []) : ""}
        </Text>
      </View>
      <Icon name="chevronRight" color={palette.muted} size={18} />
    </Pressable>
  );

  const heading = (title: string) => (
    <Text accessibilityRole="header" style={styles.sectionTitle}>
      {title}
    </Text>
  );

  return (
    <Page tabs contentStyle={tabContent}>
      <PageTitle>Preferences</PageTitle>
      {!values ? (
        loadError ? (
          <Helper tone="error">
            {loadError}{" "}
            <LinkText
              label="Retry"
              onPress={() => {
                setLoadError("");
                setLoadAttempt((attempt) => attempt + 1);
              }}
            />
          </Helper>
        ) : (
          <Helper tone="muted">Loading preferences…</Helper>
        )
      ) : (
        <>
          <View style={styles.summary}>
            <InitialsAvatar name={values.name} size="large" />
            <View style={styles.summaryCopy}>
              <Text style={styles.summaryName}>{values.name}</Text>
              <Text style={styles.summaryPlan}>{dollarsSummary(values)}</Text>
            </View>
          </View>

          {GROUPS.map(([title, ids]) => (
            <View key={title} style={styles.section}>
              {heading(title)}
              {ids.map(row)}
            </View>
          ))}

          <View style={styles.section}>
            {heading("Notifications")}
            <View style={styles.settingCard}>
              <View style={styles.settingCopy}>
                <Text style={styles.settingTitle}>Budget alerts</Text>
                <Text style={styles.settingNote}>
                  Your daily target status on Home, and a warning in notifications if your recent spending would
                  use up your tracked balance before your period ends. Estimates from what you log here, not your
                  Cal Poly account.
                </Text>
              </View>
              <Switch
                accessibilityLabel="Budget alerts"
                value={values.preferences.budget_alerts_enabled}
                disabled={savingSetting}
                onValueChange={(budget_alerts_enabled) => void saveSetting({ budget_alerts_enabled })}
                trackColor={{ true: palette.mode === "dark" ? "#2e7d62" : "#154734" }}
              />
            </View>
            {row("reminders")}
          </View>

          <View style={styles.section}>
            {heading("Appearance")}
            <View style={styles.settingCard}>
              <View style={styles.themeCard}>
                <Text style={styles.settingTitle}>Theme</Text>
                <View style={styles.themeOptions}>
                  {(["light", "dark"] as const).map((option) => {
                    const active = values.preferences.theme === option;
                    return (
                      <Pressable
                        key={option}
                        accessibilityRole="button"
                        accessibilityLabel={option === "light" ? "Light" : "Dark"}
                        accessibilityState={{ selected: active, disabled: savingSetting }}
                        disabled={savingSetting}
                        style={[styles.themeOption, active && styles.themeOptionActive]}
                        onPress={() => {
                          if (!active) void saveSetting({ theme: option });
                        }}>
                        <Icon
                          name={option === "light" ? "sun" : "moon"}
                          color={active ? "#ffffff" : palette.mode === "dark" ? "#b8b8b8" : palette.muted}
                          size={17}
                        />
                        <Text style={[styles.themeText, active && styles.themeTextActive]}>
                          {option === "light" ? "Light" : "Dark"}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </View>
          </View>
          {settingError ? <Helper tone="error">{settingError}</Helper> : null}

          {/* On the web these two are links to #privacy and #terms; the pages don't exist yet. */}
          <View style={styles.legal}>
            <Text style={styles.legalLink}>Privacy policy</Text>
            <Text style={styles.legalLink}>Terms of use</Text>
          </View>
          {logoutError ? <Helper tone="error">{logoutError}</Helper> : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Log out"
            style={styles.logout}
            onPress={() => void handleSignOut()}>
            <Text style={styles.logoutText}>Log out</Text>
          </Pressable>
        </>
      )}
    </Page>
  );
}

const makeStyles = (p: Palette) =>
  StyleSheet.create({
    summary: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 12,
      paddingHorizontal: 14,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: radii.card,
      backgroundColor: p.surface,
    },
    summaryCopy: { flex: 1, minWidth: 0, gap: 3 },
    summaryName: { fontSize: 15, fontWeight: "700", color: p.heading },
    summaryPlan: { fontSize: 11, color: p.muted },
    section: { gap: 8 },
    sectionTitle: {
      fontSize: 11,
      fontWeight: "800",
      letterSpacing: 0.275,
      textTransform: "uppercase",
      color: p.muted,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      padding: 12,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: radii.tile,
      backgroundColor: p.surface,
    },
    rowCopy: { flex: 1, minWidth: 0, gap: 3 },
    rowTitle: { fontSize: 13, fontWeight: "700", color: p.heading },
    rowSummary: { fontSize: 11, color: p.muted },
    settingCard: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      padding: 12,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: radii.tile,
      backgroundColor: p.surface,
    },
    settingCopy: { flex: 1, gap: 3 },
    settingTitle: { fontSize: 13, fontWeight: "700", color: p.heading },
    settingNote: { fontSize: 10, color: p.muted },
    themeCard: { flex: 1 },
    themeOptions: { flexDirection: "row", gap: 10, marginTop: 12 },
    themeOption: {
      flex: 1,
      minHeight: 58,
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
      borderWidth: 1,
      borderColor: p.chipBorder,
      borderRadius: radii.input,
      backgroundColor: p.chipBg,
    },
    themeOptionActive: { borderColor: p.selectedBorder, backgroundColor: p.selectedBg },
    themeText: { fontSize: 11, fontWeight: "700", color: p.chipText },
    themeTextActive: { color: p.selectedText },
    legal: {
      flexDirection: "row",
      justifyContent: "center",
      gap: 24,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: p.border,
    },
    legalLink: { fontSize: 11, fontWeight: "700", textDecorationLine: "underline", color: p.muted },
    logout: { padding: 7, alignItems: "center" },
    logoutText: { fontSize: 13, fontWeight: "700", color: p.logout },
  });
