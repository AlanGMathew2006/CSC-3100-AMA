import {
  NOTIFICATION_REFRESH_MS,
  deviceTimeZone,
  errorMessage,
  type NotificationsResponse,
} from "@csc-3100-ama/shared";
import { useCallback, useEffect, useState } from "react";
import { fetchNotifications, updateNotification } from "../lib/api";

// The in-app notifications (packages/shared/src/notifications.ts). Each load asks the API to check
// the spending pace and meal reminders for now in this device's time zone, so it runs when Home
// opens, whenever `refreshKey` changes (Home passes its data, which reloads after a meal is logged
// or removed), and every few minutes while the page is visible, so a reminder shows up once its
// time comes. Checking twice never makes a notification twice (the API and database prevent it).
export function useNotifications(refreshKey: unknown) {
  const [data, setData] = useState<NotificationsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    try {
      setData((await fetchNotifications(deviceTimeZone())) ?? null);
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, refreshKey]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void reload();
    }, NOTIFICATION_REFRESH_MS);
    return () => clearInterval(timer);
  }, [reload]);

  // Updates the list right away, then saves; on failure, shows the error and reloads the real list.
  async function change(id: string, update: { read?: true; dismissed?: true }) {
    const at = new Date().toISOString();
    setData((current) =>
      current && {
        ...current,
        notifications: update.dismissed
          ? current.notifications.filter((n) => n.id !== id)
          : current.notifications.map((n) => (n.id === id ? { ...n, read_at: n.read_at ?? at } : n)),
      },
    );
    try {
      await updateNotification(id, update);
    } catch (err) {
      setError(errorMessage(err));
      await reload();
    }
  }

  return {
    data,
    loading,
    error,
    reload,
    markRead: (id: string) => change(id, { read: true }),
    dismiss: (id: string) => change(id, { dismissed: true }),
  };
}
