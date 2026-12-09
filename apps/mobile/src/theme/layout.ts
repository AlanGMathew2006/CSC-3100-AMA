import { useWindowDimensions } from "react-native";

// The app is laid out for a phone. On anything wider (a tablet, or a computer's browser for the
// web build) it stays a phone-width column in the middle of the screen instead of stretching.
export const APP_MAX_WIDTH = 560;

// Spread into a style to keep a view (the app, a bottom sheet) within that column.
export const appColumn = { width: "100%", maxWidth: APP_MAX_WIDTH, alignSelf: "center" } as const;

// The app column's width: use it instead of the window's to size things to the screen.
export function useAppWidth(): number {
  return Math.min(useWindowDimensions().width, APP_MAX_WIDTH);
}
