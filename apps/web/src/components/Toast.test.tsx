import { act, fireEvent, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACTION_TOAST_MS, TOAST_MS, useToast, type ShowToast } from "../hooks/useToast";
import { Toast } from "./Toast";

// The app's toast, with its show function handed to the test.
function Harness({ onShow }: { onShow: (show: ShowToast) => void }) {
  const toast = useToast();
  useEffect(() => onShow(toast.show), [onShow, toast.show]);
  return <Toast toast={toast.toast} onHold={toast.hold} onAction={toast.runAction} />;
}

let show: ShowToast = () => {};
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
  render(<Harness onShow={(fn) => (show = fn)} />);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Toast", () => {
  it("shows a plain message briefly", async () => {
    act(() => show("Meal saved to your plans"));
    expect(screen.getByRole("status").textContent).toBe("Meal saved to your plans");
    expect(screen.queryByRole("button")).toBeNull();
    await wait(TOAST_MS);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("with Undo: says it's available, stays longer, and runs it once when pressed", async () => {
    const undo = vi.fn();
    act(() => show("Meal added to today", { label: "Undo", onPress: undo }));
    expect(screen.getByRole("status").textContent).toBe("Meal added to today, Undo availableUndo");
    await wait(TOAST_MS);
    expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("goes after 6 seconds unless Undo has focus or the pointer", async () => {
    act(() => show("Meal added to today", { label: "Undo", onPress: vi.fn() }));
    const undo = screen.getByRole("button", { name: "Undo" });
    fireEvent.focus(undo);
    await wait(ACTION_TOAST_MS * 2);
    expect(screen.getByRole("status")).toBeTruthy();

    fireEvent.blur(undo);
    fireEvent.pointerEnter(undo);
    await wait(ACTION_TOAST_MS * 2);
    expect(screen.getByRole("status")).toBeTruthy();

    fireEvent.pointerLeave(undo);
    await wait(ACTION_TOAST_MS);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("a new message replaces the last one and starts its own time", async () => {
    act(() => show("Meal added to today", { label: "Undo", onPress: vi.fn() }));
    await wait(ACTION_TOAST_MS - 100);
    act(() => show("Removed Bowl."));
    expect(screen.getByRole("status").textContent).toBe("Removed Bowl.");
    await wait(TOAST_MS - 100);
    expect(screen.getByRole("status")).toBeTruthy();
    await wait(100);
    expect(screen.queryByRole("status")).toBeNull();
  });
});
