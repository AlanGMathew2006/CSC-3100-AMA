import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Pressable, AccessibilityInfo } from "react-native";
import { ThemeProvider } from "../theme";
import { Text } from "./Text";
import { ACTION_TOAST_MS, TOAST_MS, ToastProvider, useToast, type ToastAction } from "./Toast";

function Trigger({ action }: { action?: ToastAction }) {
  const toast = useToast();
  return (
    <Pressable accessibilityRole="button" onPress={() => toast("Meal added to today", action)}>
      <Text>Show</Text>
    </Pressable>
  );
}

async function renderToast(action?: ToastAction) {
  await render(
    <ThemeProvider>
      <ToastProvider>
        <Trigger action={action} />
      </ToastProvider>
    </ThemeProvider>,
  );
  await fireEvent.press(screen.getByText("Show"));
}

describe("Toast", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("hides a plain message after the short time", async () => {
    await renderToast();
    expect(screen.getByText("Meal added to today")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    await act(async () => jest.advanceTimersByTime(TOAST_MS));
    expect(screen.queryByText("Meal added to today")).toBeNull();
  });

  it("keeps a message with Undo for 6 seconds and says Undo is available", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    await renderToast({ label: "Undo", onPress: jest.fn() });
    expect(announce).toHaveBeenCalledWith("Meal added to today, Undo available");
    await act(async () => jest.advanceTimersByTime(TOAST_MS));
    expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();
    await act(async () => jest.advanceTimersByTime(ACTION_TOAST_MS - TOAST_MS));
    expect(screen.queryByText("Meal added to today")).toBeNull();
  });

  it("stays while Undo is pressed, and Undo runs once and closes the message", async () => {
    const onPress = jest.fn();
    await renderToast({ label: "Undo", onPress });
    const undo = screen.getByRole("button", { name: "Undo" });
    await fireEvent(undo, "pressIn");
    await act(async () => jest.advanceTimersByTime(ACTION_TOAST_MS * 2));
    expect(screen.getByText("Meal added to today")).toBeTruthy();
    await fireEvent.press(undo);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Meal added to today")).toBeNull();
  });
});
