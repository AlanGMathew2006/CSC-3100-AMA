import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState, type ReactNode } from "react";
import { Platform, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider, useAuth } from "./src/auth/AuthProvider";
import { AuthPage } from "./src/components/AuthLayout";
import { Helper } from "./src/components/FormFields";
import { LoadingPage } from "./src/components/LoadingPage";
import { MISSING_CONFIG_MESSAGE, supabaseConfig } from "./src/config";
import { SignedInApp } from "./src/SignedInApp";
import { cancelReminderNotifications } from "./src/lib/reminderNotifications";
import { LoginScreen } from "./src/screens/LoginScreen";
import { SignupScreen } from "./src/screens/SignupScreen";
import { WelcomeScreen } from "./src/screens/WelcomeScreen";
import { ThemeProvider, appColumn, fontAssets, useTheme } from "./src/theme";

type AuthScreen = "welcome" | "login" | "signup";

function AuthFlow() {
  const { googleReturnError } = useAuth();
  // A failed web Google sign-in comes back to Log in, where its error shows.
  const [screen, setScreen] = useState<AuthScreen>(googleReturnError ? "login" : "welcome");
  if (screen === "login") return <LoginScreen onCreateAccount={() => setScreen("signup")} />;
  if (screen === "signup") return <SignupScreen onLogin={() => setScreen("login")} />;
  return <WelcomeScreen onGetStarted={() => setScreen("signup")} onSignIn={() => setScreen("login")} />;
}

function Root() {
  const { session, loading } = useAuth();
  const { setMode } = useTheme();
  // Signed-out screens are always light; a signed-in user's saved theme is applied once loaded.
  useEffect(() => {
    if (!session) setMode("light");
  }, [session, setMode]);
  // Signed out (or the session ended): no more meal reminders for that student on this phone.
  useEffect(() => {
    if (!loading && !session) void cancelReminderNotifications();
  }, [loading, session]);
  if (loading) return <LoadingPage />;
  return session ? <SignedInApp /> : <AuthFlow />;
}

// On a screen wider than a phone the app is a centred phone-width column (theme/layout.ts).
function AppFrame({ children }: { children: ReactNode }) {
  const { palette } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: palette.pageBg }}>
      <View style={[{ flex: 1 }, appColumn]}>{children}</View>
    </View>
  );
}

function Status() {
  const { mode, palette } = useTheme();
  // Web: the phone paints its status bar (and the page behind the app) from these, so they follow
  // the theme instead of staying the light colours public/index.html starts with.
  useEffect(() => {
    if (Platform.OS !== "web") return;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", palette.pageBg);
    document.documentElement.style.backgroundColor = palette.pageBg;
    document.body.style.backgroundColor = palette.pageBg;
    document.documentElement.style.colorScheme = mode;
  }, [mode, palette.pageBg]);
  return <StatusBar style={mode === "dark" ? "light" : "dark"} />;
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts(fontAssets);
  // Wait for the fonts (they are bundled, so this is quick); fall back to system fonts on error.
  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AppFrame>
          {supabaseConfig ? (
            <AuthProvider>
              <Root />
            </AuthProvider>
          ) : (
            <AuthPage>
              <Helper tone="error">{MISSING_CONFIG_MESSAGE}</Helper>
            </AuthPage>
          )}
        </AppFrame>
        <Status />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
