import {
  NOTIFICATION_REFRESH_MS,
  deviceTimeZone,
  errorMessage,
  type AppNotification,
} from "@csc-3100-ama/shared";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { api } from "../lib/api";
import { useLoad } from "./useAsync";

const loadNotifications = () => api.fetchNotifications(deviceTimeZone());

// The in-app notifications (useNotifications on the web). Each load asks the API to check the
// spending pace and meal reminders for now in this device's time zone: when Home opens or comes
// back into view, whenever `refreshKey` changes (Home passes its data, which reloads after a meal
// is logged or removed), and every few minutes while the app is in the foreground, so a reminder
// shows up once its time comes. Meal reminders also come as phone notifications when allowed
// (lib/reminderNotifications.ts); the pace warning is in-app only.
export function useNotifications(refreshKey: unknown) {
  const loaded = useLoad(loadNotifications, true, refreshKey);
  // Marked read or dismissed here, shown right away while the change saves.
  const [changes, setChanges] = useState<Record<string, "read" | "dismissed">>({});
  const [changeError, setChangeError] = useState("");
  const { reload } = loaded;

  useEffect(() => {
    const timer = setInterval(() => {
      if (AppState.currentState === "active") void reload();
    }, NOTIFICATION_REFRESH_MS);
    return () => clearInterval(timer);
  }, [reload]);

  const at = new Date().toISOString();
  const data = loaded.data && {
    ...loaded.data,
    notifications: loaded.data.notifications
      .filter((n) => changes[n.id] !== "dismissed")
      .map((n): AppNotification => (changes[n.id] === "read" ? { ...n, read_at: n.read_at ?? at } : n)),
  };

  async function change(id: string, update: { read?: true; dismissed?: true }) {
    setChanges((current) => ({ ...current, [id]: update.dismissed ? "dismissed" : current[id] ?? "read" }));
    setChangeError("");
    try {
      await api.updateNotification(id, update);
    } catch (err) {
      setChanges((current) => {
        const { [id]: _undone, ...rest } = current;
        return rest;
      });
      setChangeError(errorMessage(err));
      await reload();
    }
  }

  return {
    data,
    loading: loaded.loading && !loaded.loaded,
    error: changeError || loaded.error,
    reload: async () => {
      setChangeError("");
      await reload();
    },
    markRead: (id: string) => change(id, { read: true }),
    dismiss: (id: string) => change(id, { dismissed: true }),
  };
}
