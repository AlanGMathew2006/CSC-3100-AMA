import { useEffect, useLayoutEffect, useState } from "react";
import {
  chargedToday,
  dollarsSummary,
  errorMessage,
  loadProfileValues,
  profileSectionSummary,
  profileSectionTitle,
  type DiningLocation,
  type Profile,
  type ProfileSectionId,
  type ProfileValues,
  type UserPreferences,
} from "@csc-3100-ama/shared";
import { useAuth } from "../../auth/AuthProvider";
import { BottomNav, type AppTab } from "../../components/BottomNav";
import { BrandHeader } from "../../components/BrandHeader";
import { InitialsAvatar } from "../../components/InitialsAvatar";
import {
  fetchGoals,
  fetchLocations,
  fetchMealLogs,
  fetchPreferences,
  fetchProfile,
  updatePreferences,
} from "../../lib/api";
import { ProfileSectionPage } from "./ProfileSectionPage";

// The list's groups; each row opens its section (ProfileSectionPage).
const GROUPS: [heading: string, sections: ProfileSectionId[]][] = [
  ["Account", ["name"]],
  ["Budget", ["dollars"]],
  ["Food", ["nutrition", "diet", "avoid", "locations"]],
];

type InstantSetting = Pick<UserPreferences, "budget_alerts_enabled" | "theme">;

export function ProfilePage({
  profile,
  initialSection = null,
  onNavigate,
  onProfileChanged,
  onToast,
}: {
  profile: Profile;
  initialSection?: ProfileSectionId | null;
  onNavigate: (tab: AppTab) => void;
  onProfileChanged: () => void;
  onToast: (message: string) => void;
}) {
  const { user, signOut } = useAuth();
  const [values, setValues] = useState<ProfileValues | null>(null);
  const [section, setSection] = useState(initialSection);
  const [locations, setLocations] = useState<DiningLocation[]>([]);
  const [locationError, setLocationError] = useState("");
  // Dining Dollars charged today, added back so today's suggestion doesn't drop as meals are logged.
  const [spentToday, setSpentToday] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [settingError, setSettingError] = useState("");
  const [savingSetting, setSavingSetting] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  // Bumped by Retry to load again.
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [locationAttempt, setLocationAttempt] = useState(0);

  // Loaded when the page opens; saves keep `values` current, so a new `profile` from
  // onProfileChanged doesn't load them again.
  useEffect(() => {
    let active = true;
    void loadProfileValues({ fetchPreferences, fetchProfile, fetchGoals }, profile, user)
      .then((loaded) => {
        if (active) setValues(loaded);
      })
      .catch((err: unknown) => {
        if (active) setLoadError(errorMessage(err));
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadAttempt]);

  useEffect(() => {
    let active = true;
    void fetchLocations()
      .then((list) => {
        if (active) setLocations(list);
      })
      .catch((err: unknown) => {
        if (active) setLocationError(errorMessage(err));
      });
    return () => {
      active = false;
    };
  }, [locationAttempt]);

  useEffect(() => {
    let active = true;
    // Only for the suggestion; without it today's charges just aren't added back.
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    void fetchMealLogs(midnight.toISOString())
      .then((logs) => {
        if (active) setSpentToday(chargedToday(logs));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const theme = values?.preferences.theme;
  useLayoutEffect(() => {
    if (theme) document.documentElement.dataset.theme = theme;
  }, [theme]);

  // Budget alerts and Theme save as soon as they change; a failed save puts the old value back.
  async function saveSetting(changes: Partial<InstantSetting>) {
    if (!values || savingSetting) return;
    const { budget_alerts_enabled, theme: savedTheme } = values.preferences;
    setSettingError("");
    setSavingSetting(true);
    setValues({ ...values, preferences: { ...values.preferences, ...changes } });
    try {
      await updatePreferences(changes);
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

  function handleSaved(saved: ProfileValues, id: ProfileSectionId) {
    setValues(saved);
    setSection(null);
    onToast(`${profileSectionTitle(id)} saved.`);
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

  const row = (id: ProfileSectionId) => (
    <button key={id} type="button" className="profile-row" onClick={() => setSection(id)}>
      <span>
        <strong>{profileSectionTitle(id)}</strong>
        <small>{values && profileSectionSummary(id, values, locations)}</small>
      </span>
    </button>
  );

  const content = loadError ? (
    <p className="field-helper error" role="alert">
      {loadError}{" "}
      <button
        type="button"
        className="link-button"
        onClick={() => {
          setLoadError("");
          setLoadAttempt((attempt) => attempt + 1);
        }}
      >
        Retry
      </button>
    </p>
  ) : !values ? (
    <p className="field-helper success" role="status">Loading preferences…</p>
  ) : section ? (
    <ProfileSectionPage
      key={section}
      section={section}
      values={values}
      locations={locations}
      locationError={locationError}
      onRetryLocations={() => {
        setLocationError("");
        setLocationAttempt((attempt) => attempt + 1);
      }}
      spentToday={spentToday}
      onBack={() => setSection(null)}
      onSaved={(saved) => handleSaved(saved, section)}
    />
  ) : (
    <>
      <h1>Preferences</h1>
      <div className="profile-summary-card">
        <InitialsAvatar name={values.name} size="large" />
        <div>
          <strong>{values.name}</strong>
          <span>{dollarsSummary(values)}</span>
        </div>
      </div>

      {GROUPS.map(([heading, ids]) => (
        <section key={heading} className="profile-setting-section">
          <h2>{heading}</h2>
          <div className="profile-rows">{ids.map(row)}</div>
        </section>
      ))}

      <section className="profile-setting-section">
        <h2>Notifications</h2>
        <div className="profile-rows">
          <label className="setting-card setting-switch">
            <span>
              <strong>Budget alerts</strong>
              <small>
                Your daily target status on Home, and a warning in notifications if your
                recent spending would use up your tracked balance before your period ends.
                Estimates from what you log here, not your Cal Poly account.
              </small>
            </span>
            <input
              type="checkbox"
              checked={values.preferences.budget_alerts_enabled}
              disabled={savingSetting}
              onChange={(event) => void saveSetting({ budget_alerts_enabled: event.target.checked })}
            />
          </label>
          {row("reminders")}
        </div>
      </section>

      <section className="profile-setting-section">
        <h2>Appearance</h2>
        <div className="setting-card theme-setting">
          <strong>Theme</strong>
          <div className="theme-options">
            {(["light", "dark"] as const).map((option) => (
              <button
                key={option}
                type="button"
                className={`theme-option${values.preferences.theme === option ? " theme-option--active" : ""}`}
                aria-pressed={values.preferences.theme === option}
                disabled={savingSetting}
                onClick={() => {
                  if (values.preferences.theme !== option) void saveSetting({ theme: option });
                }}
              >
                <img src={`/assets/figma/${option === "light" ? "sun" : "moon"}.svg`} alt="" />
                {option === "light" ? "Light" : "Dark"}
              </button>
            ))}
          </div>
        </div>
      </section>
      {settingError && <p className="field-helper error" role="alert">{settingError}</p>}

      <p className="profile-legal">
        <a href="#privacy">Privacy policy</a>
        <a href="#terms">Terms of use</a>
      </p>
      {logoutError && <p className="field-helper error" role="alert">{logoutError}</p>}
      <button className="profile-logout" type="button" onClick={() => void handleSignOut()}>
        Log out
      </button>
    </>
  );

  return (
    <div className="page-shell page-shell--dashboard">
      <BrandHeader />
      <main className="app-content profile-content">{content}</main>
      <BottomNav active="profile" onNavigate={onNavigate} />
    </div>
  );
}
