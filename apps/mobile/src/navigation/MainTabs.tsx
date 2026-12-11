import type { MenuCombo, MenuItem, Profile, ProfileSectionId, Recommendation } from "@csc-3100-ama/shared";
import {
  DefaultTheme,
  NavigationContainer,
  createNavigationContainerRef,
  type NavigatorScreenParams,
} from "@react-navigation/native";
import { createBottomTabNavigator, type BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator, type NativeStackScreenProps } from "@react-navigation/native-stack";
import * as Notifications from "expo-notifications";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { BottomTabBar } from "../components/BottomTabBar";
import { ToastProvider } from "../components/Toast";
import { configureReminderNotifications, syncReminderNotifications } from "../lib/reminderNotifications";
import { ComboDetailScreen } from "../screens/ComboDetailScreen";
import { DashboardScreen } from "../screens/DashboardScreen";
import { ExploreScreen } from "../screens/ExploreScreen";
import { LocationScreen } from "../screens/LocationScreen";
import { MealDetailScreen } from "../screens/MealDetailScreen";
import { ProfileScreen } from "../screens/ProfileScreen";
import { RecommendationDetailScreen } from "../screens/RecommendationDetailScreen";
import { SavedScreen } from "../screens/SavedScreen";
import { useTheme } from "../theme";

// Every stack can open a meal's details; Explore also opens combos.
export type HomeStackParams = {
  Dashboard: undefined;
  RecommendationDetail: { rec: Recommendation };
  MealDetail: { item: MenuItem };
};
export type ExploreStackParams = {
  ExploreMain: undefined;
  LocationDetail: { locationId: string };
  MealDetail: { item: MenuItem };
  ComboDetail: { combo: MenuCombo };
};
export type SavedStackParams = {
  SavedMain: undefined;
  MealDetail: { item: MenuItem };
};

type TabParams = {
  Home: NavigatorScreenParams<HomeStackParams> | undefined;
  Explore: NavigatorScreenParams<ExploreStackParams> | undefined;
  Saved: undefined;
  // `section`: open that Profile section (a notification's "Review budget settings").
  Profile: { section?: ProfileSectionId } | undefined;
};

const Tab = createBottomTabNavigator<TabParams>();
const navigation = createNavigationContainerRef<TabParams>();

// Phone meal reminders (lib/reminderNotifications.ts): rescheduled when the signed-in app starts
// and whenever it comes back to the front, so the week ahead stays scheduled. Tapping a reminder
// opens Explore's first screen to log the meal (also when the tap started the app).
function useMealReminderNotifications(ready: boolean) {
  const response = Notifications.useLastNotificationResponse();
  useEffect(() => {
    configureReminderNotifications();
    void syncReminderNotifications();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void syncReminderNotifications();
    });
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    const tab = response?.notification.request.content.data?.tab;
    if (ready && tab === "Explore" && navigation.isReady()) navigation.navigate("Explore", { screen: "ExploreMain" });
  }, [ready, response]);
}
// The web build has no phone notifications (expo-notifications throws there and would blank the
// app), so it skips them; reminders still show in the in-app notification list. Platform.OS never
// changes while the app runs, so every render calls the same hook.
const useReminders: (ready: boolean) => void =
  Platform.OS === "web" ? () => {} : useMealReminderNotifications;
const HomeNav = createNativeStackNavigator<HomeStackParams>();
const ExploreNav = createNativeStackNavigator<ExploreStackParams>();
const SavedNav = createNativeStackNavigator<SavedStackParams>();

// Bumps when the screen comes into view again (after the first time), so it reloads like the web
// page does each time it opens.
function useRefreshOnFocus(navigation: { addListener: (type: "focus", callback: () => void) => () => void }) {
  const [key, setKey] = useState(0);
  const first = useRef(true);
  useEffect(
    () =>
      navigation.addListener("focus", () => {
        if (first.current) {
          first.current = false;
          return;
        }
        setKey((current) => current + 1);
      }),
    [navigation],
  );
  return key;
}

function DashboardRoute({ navigation }: NativeStackScreenProps<HomeStackParams, "Dashboard">) {
  const refreshKey = useRefreshOnFocus(navigation);
  return (
    <DashboardScreen
      refreshKey={refreshKey}
      onOpenRecommendation={(rec) => navigation.navigate("RecommendationDetail", { rec })}
      onOpenMeal={(item) => navigation.navigate("MealDetail", { item })}
      onNavigate={(tab, section) => navigation.getParent()?.navigate(tab, section ? { section } : undefined)}
    />
  );
}

function RecommendationRoute({
  navigation,
  route,
}: NativeStackScreenProps<HomeStackParams, "RecommendationDetail">) {
  return (
    <RecommendationDetailScreen
      rec={route.params.rec}
      onBack={() => navigation.goBack()}
      onSelectMeal={(item) => navigation.navigate("MealDetail", { item })}
    />
  );
}

