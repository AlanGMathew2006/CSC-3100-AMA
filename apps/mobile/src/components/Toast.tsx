import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { AccessibilityInfo, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { toastShadow, useStyles, type Palette } from "../theme";
import { tabBarHeight } from "./BottomTabBar";
import { Icon } from "./Icon";
import { Text } from "./Text";

// The same times as the web app (hooks/useToast.ts there).
export const TOAST_MS = 2600;
// Long enough to reach the button; the message stays while the button is pressed.
export const ACTION_TOAST_MS = 6000;

// A button in the message, e.g. Undo after adding a meal.
export interface ToastAction {
  label: string;
  onPress: () => void;
}
interface ToastState {
  message: string;
  action?: ToastAction;
}
export type ShowToast = (message: string, action?: ToastAction) => void;

const ToastContext = createContext<ShowToast>(() => {});

// Shows one message at a time above the tab bar, like the web Toast, with an optional button.
export function ToastProvider({ children }: { children: ReactNode }) {
  const styles = useStyles(makeStyles);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (!toast || held) return;
    const timer = setTimeout(() => setToast(null), toast.action ? ACTION_TOAST_MS : TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast, held]);

  const show: ShowToast = useCallback((message, action) => {
    setHeld(false);
    setToast({ message, action });
    AccessibilityInfo.announceForAccessibility(action ? `${message}, ${action.label} available` : message);
  }, []);

  const runAction = useCallback(() => {
    const action = toast?.action;
    setHeld(false);
    setToast(null);
    action?.onPress();
  }, [toast]);

  const value = useMemo(() => show, [show]);
  return (
    <ToastContext.Provider value={value}>
      <View style={styles.root}>
        {children}
        <ToastView toast={toast} onHold={setHeld} onAction={runAction} />
      </View>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

function ToastView({
  toast,
  onHold,
  onAction,
}: {
  toast: ToastState | null;
  onHold: (held: boolean) => void;
  onAction: () => void;
}) {
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  if (!toast) return null;
  const { message, action } = toast;
  return (
    <View
      // Only the button takes touches; the rest of the message lets them through.
      pointerEvents={action ? "box-none" : "none"}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      // 14px above the tab bar: bottom 96 on an 82px bar.
      style={[styles.toast, { bottom: tabBarHeight(insets.bottom) + 14 }]}>
      <Icon name="check" color="#ffffff" size={18} />
      <Text style={styles.text}>{message}</Text>
      {action && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action.label}
          hitSlop={8}
          style={styles.action}
          onPressIn={() => onHold(true)}
          onPressOut={() => onHold(false)}
          onPress={onAction}>
          <Text style={styles.actionText}>{action.label}</Text>
        </Pressable>
      )}
    </View>
  );
}

const makeStyles = (p: Palette) =>
  StyleSheet.create({
    root: { flex: 1 },
    toast: {
      position: "absolute",
      left: 16,
      right: 16,
      minHeight: 48,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 10,
      paddingVertical: 10,
      paddingHorizontal: 16,
      borderRadius: 12,
      backgroundColor: p.toastBg,
      ...toastShadow,
    },
    text: { flexShrink: 1, fontSize: 13, fontWeight: "700", color: p.toastText },
    action: { marginLeft: "auto", minHeight: 36, justifyContent: "center", paddingHorizontal: 4 },
    actionText: { fontSize: 13, fontWeight: "800", textDecorationLine: "underline", color: "#c5b783" },
  });
