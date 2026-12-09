import {
  useEffect,
  useState,
  type ComponentProps
} from "react";
import "./App.css";
import { useAuth } from "./auth/AuthProvider";
import { usePasswordRecovery } from "./auth/passwordRecovery";
import { BrandHeader } from "./components/BrandHeader";
import { LoadingShell } from "./components/LoadingShell";
import { Toast } from "./components/Toast";
import type { AppTab } from "./components/BottomNav";
import { useProfile } from "./hooks/useProfile";
import { useToast } from "./hooks/useToast";
import { AuthScreens, type AuthScreen } from "./pages/auth/AuthScreens";
import { ResetPasswordPage } from "./pages/auth/ResetPasswordPage";
import { isSupabaseConfigured } from "./lib/supabase";
import type { MenuCombo, ProfileSectionId, Recommendation } from "@csc-3100-ama/shared";
import { ComboDetailPage } from "./pages/app/ComboDetailPage";
import { DashboardPage } from "./pages/app/DashboardPage";
import { MealDetailPage } from "./pages/app/MealDetailPage";
import { MenuPage } from "./pages/app/MenuPage";
import { EXPLORE_START, type ExploreView } from "./pages/app/exploreView";
import { OnboardingPage } from "./pages/app/OnboardingPage";
import { ProfilePage } from "./pages/app/ProfilePage";
import { RecommendationDetailPage } from "./pages/app/RecommendationDetailPage";
import { SavedMealsPage } from "./pages/app/SavedMealsPage";

// The shared package doesn't export a MenuItem type, so
// derive it from the page component that consumes it.
type MenuItem = ComponentProps<typeof MealDetailPage>["item"];

// Only mounted while signed in, so the profile is fetched per session.
function SignedInApp() {
  const { profile, loading, error, reload } = useProfile();
  const [tab, setTab] = useState<AppTab>("home");
  const [returnTab, setReturnTab] = useState<AppTab>("home");
  const [selectedMeal, setSelectedMeal] =
    useState<MenuItem | null>(null);
  // A whole recommended meal from the dashboard; its items open in MealDetailPage on top of it.
  const [selectedRecommendation, setSelectedRecommendation] =
    useState<Recommendation | null>(null);
  // A combo opened from Explore (its search, location filter or a location page).
  const [selectedCombo, setSelectedCombo] = useState<MenuCombo | null>(null);
  // Explore's tab, search, filters and location page, kept while a meal or combo is open.
  const [exploreView, setExploreView] = useState<ExploreView>(EXPLORE_START);
  const toast = useToast();
  // The Profile section a notification opened, e.g. Dining Dollars from "Review budget settings".
  const [profileSection, setProfileSection] = useState<ProfileSectionId | null>(null);

  // The signed-out screens only have a light design; the saved theme returns after sign-in.
  useEffect(
    () => () => {
      document.documentElement.dataset.theme = "light";
    },
    []
  );

  const onToast = toast.show;

  function navigate(nextTab: AppTab, section?: ProfileSectionId) {
    setProfileSection(section ?? null);
    setSelectedMeal(null);
    setSelectedRecommendation(null);
    setSelectedCombo(null);
    // Coming to Explore from the nav or a notification starts at its first screen.
    setExploreView(EXPLORE_START);
    setTab(nextTab);
  }

  function openMeal(item: MenuItem) {
    setReturnTab(tab);
    setSelectedMeal(item);
    setTab("explore");
  }

  function closeMeal() {
    setSelectedMeal(null);
    setTab(returnTab);
  }

  if (loading) return <LoadingShell />;

  if (error) {
    return (
      <div className="page-shell">
        <BrandHeader />
        <section className="auth-content">
          <p className="field-helper error" role="alert">
            {error}{" "}
            <button
              type="button"
              className="link-button"
              onClick={() => void reload()}>
              Retry
            </button>
          </p>
        </section>
      </div>
    );
  }

  if (!profile || !profile.onboarding_completed) {
    return <OnboardingPage onComplete={() => void reload()} />;
  }

  const page = selectedMeal ? (
    <MealDetailPage
      item={selectedMeal}
      onBack={closeMeal}
      onSelectMeal={setSelectedMeal}
      onNavigate={navigate}
      onToast={onToast}
    />
  ) : selectedRecommendation && tab === "home" ? (
    <RecommendationDetailPage
      rec={selectedRecommendation}
      onBack={() => setSelectedRecommendation(null)}
      onSelectMeal={openMeal}
      onNavigate={navigate}
      onToast={onToast}
    />
  ) : selectedCombo && tab === "explore" ? (
    <ComboDetailPage
      key={selectedCombo.id}
      combo={selectedCombo}
      onBack={() => setSelectedCombo(null)}
      onNavigate={navigate}
      onToast={onToast}
    />
  ) : tab === "explore" ? (
    <MenuPage
      view={exploreView}
      onViewChange={setExploreView}
      onNavigate={navigate}
      onSelectMeal={openMeal}
      onSelectCombo={setSelectedCombo}
      onToast={onToast}
    />
  ) : tab === "saved" ? (
    <SavedMealsPage
      onNavigate={navigate}
      onSelectMeal={openMeal}
      onToast={onToast}
    />
  ) : tab === "profile" ? (
    <ProfilePage
      profile={profile}
      initialSection={profileSection}
      onNavigate={navigate}
      onProfileChanged={() => void reload()}
      onToast={onToast}
    />
  ) : (
    <DashboardPage
      onNavigate={navigate}
      onSelectMeal={openMeal}
      onSelectRecommendation={setSelectedRecommendation}
      onToast={onToast}
    />
  );

  return (
    <>
      {page}
      <Toast toast={toast.toast} onHold={toast.hold} onAction={toast.runAction} />
    </>
  );
}

function App() {
  const {
    session,
    loading,
    emailConfirmationPending
  } = useAuth();
  const { recovering, cancelPasswordRecovery } = usePasswordRecovery();
  // The last auth screen the user was on, so AuthScreens can start there again
  // after a sign out or a password reset.
  const [authStart, setAuthStart] = useState<AuthScreen>("welcome");
  const authScreens = (
    <AuthScreens
      initialScreen={authStart}
      onScreenChange={setAuthStart}
    />
  );

  if (!isSupabaseConfigured) {
    return (
      <div className="page-shell">
        <BrandHeader />
        <section className="auth-content">
          <p className="field-helper error" role="alert">
            Supabase isn&apos;t configured. Copy
            apps/web/.env.example to apps/web/.env.local and
            fill in your project URL and publishable key.
          </p>
        </section>
      </div>
    );
  }

  // The confirmation page comes before the loading check, as it always has.
  if (emailConfirmationPending) return authScreens;

  if (loading) return <LoadingShell />;

  if (recovering) {
    return (
      <ResetPasswordPage
        onBackToLogin={() => {
          cancelPasswordRecovery();
          setAuthStart("login");
        }}
      />
    );
  }

  return session ? <SignedInApp /> : authScreens;
}

export default App;