// A meal opened from any tab; "lower-cost alternative" opens another one on top.
function MealRoute({
  navigation,
  route,
}: {
  navigation: {
    goBack: () => void;
    push: (name: "MealDetail", params: { item: MenuItem }) => void;
    addListener: (type: "focus", callback: () => void) => () => void;
  };
  route: { params: { item: MenuItem } };
}) {
  // Its match score uses the per-meal targets, which change when Profile saves new ones.
  const refreshKey = useRefreshOnFocus(navigation);
  return (
    <MealDetailScreen
      refreshKey={refreshKey}
      item={route.params.item}
      onBack={() => navigation.goBack()}
      onSelectMeal={(item) => navigation.push("MealDetail", { item })}
    />
  );
}

function ExploreRoute({ navigation }: NativeStackScreenProps<ExploreStackParams, "ExploreMain">) {
  const refreshKey = useRefreshOnFocus(navigation);
  return (
    <ExploreScreen
      refreshKey={refreshKey}
      onSelectMeal={(item) => navigation.navigate("MealDetail", { item })}
      onSelectCombo={(combo) => navigation.navigate("ComboDetail", { combo })}
      onSelectLocation={(locationId) => navigation.navigate("LocationDetail", { locationId })}
    />
  );
}

function LocationRoute({ navigation, route }: NativeStackScreenProps<ExploreStackParams, "LocationDetail">) {
  const refreshKey = useRefreshOnFocus(navigation);
  return (
    <LocationScreen
      refreshKey={refreshKey}
      locationId={route.params.locationId}
      onBack={() => navigation.goBack()}
      onSelectMeal={(item) => navigation.navigate("MealDetail", { item })}
      onSelectCombo={(combo) => navigation.navigate("ComboDetail", { combo })}
    />
  );
}

function ComboRoute({ navigation, route }: NativeStackScreenProps<ExploreStackParams, "ComboDetail">) {
  return <ComboDetailScreen combo={route.params.combo} onBack={() => navigation.goBack()} />;
}

function SavedRoute({ navigation }: NativeStackScreenProps<SavedStackParams, "SavedMain">) {
  const refreshKey = useRefreshOnFocus(navigation);
  return (
    <SavedScreen refreshKey={refreshKey} onSelectMeal={(item) => navigation.navigate("MealDetail", { item })} />
  );
}

function useStackOptions() {
  const { palette } = useTheme();
  return { headerShown: false, contentStyle: { backgroundColor: palette.pageBg } } as const;
}

function HomeStack() {
  return (
    <HomeNav.Navigator screenOptions={useStackOptions()}>
      <HomeNav.Screen name="Dashboard" component={DashboardRoute} />
      <HomeNav.Screen name="RecommendationDetail" component={RecommendationRoute} />
      <HomeNav.Screen name="MealDetail" component={MealRoute} />
    </HomeNav.Navigator>
  );
}

function ExploreStack() {
  return (
    <ExploreNav.Navigator screenOptions={useStackOptions()}>
      <ExploreNav.Screen name="ExploreMain" component={ExploreRoute} />
      <ExploreNav.Screen name="LocationDetail" component={LocationRoute} />
      <ExploreNav.Screen name="MealDetail" component={MealRoute} />
      <ExploreNav.Screen name="ComboDetail" component={ComboRoute} />
    </ExploreNav.Navigator>
  );
}

function SavedStack() {
  return (
    <SavedNav.Navigator screenOptions={useStackOptions()}>
      <SavedNav.Screen name="SavedMain" component={SavedRoute} />
      <SavedNav.Screen name="MealDetail" component={MealRoute} />
    </SavedNav.Navigator>
  );
}

function ProfileRoute({
  navigation,
  route,
  ...props
}: BottomTabScreenProps<TabParams, "Profile"> & {
  profile: Profile;
  onProfileChanged: () => void;
}) {
  const refreshKey = useRefreshOnFocus(navigation);
  const requested = route.params?.section;
  // Clears the request once passed on, so the same section can be asked for again later.
  useEffect(() => {
    if (requested) navigation.setParams({ section: undefined });
  }, [navigation, requested]);
  return <ProfileScreen {...props} refreshKey={refreshKey} requestedSection={requested} />;
}

// The four tabs (Home, Explore, Saved, Profile) with the Home stack inside the first one.
export function MainTabs({
  profile,
  onProfileChanged,
}: {
  profile: Profile;
  onProfileChanged: () => void;
}) {
  const { palette } = useTheme();
  const theme = useMemo(
    () => ({ ...DefaultTheme, colors: { ...DefaultTheme.colors, background: palette.pageBg } }),
    [palette.pageBg],
  );
  const [ready, setReady] = useState(false);
  useReminders(ready);
  return (
    <ToastProvider>
      <NavigationContainer theme={theme} ref={navigation} onReady={() => setReady(true)}>
        <Tab.Navigator
          tabBar={(props) => <BottomTabBar {...props} />}
          screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: palette.pageBg } }}>
          <Tab.Screen name="Home" component={HomeStack} />
          <Tab.Screen name="Explore" component={ExploreStack} />
          <Tab.Screen name="Saved" component={SavedStack} />
          <Tab.Screen name="Profile">
            {(props) => <ProfileRoute {...props} profile={profile} onProfileChanged={onProfileChanged} />}
          </Tab.Screen>
        </Tab.Navigator>
      </NavigationContainer>
    </ToastProvider>
  );
}
