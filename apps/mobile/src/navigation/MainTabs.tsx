import type { MenuCombo, MenuItem, Profile, Recommendation } from "@csc-3100-ama/shared";
import { DefaultTheme, NavigationContainer, type NavigatorScreenParams } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator, type NativeStackScreenProps } from "@react-navigation/native-stack";
import { useEffect, useMemo, useRef, useState } from "react";
import { BottomTabBar, type AppTab } from "../components/BottomTabBar";
import { ToastProvider } from "../components/Toast";
import { ComboDetailScreen } from "../screens/ComboDetailScreen";
import { DashboardScreen } from "../screens/DashboardScreen";
import { ExploreScreen } from "../screens/ExploreScreen";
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
  MealDetail: { item: MenuItem };
  ComboDetail: { combo: MenuCombo };
};
export type SavedStackParams = {
  SavedMain: undefined;
  MealDetail: { item: MenuItem };
};

type TabParams = {
  Home: NavigatorScreenParams<HomeStackParams> | undefined;
  Explore: undefined;
  Saved: undefined;
  Profile: undefined;
};

const Tab = createBottomTabNavigator<TabParams>();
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
      onNavigate={(tab: AppTab) => navigation.getParent()?.navigate(tab)}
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
  ...props
}: {
  navigation: Parameters<typeof useRefreshOnFocus>[0];
  profile: Profile;
  onProfileChanged: () => void;
}) {
  return <ProfileScreen {...props} refreshKey={useRefreshOnFocus(navigation)} />;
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
  return (
    <ToastProvider>
      <NavigationContainer theme={theme}>
        <Tab.Navigator
          tabBar={(props) => <BottomTabBar {...props} />}
          screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: palette.pageBg } }}>
          <Tab.Screen name="Home" component={HomeStack} />
          <Tab.Screen name="Explore" component={ExploreStack} />
          <Tab.Screen name="Saved" component={SavedStack} />
          <Tab.Screen name="Profile">
            {({ navigation }) => (
              <ProfileRoute navigation={navigation} profile={profile} onProfileChanged={onProfileChanged} />
            )}
          </Tab.Screen>
        </Tab.Navigator>
      </NavigationContainer>
    </ToastProvider>
  );
}
