import { useCallback, useEffect, useState } from "react";

// A button in the message, e.g. Undo after adding a meal.
export interface ToastAction {
  label: string;
  onPress: () => void;
}

export interface ToastState {
  message: string;
  action?: ToastAction;
}

export type ShowToast = (message: string, action?: ToastAction) => void;

export const TOAST_MS = 2600;
// Long enough to reach the button; the message stays while the button is held (focus, hover, press).
export const ACTION_TOAST_MS = 6000;

// The app's one message at a time (Toast shows it).
export function useToast() {
  const [toast, setToast] = useState<ToastState | null>(null);
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (!toast || held) return;
    const timer = window.setTimeout(() => setToast(null), toast.action ? ACTION_TOAST_MS : TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toast, held]);

  const show: ShowToast = useCallback((message, action) => {
    setHeld(false);
    setToast({ message, action });
  }, []);

  // The button was used: the message goes, then its action runs.
  const runAction = useCallback(() => {
    const action = toast?.action;
    setHeld(false);
    setToast(null);
    action?.onPress();
  }, [toast]);

  return { toast, show, hold: setHeld, runAction };
}
